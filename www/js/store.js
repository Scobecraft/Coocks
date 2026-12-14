const get = (k, d) => { try { return JSON.parse(localStorage.getItem('coocks.' + k)) ?? d; } catch { return d; } };
const set = (k, v) => localStorage.setItem('coocks.' + k, JSON.stringify(v));

export const store = {
  saved: get('saved', {}),
  cooked: get('cooked', {}),
  list: get('list', []),
  settings: Object.assign({ updateUrl: 'https://raw.githubusercontent.com/Scobecraft/coocks/main/updates/version.json', autoUpdateCheck: true, theme: 'system' }, get('settings', {})),
  form: get('form', null),
  save(k) { set(k, this[k]); },
  isSaved(id) { return !!this.saved[id]; },
  toggleSaved(r) { if (this.saved[r.id]) delete this.saved[r.id]; else this.saved[r.id] = { ...r, savedAt: Date.now() }; this.save('saved'); return !!this.saved[r.id]; },
  cookedCount(id) { return this.cooked[id]?.dates.length || 0; },
  markCooked(r) {
    const e = this.cooked[r.id] || { recipe: r, dates: [] };
    e.recipe = r; e.dates.push(Date.now());
    this.cooked[r.id] = e; this.save('cooked');
  },
  unmarkCooked(id) { const e = this.cooked[id]; if (!e) return; e.dates.pop(); if (!e.dates.length) delete this.cooked[id]; this.save('cooked'); },
  cookedIds() { return new Set(Object.keys(this.cooked)); },
};
