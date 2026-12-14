// Coocks Update-Server: Download-Seite, version.json für die App und Upload-Bereich für neue APKs
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { readApkInfo } = require('./apk.js');

const PORT = +process.env.PORT || 8080;
const DATA = process.env.DATA_DIR || path.join(__dirname, 'data');
const PASSWORD = process.env.ADMIN_PASSWORD || '';
const PACKAGE = process.env.APP_PACKAGE || 'de.coocks.app';
const MAX_MB = +process.env.MAX_UPLOAD_MB || 300;
const APKS = path.join(DATA, 'apks');
const DB = path.join(DATA, 'releases.json');
fs.mkdirSync(APKS, { recursive: true });
if (!PASSWORD) console.warn('WARNUNG: ADMIN_PASSWORD ist nicht gesetzt – Uploads sind deaktiviert.');

const load = () => { try { return JSON.parse(fs.readFileSync(DB, 'utf8')); } catch { return []; } };
const saveDb = (r) => { fs.writeFileSync(DB + '.tmp', JSON.stringify(r, null, 2)); fs.renameSync(DB + '.tmp', DB); };
const latest = () => load().sort((a, b) => b.versionCode - a.versionCode)[0] || null;

function send(res, code, body, type = 'application/json; charset=utf-8', extra = {}) {
  const data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(code, { 'Content-Type': type, 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', ...extra });
  res.end(data);
}
function sendFile(res, file, type, extra) {
  fs.stat(file, (err, st) => {
    if (err) return send(res, 404, { error: 'Nicht gefunden' });
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': st.size, 'Access-Control-Allow-Origin': '*', ...extra });
    fs.createReadStream(file).pipe(res);
  });
}
function authed(req) {
  if (!PASSWORD) return false;
  const given = Buffer.from((req.headers.authorization || '').replace(/^Bearer\s+/i, ''));
  const want = Buffer.from(PASSWORD);
  return given.length === want.length && crypto.timingSafeEqual(given, want);
}
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', c => { size += c.length; if (size > limit) { reject(new Error(`Datei größer als ${MAX_MB} MB`)); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
const publicInfo = (r) => ({ versionCode: r.versionCode, versionName: r.versionName, notes: r.notes, date: r.date, size: r.size, file: r.file, apkUrl: '/apk/' + r.file });
const STATIC = { '/': 'index.html', '/admin': 'admin.html', '/style.css': 'style.css', '/icon.png': 'icon.png' };
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.png': 'image/png' };

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname.replace(/\/+$/, '') || '/';
  try {
    if (req.method === 'OPTIONS') return send(res, 204, '', 'text/plain', { 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,DELETE' });

    if (req.method === 'GET' && STATIC[p]) { const f = STATIC[p]; return sendFile(res, path.join(__dirname, 'public', f), TYPES[path.extname(f)]); }

    // Wird von der App abgefragt
    if (req.method === 'GET' && p === '/version.json') {
      const l = latest();
      if (!l) return send(res, 404, { error: 'Noch keine Version hochgeladen' });
      return send(res, 200, { versionCode: l.versionCode, versionName: l.versionName, apkUrl: '/apk/' + l.file, notes: l.notes });
    }
    if (req.method === 'GET' && p === '/coocks.apk') {
      const l = latest(); if (!l) return send(res, 404, { error: 'Noch keine Version hochgeladen' });
      return sendFile(res, path.join(APKS, l.file), 'application/vnd.android.package-archive', { 'Content-Disposition': `attachment; filename="coocks-${l.versionName}.apk"` });
    }
    if (req.method === 'GET' && p.startsWith('/apk/')) {
      const file = path.basename(decodeURIComponent(p.slice(5)));
      if (!/^[\w.-]+\.apk$/.test(file)) return send(res, 400, { error: 'Ungültiger Dateiname' });
      return sendFile(res, path.join(APKS, file), 'application/vnd.android.package-archive', { 'Content-Disposition': `attachment; filename="${file}"`, 'Cache-Control': 'public, max-age=31536000, immutable' });
    }
    if (req.method === 'GET' && p === '/api/releases') return send(res, 200, load().sort((a, b) => b.versionCode - a.versionCode).map(publicInfo));

    // ---- Admin ----
    if (p.startsWith('/api/admin')) {
      if (!PASSWORD) return send(res, 503, { error: 'ADMIN_PASSWORD ist auf dem Server nicht gesetzt' });
      if (!authed(req)) { await new Promise(r => setTimeout(r, 1000)); return send(res, 401, { error: 'Falsches Passwort' }); }

      if (req.method === 'GET' && p === '/api/admin/check') return send(res, 200, { ok: true });

      if (req.method === 'POST' && p === '/api/admin/upload') {
        const buf = await readBody(req, MAX_MB * 1024 * 1024);
        let info;
        try { info = readApkInfo(buf); } catch (e) { return send(res, 400, { error: 'Das ist keine lesbare APK: ' + e.message }); }
        if (info.package !== PACKAGE) return send(res, 400, { error: `Falsche App: ${info.package} (erwartet ${PACKAGE})` });
        if (!Number.isInteger(info.versionCode)) return send(res, 400, { error: 'versionCode konnte nicht gelesen werden' });
        const releases = load();
        const top = releases.reduce((m, r) => Math.max(m, r.versionCode), 0);
        const force = req.headers['x-force'] === '1';
        if (info.versionCode <= top && !force) return send(res, 409, { error: `versionCode ${info.versionCode} ist nicht höher als die aktuelle Version (${top}). Die App würde das Update nicht anbieten. Mit „Trotzdem hochladen“ ersetzen.`, info });
        const notes = decodeURIComponent(req.headers['x-notes'] || '').slice(0, 4000);
        const file = `coocks-${String(info.versionName || info.versionCode).replace(/[^\w.-]/g, '_')}-${info.versionCode}.apk`;
        fs.writeFileSync(path.join(APKS, file + '.tmp'), buf); fs.renameSync(path.join(APKS, file + '.tmp'), path.join(APKS, file));
        const rest = releases.filter(r => r.versionCode !== info.versionCode);
        rest.push({ versionCode: info.versionCode, versionName: info.versionName, notes, file, size: buf.length, date: new Date().toISOString(), sha256: crypto.createHash('sha256').update(buf).digest('hex') });
        saveDb(rest);
        console.log(`Neue Version hochgeladen: ${info.versionName} (${info.versionCode})`);
        return send(res, 200, { ok: true, versionCode: info.versionCode, versionName: info.versionName });
      }

      const del = p.match(/^\/api\/admin\/releases\/(\d+)$/);
      if (req.method === 'DELETE' && del) {
        const code = +del[1], releases = load(), r = releases.find(x => x.versionCode === code);
        if (!r) return send(res, 404, { error: 'Version nicht gefunden' });
        saveDb(releases.filter(x => x.versionCode !== code));
        fs.rmSync(path.join(APKS, r.file), { force: true });
        return send(res, 200, { ok: true });
      }
    }
    send(res, 404, { error: 'Nicht gefunden' });
  } catch (e) {
    console.error(e);
    send(res, 500, { error: e.message });
  }
}).listen(PORT, () => console.log(`Coocks Update-Server läuft auf Port ${PORT}`));
