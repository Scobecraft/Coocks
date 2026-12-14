import { store } from './store.js';
import { searchRecipes, importFromUrl, matches } from './search.js';
import { parseIngredient, formatAmount, ingredientKey, categoryOf, DIFF_LABEL } from './parse.js';
import { lookupIngredient, wikiSummary } from './glossary.js';
import { checkForUpdate, installUpdate, currentVersion } from './updater.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const Plugins = () => window.Capacitor?.Plugins || {};
const ICON = {
  clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  star: '<svg viewBox="0 0 24 24"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/></svg>',
  heart: '<svg viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="m5 12 5 5 9-10"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  people: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/></svg>',
  pot: '<svg viewBox="0 0 24 24"><path d="M5 12h14v2a6 6 0 0 1-6 6h-2a6 6 0 0 1-6-6z"/><path d="M3 12h18M10 8c0-1.5 1.5-1.5 1.5-3M14 8c0-1.5 1.5-1.5 1.5-3"/></svg>',
  cart: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8 12 3 3 5-6"/></svg>',
  share: '<svg viewBox="0 0 24 24"><circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 10.8 7.6-4.4M8.2 13.2l7.6 4.4"/></svg>',
  ext: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M7 4v16l13-8z"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>',
};

function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2400); }

// ---------------- Navigation ----------------
const TITLES = { search: '', saved: 'Gespeichert', list: 'Einkaufsliste', cooked: 'Schon gekocht', settings: 'Einstellungen' };
let currentView = 'search';
function show(view) {
  currentView = view;
  $$('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + view));
  $$('.tabbar button').forEach(b => b.classList.toggle('on', b.dataset.view === view));
  $('#topTitle').textContent = TITLES[view];
  ({ saved: renderSaved, list: renderList, cooked: renderCooked, settings: renderSettings }[view] || (() => {}))();
  window.scrollTo({ top: 0 });
}
$$('.tabbar button').forEach(b => b.onclick = () => show(b.dataset.view));

// ---------------- Formular ----------------
const form = { fridge: [], must: [], style: [] };
const STYLES = ['sahnig', 'indisch', 'italienisch', 'asiatisch', 'mexikanisch', 'mediterran', 'orientalisch', 'scharf', 'vegan', 'vegetarisch', 'low carb', 'Ofen', 'Suppe', 'Bowl', 'Pasta', 'Curry'];

function initChips() {
  $$('.chips-input').forEach(box => {
    const key = box.dataset.key, input = $('input', box);
    const commit = () => {
      input.value.split(/[,;]+/).map(s => s.trim()).filter(Boolean).forEach(v => { if (!form[key].some(x => x.toLowerCase() === v.toLowerCase())) form[key].push(v); });
      input.value = ''; renderChips(); persistForm();
    };
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); commit(); }
      if (e.key === 'Backspace' && !input.value && form[key].length) { form[key].pop(); renderChips(); persistForm(); }
    });
    input.addEventListener('blur', commit);
    box.addEventListener('click', e => { if (e.target === box) input.focus(); });
  });
  $('#styleSuggest').innerHTML = STYLES.map(s => `<button type="button" class="pill">${s}</button>`).join('');
  $('#styleSuggest').onclick = e => {
    const s = e.target.closest('button')?.textContent; if (!s) return;
    const i = form.style.indexOf(s);
    if (i >= 0) form.style.splice(i, 1); else form.style.push(s);
    renderChips(); persistForm();
  };
}
function renderChips() {
  $$('.chips-input').forEach(box => {
    const key = box.dataset.key; $$('.chip', box).forEach(c => c.remove());
    const input = $('input', box);
    form[key].forEach((v, i) => {
      const c = document.createElement('span'); c.className = 'chip';
      c.innerHTML = `${esc(v)}<button type="button" aria-label="entfernen">×</button>`;
      c.querySelector('button').onclick = (e) => { e.stopPropagation(); form[key].splice(i, 1); renderChips(); persistForm(); };
      box.insertBefore(c, input);
    });
  });
  $$('#styleSuggest button').forEach(b => b.classList.toggle('on', form.style.includes(b.textContent)));
}
function initRange() {
  const mn = $('#minTime'), mx = $('#maxTime');
  const upd = (src) => {
    if (+mn.value > +mx.value - 5) { if (src === mn) mx.value = +mn.value + 5; else mn.value = Math.max(0, +mx.value - 5); }
    const a = +mn.value / 180 * 100, b = +mx.value / 180 * 100;
    $('.range-fill').style.left = a + '%'; $('.range-fill').style.width = (b - a) + '%';
    $('#timeLabel').textContent = `${mn.value} – ${mx.value >= 180 ? '180+' : mx.value} Min.`;
  };
  mn.max = 180; mx.max = 180; // beide Regler auf derselben Skala
  mn.oninput = () => { upd(mn); persistForm(); }; mx.oninput = () => { upd(mx); persistForm(); };
  upd();
}
function persistForm() {
  store.form = { ...form, minTime: +$('#minTime').value, maxTime: +$('#maxTime').value, onlyNew: $('#onlyNew').checked };
  store.save('form');
}
function restoreForm() {
  const f = store.form; if (!f) return;
  form.fridge = f.fridge || []; form.must = f.must || []; form.style = f.style || [];
  if (f.minTime != null) $('#minTime').value = f.minTime;
  if (f.maxTime != null) $('#maxTime').value = f.maxTime;
  $('#onlyNew').checked = !!f.onlyNew;
}

