// Liest Paketname, versionCode und versionName direkt aus einer APK (ohne Abhängigkeiten)
const zlib = require('zlib');

function readZipEntry(buf, wanted) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('Keine gültige APK (ZIP) – Datei beschädigt?');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20);
    const nl = buf.readUInt16LE(p + 28), el = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nl);
    if (name === wanted) {
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      const data = buf.subarray(start, start + csize);
      return method === 0 ? data : zlib.inflateRawSync(data);
    }
    p += 46 + nl + el + cl;
  }
  throw new Error(`${wanted} nicht in der APK gefunden`);
}

function parseManifest(x) {
  let strings = [], resIds = [];
  const out = {};
  let p = 8;
  while (p + 8 <= x.length) {
    const type = x.readUInt16LE(p), hsize = x.readUInt16LE(p + 2), size = x.readUInt32LE(p + 4);
    if (size < 8) break;
    if (type === 0x0001) strings = readPool(x, p);
    else if (type === 0x0180) for (let i = p + 8; i < p + size; i += 4) resIds.push(x.readUInt32LE(i));
    else if (type === 0x0102) {
      const ext = p + hsize;
      const tag = strings[x.readUInt32LE(ext + 4)];
      const aStart = x.readUInt16LE(ext + 8), aSize = x.readUInt16LE(ext + 10), aCount = x.readUInt16LE(ext + 12);
      for (let i = 0; i < aCount; i++) {
        const a = ext + aStart + i * aSize;
        const ni = x.readUInt32LE(a + 4), raw = x.readInt32LE(a + 8), dtype = x.readUInt8(a + 15), data = x.readUInt32LE(a + 16);
        const name = ({ 0x0101021b: 'versionCode', 0x0101021c: 'versionName' })[resIds[ni]] || strings[ni];
        const val = dtype === 0x03 ? strings[data] : raw >= 0 ? strings[raw] : data;
        if (tag === 'manifest' && ['package', 'versionCode', 'versionName'].includes(name)) out[name] = val;
      }
      if (tag === 'manifest') break;
    }
    p += size;
  }
  if (out.versionCode != null) out.versionCode = Number(out.versionCode);
  return out;
}

function readPool(x, p) {
  const count = x.readUInt32LE(p + 8), flags = x.readUInt32LE(p + 16), sStart = x.readUInt32LE(p + 20);
  const utf8 = (flags & 0x100) !== 0, hsize = x.readUInt16LE(p + 2), res = [];
  for (let i = 0; i < count; i++) {
    let q = p + sStart + x.readUInt32LE(p + hsize + i * 4);
    if (utf8) {
      q += (x[q] & 0x80) ? 2 : 1;               // UTF-16-Länge überspringen
      let len = x[q]; if (len & 0x80) { len = ((len & 0x7f) << 8) | x[q + 1]; q += 2; } else q += 1;
      res.push(x.toString('utf8', q, q + len));
    } else {
      let len = x.readUInt16LE(q); if (len & 0x8000) { len = ((len & 0x7fff) << 16) | x.readUInt16LE(q + 2); q += 4; } else q += 2;
      res.push(x.toString('utf16le', q, q + len * 2));
    }
  }
  return res;
}

exports.readApkInfo = (buf) => parseManifest(readZipEntry(buf, 'AndroidManifest.xml'));
