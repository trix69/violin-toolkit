/* The waterfall's tiles at their written length (Trix, 2026-12-26): a MIDI file playing each note half as long as written (A4 crotchets
   at 120) meets the next tile with only the small drawn gap; a crotchet rest in it stays a gap */
const pw = require('playwright'), path = require('path'), fs = require('fs'), os = require('os');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let bad = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
function midi() {
  const vlq = n => { const o = [n & 127]; while ((n >>= 7)) o.unshift((n & 127) | 128); return o; };
  const ev = [0, 0xFF, 0x51, 3, 0x07, 0xA1, 0x20, 0, 0xC0, 40];   /* 120 bpm, violin */
  const seq = [69, 71, 73, 74, -1, 76, 74, 73, 71];   /* -1: a crotchet rest */
  let wait = 0;
  seq.forEach(m => { if (m < 0) { wait += 480; return; } ev.push(...vlq(wait), 0x90, m, 80, ...vlq(240), 0x80, m, 0); wait = 240; });
  ev.push(...vlq(wait), 0xFF, 0x2F, 0);
  const trk = Buffer.from(ev), h = Buffer.from([0x4D, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 1, 0xE0]);
  const th = Buffer.from([0x4D, 0x54, 0x72, 0x6B, 0, 0, 0, 0]); th.writeUInt32BE(trk.length, 4);
  return Buffer.concat([h, th, trk]);
}
(async () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wf-legato-')), 'Half gate.mid'); fs.writeFileSync(f, midi());
  const b = await pw.chromium.launch(); const p = await (await b.newContext({ viewport: { width: 402, height: 874 } })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(() => { localStorage.setItem('violin-tips-seen', '["*"]'); localStorage.setItem('violin-pp', '9999-12-31'); localStorage.setItem('violin-midi-wf', 'on'); });
  await p.goto('file://' + path.resolve(process.argv[2])); await sleep(1500);
  await p.click('.launch-btn[data-view="midi"]'); await sleep(1500);
  await p.evaluate(() => { document.getElementById('mpFile').value = ''; }); await p.setInputFiles('#mpFile', f); await sleep(2000);
  const t = await p.evaluate(() => { const d = FALL.build(APP.midiSong()); return d.tiles.map(x => [+x.t.toFixed(3), +x.e.toFixed(3)]); }).catch(e => 'ERR ' + e.message);
  console.log(JSON.stringify(t));
  if (typeof t === 'string') { ok(false, t); } else {
    const gaps = t.slice(1).map((x, i) => +(x[0] - t[i][1]).toFixed(3));
    ok(gaps.slice(0, 3).every(x => Math.abs(x) < 0.01), 'held notes meet the next: ' + gaps.slice(0, 3));
    ok(gaps[3] > 0.4, 'the rest stays a gap: ' + gaps[3]);
    ok(gaps.slice(4).every(x => Math.abs(x) < 0.01), 'after the rest, meet again: ' + gaps.slice(4));
  }
  ok(errs.length === 0, 'no page errors ' + JSON.stringify(errs));
  await b.close(); console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0);
})();