// ---------------- Suche & Ergebnisse ----------------
let results = [], sortBy = 'score', diffFilter = 0, searchRun = 0;
$('#searchForm').onsubmit = async (e) => {
  e.preventDefault();
  $$('.chips-input input').forEach(i => i.blur());
  persistForm();
  const run = ++searchRun;
  results = [];
  $('#resultsWrap').classList.remove('hidden');
  $('#results').innerHTML = Array(4).fill('<div class="skeleton"><div class="a"></div><div class="b"></div><div class="c"></div></div>').join('');
  setStatus('Suche läuft …', true);
  setTimeout(() => $('#resultsWrap').scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
  const opts = { ...form, minTime: +$('#minTime').value, maxTime: +$('#maxTime').value >= 180 ? null : +$('#maxTime').value, onlyNew: $('#onlyNew').checked, cookedIds: store.cookedIds() };
  try {
    const sum = await searchRecipes(opts, {
      onStatus: (t) => run === searchRun && t && setStatus(t, true),
      onResult: (r) => { if (run !== searchRun) return; results.push(r); renderResults(); },
    });
    if (run !== searchRun) return;
    renderResults(true);
    const pw = sum.skippedPaywall ? ` · ${sum.skippedPaywall} mit Paywall übersprungen` : '';
    setStatus(results.length ? `${results.length} Rezepte gefunden${pw}` : `Nichts Passendes gefunden${pw}. Versuch weniger Pflichtzutaten oder mehr Zeit.`);
  } catch (err) {
    setStatus('Fehler bei der Suche: ' + err.message);
  }
};
function setStatus(t, spin) { $('#status').innerHTML = (spin ? '<span class="spinner"></span>' : '') + esc(t); }
$('#sortSeg').onclick = e => { const b = e.target.closest('button'); if (!b) return; sortBy = b.dataset.sort; $$('#sortSeg button').forEach(x => x.classList.toggle('on', x === b)); renderResults(true); };
$('#diffFilter').onclick = e => { const b = e.target.closest('button'); if (!b) return; diffFilter = +b.dataset.d; $$('#diffFilter button').forEach(x => x.classList.toggle('on', x === b)); renderResults(true); };

const sorters = {
  score: (a, b) => b.score - a.score,
  time: (a, b) => (a.time ?? 999) - (b.time ?? 999),
  rating: (a, b) => ((b.rating?.value || 0) - (a.rating?.value || 0)) || ((b.rating?.count || 0) - (a.rating?.count || 0)),
};
function renderResults(full) {
  const list = results.filter(r => !diffFilter || r.difficulty === diffFilter).sort(sorters[sortBy]);
  const box = $('#results');
  if (full || box.querySelector('.skeleton')) box.innerHTML = '';
  if (!list.length && full) { box.innerHTML = results.length ? '<div class="empty">Kein Rezept mit diesem Schwierigkeitsgrad.</div>' : ''; return; }
  // vorhandene Karten wiederverwenden, nur neue animieren
  const existing = new Map($$('.rcard', box).map(c => [c.dataset.id, c]));
  list.forEach((r, i) => {
    let c = existing.get(r.id);
    if (!c) { c = cardEl(r); c.style.animationDelay = (full ? Math.min(i, 8) * 40 : 0) + 'ms'; }
    box.appendChild(c);
  });
}

function cardEl(r) {
  const c = document.createElement('article');
  c.className = 'rcard'; c.dataset.id = r.id;
  const cooked = store.cookedCount(r.id);
  c.innerHTML = `
    <div class="rimg">${r.image ? `<img loading="lazy" alt="" referrerpolicy="no-referrer" src="${esc(r.image)}">` : ''}
      <span class="src">${esc(r.source)}</span>
      <button class="heart ${store.isSaved(r.id) ? 'on' : ''}" aria-label="Speichern">${ICON.heart}</button>
      ${cooked ? `<span class="cooked-badge">${ICON.check} Schon gekocht${cooked > 1 ? ' (' + cooked + '×)' : ''}</span>` : ''}
    </div>
    <div class="rbody">
      <h3 class="rtitle">${esc(r.name)}</h3>
      <div class="meta">
        ${r.time ? `<span>${ICON.clock}${fmtTime(r.time)}</span>` : '<span>' + ICON.clock + '–</span>'}
        <span><span class="dots">${[1, 2, 3].map(n => `<i class="${n <= r.difficulty ? 'f' : ''}"></i>`).join('')}</span>${DIFF_LABEL[r.difficulty]}</span>
        ${r.rating?.value ? `<span class="star">${ICON.star}${String(r.rating.value).replace('.', ',')}${r.rating.count ? ` <small style="color:var(--muted)">(${r.rating.count})</small>` : ''}</span>` : ''}
      </div>
      ${r.haveCount ? `<div class="have">${r.haveCount} von ${r.ingredients.length} Zutaten hast du schon</div>` : ''}
    </div>`;
  const img = $('img', c);
  if (img) { img.onload = () => img.classList.add('ok'); img.onerror = () => img.remove(); }
  $('.heart', c).onclick = (e) => { e.stopPropagation(); const on = store.toggleSaved(r); e.currentTarget.classList.toggle('on', on); toast(on ? 'Gespeichert ♥' : 'Aus Gespeichert entfernt'); };
  c.onclick = () => openDetail(r);
  return c;
}
const fmtTime = m => m >= 60 ? `${Math.floor(m / 60)} Std.${m % 60 ? ' ' + (m % 60) + ' Min.' : ''}` : m + ' Min.';

// ---------------- Sheet ----------------
const sheetStack = [];
function openSheet(html, { small = false, onClose } = {}) {
  const s = $('#sheet'); const body = $('.sheet-body', s);
  s.classList.remove('hidden', 'closing'); body.className = 'sheet-body' + (small ? ' small' : '');
  body.innerHTML = html; body.scrollTop = 0;
  body.style.animation = 'none'; body.offsetHeight; body.style.animation = '';
  document.body.style.overflow = 'hidden';
  sheetStack.push(onClose);
  $('.sheet-backdrop', s).onclick = closeSheet;
  return body;
}
function closeSheet() {
  const s = $('#sheet'); if (s.classList.contains('hidden')) return false;
  s.classList.add('closing');
  const cb = sheetStack.pop();
  setTimeout(() => { s.classList.add('hidden'); s.classList.remove('closing'); document.body.style.overflow = ''; $('.sheet-body', s).innerHTML = ''; cb?.(); }, 280);
  return true;
}

// ---------------- Detail ----------------
function scaledIngredients(r, servings) {
  const f = r.servings && servings ? servings / r.servings : 1;
  return r.ingredients.map(line => { const p = parseIngredient(line); if (p.amount != null) p.amount *= f; return p; });
}
function openDetail(r) {
  let servings = r.servings || 2;
  let tab = 'ing';
  const body = openSheet('');
  const fridgeAll = [...form.fridge, ...form.must];
  const render = () => {
    const ings = scaledIngredients(r, servings);
    const cooked = store.cookedCount(r.id);
    body.innerHTML = `
      <div class="grab"></div>
      <button class="close" data-a="close">${ICON.x}</button>
      <div class="hero">${r.image ? `<img alt="" referrerpolicy="no-referrer" src="${esc(r.image)}">` : ''}</div>
      <div class="detail">
        <span class="src" style="position:static;background:var(--mint-3)">${esc(r.source)}</span>
        <h2>${esc(r.name)}</h2>
        ${r.description ? `<p class="desc">${esc(r.description)}</p>` : ''}
        <div class="facts">
          <div class="fact"><b>${r.time ? fmtTime(r.time) : '–'}</b><small>Zeit</small></div>
          <div class="fact"><b>${DIFF_LABEL[r.difficulty]}</b><small>Schwierigkeit</small></div>
          <div class="fact"><b>${r.rating?.value ? String(r.rating.value).replace('.', ',') + ' ★' : '–'}</b><small>Bewertung</small></div>
          <div class="fact"><b>${cooked ? cooked + '×' : 'Neu'}</b><small>Gekocht</small></div>
        </div>
        <div class="actions">
          <button class="btn primary wide" data-a="list">${ICON.cart}Einkaufsliste erstellen</button>
          <button class="btn mint" data-a="cook">${ICON.play}Kochmodus</button>
          <button class="btn soft" data-a="save">${ICON.heart}${store.isSaved(r.id) ? 'Gespeichert' : 'Speichern'}</button>
          <button class="btn soft" data-a="cooked">${ICON.check}${cooked ? 'Nochmal gekocht' : 'Als gekocht markieren'}</button>
          <button class="btn soft" data-a="open">${ICON.ext}Original</button>
        </div>
        <div class="tabs"><button data-t="ing" class="${tab === 'ing' ? 'on' : ''}">Zutaten (${ings.length})</button><button data-t="steps" class="${tab === 'steps' ? 'on' : ''}">Zubereitung (${r.steps.length})</button></div>
        ${tab === 'ing' ? `
          <div class="servings"><span>${ICON.people} Portionen</span><div class="stepper"><button data-a="minus">−</button><span>${servings}</span><button data-a="plus">+</button></div></div>
          <ul class="ing">${ings.map(p => `<li><span class="amt">${esc(formatAmount(p.amount, p.unit))}</span><span>${esc(p.name)}${p.note ? ` <small style="color:var(--muted)">${esc(p.note)}</small>` : ''}</span>${fridgeAll.some(f => matches([ingredientKey(p.name), p.raw.toLowerCase()], f)) ? '<span class="got">hast du</span>' : ''}${infoBtn(p.raw)}</li>`).join('')}</ul>
          ${!r.servings ? '<p class="note">Die Seite nennt keine Portionsanzahl – Mengen werden ab 2 Portionen umgerechnet.</p>' : ''}`
        : `<ol class="steps">${r.steps.map((s, i) => `<li style="animation-delay:${Math.min(i, 10) * 35}ms">${esc(s)}</li>`).join('')}</ol>`}
        <p class="note">Quelle: ${esc(r.host)} – alle Inhalte gehören der Originalseite.</p>
      </div>`;
    const img = $('.hero img', body); if (img) img.onerror = () => img.remove();
  };
  body.onclick = (e) => {
    const t = e.target.closest('[data-t]'); if (t) { tab = t.dataset.t; render(); return; }
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
    if (a === 'close') closeSheet();
    if (a === 'minus') { servings = Math.max(1, servings - 1); render(); }
    if (a === 'plus') { servings = Math.min(40, servings + 1); render(); }
    if (a === 'save') { const on = store.toggleSaved(r); toast(on ? 'Gespeichert ♥' : 'Entfernt'); render(); refreshCards(); }
    if (a === 'cooked') { store.markCooked(r); toast('Guten Appetit! Als gekocht gemerkt.'); render(); refreshCards(); }
    if (a === 'open') openExternal(r.url);
    if (a === 'list') { addToList(r, servings); }
    if (a === 'cook') cookMode(r);
  };
  render();
}
function refreshCards() { $$('#results .rcard').forEach(c => { const r = results.find(x => x.id === c.dataset.id); if (r) c.replaceWith(Object.assign(cardEl(r), { style: 'animation:none' })); }); }
function openExternal(url) { const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove(); }

// ---------------- Zutaten-Infos ----------------
const BASIC = /^(salz|pfeffer|wasser|zucker|öl|speiseöl|mehl|eier?|butter|milch|zwiebel|knoblauch|knoblauchzehe|salz und pfeffer|zitrone|sahne|olivenöl|sonnenblumenöl|rapsöl|kartoffel|tomate|karotte|möhre|paprika|gurke|eigelb|eiweiß)$/i;
function infoBtn(text) {
  const p = parseIngredient(text);
  if (BASIC.test(p.name.trim().replace(/n$|en$|e$|s$/, '')) || BASIC.test(p.name.trim())) return lookupIngredient(text) ? infoTag(text) : '';
  return infoTag(text);
}
const infoTag = (text) => `<button class="info" data-info="${esc(text)}" aria-label="Was ist das?">i</button>`;
document.addEventListener('click', (e) => {
  const b = e.target.closest('.info'); if (!b) return;
  e.stopPropagation(); e.preventDefault();
  showInfo(b.dataset.info);
}, true);
async function showInfo(text) {
  const p = parseIngredient(text);
  let box = $('#info');
  if (!box) { box = document.createElement('div'); box.id = 'info'; box.className = 'info-layer'; document.body.appendChild(box); }
  const close = () => { box.classList.add('closing'); setTimeout(() => box.remove(), 250); };
  box.onclick = (e) => { if (e.target === box || e.target.closest('[data-x]')) close(); };
  infoLayerOpen = close;
  const e = lookupIngredient(text);
  const render = (inner) => { box.innerHTML = `<div class="info-card"><button class="close" data-x>${ICON.x}</button>${inner}</div>`; };
  if (e) {
    render(`<div class="info-kicker">Zutat</div><h3>${esc(e.name)}</h3><p>${esc(e.what)}</p>
      ${e.alts?.length ? `<h4>Alternativen aus dem Supermarkt</h4><ul class="alts">${e.alts.map(a => `<li>${esc(a)}</li>`).join('')}</ul>` : ''}
      ${e.where ? `<h4>Wo finde ich das?</h4><p class="where">${esc(e.where)}</p>` : ''}`);
    return;
  }
  render(`<div class="info-kicker">Zutat</div><h3>${esc(p.name)}</h3><p class="status"><span class="spinner"></span>Suche Erklärung …</p>`);
  const w = await wikiSummary(p.name);
  if (!box.isConnected) return;
  if (w) render(`<div class="info-kicker">Zutat</div><h3>${esc(w.title)}</h3><p>${esc(w.text)}</p>
      <h4>Alternativen</h4><p class="where">Für diese Zutat sind noch keine Alternativen hinterlegt. Frag im Laden nach einem ähnlichen Produkt – oder lass sie weg, wenn sie nur eine kleine Menge ausmacht.</p>
      <p class="note">Quelle: <a href="#" data-ext="${esc(w.url || '')}">Wikipedia</a></p>`);
  else render(`<div class="info-kicker">Zutat</div><h3>${esc(p.name)}</h3><p>Zu dieser Zutat habe ich keine Erklärung gefunden. Steht dort ein Markenname, ist meist einfach das Produkt dahinter gemeint – jede andere Marke tut es auch.</p>`);
  const l = $('[data-ext]', box); if (l) l.onclick = (ev) => { ev.preventDefault(); openExternal(l.dataset.ext); };
}
let infoLayerOpen = null;

// ---------------- Kochmodus ----------------
async function cookMode(r) {
  let i = 0, lock = null;
  try { lock = await navigator.wakeLock?.request('screen'); } catch {}
  const body = openSheet('', { onClose: () => lock?.release?.() });
  body.style.background = 'var(--top)';
  const render = () => {
    const last = i === r.steps.length - 1;
    body.innerHTML = `<div class="cook">
      <div class="cook-top"><b>${esc(r.name)}</b><button data-a="close">${ICON.x}</button></div>
      <div class="cook-bar"><div style="width:${(i + 1) / r.steps.length * 100}%"></div></div>
      <div class="cook-step"><small>Schritt ${i + 1} von ${r.steps.length}</small>${esc(r.steps[i])}</div>
      <div class="cook-nav"><button class="btn" data-a="prev" ${i ? '' : 'disabled'}>Zurück</button><button class="btn go" data-a="${last ? 'done' : 'next'}">${last ? 'Fertig – als gekocht merken' : 'Weiter'}</button></div>
    </div>`;
  };
  body.onclick = e => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'close') closeSheet();
    if (a === 'next') { i++; render(); }
    if (a === 'prev') { i--; render(); }
    if (a === 'done') { store.markCooked(r); closeSheet(); toast('Guten Appetit! 🍽'); refreshCards(); }
  };
  render();
}

