/* Sideways is the fingerboard's alone (Trix, 2026-12-26: "only allow page device rotating during the fingerboard view. Other view like 3D
   or waterfall do not allow locked rotate"; "same as play along"; "the browser still allows rotate"). A phone held sideways in a browser:
   the MIDI player's fingerboard goes full screen; the waterfall and the player's view, and Play-along's Pages and waterfall, stay upright
   (the page drawn turned against the phone) and leave full screen; the apps are told upright for them; back on the fingerboard: full screen.
   node tools/test/rot-board-only.js dist/standalone.html [shots-dir] */
const pw = require('playwright'), path = require('path'); const sleep = ms => new Promise(r => setTimeout(r, ms));
let bad = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const shots = process.argv[3];
(async () => {
  const b = await pw.webkit.launch();
  const c = await b.newContext({ viewport: { width: 874, height: 402 }, screen: { width: 402, height: 874 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' });
  const p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(() => { localStorage.setItem('violin-tips-seen', '["*"]'); localStorage.setItem('violin-pp', '9999-12-31'); localStorage.setItem('violin-midi-wf', 'off'); localStorage.setItem('violin-midi-pv', 'off'); localStorage.setItem('violin-pa-view', 'pages');
    window.appMsgs = []; window.VTApp = { rotate: v => appMsgs.push('rotate ' + v), landscape: v => appMsgs.push('landscape ' + v) }; });
  await p.goto('file://' + path.resolve(process.argv[2]) + '#midi'); await sleep(2500);
  const st = () => p.evaluate(() => { const sh = document.getElementById('shell'); return { fs: sh.classList.contains('mp-fs'), up: sh.classList.contains('mp-up-rot'), rot: appMsgs.filter(m => /^rotate/.test(m)).slice(-1)[0], land: appMsgs.filter(m => /^landscape/.test(m)).slice(-1)[0] }; });
  const go = m => p.evaluate(m => { document.getElementById('mpVwMore').click(); document.getElementById({ wf: 'mpWfBtn', pv: 'mpPvBtn', board: 'mpBoardBtn' }[m]).click(); }, m);
  const shot = async n => { if (shots) await p.screenshot({ path: path.join(shots, n + '.png') }); };
  let s = await st(); ok(s.fs && !s.up && s.rot === 'rotate true', 'player, fingerboard, sideways: full screen ' + JSON.stringify(s));
  await go('wf'); await sleep(900); s = await st(); await shot('midi-wf');
  ok(!s.fs && s.up && s.rot === 'rotate false', 'to the waterfall: out of full screen, drawn upright (turned against the phone), the app told no turning ' + JSON.stringify(s));
  await go('pv'); await sleep(900); s = await st(); await shot('midi-pv');
  ok(!s.fs && s.up && s.rot === 'rotate false', 'the player\'s view: upright too ' + JSON.stringify(s));
  await go('board'); await sleep(900); s = await st(); await shot('midi-board');
  ok(s.fs && !s.up && s.rot === 'rotate true', 'back on the fingerboard: full screen sideways ' + JSON.stringify(s));
  await p.evaluate(() => document.getElementById('mpFull').click()); await sleep(800); s = await st();
  ok(!s.fs && s.up, 'full screen left on the fingerboard, phone sideways: drawn turned, as before ' + JSON.stringify(s));
  await p.evaluate(() => { APP.show('playalong'); }); await sleep(2000); s = await st(); await shot('pa-pages');
  ok(!s.fs && s.up && s.rot === 'rotate false', 'Play-along Pages sideways: upright ' + JSON.stringify(s));
  await p.click('#paSeg [data-v="live"]').catch(() => p.evaluate(() => document.querySelector('#paSeg button:not([data-v="pages"])').click())); await sleep(900); s = await st(); await shot('pa-live');
  const sub = await p.evaluate(() => APP.paState().view);
  ok(sub === 'live' ? s.rot === 'rotate true' && !s.up : s.up, 'Play-along Live (' + sub + '): the fingerboard may turn, the waterfall not ' + JSON.stringify(s));
  if (sub === 'live') { await p.evaluate(() => document.getElementById('mpVwCur').click()); await sleep(900); s = await st(); await shot('pa-fall');
    ok(await p.evaluate(() => APP.paState().view) === 'fall' && s.up && !s.fs && s.rot === 'rotate false', 'Play-along waterfall: upright ' + JSON.stringify(s)); }
  await p.evaluate(() => { APP.show('tuner'); }); await sleep(1200); s = await st();
  ok(!s.up, 'another tool: not drawn turned ' + JSON.stringify(s));
  /* Hermes F150: straight into Play-along's Live while sideways (from another tool): full screen, as the player's fingerboard */
  await p.evaluate(() => APP.show('playalong')); await sleep(1500);
  for (let i = 0; i < 3 && await p.evaluate(() => APP.paState().view) !== 'live'; i++) { await p.evaluate(() => { if (APP.paState().view === 'pages') document.querySelector('#paSeg [data-v="live"]').click(); else document.getElementById('mpVwCur').click(); }); await sleep(700); }
  await p.evaluate(() => APP.show('tuner')); await sleep(1200);
  await p.evaluate(() => APP.show('playalong')); await sleep(2000); s = await st();
  ok(await p.evaluate(() => APP.paState().view) === 'live' && s.fs && !s.up && s.rot === 'rotate true', 'from the Tuner straight into Play-along Live sideways: full screen ' + await p.evaluate(() => APP.paState().view) + JSON.stringify(s));
  await p.evaluate(() => { APP.setFull ? 0 : 0; document.querySelector('#paSeg [data-v="pages"]') && document.querySelector('#paSeg [data-v="pages"]').click(); }); await sleep(700);
  await p.evaluate(() => APP.show('tuner')); await sleep(1200);
  await p.evaluate(() => APP.show('playalong')); await sleep(2000); s = await st();
  const v2 = await p.evaluate(() => APP.paState().view);
  ok(v2 !== 'pages' || (!s.fs && s.up), 'and into Pages (' + v2 + ') sideways: still upright ' + JSON.stringify(s));
  ok(errs.length === 0, 'no page errors ' + JSON.stringify(errs));
  await b.close(); console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0);
})();
