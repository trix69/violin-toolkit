// every tool opens, every built-in tune loads on the Fingerings page, no page errors
const { open, tune, sleep } = require('./common');
(async () => {
  const { b, p, errs } = await open(process.argv[2], 'tuner');
  const tools = {};
  for (const h of ['tuner', 'board', 'metronome', 'symbols', 'fingering', 'midi']) { await p.evaluate(h => { location.hash = h; }, h); await sleep(700); tools[h] = await p.evaluate(() => !!document.querySelector('section:not([hidden]), .tool:not([hidden])')) ? 'ok' : '?'; }
  await p.evaluate(() => { location.hash = 'fingering'; }); await sleep(800);
  const names = await p.evaluate(() => [...document.getElementById('fgSong').options].map(o => o.textContent));
  const bad = [];
  for (const n of names) { await tune(p, n); if (!(await p.evaluate(() => document.querySelectorAll('#fgPages .mp-n').length))) bad.push(n); }
  console.log('tunes', names.length, bad.length ? 'EMPTY: ' + bad.join(', ') : 'all drawn', '|', Object.entries(tools).map(e => e.join(':')).join(' '), '| errors', errs.length ? errs : 'none');
  await b.close();
})();
