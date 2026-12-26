// The waterfall (Trix, 2026-12-26): the MIDI player's button and Play-along's third view. Checks: it shows over the board,
// tiles in the strings' colours fall with the music, a drag while paused moves the player, the button turns it off again,
// Play-along's Waterfall view records, and after a take the result shows in words on the tiles (Perfect when in tune).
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
  /* the views on the score (Trix, 2026-12-26): folded = the player's view + Fingerings; the arrow opens the waterfall and the fingerboard */
  const st = () => p.evaluate(() => ({ open: document.getElementById('mpTools').classList.contains('open'), wf: document.getElementById('mpWfBtn').offsetParent ? 'shown' : 'none', on: ['mpWfBtn', 'mpPvBtn', 'mpBoardBtn'].filter(i => document.getElementById(i).getAttribute('aria-pressed') === 'true').join(), full: getComputedStyle(document.getElementById('mpFull')).display, cur: document.getElementById('mpVwCur').dataset.m, p3: getComputedStyle(document.getElementById('mpPv3Btn')).display }));
  let s0 = await st(); ok(!s0.open && s0.wf === 'none' && s0.on === 'mpPvBtn' && s0.cur === 'wf' && s0.p3 !== 'none', 'folded: in the player view the button offers the waterfall, 2D/3D on the board ' + JSON.stringify(s0));
  await p.click('#mpVwMore'); await sleep(200); await p.click('#mpBoardBtn'); await sleep(400);
  s0 = await st(); ok(!s0.open && s0.on === 'mpBoardBtn' && s0.full !== 'none' && s0.p3 === 'none', 'fingerboard: folded again, highlighted, the rotate button there ' + JSON.stringify(s0));
  /* the loop (Trix, 2026-12-26): fingerboard, player's view, waterfall, fingerboard */
  const seq = []; for (let i = 0; i < 3; i++) { await p.click('#mpVwCur'); await sleep(500); const q = await st(); seq.push(q.on + '/' + q.cur); }
  ok(seq.join() === 'mpPvBtn/wf,mpWfBtn/board,mpBoardBtn/pv', 'each tap goes to the view the button showed, which then offers the next: ' + seq.join());
  await p.click('#mpVwCur'); await sleep(300); await p.click('#mpVwCur'); await sleep(500);
  ok((await st()).on === 'mpWfBtn', 'and on to the waterfall again');
  const vis = await p.evaluate(() => ({ box: !document.getElementById('mpWf').hidden, stage: getComputedStyle(document.querySelector('#view-board .stage')).visibility, pressed: document.getElementById('mpWfBtn').getAttribute('aria-pressed'), saved: localStorage.getItem('violin-midi-wf') }));
  ok(vis.box && vis.stage === 'hidden' && vis.pressed === 'true' && vis.saved === 'on', 'button: the waterfall over the board ' + JSON.stringify(vis));
  /* tiles darker the nearer the open string (Trix, 2026-12-26): the D colour itself a fifth up, the fingers 9 % apart, a semitone between two halfway */
  const DARK = [0.36, 0.315, 0.27, 0.225, 0.18, 0.09, 0.045, 0];
  const dark = (hex, t) => '#' + [1, 3, 5].map(i => ('0' + Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - t)).toString(16)).slice(-2)).join('');
  const shades = []; for (let k = 0; k <= 7; k++) shades.push(await count(dark(colD, DARK[k])));
  ok(/^#[0-9a-f]{6}$/i.test(colD) && Math.max(...shades) > 50, 'Twinkle: D-string tiles in the D colour, by semitone 0-7 ' + colD + ' ' + shades.join('/'));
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
  /* counting in: the waterfall already falls */
  await p.click('#mpStart'); await sleep(300); const c0 = await shot(); await p.click('#mpPlay'); await sleep(900); const c1 = await shot();
  ok(await p.evaluate(() => !document.getElementById('mpCount').hidden) && c0 !== c1, 'tiles fall during the count-in');
  await p.click('#mpPlay'); await sleep(300);
  await p.click('#mpVwCur'); await sleep(400);
  ok(await p.evaluate(() => document.getElementById('mpWf').hidden && localStorage.getItem('violin-midi-wf') === 'off') && (await st()).on === 'mpBoardBtn', 'from the waterfall: the fingerboard');
  await p.click('#mpVwMore'); await sleep(200); await p.click('#mpPvBtn'); await sleep(400);
  ok((await st()).on === 'mpPvBtn' && !(await st()).open, 'the arrow: picked straight away, folded again');
  await p.click('#mpVwMore'); await sleep(200); await p.click('#mpBoardBtn'); await sleep(300);
  /* Play-along: the third view */
  await p.evaluate(() => document.getElementById('switchTool').click()); await sleep(500);
  await p.click('.launch-btn[data-view="playalong"]'); await sleep(1500);
  ok(await p.evaluate(() => document.querySelectorAll('#paSeg button').length) === 2, 'Play-along: Pages | Live only, the views are on the score');
  await p.click('#paSeg [data-v="live"]'); await sleep(600);
  const mine = await p.evaluate(() => [localStorage.getItem('violin-midi-wf'), localStorage.getItem('violin-midi-pv')]);
  const arr = () => p.evaluate(() => [getComputedStyle(document.getElementById('mpVwMore')).display, getComputedStyle(document.getElementById('mpVwCur')).display, document.getElementById('mpFg').title]);
  const a0 = await arr();
  ok((await st()).cur === 'wf' && await p.evaluate(() => APP.paState().view) === 'live' && a0[0] === 'none' && a0[1] !== 'none' && a0[2] !== 'Fingerings', 'Play-along Live: the fingerboard, one button offers the waterfall, no arrow ' + JSON.stringify([await st(), a0]));
  await p.click('#mpVwCur'); await sleep(600);
  const pv = await p.evaluate(() => ({ view: APP.paState().view, box: !document.getElementById('mpWf').hidden, pvbox: !!document.querySelector('.mp-pv') && !document.querySelector('.mp-pv').hidden, saved: localStorage.getItem('violin-pa-view') }));
  ok(pv.view === 'fall' && pv.box && !pv.pvbox && pv.saved === 'fall' && (await st()).cur === 'board', 'Play-along: Waterfall view ' + JSON.stringify(pv));
  await p.click('#mpVwCur'); await sleep(500);
  ok(await p.evaluate(() => APP.paState().view) === 'live' && (await st()).cur === 'wf', 'and back to the fingerboard (no player\'s view)');
  await p.click('#mpFg'); await sleep(600);
  ok(await p.evaluate(() => APP.paState().view === 'pages' && document.body.dataset.view === 'playalong'), 'the page icon: Play-along Pages');
  await p.click('#paSeg [data-v="live"]'); await sleep(500); await p.click('#mpVwCur'); await sleep(600);
  ok(JSON.stringify(mine) === JSON.stringify(await p.evaluate(() => [localStorage.getItem('violin-midi-wf'), localStorage.getItem('violin-midi-pv')])), 'the player\'s own view is left alone');
  await p.click('#paRec'); await sleep(400); await p.click('#paMute'); await sleep(5000);
  ok(await p.evaluate(() => APP.paState().take === 'rec'), 'a take records in the Waterfall view');
  await p.click('#paRec');
  for (let i = 0; i < 40 && await p.evaluate(() => !APP.paState().result || APP.paState().take); i++) await sleep(500);
  /* the result, made perfect: Perfect in words on the tiles, which keep their strings' colours (as the VR panel) */
  const n = await p.evaluate(() => { const R = APP.paState().result; let k = 0; R.bars.forEach(b => b.notes.forEach(r => { r.missed = false; r.cents = 0; r.timing = 0; r.exit = 0; delete r.each; delete r.noPitch; k++; })); APP.paRedraw(); return k; });
  await p.evaluate(() => { const s = document.getElementById('mpSeek'); s.value = 0; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); });   /* back to the notes played */
  await sleep(500);
  ok(n > 0 && await count('#5BD37A') > 20 && await count('#23963a') < 5, 'after a take: Perfect in words, the tiles not recoloured (' + n + ' notes, ' + await count('#5BD37A') + ' px)');
  await p.focus('#paSeg [aria-checked="true"]'); await p.keyboard.press('ArrowLeft'); await sleep(300);
  ok(await p.evaluate(() => APP.paState().view) === 'pages', 'arrow keys: Live to Pages');
  await p.click('#paSeg [data-v="live"]'); await sleep(500);
  ok(await p.evaluate(() => APP.paState().view) === 'fall', 'Live comes back as the waterfall it was');
  ok(!errs.length, 'no page errors ' + JSON.stringify(errs));
  await b.close();
  console.log(fail ? fail + ' failed' : 'all passed'); process.exit(fail ? 1 : 0);
})();
