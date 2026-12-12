// Tuner guided order (Trix): Start tuning walks A → D → G → E; each string ticks off after 1 s in tune.
// node tools/test/tuner-steps.js index.html <wav of A, D, G, E tones> [zh]
// The wav is fed to Chromium as the microphone (A, D, G, E in turn, 2.6 s each, gaps between). A at +4 ¢ and G at −4 ¢
// sit in the light-green zone (within 5 ¢), D and E in the dark green (within 3 ¢): all four must pass.
const pw = require('playwright'), path = require('path'); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const zh = process.argv[4] === 'zh';
  const b = await pw.chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=' + path.resolve(process.argv[3])] });
  const c = await b.newContext({ permissions: ['microphone'] }); const p = await c.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(z => { localStorage.setItem('violin-tips-seen', '["*"]'); localStorage.setItem('violin-pp', '9999-12-31'); localStorage.setItem('violin-lang', z ? 'zh' : 'en'); }, zh);
  await p.goto('file://' + path.resolve(process.argv[2]) + '#tuner'); await sleep(1500);
  if (!await p.evaluate(() => document.getElementById('go').getAttribute('aria-pressed') === 'true')) await p.click('#go');
  const seen = [], zones = new Set();
  for (let i = 0; i < 40; i++) {
    await sleep(500);
    const st = await p.evaluate(() => ({
      done: [...document.querySelectorAll('#stepRow li.done')].map(l => l.dataset.s).join(''),
      now: (document.querySelector('#stepRow li.now') || {}).dataset?.s || '-',
      zone: document.getElementById('gauge').classList.contains('in-tune') ? 'dark' : document.getElementById('gauge').classList.contains('near') ? 'light' : '',
      msg: document.getElementById('stepMsg').textContent, shown: !document.getElementById('steps').hidden }));
    if (st.zone) { if (!zones.has(st.zone)) await p.screenshot({ path: path.join(path.dirname(path.resolve(process.argv[3])), 'gauge-' + st.zone + (zh ? '-zh' : '') + '.png'), clip: { x: 260, y: 130, width: 760, height: 520 } }); zones.add(st.zone); }
    const line = st.done + '|' + st.now + '|' + st.msg;
    if (seen[seen.length - 1] !== line) seen.push(line);
    if (st.done === 'ADGE') break;
  }
  await p.screenshot({ path: path.join(path.dirname(path.resolve(process.argv[3])), 'tuner-steps' + (zh ? '-zh' : '') + '.png'), clip: { x: 0, y: 0, width: 1280, height: 520 } });
  console.log(seen.join('\n'));
  const order = seen.map(l => l.split('|')[0]).filter((v, i, a) => a.indexOf(v) === i).join(',');
  const scold = seen.some(l => { const [d, , m] = l.split('|'); const h = (m.match(/^That's the (\w) string/) || [])[1]; return h && d.includes(h); });
  const ok = zones.has('light') && zones.has('dark') && order.replace(/^,/, '') === 'A,AD,ADG,ADGE' && !scold && seen.some(l => /is in tune\. Step 2|调好了。第 2 步/.test(l)) && /All four|四根弦/.test(seen[seen.length - 1]) && !errs.length;
  console.log('zones ' + [...zones].join('+') + ' | order ' + order + (scold ? ' | told off for a tuned string' : '') + ' | ' + (ok ? 'all ok' : 'FAILED') + ' | errors ' + (errs.join('; ') || 'none')); await b.close();
})();
