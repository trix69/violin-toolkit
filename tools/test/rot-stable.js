// MIDI full screen on a phone on its side (the board turned a quarter turn): the board box sits on whole pixels and
// every note keeps a layer of its own, so a sounding string's glow cannot shake the letters (iOS 1.56, Trix: E string)
const pw = require('playwright'), path = require('path'); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await pw.webkit.launch();
  const c = await b.newContext({ viewport: { width: 874, height: 402 }, screen: { width: 402, height: 874 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' });
  const p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(() => { localStorage.setItem('violin-tips-seen', '["*"]'); localStorage.setItem('violin-pp', '9999-12-31'); });
  await p.goto('file://' + path.resolve(process.argv[2]) + '#midi'); await sleep(2500);
  if (!(await p.evaluate(() => document.getElementById('shell').classList.contains('mp-fs')))) await p.evaluate(() => document.getElementById('mpFull').click());
  await sleep(1500); await p.evaluate(() => document.getElementById('mpPlay').click()); await sleep(2500);
  const r = await p.evaluate(() => { const st = document.querySelector('#view-board .stage'), s = st.style;
    const notes = Array.from(st.querySelectorAll('.note')).filter(n => n.getClientRects().length);
    return { rot: st.classList.contains('rot'), box: [s.left, s.top, s.width, s.height], layered: notes.every(n => getComputedStyle(n).willChange === 'transform'), n: notes.length }; });
  const whole = r.box.every(v => /^-?\d+px$/.test(v)), ok = r.rot && whole && r.layered && r.n > 20;
  console.log((ok ? 'ok' : 'FAIL') + ' | turned ' + r.rot + ' | box ' + r.box.join(' ') + ' | ' + r.n + ' notes layered ' + r.layered + ' | errors ' + (errs.join('; ') || 'none'));
  await b.close(); process.exit(ok && !errs.length ? 0 : 1);
})();
