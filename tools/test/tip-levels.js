// the Fingerings tour points at the level button (Trix, 2026-12-12); those who saw the tour before get that step alone, once
const { open, sleep } = require('./common');
(async () => {
  const { b, p, errs } = await open(process.argv[2], 'tuner'); await sleep(500);
  const out = []; let fail = 0; const ok = (c, m) => { out.push((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
  const go = async v => { await p.evaluate(() => { if (document.getElementById('launch').hidden) document.getElementById('switchTool').click(); }); await sleep(400); await p.evaluate(v => document.querySelector('.launch-btn[data-view="' + v + '"]').click(), v); await sleep(2500); };
  const titles = async () => { const t = []; for (let i = 0; i < 10; i++) { const s = await p.evaluate(() => { const c = document.getElementById('coach'); return c.hidden ? null : document.getElementById('coachTitle').textContent; }); if (!s) break; t.push(s); await p.click('#coachNext'); await sleep(400); } return t; };
  // a returning user: tour seen before this step
  await p.evaluate(() => localStorage.setItem('violin-tips-seen', '["fingering"]'));
  await go('fingering'); let t = await titles();
  ok(t.join(' | ') === 'Fingerings shown', 'returning user: the level step alone: ' + t.join(' | '));
  ok(await p.evaluate(() => JSON.parse(localStorage.getItem('violin-tips-seen')).includes('fingering:levels')), 'remembered');
  await go('tuner'); await go('fingering'); t = await titles(); ok(t.length === 0, 'not again: ' + t.join(' | '));
  // a new user: the full tour includes it, and the lone step never follows
  await p.evaluate(() => localStorage.setItem('violin-tips-seen', '[]'));
  await go('tuner'); await p.evaluate(() => localStorage.setItem('violin-tips-seen', '["tuner"]')); await go('fingering'); t = await titles();
  ok(t.includes('Fingerings shown') && t.length >= 5, 'new user: full tour has it: ' + t.join(' | '));
  await go('tuner'); await go('fingering'); t = await titles(); ok(t.length === 0, 'no lone step after the full tour');
  ok(errs.length === 0, 'no errors ' + errs.join(' | '));
  console.log(out.join('\n')); await b.close(); process.exit(fail ? 1 : 0);
})();
