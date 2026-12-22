// LilyPond import (Trix 2026-12-22): NODE_PATH=~/tools/playwright/node_modules node tools/test/lilypond.js dist/standalone.html
// 1. src/ly.js on real Mutopia violin pieces (third_party/lilypond-tests), each compared with the MIDI the edition's own
//    LilyPond wrote: notes (onset + pitch), bar by bar; time and key signatures; bar count. Pieces whose MIDI differs
//    for known reasons (grace notes LilyPond plays, a sounding chord LilyPond merges) have a fixed allowance, so any
//    change shows. 2. The app: a .ly and a Mutopia zip through Import (part picker, what was left out), then
//    import -> Transpose -> save -> reload -> the saved copy. Node only for part 1: pass --node.
const fs = require('fs'), path = require('path');
const LY = require('../../src/ly.js'), L = require('./lylib.js');
const T = path.join(__dirname, '../../third_party/lilypond-tests/');
let bad = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };

/* [source, main file, [[score, MIDI file (in midi/ or its zip), allowed only-ours, allowed only-MIDI, why]]] */
const MZ = n => 'midi/' + n;
const P = [
  ['anna-magdalena-114-115-116.ly', 'anna-magdalena-114-115-116.ly', [[0, MZ('anna-magdalena-114-115-116-mids.zip:anna-magdalena-114-115-116_alto.mid'), 0, 1, 'grace note'], [1, MZ('anna-magdalena-114-115-116-mids.zip:anna-magdalena-114-115-116_alto-1.mid')], [2, MZ('anna-magdalena-114-115-116-mids.zip:anna-magdalena-114-115-116_alto-2.mid')]]],
  ['CanonInD.ly', 'CanonInD.ly', [[0, MZ('CanonInD.mid')]]],
  ['soldiers-joy.ly', 'soldiers-joy.ly', [[0, MZ('soldiers-joy.mid')]]],
  ['Gavotte.ly', 'Gavotte.ly', [[0, MZ('Gavotte.mid'), 0, 2, 'grace notes']]],
  ['division-violin-13.ly', 'division-violin-13.ly', [[0, MZ('division-violin-13.mid')]]],
  ['PachelbelGigue-lys.zip', 'PachelbelGigue-lys/score.ly', [[0, MZ('PachelbelGigue.mid')]]],
  ['spring-lys.zip', 'spring-lys/spring-score.ly', [[0, MZ('spring-mids.zip:spring-score.mid')], [1, MZ('spring-mids.zip:spring-score-1.mid')], [2, MZ('spring-mids.zip:spring-score-2.mid')]]],
  ['sonate2-lys.zip', 'sonate2-lys/sonate2.ly', [[0, MZ('sonate2-mids.zip:sonate2.mid'), 2, 1, 'unison in a chord / a grace'], [1, MZ('sonate2-mids.zip:sonate2-1.mid'), 0, 1, 'grace note'], [2, MZ('sonate2-mids.zip:sonate2-2.mid'), 6, 0, 'unisons LilyPond sounds once']]],
  ['Blake_op2_no_1-lys.zip', 'Blake_op2_no_1-lys/bb_2_1_score.ly', [[0, MZ('Blake_op2_no_1-mids.zip:bb_2_1_score-Duetto-I.mid'), 0, 10, 'grace notes'], [1, MZ('Blake_op2_no_1-mids.zip:bb_2_1_score-Rondo.mid'), 0, 2, 'grace notes'], [2, MZ('Blake_op2_no_1-mids.zip:bb_2_1_score-Minore.mid'), 0, 11, 'grace notes']]],
  ['romanze-lys.zip', 'romanze-lys/score.ly', [[0, MZ('romanze-mids.zip:score.mid'), 0, 19, 'grace notes']]],
  ['bach-bwv1041-part-violin-solo-lys.zip', 'bach-bwv1041-part-violin-solo-lys/bach-bwv1041-midi.ly', [[0, MZ('bach-bwv1041-part-violin-solo-mids.zip:bwv1041-1-allegro.mid'), 0, 5, 'grace notes'], [1, MZ('bach-bwv1041-part-violin-solo-mids.zip:bwv1041-2-andante.mid')], [2, MZ('bach-bwv1041-part-violin-solo-mids.zip:bwv1041-3-allegro-assai.mid'), 0, 8, 'grace notes']]],
];
function midiOf(spec) {
  const [file, inner] = spec.split(':'); const all = L.midiFiles(T + file);
  return L.midiData(inner ? all[inner] : Object.values(all)[0]);
}
console.log('-- Mutopia pieces vs their MIDI');
let pieces = 0, exact = 0;
for (const [src, main, scores] of P) {
  const files = L.lyFiles(T + src), sc = LY.scan(files, main, 'midi');
  ok(sc.scores.length === scores.length, src + ': ' + sc.scores.length + ' score(s) that write MIDI');
  for (const [si, mid, allowX = 0, allowM = 0, why] of scores) {
    const s = sc.scores[si]; if (!s) continue;
    const ti = Math.max(0, s.staves.findIndex(t => t.violin));
    const c = LY.convert(files, main, si, ti, 'midi'), x = L.xmlNotes(c.xml)[0], md = midiOf(mid);
    /* the MIDI track of this staff: the one it matches best (MIDI tracks follow the staves, but empty ones are dropped) */
    let best = null; md.tracks.forEach((m, k) => { const d = L.diff(x.notes, m); if (!best || d.onlyXml + d.onlyMidi < best.d.onlyXml + best.d.onlyMidi) best = { d, m }; });
    const d = best.d, lab = src.replace(/(-lys)?\.(ly|zip)$/, '') + ' #' + (si + 1) + ' ' + s.staves[ti].name;
    /* bar by bar: the bars whose notes differ */
    const per = new Map(); const add = (k, w) => { const b = L.barOf(x.bars, k.split('|')[0]); per.set(b, (per.get(b) || 0) + w); };
    for (const [k, v] of x.notes) { const w = best.m.get(k) || 0; if (v > w) add(k, v - w); }
    for (const [k, v] of best.m) { const w = x.notes.get(k) || 0; if (v > w) add(k, v - w); }
    pieces++; if (!d.onlyXml && !d.onlyMidi) exact++;
    ok(d.onlyXml <= allowX && d.onlyMidi <= allowM, lab + ': ' + L.total(x.notes) + ' notes, MIDI ' + L.total(best.m) + '; only ours ' + d.onlyXml + ', only MIDI ' + d.onlyMidi
      + (per.size ? ' in ' + per.size + ' of ' + x.bars.length + ' bars (' + [...per.keys()].slice(0, 6).join(', ') + ')' : ', every bar equal') + (why && (d.onlyXml || d.onlyMidi) ? ' [' + why + ']' : ''));
    /* time and key signatures where the MIDI changes them; bar count: the last MIDI note falls in the last bar */
    const tBad = md.times.filter(t => { const b = L.barOf(x.bars, t.at), bar = x.bars[b - 1]; return L.val(t.at) < L.val(x.bars[x.bars.length - 1].start) + 1e-9 && bar.time !== t.time && L.val(t.at) >= 0; });
    /* a key change in the middle of a bar is shown from the next bar line (Spring III, bar 61) */
    const kBad = md.keys.filter(k => { let b = L.barOf(x.bars, k.at); if (L.val(x.bars[b - 1].start) < L.val(k.at) - 1e-9 && b < x.bars.length) b++; return x.bars[b - 1].fifths !== k.fifths; });
    /* the last note of the whole piece (the violin may have finished: Spring II, Romanze) */
    const lastOn = md.tracks.flatMap(m => [...m.keys()].map(k => k.split('|')[0])).sort((a, b) => L.val(b) - L.val(a))[0];
    const lastBar = L.barOf(x.bars, lastOn);
    ok(!tBad.length && !kBad.length && lastBar === x.bars.length, lab + ': ' + md.times.length + ' time and ' + md.keys.length + ' key signature(s) match' + (tBad.length || kBad.length ? ' (not: ' + JSON.stringify(tBad.concat(kBad)) + ')' : '') + '; ' + x.bars.length + ' bars, last note in bar ' + lastBar);
  }
}
console.log('   ' + exact + ' of ' + pieces + ' scores note-for-note equal');
// the parts a reader picks from (no MIDI needed): printed scores, violin flagged
const sp = LY.scan(L.lyFiles(T + 'spring-lys.zip'), 'spring-lys/spring-score.ly');
ok(sp.scores.length === 3 && sp.scores[0].staves[0].violin && /Principale/.test(sp.scores[0].staves[0].name), 'Spring printed score: 3 movements, first part "' + sp.scores[0].staves[0].name + '" marked violin');
// an m4 template (.ly.in) with no \score of its own: Wohlfahrt Op. 45 (a RedNote user, Dec 2026). Before: only the 7
// bowing patterns kept as \score variables were found (14 bars). Now each study is offered, named after its
// variable; bar counts as the file's own "%% n" bar notes (study LX: its \partial 8 pickup is bar 1)
const W = { 'wohlfahrt-op45.ly.in': fs.readFileSync(T + 'wohlfahrt-op45.ly.in', 'utf8') };
const ws = LY.scan(W, 'wohlfahrt-op45.ly.in');
ok(ws.scores.length === 60 && ws.scores[0].label === 'Study I' && ws.scores[59].label === 'Study LX', 'Wohlfahrt .ly.in: ' + ws.scores.length + ' studies offered (' + ws.scores[0].label + ' … ' + ws.scores[59].label + ')');
const wBars = { 0: 28, 1: 27, 27: 24, 46: 54, 51: 44, 59: 67 }, wOff = [];
let wWarn = 0, wM4 = 0;
ws.scores.forEach((sc, i) => {
  const r = LY.convert(W, 'wohlfahrt-op45.ly.in', i, 0);
  if (r.skipped.some(k => k[0] === 'barChecks' || k[0] === 'barNumbers' || k[0] === 'unclosed')) wWarn++;
  if (i in wBars && r.bars !== wBars[i]) wOff.push(sc.label + ' ' + r.bars + '≠' + wBars[i]);
  if (!i) wM4 = (r.skipped.find(k => k[0] === 'm4') || [])[1];
});
ok(!wWarn && !wOff.length && wM4 === 10, 'Wohlfahrt: all 60 convert, ' + wWarn + ' with rhythm warnings; bar counts of I, II, XXVIII, XLVII, LII, LX ' + (wOff.length ? 'off: ' + wOff.join(', ') : 'as the file') + '; ' + wM4 + ' m4 calls left out');
const sv = LY.scan({ 'a.ly': 'pat = \\score { \\relative c\'\' { c4 d e f } }\nmel = \\relative c\'\' { g4 a b c | d1 }\n\\pat' }, 'a.ly');
ok(sv.scores.length === 1, 'a \\score in a variable plays only where it is used: ' + sv.scores.length + ' score');
const sf = LY.scan({ 'a.ly': 'mk = #(define-music-function (parser location m) (ly:music?) #{ $m #})\n\\score { \\relative c\'\' { c4 d e f } }' }, 'a.ly');
ok(sf.scores.length === 1, 'a Scheme function right before a \\score (Reger sonata) does not swallow it: ' + sf.scores.length + ' score');
// honest errors: what was left out is listed, nothing throws
const odd = LY.convert({ 'a.ly': '\\version "2.24.0"\n\\include "missing.ily"\n\\relative c\'\' { \\time 3/4 c4 d e | \\fancyThing f2. | g4 xyz a | b2. }' }, 'a.ly', 0, 0);
ok(odd.skipped.some(k => k[0] === 'missing' && /missing\.ily/.test(k[1])) && odd.skipped.some(k => k[0] === 'unknown' && /fancyThing/.test(k[1])) && odd.skipped.some(k => k[0] === 'notANote' && k[1] === 'xyz') && odd.bars === 4,
  'left-out items listed: ' + JSON.stringify(odd.skipped));