// ---------------- Einkaufsliste ----------------
const SKIP = /^(wasser|leitungswasser|eiswürfel)$/i;
function addToList(r, servings) {
  const ings = scaledIngredients(r, servings);
  const fridgeAll = [...form.fridge, ...form.must];
  let added = 0;
  for (const p of ings) {
    const key = ingredientKey(p.name); if (!key || SKIP.test(p.name.trim())) continue;
    const have = fridgeAll.some(f => matches([key, p.raw.toLowerCase()], f));
    const ex = store.list.find(x => x.key === key && x.unit === p.unit);
    if (ex) {
      if (ex.amount != null && p.amount != null) ex.amount += p.amount; else if (p.amount != null) ex.amount = p.amount;
      if (!ex.from.includes(r.name)) ex.from.push(r.name);
    } else {
      store.list.push({ key, name: p.name, unit: p.unit, amount: p.amount, cat: have ? 'Hast du schon' : categoryOf(p.name), checked: have, from: [r.name] });
      added++;
    }
  }
  store.save('list'); updateBadge();
  closeSheet();
  setTimeout(() => { show('list'); toast(`${added} Zutaten auf der Einkaufsliste`); }, 300);
}
function updateBadge() { const n = store.list.filter(x => !x.checked).length; const b = $('#listBadge'); b.textContent = n; b.classList.toggle('hidden', !n); }
const CAT_ORDER = ['Obst & Gemüse', 'Kühlregal', 'Vorrat', 'Gewürze & Saucen', 'Sonstiges', 'Hast du schon'];
function listText() {
  const lines = [];
  for (const cat of CAT_ORDER) {
    const items = store.list.filter(x => x.cat === cat && cat !== 'Hast du schon');
    if (!items.length) continue;
    lines.push(cat + ':');
    items.forEach(x => lines.push(`${x.checked ? '☑' : '☐'} ${[formatAmount(x.amount, x.unit), x.name].filter(Boolean).join(' ')}`));
    lines.push('');
  }
  return lines.join('\n').trim();
}
function renderList() {
  const el = $('#shopping');
  if (!store.list.length) { el.innerHTML = `<div class="empty">${ICON.cart}<h3>Deine Einkaufsliste ist leer</h3>Öffne ein Rezept und tippe auf „Einkaufsliste erstellen“.</div>`; return; }
  const done = store.list.filter(x => x.checked).length;
  const recipes = [...new Set(store.list.flatMap(x => x.from))];
  el.innerHTML = `
    <div class="list-head"><h2>Einkaufsliste</h2><span style="color:var(--muted);font-size:14px">${done}/${store.list.length} erledigt</span></div>
    <div class="progress"><div style="width:${done / store.list.length * 100}%"></div></div>
    <p class="note" style="margin-top:-6px">Für: ${recipes.map(esc).join(', ')}</p>
    ${CAT_ORDER.map(cat => {
      const items = store.list.map((x, i) => ({ ...x, i })).filter(x => x.cat === cat);
      if (!items.length) return '';
      return `<div class="cat">${cat}</div><div class="checks">${items.map(x => `
        <div class="check ${x.checked ? 'done' : ''}" data-i="${x.i}"><span class="box">${ICON.check}</span>
          <span class="t">${esc(x.name)}${x.from.length > 1 ? `<small>${x.from.length} Rezepte</small>` : ''}</span><span class="q">${esc(formatAmount(x.amount, x.unit))}</span>${infoBtn(x.name)}</div>`).join('')}</div>`;
    }).join('')}
    <div class="list-actions">
      <button class="btn primary wide" data-a="keep">${ICON.share}In Google Notizen (Keep) exportieren</button>
      <button class="btn soft" data-a="copy">Kopieren</button>
      <button class="btn soft" data-a="clearDone">Erledigte löschen</button>
      <button class="btn ghost wide" data-a="clear">Liste leeren</button>
    </div>`;
  el.onclick = async (e) => {
    if (e.target.closest('.info')) return;
    const row = e.target.closest('.check');
    if (row) { const it = store.list[+row.dataset.i]; it.checked = !it.checked; row.classList.toggle('done', it.checked); store.save('list'); updateBadge(); const d = store.list.filter(x => x.checked).length; $('.progress div', el).style.width = d / store.list.length * 100 + '%'; $('.list-head span', el).textContent = `${d}/${store.list.length} erledigt`; return; }
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'keep') exportKeep();
    if (a === 'copy') { await copyText(listText()); toast('Liste kopiert'); }
    if (a === 'clearDone') { store.list = store.list.filter(x => !x.checked); store.save('list'); updateBadge(); renderList(); }
    if (a === 'clear') { if (confirm('Einkaufsliste wirklich leeren?')) { store.list = []; store.save('list'); updateBadge(); renderList(); } }
  };
}
async function copyText(t) {
  try { if (Plugins().Clipboard) return await Plugins().Clipboard.write({ string: t }); } catch {}
  try { await navigator.clipboard.writeText(t); } catch {}
}
async function exportKeep() {
  const text = listText();
  const title = 'Einkaufsliste – Coocks';
  try {
    if (Plugins().Share) { await Plugins().Share.share({ title, text, dialogTitle: 'Mit Google Notizen (Keep) teilen' }); return; }
    if (navigator.share) { await navigator.share({ title, text }); return; }
  } catch (e) { if (/cancel/i.test(e?.message || '')) return; }
  await copyText(text); toast('Kopiert – in Google Notizen einfügen');
}

