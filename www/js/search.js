import { extractRecipe, hostOf, ingredientKey, PAYWALL_HOSTS } from './parse.js';

// Rezeptseiten, die durchsucht werden (alle liefern schema.org-Rezeptdaten)
export const SITES = [
  'chefkoch.de', 'lecker.de', 'eatsmarter.de', 'kitchenstories.com', 'springlane.de', 'gutekueche.de',
  'ichkoche.at', 'kochbar.de', 'biancazapatka.com', 'zuckerjagdwurst.com', 'eat-this.org', 'hellofresh.de',
  'rewe.de', 'edeka.de', 'kuechengoetter.de', 'emmikochteinfach.de', 'kochkarussell.com', 'gaumenfreundin.de',
  'madamecuisine.de', 'malteskitchen.de', 'veganheaven.de', 'lidl-kochen.de', 'essen-und-trinken.de', 'bbcgoodfood.com',
];

const TIMEOUT = 12000;
async function http(url) {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const t = setTimeout(() => ctrl && ctrl.abort(), TIMEOUT);
  try {
    const res = await Promise.race([
      fetch(url, { headers: { 'Accept': 'text/html,application/xhtml+xml', 'Accept-Language': 'de-DE,de;q=0.9' }, signal: ctrl?.signal }),
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), TIMEOUT + 500)),
    ]);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return await res.text();
  } finally { clearTimeout(t); }
}

function uniq(a) { return [...new Set(a)]; }

