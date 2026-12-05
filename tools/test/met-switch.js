// The metronome keeps playing only when you switch to the fingerboard; every other tool stops it (Trix, 2026-12-05)
const { open, sleep } = require('./common.js');
(async () => {
  const { b, p, errs } = await open(process.argv[2], 'metronome'); let bad = 0; const out = [];
  const go = async v => { await p.evaluate(() => document.getElementById('switchTool').click()); await sleep(400); await p.click('.launch-btn[data-view="' + v + '"]'); await sleep(700); };
  const playing = () => p.evaluate(() => document.getElementById('mPlay') ? /stop/i.test(document.getElementById('mPlay').getAttribute('aria-label')) : null);
  for (const v of ['board', 'tuner', 'symbols', 'fingering', 'midi', 'playalong']) {
    await go('metronome'); if (!(await playing())) await p.evaluate(() => document.getElementById('mPlay').dispatchEvent(new MouseEvent('click', { bubbles: true }))); await sleep(500);
    const before = await playing(); await go(v); const after = await playing(); const want = v === 'board';
    if (!before || after !== want) bad++; out.push(v + ': ' + (after ? 'running' : 'stopped') + (before && after === want ? '' : ' FAIL'));
  }
  console.log((bad ? 'FAIL ' : 'ok   ') + out.join(' | ') + ' | errors ' + (errs.join('; ') || 'none'));
  await b.close(); process.exit(bad || errs.length ? 1 : 0);
})();
