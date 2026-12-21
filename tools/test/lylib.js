// Helpers for the LilyPond import tests (Node only, no browser): read .ly files from a folder or a zip, the notes and
// bars of the MusicXML src/ly.js writes, and the notes, time and key signatures of a MIDI file.
// Times are in crotchets, kept exact as "n/d" strings.
const fs = require('fs'), path = require('path'), zlib = require('zlib');
function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a || 1; }
function frac(n, d) { const g = gcd(n, d); return (n / g) + '/' + (d / g); }
const val = s => { const [n, d] = s.split('/'); return +n / +d; };

/* a zip's files: { name: Buffer }. Stored or deflated entries */
function unzip(buf) {
  let e = -1; for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('not a zip');
  const n = buf.readUInt16LE(e + 10), out = {}; let p = buf.readUInt32LE(e + 16);
  for (let k = 0; k < n; k++) {
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nl); p += 46 + nl + xl + cl;
    if (name.endsWith('/')) continue;
    const at = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28), data = buf.subarray(at, at + size);
    out[name] = method === 0 ? Buffer.from(data) : zlib.inflateRawSync(data);
  }
  return out;
}
/* LilyPond sources: a .ly file, a zip of them, or a folder */
function lyFiles(p) {
  const f = {};
  if (fs.statSync(p).isDirectory()) { (function r(q) { for (const n of fs.readdirSync(q)) { const x = path.join(q, n); if (fs.statSync(x).isDirectory()) r(x); else if (/\.(ly|ily|lyi)$/i.test(n)) f[path.relative(p, x)] = fs.readFileSync(x, 'utf8'); } })(p); return f; }
  if (/\.zip$/i.test(p)) { const z = unzip(fs.readFileSync(p)); for (const n in z) if (/\.(ly|ily|lyi)$/i.test(n)) f[n] = z[n].toString('utf8'); return f; }
  f[path.basename(p)] = fs.readFileSync(p, 'utf8'); return f;
}
const folder = lyFiles;   // older name
/* MIDI files: a .mid, or the .mid files in a zip, in name order */
function midiFiles(p) {
  if (!/\.zip$/i.test(p)) return { [path.basename(p)]: fs.readFileSync(p) };
  const z = unzip(fs.readFileSync(p)), out = {};
  Object.keys(z).filter(n => /\.midi?$/i.test(n)).forEach(n => { out[path.basename(n)] = z[n]; });
  return out;
}

/* the parts of our MusicXML: notes (Map "onset|midi" -> count, tied continuations and grace notes left out),
   graces (how many), bars [{ start, len, time: "3/4", fifths }] */