async function searchChefkoch(q) {
  const html = await http(`https://www.chefkoch.de/rs/s0/${encodeURIComponent(q).replace(/%20/g, '+')}/Rezepte.html`);
  return uniq([...html.matchAll(/https:\/\/www\.chefkoch\.de\/rezepte\/\d+\/[^"'?#\s]+\.html/g)].map(m => m[0])).slice(0, 14);
}
async function searchDDG(q) {
  const html = await http(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}&kl=de-de`);
  const links = [...html.matchAll(/uddg=([^&"']+)/g)].map(m => { try { return decodeURIComponent(m[1]); } catch { return null; } });
  const direct = [...html.matchAll(/class="result__a"[^>]*href="(https?:[^"]+)"/g)].map(m => m[1]);
  return uniq([...links, ...direct].filter(Boolean)).filter(u => !/duckduckgo\.com/.test(u));
}
async function searchBing(q) {
  const html = await http(`https://www.bing.com/search?q=${encodeURIComponent(q)}&setlang=de&cc=DE`);
  return uniq([...html.matchAll(/<h2[^>]*><a[^>]+href="(https?:\/\/[^"]+)"/g)].map(m => m[1].replace(/&amp;/g, '&')))
    .filter(u => !/bing\.com|microsoft\.com/.test(u));
}
async function webSearch(q) {
  try { const r = await searchDDG(q); if (r.length) return r; } catch {}
  try { return await searchBing(q); } catch { return []; }
}
// Pinterest: Pins verweisen auf die eigentliche Rezeptseite -> der folgen
async function pinterestTargets(q) {
  const pins = (await webSearch(`site:pinterest.de ${q}`)).filter(u => /pinterest\.[a-z.]+\/pin\//.test(u)).slice(0, 6);
  const out = [];
  await Promise.all(pins.map(async p => {
    try {
      const html = await http(p);
      const m = html.match(/"(?:link|rich_metadata_url|source_url)":"(https?:[^"]+)"/);
      if (m) { const u = m[1].replace(/\\\//g, '/').replace(/\\u0026/g, '&'); if (!/pinterest\./.test(u)) out.push(u); }
    } catch {}
  }));
  return out;
}

function looksLikeRecipe(u) {
  const h = hostOf(u);
  if (!h || PAYWALL_HOSTS.some(p => h.endsWith(p))) return false;
  if (/\/(suche|search|rs\/s\d|tag|kategorie|category|magazin)\b/i.test(u) && !/chefkoch\.de\/rezepte\/\d+/.test(u)) return false;
  if (/youtube|instagram|facebook|tiktok|amazon|wikipedia|pinterest/.test(h)) return false;
  return true;
}

async function pool(items, n, fn) {
  let i = 0;
  const workers = Array.from({ length: n }, async () => { while (i < items.length) { const it = items[i++]; await fn(it); } });
  await Promise.all(workers);
}

export function matches(textKeys, item) {
  const k = ingredientKey(item);
  if (!k) return false;
  const stem = k.length > 4 ? k.slice(0, k.length - 1) : k;
  return textKeys.some(t => t.includes(stem));
}

/**
 * Rezepte suchen. opts: { fridge:[], must:[], minTime, maxTime, style:[], onlyNew, cookedIds:Set }
 * cb.onResult(recipe), cb.onStatus(text)
 */
export async function searchRecipes(opts, cb) {
  const terms = [...opts.must, ...opts.style].join(' ').trim();
  const fridgeTop = opts.fridge.slice(0, opts.must.length ? 1 : 2).join(' ');
  const q = (terms || fridgeTop || 'schnelles Abendessen') + (opts.must.length ? '' : (terms ? ' ' + fridgeTop : ''));
  const base = q.trim() + ' rezept';
  cb.onStatus?.('Durchsuche Rezeptseiten …');

  const groups = [];
  for (let i = 1; i < SITES.length; i += 4) groups.push(SITES.slice(i, i + 4));
  const tasks = [
    searchChefkoch(q.trim()).catch(() => []),
    ...groups.map(g => webSearch(`${base} ${g.map(s => 'site:' + s).join(' OR ')}`).catch(() => [])),
    webSearch(base).catch(() => []),
    pinterestTargets(base).catch(() => []),
  ];
  // Ergebnisse einsammeln, sobald sie da sind
  const seen = new Set();
  let candidates = [];
  const results = await Promise.all(tasks);
  results.forEach(list => list.forEach(u => { const id = u.replace(/[?#].*$/, ''); if (!seen.has(id) && looksLikeRecipe(u)) { seen.add(id); candidates.push(u); } }));
  // Quellen durchmischen, damit nicht nur eine Seite oben steht
  candidates = interleave(candidates).slice(0, 45);
  cb.onStatus?.(`Prüfe ${candidates.length} Rezepte …`);

  let found = 0, skippedPaywall = 0;
  const fridgeAll = [...opts.fridge, ...opts.must];
  await pool(candidates, 6, async (u) => {
    if (opts.signal?.aborted) return;
    let r;
    try { r = extractRecipe(await http(u), u); } catch { return; }
    if (!r) return;
    if (r.paywall) { skippedPaywall++; return; }
    const keys = r.ingredients.map(ingredientKey);
    const joined = [keys.join(' '), r.name.toLowerCase()];
    // Pflichtzutaten müssen vorkommen
    if (opts.must.some(m => !matches(joined, m))) return;
    // Zeitspanne
    if (r.time != null) {
      if (opts.maxTime && r.time > opts.maxTime * 1.15) return;
      if (opts.minTime && r.time < opts.minTime * 0.6) return;
    }
    if (opts.onlyNew && opts.cookedIds?.has(r.id)) return;
    const have = r.ingredients.filter(line => fridgeAll.some(f => matches([ingredientKey(line), line.toLowerCase()], f)));
    r.haveCount = have.length;
    const hay = (r.name + ' ' + r.keywords + ' ' + r.description).toLowerCase();
    const styleHits = opts.style.filter(s => hay.includes(s.toLowerCase().slice(0, Math.max(4, s.length - 2)))).length;
    r.score = r.haveCount / Math.max(4, r.ingredients.length) * 4 + styleHits * 2 + (r.rating?.value || 3.5) / 5 + (r.time == null ? -0.5 : 0) + (r.image ? 0.5 : 0);
    found++;
    cb.onResult?.(r);
  });
  cb.onStatus?.(found ? '' : 'Keine passenden Rezepte gefunden.');
  return { found, skippedPaywall, checked: candidates.length };
}

function interleave(urls) {
  const by = new Map();
  urls.forEach(u => { const h = hostOf(u); if (!by.has(h)) by.set(h, []); by.get(h).push(u); });
  const lists = [...by.values()], out = [];
  for (let i = 0; lists.some(l => l.length > i); i++) lists.forEach(l => l[i] && out.push(l[i]));
  return out;
}

export async function importFromUrl(u) {
  let url = u.trim();
  if (/pinterest\.|pin\.it/.test(url)) {
    const html = await http(url);
    const m = html.match(/"(?:link|rich_metadata_url|source_url)":"(https?:[^"]+)"/);
    if (m) url = m[1].replace(/\\\//g, '/').replace(/\\u0026/g, '&');
  }
  const r = extractRecipe(await http(url), url);
  if (!r) throw new Error('Auf dieser Seite wurde kein Rezept gefunden.');
  return r;
}
