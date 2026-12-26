/* Turning sideways is the fingerboard's alone in the MIDI player (Trix, 2026-12-26): a phone held sideways opens the board in full screen
   (locked sideways in the apps); going to the waterfall or the player's view from there leaves full screen and its lock, and asks the app
   for upright; a board page drawn turned (full screen left with the phone sideways) is upright again on those views.
   node tools/test/rot-board-only.js dist/standalone.html */
const pw = require('playwright'), path = require('path'); const sleep = ms => new Promise(r => setTimeout(r, ms));
let bad = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
(async () => {
  const b = await pw.webkit.launch();
  const c = await b.newContext({ viewport: { width: 874, height: 402 }, screen: { width: 402, height: 874 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' });
  const p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(() => { localStorage.setItem('violin-tips-seen', '["*"]'); localStorage.setItem('violin-pp', '9999-12-31'); localStorage.setItem('violin-midi-wf', 'off'); localStorage.setItem('violin-midi-pv', 'off');
    window.appMsgs = []; window.VTApp = { rotate: v => appMsgs.push('rotate ' + v), landscape: v => appMsgs.push('landscape ' + v) }; });
  await p.goto('file://' + path.resolve(process.argv[2]) + '#midi'); await sleep(2500);
  const st = () => p.evaluate(() => { const sh = document.getElementById('shell'); return { fs: sh.classList.contains('mp-fs'), up: sh.classList.contains('mp-up-rot'), last: appMsgs.slice(-3) }; });
  const go = m => p.evaluate(m => { document.getElementById('mpVwMore').click(); document.getElementById({ wf: 'mpWfBtn', pv: 'mpPvBtn', board: 'mpBoardBtn' }[m]).click(); }, m);
  if (!(await st()).fs) await p.evaluate(() => document.getElementById('mpFull').click()); await sleep(800);
  let s = await st(); ok(s.fs, 'fingerboard sideways: full screen ' + JSON.stringify(s));
  await go('wf'); await sleep(800); s = await st();
  ok(!s.fs && !s.up && s.last.indexOf('landscape false') >= 0 && s.last.indexOf('rotate false') >= 0, 'to the waterfall: full screen left, not drawn turned, the app told upright ' + JSON.stringify(s));
  await go('board'); await sleep(500); await p.evaluate(() => document.getElementById('mpFull').click()); await sleep(800);
  await go('pv'); await sleep(800); s = await st();
  ok(!s.fs && !s.up && s.last.indexOf('landscape false') >= 0, 'board full screen -> player\'s view: left, not turned ' + JSON.stringify(s));
  await go('board'); await sleep(500); await p.evaluate(() => document.getElementById('mpFull').click()); await sleep(800);
  await p.evaluate(() => document.getElementById('mpFull').click()); await sleep(800); s = await st();
  ok(!s.fs && s.up, 'full screen left on the board with the phone sideways: the board drawn turned, as before ' + JSON.stringify(s));
  await go('wf'); await sleep(800); s = await st();
  ok(!s.fs && !s.up, 'then the waterfall: upright, not turned ' + JSON.stringify(s));
  ok(errs.length === 0, 'no page errors ' + JSON.stringify(errs));
  await b.close(); console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0);
})();