function xmlNotes(xml) {
  const SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }, parts = [];
  const names = {}; for (const m of xml.matchAll(/<score-part id="(P\d+)"><part-name>([^<]*)<\/part-name>/g)) names[m[1]] = m[2];
  for (const pm of xml.matchAll(/<part id="(P\d+)">([\s\S]*?)<\/part>/g)) {
    const notes = new Map(), bars = []; let t0 = 0, D = 1, graces = 0, time = '4/4', fifths = 0;
    for (const m of pm[2].matchAll(/<measure[^>]*>([\s\S]*?)<\/measure>/g)) {
      const dd = /<divisions>(\d+)<\/divisions>/.exec(m[1]); if (dd) D = +dd[1];
      const ts = /<time><beats>(\d+)<\/beats><beat-type>(\d+)<\/beat-type><\/time>/.exec(m[1]); if (ts) time = ts[1] + '/' + ts[2];
      const ks = /<key><fifths>(-?\d+)<\/fifths>/.exec(m[1]); if (ks) fifths = +ks[1];
      let pos = 0, last = 0, len = 0;
      for (const el of m[1].matchAll(/<(note|backup|forward)>([\s\S]*?)<\/\1>/g)) {
        const du = /<duration>(\d+)<\/duration>/.exec(el[2]), d = du ? +du[1] : 0;
        if (el[1] === 'backup') { pos -= d; continue; }
        if (el[1] === 'forward') { pos += d; len = Math.max(len, pos); continue; }
        if (/<grace/.test(el[2])) { if (!/<chord\/>/.test(el[2])) graces++; continue; }
        const chord = /<chord\/>/.test(el[2]), on = chord ? last : pos;
        if (!chord) { last = pos; pos += d; len = Math.max(len, pos); }
        const p = /<step>(\w)<\/step>(?:<alter>(-?\d+)<\/alter>)?<octave>(\d+)<\/octave>/.exec(el[2]);
        if (!p || /<tie type="stop"\/>/.test(el[2])) continue;
        const key = frac(t0 + on, D) + '|' + (12 * (+p[3] + 1) + SEMI[p[1]] + +(p[2] || 0));
        notes.set(key, (notes.get(key) || 0) + 1);
      }
      bars.push({ start: frac(t0, D), len: frac(len, D), time, fifths });
      t0 += len;
    }
    parts.push({ id: pm[1], name: names[pm[1]], notes, bars, graces });
  }
  return parts;
}
/* a MIDI file: tracks [Map "onset|midi" -> count] (tracks with notes only), times [{ at, time }], keys [{ at, fifths }] */
function midiData(bufOrFile) {
  const b = Buffer.isBuffer(bufOrFile) ? bufOrFile : fs.readFileSync(bufOrFile), div = b.readUInt16BE(12), tracks = [], times = [], keys = [];
  let i = 14; const raw = [];
  while (i + 8 <= b.length) { const ln = b.readUInt32BE(i + 4); raw.push(b.subarray(i + 8, i + 8 + ln)); i += 8 + ln; }
  function vl(d, j) { let v = 0; for (;;) { const c = d[j++]; v = (v << 7) | (c & 127); if (c < 128) return [v, j]; } }
  for (const d of raw) {
    let j = 0, t = 0, st = 0; const notes = new Map();
    while (j < d.length) {
      let dt; [dt, j] = vl(d, j); t += dt; const c = d[j];
      if (c === 0xff) {
        const type = d[j + 1]; const [ln, k] = vl(d, j + 2);
        if (type === 0x58) { const at = frac(t, div), tm = d[k] + '/' + (1 << d[k + 1]); if (!times.some(x => x.at === at)) times.push({ at, time: tm }); }
        if (type === 0x59) { const at = frac(t, div), f = d[k] > 127 ? d[k] - 256 : d[k]; if (!keys.some(x => x.at === at)) keys.push({ at, fifths: f }); }
        j = k + ln; continue;
      }
      if (c === 0xf0 || c === 0xf7) { const [ln, k] = vl(d, j + 1); j = k + ln; continue; }
      if (c & 0x80) { st = c; j++; }
      const hi = st & 0xf0;
      if (hi === 0xc0 || hi === 0xd0) { j++; continue; }
      const a = d[j], v = d[j + 1]; j += 2;
      if (hi === 0x90 && v > 0) { const key = frac(t, div) + '|' + a; notes.set(key, (notes.get(key) || 0) + 1); }
    }
    if (notes.size) tracks.push(notes);
  }
  times.sort((x, y) => val(x.at) - val(y.at)); keys.sort((x, y) => val(x.at) - val(y.at));
  return { tracks, times, keys };
}
function midiNotes(file) { return midiData(file).tracks; }   // older name
/* count differences; set: compare which (onset, pitch) pairs are there, not how often (MIDI sounds a unison once) */
function diff(a, b, set) {
  let oa = 0, ob = 0; const ex = [];
  for (const [k, v] of a) { const w = b.get(k) || 0; const n = set ? (w ? 0 : 1) : Math.max(0, v - w); if (n) { oa += n; if (ex.length < 4) ex.push('ours ' + k); } }
  for (const [k, v] of b) { const w = a.get(k) || 0; const n = set ? (w ? 0 : 1) : Math.max(0, v - w); if (n) { ob += n; if (ex.length < 8) ex.push('midi ' + k); } }
  return { onlyXml: oa, onlyMidi: ob, ex };
}
const total = m => [...m.values()].reduce((s, v) => s + v, 0);
/* which bar (1-based index into bars) a time "n/d" falls in */
function barOf(bars, at) { const x = val(at); let k = 0; for (let i = 0; i < bars.length; i++) if (val(bars[i].start) <= x + 1e-9) k = i; return k + 1; }
module.exports = { unzip, lyFiles, folder, midiFiles, xmlNotes, midiData, midiNotes, diff, total, barOf, val };
