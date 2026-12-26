/* Double stops measured note by note (Trix, 2026-12-26: "Double stop should have 2 perfect or 2 goods ..."): ASSESS.chordCents on two
   synthetic sawtooth-like tones, every interval from 1 to 16 semitones above five low notes, each note in tune, 38 cents sharp or flat,
   or the pair 17 sharp and 6 flat; the word each note would get (Perfect within 10, Good within 25, else Sharp or Flat) against the
   true error. Then each note left out: it should get no word (an octave's upper note excepted).
   node tools/test/chord-cents.js [old-assess.js]   (a second file: the same counts for it, for comparison) */
const path = require('path');
function load(f) { let m; new Function('module', require('fs').readFileSync(f, 'utf8').replace('summarise: summarise,', 'summarise: summarise, chordCents: chordCents,'))(m = { exports: {} }); return m.exports.ASSESS; }
const A = load(path.resolve(__dirname, '../../src/assess.js')), B = process.argv[2] ? load(path.resolve(process.argv[2])) : null;
const sr = 48000, dur = 0.6, hz = m => 440 * Math.pow(2, (m - 69) / 12);
function frames(AS, tones) {   /* tones: [hz]; harmonics 1-12 at 1/h, random phases */
  const n = Math.round(sr * dur), x = new Float32Array(n);
  tones.forEach((f, ti) => { for (let h = 1; h <= 12 && h * f < 6000; h++) { const ph = (ti * 7 + h * 3) % 6.28; for (let i = 0; i < n; i++) x[i] += 0.12 / h * Math.sin(2 * Math.PI * h * f * i / sr + ph); } });
  const fr = AS.framer(sr, () => 0, { peaks: true }); fr.push(x); return fr;
}
const word = c => Math.abs(c) <= 10 ? 'Perfect' : Math.abs(c) <= 25 ? 'Good' : c > 0 ? 'Sharp' : 'Flat';
function med(a) { const s = a.slice().sort((u, v) => u - v); return s[s.length >> 1]; }
function run(AS) {
  let all = 0, wrong = 0, semis = 0, none = 0, gone = 0, goneAll = 0, octUp = 0; const bad = {};
  const errs = [[0, 0], [38, 0], [-38, 0], [0, 38], [0, -38], [17, -6], [-6, 17]];
  for (const lo of [55, 57, 60, 62, 64]) for (let iv = 1; iv <= 16; iv++) {
    const ms = [lo, lo + iv];
    for (const e of errs) {
      const fr = frames(AS, ms.map((m, i) => hz(m) * Math.pow(2, e[i] / 1200))), hzs = ms.map(hz);
      for (let i = 0; i < 2; i++) {
        const cs = AS.chordCents(fr, 0.15, 0.55, hzs, i), got = cs.length >= 3 ? word(med(cs)) : 'none', want = word(e[i]); all++;
        if (got !== want) { wrong++; if (iv === 1) semis++; if (got === 'none') none++; bad[iv] = (bad[iv] || 0) + 1; }
      }
    }
    for (let i = 0; i < 2; i++) {   /* the other note alone: note i not played */
      const fr = frames(AS, [hz(ms[1 - i])]), cs = AS.chordCents(fr, 0.15, 0.55, ms.map(hz), i); goneAll++;
      if (cs.length >= 3) { gone++; if (i === 1 && iv === 12) octUp++; }
    }
  }
  return { all, wrong, semis, none, bad, goneAll, gone, octUp };
}
const r = run(A); console.log('new: wrong words ' + r.wrong + ' of ' + r.all + ' (semitones ' + r.semis + ', no word ' + r.none + ') by interval ' + JSON.stringify(r.bad) + '; a note left out heard ' + r.gone + ' of ' + r.goneAll + ' (octave upper ' + r.octUp + ')');
if (B) { const o = run(B); console.log('old: wrong words ' + o.wrong + ' of ' + o.all + ' (semitones ' + o.semis + ', no word ' + o.none + ') by interval ' + JSON.stringify(o.bad) + '; a note left out heard ' + o.gone + ' of ' + o.goneAll + ' (octave upper ' + o.octUp + ')'); }
const ok = r.wrong - r.semis <= 0 && r.gone - r.octUp <= 0;
console.log(ok ? 'all passed' : 'FAIL: wrong words outside semitones, or a note left out heard'); process.exit(ok ? 0 : 1);