let threw = null; try { LY.convert({ 'a.ly': '\\header { title = "x" }' }, 'a.ly', 0, 0); } catch (e) { threw = e; }
ok(threw && threw.lyKey === 'noMusic', 'a file with no music: error ' + (threw && threw.lyKey));
for (const junk of ['{ c4 d e', '<<<< }}}} \\relative', '\\repeat volta 2 { \\times 2/3 { c8 d', String.fromCharCode(0, 1, 2, 255)]) {
  let e2 = null; try { LY.convert({ 'a.ly': junk }, 'a.ly', 0, 0); } catch (e) { e2 = e; }
  ok(!e2 || e2.lyKey, 'broken input ' + JSON.stringify(junk.slice(0, 20)) + ': ' + (e2 ? 'error ' + e2.lyKey : 'read'));
}

if (process.argv.includes('--node')) { console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0); }

// 2. the app
const { open, sleep } = require('./common');
(async () => {
  const file = process.argv[2] || 'dist/standalone.html';
  const { b, p, errs } = await open(file, 'midi');
  const msg = () => p.evaluate(() => document.getElementById('mpMsg').innerText.replace(/\s+/g, ' ').trim());
  const sel = () => p.evaluate(() => { const s = document.getElementById('mpSong'); return s.options[s.selectedIndex].textContent; });
  const wait = async f => { for (let i = 0; i < 60; i++) { await sleep(200); if (await p.evaluate(f)) return true; } return false; };
  const put = async f => { await p.evaluate(() => { document.getElementById('mpFile').value = ''; }); await p.setInputFiles('#mpFile', f); };   /* as the Import button does */
  const played = () => p.evaluate(() => JSON.stringify(APP.mpNotes().map(x => [x.m, +x.b.toFixed(4)])));
  // a single .ly file: Soldier's Joy (one staff, no picker). The same tune as the MusicXML ly.js writes (checked
  // against the MIDI above), read by the app's own MusicXML reader; the player plays the repeats (119 notes written)
  const sjX = LY.convert(L.lyFiles(T + 'soldiers-joy.ly'), 'soldiers-joy.ly', 0, 0).xml;
  await put({ name: 'sj-check.musicxml', mimeType: 'application/xml', buffer: Buffer.from(sjX) });
  await wait(() => /sj-check/.test(document.getElementById('mpSong').options[document.getElementById('mpSong').selectedIndex].textContent));
  const viaXml = await played();
  await put(T + 'soldiers-joy.ly');
  await wait(() => /Soldier/.test(document.getElementById('mpSong').options[document.getElementById('mpSong').selectedIndex].textContent));
  let n = await p.evaluate(() => APP.mpNotes().length);
  ok(/Soldier/.test(await sel()) && await played() === viaXml && n > 119, 'soldiers-joy.ly imported as "' + await sel() + '": ' + n + ' notes played (119 written, repeats played), same as its MusicXML');
  // a Mutopia zip with several parts: the picker, the violin first
  await put(T + 'PachelbelGigue-lys.zip');
  await wait(() => !document.getElementById('lyAsk').hidden);
  const pick = await p.evaluate(() => ({ shown: !document.getElementById('lyAsk').hidden, opts: [...document.querySelectorAll('#lyAskList .ly-opt')].map(l => l.textContent), on: document.querySelector('#lyAskList input:checked').parentNode.textContent, focus: document.activeElement && document.activeElement.name }));
  ok(pick.shown && pick.opts.length >= 4 && /Violin|Violino/.test(pick.on) && pick.focus === 'lyPart', 'Pachelbel zip: picker with ' + pick.opts.length + ' parts (' + pick.opts.join(', ') + '), chosen "' + pick.on + '", focus on it');
  await p.keyboard.press('Escape'); await sleep(300);
  ok(await p.evaluate(() => document.getElementById('lyAsk').hidden) && !/Gigue/.test(await sel()), 'Escape: nothing imported');
  await put(T + 'PachelbelGigue-lys.zip');
  await wait(() => !document.getElementById('lyAsk').hidden);
  await p.click('#lyAskGo');
  await wait(() => /Gigue/i.test(document.getElementById('mpSong').options[document.getElementById('mpSong').selectedIndex].textContent));
  n = await p.evaluate(() => new Set(APP.mpNotes().map(x => x.b + '|' + x.m)).size);
  const parts = await p.evaluate(() => (APP.midiSong().accNames || []).length);
  ok(/Gigue/i.test(await sel()) && n === 244 && parts >= 2, 'imported "' + await sel() + '": ' + n + ' violin notes played (122 written, both halves repeated), ' + parts + ' parts play along');
  // sent as .txt (RedNote on phones only sends .txt): the name without .txt, else the bytes decide
  await put({ name: 'Franz_Wohlfahrt-opus_45.ly.in.txt', mimeType: 'text/plain', buffer: fs.readFileSync(T + 'wohlfahrt-op45.ly.in') });
  await wait(() => !document.getElementById('lyAsk').hidden);
  const wp = await p.evaluate(() => [...document.querySelectorAll('#lyAskList .ly-opt')].map(l => l.textContent));
  ok(wp.length === 60 && wp[0] === 'Study I' && wp[46] === 'Study XLVII', '.ly.in.txt: picker with ' + wp.length + ' studies, first "' + wp[0] + '"');
  await p.click('#lyAskGo');
  await wait(() => /Study I\b/.test(document.getElementById('mpSong').options[document.getElementById('mpSong').selectedIndex].textContent));
  n = await p.evaluate(() => APP.mpNotes().length);
  ok(/Study I\b/.test(await sel()) && n === 217, 'study I imported as "' + await sel() + '": ' + n + ' notes');
  await put({ name: 'sj.txt', mimeType: 'text/plain', buffer: Buffer.from(sjX) });
  await wait(() => /Soldier|sj/.test(document.getElementById('mpSong').options[document.getElementById('mpSong').selectedIndex].textContent) && APP.mpNotes().length > 0);
  ok(await played() === viaXml, 'MusicXML sent as plain .txt: read as MusicXML, "' + await sel() + '"');
  await put({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('shopping list') });
  await sleep(800);
  ok(/MIDI, MusicXML or LilyPond/.test(await msg()), 'a .txt that is no score: "' + await msg() + '"');
  // left out, in plain words
  await put({ name: 'odd.ly', mimeType: 'text/plain', buffer: Buffer.from('\\include "missing.ily"\n\\header { title = "Odd one" }\n\\relative c\'\' { \\time 3/4 c4 d e | \\fancyThing f2. | g4 xyz a | b2. }') });
  await wait(() => /Odd one/.test(document.getElementById('mpSong').options[document.getElementById('mpSong').selectedIndex].textContent));
  const m = await msg();
  ok(/missing\.ily/.test(m) && /fancyThing/.test(m) && /xyz/.test(m), 'left out, said under the tune: "' + m + '"');
  await put({ name: 'empty.ly', mimeType: 'text/plain', buffer: Buffer.from('\\header { title = "Nothing" }') });
  await sleep(1200);
  ok(await p.evaluate(() => !!document.querySelector('#mpMsg.err, .mp-msg.err')) && /music|notes/i.test(await msg()), 'no music: error "' + await msg() + '"');
  // round trip: import -> Transpose -> save -> reload -> the saved copy
  const before = await p.evaluate(() => { const s = document.getElementById('mpSong'); for (const o of s.options) if (/Soldier/.test(o.textContent)) { s.value = o.value; s.dispatchEvent(new Event('change')); } return null; });
  await sleep(800);
  const orig = await p.evaluate(() => APP.mpNotes().map(x => x.m));
  await p.evaluate(() => APP.show('transpose')); await sleep(800);
  await p.evaluate(() => { const s = document.getElementById('trSong'); const i = [...s.options].findIndex(o => /Soldier/.test(o.textContent)); s.selectedIndex = i; s.dispatchEvent(new Event('change')); });
  await wait(() => document.querySelectorAll('#trPages svg.fg-page').length > 0 && document.getElementById('trOrig').textContent !== '–');
  const from = await p.evaluate(() => trOrig.textContent);
  const to = await p.evaluate(() => { const o = [...trKey.options].find(o => /^A major/.test(o.textContent)); return o ? o.value : null; });
  await p.selectOption('#trKey', to); await p.selectOption('#trKeyDir', 'up'); await sleep(1500);
  await p.click('#trSave'); await sleep(1500);
  const saved = await p.evaluate(() => trMsg.textContent);
  ok(/Saved as/.test(saved), 'transposed ' + from + ' -> A major and saved: ' + saved);
  await p.reload(); await sleep(2000);
  await p.evaluate(() => APP.show('midi')); await sleep(500);
  await p.evaluate(() => { const s = document.getElementById('mpSong'); for (const o of s.options) if (/Soldier.*A major/.test(o.textContent)) { s.value = o.value; s.dispatchEvent(new Event('change')); } });
  await sleep(1000);
  const again = await p.evaluate(() => ({ t: document.getElementById('mpSong').options[document.getElementById('mpSong').selectedIndex].textContent, m: APP.mpNotes().map(x => x.m), sf: APP.midiSong().sf }));
  const shift = again.m.length ? again.m[0] - orig[0] : NaN;
  ok(/A major/.test(again.t) && again.m.length === orig.length && again.m.every((x, i) => x - orig[i] === shift) && again.sf === 3 && (shift === 2 || shift === -10 || shift === 7 || shift === -5),
    'after reload "' + again.t + '": ' + again.m.length + ' notes, every one moved ' + shift + ' semitones, key ' + again.sf + ' sharps');
  ok(!errs.length, 'page errors: ' + (errs.join(' / ') || 'none'));
  await b.close();
  console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0);
})();