// ---------------- Gespeichert / Gekocht ----------------
function renderSaved() {
  const list = Object.values(store.saved).sort((a, b) => b.savedAt - a.savedAt);
  const el = $('#savedList');
  el.innerHTML = list.length ? '' : `<div class="empty" style="grid-column:1/-1">${ICON.heart}<h3>Noch nichts gespeichert</h3>Tippe auf das Herz bei einem Rezept.</div>`;
  list.forEach((r, i) => { const c = cardEl(r); c.style.animationDelay = Math.min(i, 8) * 40 + 'ms'; el.appendChild(c); });
}
function renderCooked() {
  const list = Object.values(store.cooked).sort((a, b) => b.dates.at(-1) - a.dates.at(-1));
  const el = $('#cookedList');
  el.innerHTML = list.length ? '' : `<div class="empty" style="grid-column:1/-1">${ICON.pot}<h3>Noch nichts gekocht</h3>Markiere ein Rezept als gekocht – es wird dir dann in den Suchergebnissen angezeigt.</div>`;
  list.forEach((e, i) => {
    const c = cardEl(e.recipe); c.style.animationDelay = Math.min(i, 8) * 40 + 'ms';
    const d = new Date(e.dates.at(-1)).toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: 'numeric' });
    $('.rbody', c).insertAdjacentHTML('beforeend', `<div class="have">Zuletzt am ${d}${e.dates.length > 1 ? ` · ${e.dates.length}× gekocht` : ''}</div>`);
    el.appendChild(c);
  });
}

