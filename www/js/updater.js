// Update-Prüfung: version.json auf einer eigenen Webseite ODER GitHub-Releases ("github:benutzer/repo")
const Cap = () => window.Capacitor;
export const Updater = () => Cap()?.isNativePlatform?.() ? Cap().registerPlugin('AppUpdater') : null;

export async function currentVersion() {
  const u = Updater();
  if (!u) return { versionName: '1.0.0', versionCode: 1 };
  return await u.getInfo();
}

function cmpSemver(a, b) {
  const pa = String(a).replace(/^v/, '').split(/[.-]/).map(n => parseInt(n, 10) || 0);
  const pb = String(b).replace(/^v/, '').split(/[.-]/).map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return d; }
  return 0;
}

export async function checkForUpdate(source) {
  if (!source) return null;
  const cur = await currentVersion();
  let info;
  const gh = source.trim().match(/^(?:github:|https:\/\/github\.com\/)([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i);
  if (gh) {
    const res = await fetch(`https://api.github.com/repos/${gh[1]}/${gh[2]}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } });
    if (!res.ok) throw new Error('GitHub antwortet mit ' + res.status);
    const rel = await res.json();
    const asset = (rel.assets || []).find(a => /\.apk$/i.test(a.name));
    if (!asset) return null;
    info = { versionName: rel.tag_name.replace(/^v/, ''), apkUrl: asset.browser_download_url, notes: rel.body || '' };
  } else {
    const url = source + (source.includes('?') ? '&' : '?') + 't=' + Date.now();
    const res = await fetch(url, { headers: { 'Cache-Control': 'no-cache' } });
    if (!res.ok) throw new Error('Update-Server antwortet mit ' + res.status);
    info = await res.json();
    if (info.apkUrl && !/^https?:/.test(info.apkUrl)) info.apkUrl = new URL(info.apkUrl, source).toString();
  }
  const newer = info.versionCode != null && cur.versionCode != null
    ? Number(info.versionCode) > Number(cur.versionCode)
    : cmpSemver(info.versionName, cur.versionName) > 0;
  return newer ? { ...info, current: cur.versionName } : null;
}

export async function installUpdate(apkUrl, onProgress) {
  const u = Updater();
  if (!u) { window.open(apkUrl); return; }
  const { allowed } = await u.canInstall();
  if (!allowed) {
    await u.openInstallSettings();
    throw new Error('PERMISSION');
  }
  const h = await u.addListener('progress', e => onProgress?.(e.percent));
  try { await u.downloadAndInstall({ url: apkUrl }); } finally { h.remove(); }
}
