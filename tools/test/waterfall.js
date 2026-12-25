// The waterfall (Trix, 2026-12-26): the MIDI player's button and Play-along's third view. Checks: it shows over the board,
// tiles in the strings' colours fall with the music, a drag while paused moves the player, the button turns it off again,
// Play-along's Waterfall view records, and after a take the tiles take the result's colours (green when in tune).
// usage: NODE_PATH=~/tools/playwright/node_modules node tools/test/waterfall.js dist/standalone.html
const pw = require('playwright'), path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fail = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
(async () => {
  const b = await pw.chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const c = await b.newContext({ viewport: { width: 402, height: 874 }, deviceScaleFactor: 2, permissions: ['microphone'] }); const p = await c.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(() => { localStorage.setItem('violin-tips-seen', '["*"]'); localStorage.setItem('violin-pp', '9999-12-31'); localStorage.setItem('violin-pa-view', 'pages'); });
  await p.goto('file://' + path.resolve(process.argv[2])); await sleep(1500);
  await p.click('.launch-btn[data-view="midi"]'); await sleep(1500);
  /* colours on the canvas: how many pixels near a colour (hex) */
  const count = (hex) => p.evaluate((hex) => {
    const cv = document.querySelector('#mpWf canvas'); if (!cv) return -1;
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data, h = hex.replace('#', ''), R = parseInt(h.slice(0, 2), 16), G = parseInt(h.slice(2, 4), 16), B = parseInt(h.slice(4, 6), 16);
    let n = 0; for (let i = 0; i < d.length; i += 16) if (Math.abs(d[i] - R) < 12 && Math.abs(d[i + 1] - G) < 12 && Math.abs(d[i + 2] - B) < 12) n++; return n;
  }, hex);
  const colD = await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--d').trim());
  ok(await p.$eval('#mpWfBtn', e => e.getAttribute('aria-pressed')) === 'false', 'off at first');
  await p.click('#mpWfBtn'); await sleep(500);
  const vis = await p.evaluate(() => ({ box: !document.getElementById('mpWf').hidden, stage: getComputedStyle(document.querySelector('#view-board .stage')).visibility, pressed: document.getElementById('mpWfBtn').getAttribute('aria-pressed'), saved: localStorage.getItem('violin-midi-wf') }));
  ok(vis.box && vis.stage === 'hidden' && vis.pressed === 'true' && vis.saved === 'on', 'button: the waterfall over the board ' + JSON.stringify(vis));
  ok(/^#[0-9a-f]{6}$/i.test(colD) && await count(colD) > 50, 'Twinkle: D-string tiles in the D colour ' + colD);
  const shot = () => p.evaluate(() => document.querySelector('#mpWf canvas').toDataURL().length + ':' + document.querySelector('#mpWf canvas').toDataURL().slice(-60));
  const before = await shot();
  await p.click('#mpPlay'); await sleep(6500); await p.click('#mpPlay'); await sleep(300);
  ok(before !== await shot(), 'tiles move while playing');
  /* a drag while paused: down = later in the music (the tiles fall past the line); the player starts from there */
  const t0 = await p.evaluate(() => document.getElementById('mpSeek').value);
  const r = await p.$eval('#mpWf', e => { const q = e.getBoundingClientRect(); return [q.x + q.width / 2, q.y + q.height / 2]; });
  await p.mouse.move(r[0], r[1]); await p.mouse.down(); await p.mouse.move(r[0], r[1] + 300, { steps: 6 }); await p.mouse.up(); await sleep(400);
  const t1 = await p.evaluate(() => document.getElementById('mpSeek').value);
  ok(+t1 > +t0, 'drag moves the player on (' + t0 + ' -> ' + t1 + ')');
  await p.click('#mpPvBtn'); await sleep(400);
  ok(await p.evaluate(() => document.getElementById('mpWf').hidden && localStorage.getItem('violin-midi-wf') === 'off'), 'the view button leaves the waterfall');
  /* Play-along: the third view */
  await p.evaluate(() => document.getElementById('switchTool').click()); await sleep(500);
  await p.click('.launch-btn[data-view="playalong"]'); await sleep(1500);
  await p.click('#paSeg [data-v="fall"]'); await sleep(600);
  const pv = await p.evaluate(() => ({ view: APP.paState().view, box: !document.getElementById('mpWf').hidden, btn: getComputedStyle(document.getElementById('mpWfBtn')).display, saved: localStorage.getItem('violin-pa-view') }));
  ok(pv.view === 'fall' && pv.box && pv.btn === 'none' && pv.saved === 'fall', 'Play-along: Waterfall view ' + JSON.stringify(pv));
  await p.click('#paRec'); await sleep(400); await p.click('#paMute'); await sleep(5000);
  ok(await p.evaluate(() => APP.paState().take === 'rec'), 'a take records in the Waterfall view');
  await p.click('#paRec');
  for (let i = 0; i < 40 && await p.evaluate(() => !APP.paState().result || APP.paState().take); i++) await sleep(500);
  /* the result, made perfect: the tiles turn green */
  const n = await p.evaluate(() => { const R = APP.paState().result; let k = 0; R.bars.forEach(b => b.notes.forEach(r => { r.missed = false; r.cents = 0; r.timing = 0; r.exit = 0; delete r.each; delete r.noPitch; k++; })); APP.paRedraw(); return k; });
  await sleep(500);
  ok(n > 0 && await count('#23963a') > 50, 'after a take: in-tune tiles green (' + n + ' notes)');
  await p.focus('#paSeg [aria-checked="true"]'); await p.keyboard.press('ArrowLeft'); await sleep(300);
  ok(await p.evaluate(() => APP.paState().view) === 'live', 'arrow keys move through the three views');
  ok(!errs.length, 'no page errors ' + JSON.stringify(errs));
  await b.close();
  console.log(fail ? fail + ' failed' : 'all passed'); process.exit(fail ? 1 : 0);
})();
