// Rezeptseiten einlesen: schema.org/Recipe (JSON-LD) -> einheitliches Format
export function extractRecipe(html, url) {
  const blocks = [...html.matchAll(/<script[^>]*type=["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]);
  let recipe = null, paywall = false;
  for (const raw of blocks) {
    let data;
    try { data = JSON.parse(raw.trim().replace(/^<!--|-->$/g, '')); } catch { try { data = JSON.parse(raw.replace(/[\u0000-\u001f]+/g, ' ')); } catch { continue; } }
    for (const node of flatten(data)) {
      if (isFalse(node.isAccessibleForFree)) paywall = true;
      if (node.hasPart) for (const p of [].concat(node.hasPart)) if (p && isFalse(p.isAccessibleForFree)) paywall = true;
      if (!recipe && hasType(node, 'Recipe')) recipe = node;
    }
  }
  if (!recipe) return null;
  if (/(class|id)=["'][^"']*\bpaywall\b/i.test(html) && /(abo|plus|premium|subscribe)/i.test(html.slice(0, 400000))) paywall = true;

  const ingredients = [].concat(recipe.recipeIngredient || recipe.ingredients || []).map(cleanText).filter(Boolean);
  const steps = parseSteps(recipe.recipeInstructions);
  const host = hostOf(url);
  const prep = isoMinutes(recipe.prepTime), cook = isoMinutes(recipe.cookTime);
  let total = isoMinutes(recipe.totalTime) || ((prep || 0) + (cook || 0)) || null;
  const out = {
    id: url.replace(/[?#].*$/, ''),
    url,
    source: prettySource(host),
    host,
    name: cleanText(recipe.name || ''),
    description: cleanText(recipe.description || '').slice(0, 300),
    image: pickImage(recipe.image) || pickMeta(html, 'og:image'),
    time: total,
    servings: parseServings(recipe.recipeYield),
    ingredients,
    steps,
    rating: recipe.aggregateRating ? {
      value: round1(parseFloat(String(recipe.aggregateRating.ratingValue).replace(',', '.'))),
      count: parseInt(recipe.aggregateRating.ratingCount || recipe.aggregateRating.reviewCount || 0, 10) || 0
    } : null,
    keywords: [recipe.keywords, recipe.recipeCategory, recipe.recipeCuisine].flat().filter(Boolean).join(', ').toLowerCase(),
    calories: recipe.nutrition && recipe.nutrition.calories ? cleanText(String(recipe.nutrition.calories)) : null,
  };
  out.difficulty = detectDifficulty(html, out);
  // Paywall / unvollständige Rezepte überspringen
  out.paywall = paywall || PAYWALL_HOSTS.some(h => host.endsWith(h)) || steps.length === 0 || ingredients.length < 2;
  if (!out.name) return null;
  return out;
}

export const PAYWALL_HOSTS = ['cookidoo.de', 'cookidoo.international', 'cooking.nytimes.com', 'zeit.de', 'spiegel.de', 'sueddeutsche.de', 'faz.net', 'americastestkitchen.com', 'cooksillustrated.com', 'thetimes.co.uk', 'washingtonpost.com'];

function isFalse(v) { return v === false || v === 'false' || v === 'False'; }
function hasType(n, t) { const ty = n && n['@type']; return ty === t || (Array.isArray(ty) && ty.includes(t)); }
function flatten(d, acc = []) {
  if (!d || typeof d !== 'object') return acc;
  if (Array.isArray(d)) { d.forEach(x => flatten(x, acc)); return acc; }
  acc.push(d);
  if (d['@graph']) flatten(d['@graph'], acc);
  if (d.mainEntity) flatten(d.mainEntity, acc);
  return acc;
}
export function cleanText(s) {
  if (typeof s !== 'string') s = s == null ? '' : String(s.text || s.name || s);
  return decodeEntities(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}
function decodeEntities(s) {
  return s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&auml;/g, 'ä').replace(/&ouml;/g, 'ö').replace(/&uuml;/g, 'ü').replace(/&Auml;/g, 'Ä').replace(/&Ouml;/g, 'Ö').replace(/&Uuml;/g, 'Ü').replace(/&szlig;/g, 'ß');
}
function parseSteps(ins) {
  const steps = [];
  const walk = (x) => {
    if (!x) return;
    if (typeof x === 'string') {
      const t = cleanText(x);
      // ein langer Textblock -> in Absätze/Sätze aufteilen
      const parts = x.split(/\n+|<br\s*\/?>|<\/p>/i).map(cleanText).filter(Boolean);
      if (parts.length > 1) parts.forEach(p => steps.push(p));
      else if (t.length > 350) splitSentences(t).forEach(p => steps.push(p));
      else if (t) steps.push(t);
      return;
    }
    if (Array.isArray(x)) return x.forEach(walk);
    if (x.itemListElement) return walk(x.itemListElement);
    if (x.text) return walk(x.text);
    if (x.name) return walk(x.name);
  };
  walk(ins);
  return steps.map(s => s.replace(/^\d+[.)]\s*/, '')).filter(s => s.length > 2);
}
function splitSentences(t) {
  const s = t.match(/[^.!?]+[.!?]+(\s|$)/g) || [t];
  const out = []; let cur = '';
  for (const x of s) { if ((cur + x).length > 260 && cur) { out.push(cur.trim()); cur = ''; } cur += x; }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
export function isoMinutes(v) {
  if (!v || typeof v !== 'string') return null;
  const m = v.match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/i);
  if (!m) return null;
  const min = (+m[1] || 0) * 1440 + (+m[2] || 0) * 60 + (+m[3] || 0);
  return min > 0 && min < 5000 ? min : null;
}
function pickImage(img) {
  if (!img) return null;
  if (typeof img === 'string') return img;
  if (Array.isArray(img)) return pickImage(img[img.length > 1 ? 1 : 0]) || pickImage(img[0]);
  return img.url || img.contentUrl || null;
}
function pickMeta(html, prop) {
  const m = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']+)`, 'i')) ||
    html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${prop}["']`, 'i'));
  return m ? m[1] : null;
}
function parseServings(y) {
  const s = [].concat(y || [])[0];
  const n = parseInt(String(s || '').match(/\d+/)?.[0] || '', 10);
  return n > 0 && n < 100 ? n : null;
}
function round1(x) { return isFinite(x) ? Math.round(x * 10) / 10 : null; }
export function hostOf(u) { try { return new URL(u).hostname.replace(/^www\.|^m\./, ''); } catch { return ''; } }
const SOURCE_NAMES = { 'chefkoch.de': 'Chefkoch', 'lecker.de': 'Lecker', 'eatsmarter.de': 'EAT SMARTER', 'kitchenstories.com': 'Kitchen Stories', 'essen-und-trinken.de': 'essen & trinken', 'springlane.de': 'Springlane', 'gutekueche.de': 'GuteKüche', 'gutekueche.at': 'GuteKüche', 'ichkoche.at': 'ichkoche', 'kochbar.de': 'kochbar', 'biancazapatka.com': 'Bianca Zapatka', 'zuckerjagdwurst.com': 'Zucker&Jagdwurst', 'eat-this.org': 'Eat this!', 'hellofresh.de': 'HelloFresh', 'rewe.de': 'REWE', 'edeka.de': 'EDEKA', 'kuechengoetter.de': 'Küchengötter', 'einfachbacken.de': 'Einfach Backen', 'bbcgoodfood.com': 'BBC Good Food', 'allrecipes.com': 'Allrecipes', 'madamecuisine.de': 'Madame Cuisine', 'kochkarussell.com': 'Kochkarussell', 'emmikochteinfach.de': 'Emmi kocht einfach', 'veganheaven.de': 'Vegan Heaven', 'gaumenfreundin.de': 'Gaumenfreundin', 'malteskitchen.de': "Malte's Kitchen", 'lidl-kochen.de': 'Lidl Kochen', 'brigitte.de': 'Brigitte', 'chefkoch.at': 'Chefkoch', 'kochform.de': 'Kochform', 'pinterest.de': 'Pinterest', 'pinterest.com': 'Pinterest' };
export function prettySource(host) {
  if (SOURCE_NAMES[host]) return SOURCE_NAMES[host];
  const base = host.split('.').slice(-2, -1)[0] || host;
  return base.charAt(0).toUpperCase() + base.slice(1);
}
function detectDifficulty(html, r) {
  const m = html.match(/(?:Schwierigkeit(?:sgrad)?|difficulty)["':\s<>\/a-z="-]{0,80}?(simpel|einfach|leicht|normal|mittel|pfiffig|schwer|anspruchsvoll|easy|medium|hard)/i);
  if (m) {
    const w = m[1].toLowerCase();
    if (/simpel|einfach|leicht|easy/.test(w)) return 1;
    if (/normal|mittel|medium/.test(w)) return 2;
    return 3;
  }
  // Schätzung aus Zeit, Schritten und Zutaten
  const score = (r.time || 30) / 25 + r.steps.length / 5 + r.ingredients.length / 8;
  return score < 3.2 ? 1 : score < 5.5 ? 2 : 3;
}
export const DIFF_LABEL = { 1: 'Einfach', 2: 'Mittel', 3: 'Anspruchsvoll' };

// ---------- Zutaten zerlegen ----------
const FRACTIONS = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125 };
const UNITS = [
  ['kg', 'g', 1000], ['g', 'g', 1], ['gramm', 'g', 1], ['mg', 'g', 0.001],
  ['l', 'ml', 1000], ['liter', 'ml', 1000], ['ml', 'ml', 1], ['cl', 'ml', 10], ['dl', 'ml', 100],
  ['el', 'EL', 1], ['esslöffel', 'EL', 1], ['tbsp', 'EL', 1], ['tl', 'TL', 1], ['teelöffel', 'TL', 1], ['tsp', 'TL', 1],
  ['prise', 'Prise', 1], ['prisen', 'Prise', 1], ['msp', 'Msp.', 1], ['msp.', 'Msp.', 1],
  ['stück', 'Stück', 1], ['stk', 'Stück', 1], ['stk.', 'Stück', 1], ['dose', 'Dose', 1], ['dosen', 'Dose', 1], ['bund', 'Bund', 1],
  ['zehe', 'Zehe', 1], ['zehen', 'Zehe', 1], ['packung', 'Pck.', 1], ['packungen', 'Pck.', 1], ['pck', 'Pck.', 1], ['pck.', 'Pck.', 1], ['päckchen', 'Pck.', 1], ['pkt', 'Pck.', 1], ['pkt.', 'Pck.', 1],
  ['becher', 'Becher', 1], ['tasse', 'Tasse', 1], ['tassen', 'Tasse', 1], ['cup', 'Tasse', 1], ['cups', 'Tasse', 1],
  ['scheibe', 'Scheibe', 1], ['scheiben', 'Scheibe', 1], ['zweig', 'Zweig', 1], ['zweige', 'Zweig', 1], ['handvoll', 'Handvoll', 1],
  ['glas', 'Glas', 1], ['gläser', 'Glas', 1], ['knolle', 'Knolle', 1], ['stange', 'Stange', 1], ['stangen', 'Stange', 1], ['blatt', 'Blatt', 1], ['blätter', 'Blatt', 1],
  ['schuss', 'Schuss', 1], ['spritzer', 'Spritzer', 1], ['würfel', 'Würfel', 1], ['oz', 'g', 28.35], ['lb', 'g', 453.6],
];
const UNIT_MAP = new Map(UNITS.map(([k, u, f]) => [k, { u, f }]));

export function parseIngredient(line) {
  let s = cleanText(line).replace(/^[-•*]\s*/, '');
  let amount = null, unit = '';
  const num = '(\\d+(?:[.,]\\d+)?(?:\\s*\\/\\s*\\d+)?|[½¼¾⅓⅔⅛]|\\d+\\s*[½¼¾⅓⅔⅛])';
  const m = s.match(new RegExp(`^(?:ca\\.?\\s*)?${num}(?:\\s*(?:-|–|bis)\\s*${num})?\\s*`, 'i'));
  if (m) {
    amount = toNumber(m[2] || m[1]);
    s = s.slice(m[0].length);
  }
  const um = s.match(/^([A-Za-zÄÖÜäöüß.]+)\s+/);
  if (um && UNIT_MAP.has(um[1].toLowerCase())) {
    const def = UNIT_MAP.get(um[1].toLowerCase());
    unit = def.u;
    if (amount != null) amount *= def.f;
    s = s.slice(um[0].length);
  } else if (amount != null) {
    const um2 = s.match(/^(kg|g|ml|l|el|tl)\b\.?\s*/i);
    if (um2) { const def = UNIT_MAP.get(um2[1].toLowerCase()); unit = def.u; amount *= def.f; s = s.slice(um2[0].length); }
  }
  s = s.replace(/\((n|en|e|s|er)\)/g, '');
  let name = s, note = '';
  const c = s.search(/,|\(| oder | zum | nach Belieben| für /i);
  if (c > 0) { name = s.slice(0, c); note = s.slice(c).replace(/^,\s*/, ''); }
  name = name.replace(/\(n\)|\(e\)|\(s\)/g, '').trim();
  return { amount, unit, name: name || s, note: note.trim(), raw: cleanText(line) };
}
function toNumber(t) {
  t = t.trim();
  let v = 0;
  const fr = t.match(/[½¼¾⅓⅔⅛]/);
  if (fr) { v += FRACTIONS[fr[0]]; t = t.replace(fr[0], '').trim(); }
  if (t.includes('/')) { const [a, b] = t.split('/').map(x => parseFloat(x)); if (b) v += a / b; }
  else if (t) v += parseFloat(t.replace(',', '.'));
  return isFinite(v) ? v : null;
}
export function formatAmount(a, unit) {
  if (a == null) return unit || '';
  if (unit === 'g' && a >= 1000) return fmt(a / 1000) + ' kg';
  if (unit === 'ml' && a >= 1000) return fmt(a / 1000) + ' l';
  const PL = { Zehe: 'Zehen', Dose: 'Dosen', Scheibe: 'Scheiben', Tasse: 'Tassen', Stange: 'Stangen', Knolle: 'Knollen', Zweig: 'Zweige', Prise: 'Prisen' };
  if (a > 1 && PL[unit]) unit = PL[unit];
  return fmt(a) + (unit ? ' ' + unit : '');
}
function fmt(x) {
  if (Math.abs(x - Math.round(x)) < 0.05) return String(Math.round(x));
  for (const [ch, v] of Object.entries(FRACTIONS)) { const w = Math.floor(x); if (Math.abs(x - w - v) < 0.03) return (w ? w + ' ' : '') + ch; }
  return (x < 10 ? x.toFixed(1) : String(Math.round(x))).replace('.', ',');
}

// Normalisierter Schlüssel zum Zusammenfassen / Abgleichen
export function ingredientKey(name) {
  return name.toLowerCase().replace(/frische?[rsn]?\s|getrocknete?[rsn]?\s|gehackte?[rsn]?\s|große?[rsn]?\s|kleine?[rsn]?\s|rote?[rsn]?\s(?=zwiebel)|bio[-\s]/g, '')
    .replace(/[^a-zäöüß ]/g, '').replace(/(n|en|s|e)$/,'').trim();
}

const CATS = [
  ['Obst & Gemüse', /zwiebel|knoblauch|tomate|paprika|karotte|möhre|zucchini|aubergine|spinat|salat|gurke|kartoffel|süßkartoffel|brokkoli|blumenkohl|pilz|champignon|lauch|porree|sellerie|ingwer|chili|limette|zitrone|apfel|banane|avocado|koriander|petersilie|basilikum|schnittlauch|minze|thymian|rosmarin|kürbis|erbse|mais|bohne|kohl|frühlingszwiebel|lauchzwiebel|rucola|beere|mango|ananas|orange|schalotte|fenchel|rote bete|radieschen|spargel|kräuter/],
  ['Kühlregal', /tofu|tempeh|milch|sahne|joghurt|quark|käse|parmesan|mozzarella|feta|butter|ei\b|eier|schmand|crème|creme|frischkäse|kokosmilch|hähnchen|huhn|rind|hack|schwein|lachs|fisch|speck|schinken|garnele|wurst|halloumi|ricotta/],
  ['Gewürze & Saucen', /gochujang|gochugaru|miso|tahin|sambal|hoisin|fischsauce|austernsauce|mirin|harissa|ketjap|tamari|currypaste|sriracha|tabasco|salz|pfeffer|paprikapulver|curry|kurkuma|kreuzkümmel|cumin|zimt|garam|masala|oregano|muskat|chiliflocken|sojasauce|sojasoße|essig|senf|ketchup|brühe|fond|sambal|sriracha|gewürz|honig|sirup|tahin|miso|worcester|vanille|lorbeer|kardamom|nelke|koriandersamen/],
  ['Vorrat', /mehl|zucker|reis|nudel|pasta|spaghetti|linsen|kichererbse|öl|olivenöl|haferflocken|backpulver|hefe|stärke|brot|tortilla|couscous|quinoa|bulgur|nuss|nüsse|mandel|sesam|cashew|erdnuss|tomatenmark|passierte|dose|wein|semmelbrösel|paniermehl|kakao|schokolade|rosine|gnocchi|wrap/],
];
export function categoryOf(name) {
  const n = name.toLowerCase();
  for (const [c, re] of CATS) if (re.test(n)) return c;
  return 'Sonstiges';
}