// ---------------- Rezept-Link importieren ----------------
$('#importBtn').onclick = () => {
  const body = openSheet(`<h3 style="margin:0 0 6px">Rezept-Link einfügen</h3><p class="note" style="margin:0 0 12px">Link von Chefkoch, Pinterest, einem Blog … Coocks macht daraus das einheitliche Format.</p>
    <input type="url" id="impUrl" placeholder="https://…"><div style="display:flex;gap:8px;margin-top:12px"><button class="btn soft" data-a="close">Abbrechen</button><button class="btn primary" style="flex:1" data-a="go">Laden</button></div>`, { small: true });
  setTimeout(() => $('#impUrl', body)?.focus(), 350);
  body.onclick = async e => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'close') closeSheet();
    if (a === 'go') {
      const btn = e.target.closest('button'); btn.disabled = true; btn.innerHTML = '<span class="spinner"></span>';
      try {
        const r = await importFromUrl($('#impUrl', body).value);
        if (r.paywall) throw new Error('Dieses Rezept liegt hinter einer Paywall oder ist unvollständig.');
        closeSheet(); setTimeout(() => openDetail(r), 320);
      } catch (err) { toast(err.message); btn.disabled = false; btn.textContent = 'Laden'; }
    }
  };
};

// ---------------- Einstellungen & Updates ----------------
async function renderSettings() {
  const v = await currentVersion();
  const el = $('#settings');
  el.className = 'settings';
  el.innerHTML = `
    <h3>Darstellung</h3>
    <div class="card">
      <div class="seg theme-seg" id="themeSeg">${[['system', 'Wie Handy'], ['light', 'Hell'], ['dark', 'Dunkel']].map(([k, l]) => `<button data-theme="${k}" class="${store.settings.theme === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    </div>
    <h3>App-Updates</h3>
    <div class="card">
      <div class="row"><span>Installierte Version</span><b>${esc(v.versionName)} (${esc(v.versionCode)})</b></div>
      <label class="field"><span>Update-Adresse</span><input type="url" id="upUrl" placeholder="https://meine-seite.de/coocks/version.json" value="${esc(store.settings.updateUrl)}"></label>
      <p>Link zu deiner <b>version.json</b> – oder <b>github:benutzer/repo</b>, wenn du die APK als GitHub-Release hochlädst.</p>
      <label class="toggle"><input type="checkbox" id="upAuto" ${store.settings.autoUpdateCheck ? 'checked' : ''}><i></i>Beim Start automatisch prüfen</label>
      <button class="btn primary" id="upCheck">Jetzt nach Updates suchen</button>
    </div>
    <h3>Daten</h3>
    <div class="card">
      <div class="row"><span>Gespeicherte Rezepte</span><b>${Object.keys(store.saved).length}</b></div>
      <div class="row"><span>Gekochte Rezepte</span><b>${Object.keys(store.cooked).length}</b></div>
      <button class="btn soft" id="clearCooked">Gekocht-Verlauf zurücksetzen</button>
    </div>
    <h3>Über</h3>
    <div class="card"><p>Coocks durchsucht Chefkoch, Lecker, EAT SMARTER, Kitchen Stories, Springlane, GuteKüche, HelloFresh, REWE, EDEKA, Bianca Zapatka, Pinterest und viele mehr. Rezepte mit Paywall werden übersprungen. Keine Werbung, keine Konten – alles bleibt auf deinem Gerät.</p></div>`;
  $('#themeSeg').onclick = e => { const b = e.target.closest('button'); if (!b) return; store.settings.theme = b.dataset.theme; store.save('settings'); applyTheme(); $$('#themeSeg button').forEach(x => x.classList.toggle('on', x === b)); };
  $('#upUrl').onchange = e => { store.settings.updateUrl = e.target.value.trim(); store.save('settings'); };
  $('#upAuto').onchange = e => { store.settings.autoUpdateCheck = e.target.checked; store.save('settings'); };
  $('#upCheck').onclick = async (e) => {
    store.settings.updateUrl = $('#upUrl').value.trim(); store.save('settings');
    if (!store.settings.updateUrl) return toast('Bitte zuerst eine Update-Adresse eintragen');
    e.target.disabled = true; e.target.innerHTML = '<span class="spinner"></span> Prüfe …';
    try { const up = await checkForUpdate(store.settings.updateUrl); if (up) showUpdate(up); else toast('Du hast die neueste Version ✓'); }
    catch (err) { toast(err.message); }
    e.target.disabled = false; e.target.textContent = 'Jetzt nach Updates suchen';
  };
  $('#clearCooked').onclick = () => { if (confirm('Verlauf wirklich löschen?')) { store.cooked = {}; store.save('cooked'); renderSettings(); } };
}
function showUpdate(up) {
  const b = $('#updateBanner');
  b.classList.remove('hidden');
  b.innerHTML = `<div class="txt"><b>Neue Version ${esc(up.versionName)} verfügbar</b>${esc((up.notes || '').split('\n')[0]).slice(0, 120) || 'Tippe auf Installieren.'}<div class="upbar hidden"><div></div></div></div><button class="btn">Installieren</button>`;
  $('.btn', b).onclick = async (e) => {
    const btn = e.currentTarget; btn.disabled = true; btn.textContent = 'Lädt …';
    $('.upbar', b).classList.remove('hidden');
    try {
      await installUpdate(up.apkUrl, p => { $('.upbar div', b).style.width = p + '%'; });
      btn.textContent = 'Installieren'; btn.disabled = false;
    } catch (err) {
      btn.disabled = false; btn.textContent = 'Installieren';
      toast(err.message === 'PERMISSION' ? 'Bitte „Installation aus dieser Quelle zulassen“ aktivieren und erneut tippen' : err.message);
    }
  };
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ---------------- Darkmode ----------------
const darkQuery = window.matchMedia?.('(prefers-color-scheme: dark)');
function applyTheme() {
  const t = store.settings.theme || 'system';
  if (t === 'system') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
  const dark = t === 'dark' || (t === 'system' && darkQuery?.matches);
  document.querySelector('meta[name=theme-color]').content = dark ? '#2B4239' : '#97BAA9';
}
darkQuery?.addEventListener?.('change', applyTheme);

// ---------------- Start ----------------
function initBack() {
  const App = Plugins().App;
  App?.addListener?.('backButton', () => {
    if ($('#info')) { infoLayerOpen?.(); return; }
    if (closeSheet()) return;
    if (currentView !== 'search') return show('search');
    App.exitApp();
  });
}
applyTheme(); restoreForm(); initChips(); renderChips(); initRange(); $('#onlyNew').onchange = persistForm;
updateBadge(); initBack();
if (store.settings.autoUpdateCheck && store.settings.updateUrl) checkForUpdate(store.settings.updateUrl).then(up => up && showUpdate(up)).catch(() => {});
