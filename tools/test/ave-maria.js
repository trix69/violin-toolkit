// The two Ave Marias told apart by name (2026-12-26): Schubert's is "Ave Maria (Schubert)" / 圣母颂（舒伯特）, Gounod's unchanged.
// Each language: both titles in the tune list, each with its own credit (title, composer); every built-in title has exactly one credit
// of the same title; Schubert's piece opens in the player, Transpose, Fingerings and Play-along.
// node tools/test/ave-maria.js dist/standalone.html
const { open, sleep } = require('./common');
const file = process.argv[2] || 'dist/standalone.html';
let bad = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const T = { en: ['Ave Maria (Schubert)', 'Ave Maria (Bach–Gounod)'], zh: ['圣母颂（舒伯特）', '圣母颂（巴赫–古诺）'] };
(async () => {
  for (const lang of ['en', 'zh']) {
    const { b, p, errs } = await open(file, 'midi', { lang });
    const r = await p.evaluate(() => {
      const opts = [...document.getElementById('mpSong').options].map(o => o.textContent.trim());
      const cr = [...document.querySelectorAll('ol.credits > li')].map(li => ({ t: li.querySelector('b').textContent.trim(), all: li.textContent }));
      return { opts, cr };
    });
    const [sch, gou] = T[lang];
    ok(r.opts.filter(o => o === sch).length === 1 && r.opts.filter(o => o === gou).length === 1, lang + ': both titles in the list once each');
    ok(!r.opts.some(o => o === 'Ave Maria' || o === '圣母颂'), lang + ': no bare "Ave Maria" / 圣母颂 left');
    const c1 = r.cr.filter(c => c.t === sch), c2 = r.cr.filter(c => c.t === gou);
    ok(c1.length === 1 && /Schubert|舒伯特/.test(c1[0].all) && /Gotham|OpenScore/.test(c1[0].all) && /CC0/.test(c1[0].all), lang + ': Schubert credit ' + (c1[0] ? c1[0].all.slice(0, 120) : 'none'));
    ok(c2.length === 1 && /Gounod|古诺/.test(c2[0].all) && !/Schubert|舒伯特/.test(c2[0].all), lang + ': Gounod credit its own ' + (c2[0] ? c2[0].all.slice(0, 80) : 'none'));
    const titles = r.cr.map(c => c.t), lonely = r.opts.filter(o => !/\[|［/.test(o) && titles.filter(t => t === o).length !== 1);
    ok(r.cr.length === r.opts.filter(o => !/\[|［/.test(o)).length && !lonely.length, lang + ': ' + r.cr.length + ' credits for ' + r.opts.length + ' tunes, each title exactly one credit' + (lonely.length ? ' MISSING/EXTRA: ' + lonely.join(', ') : ''));
    if (lang === 'en') {
      await p.evaluate(nm => { const s = document.getElementById('mpSong'); s.selectedIndex = [...s.options].findIndex(o => o.textContent.trim() === nm); s.dispatchEvent(new Event('change')); }, sch);
      await sleep(2500);
      const n0 = await p.evaluate(() => (APP.mpNotes() || []).length); ok(n0 > 50, 'player: Schubert loaded, ' + n0 + ' notes');
      await p.evaluate(() => APP.show('transpose')); await sleep(1500);
      const tr = await p.evaluate(() => APP.trTest.state()); ok(tr && !tr.error, 'Transpose opens it ' + JSON.stringify(tr).slice(0, 100));
      await p.evaluate(() => APP.show('fingering')); await sleep(1500);
      await p.evaluate(nm => { const s = document.getElementById('fgSong'); const i = [...s.options].findIndex(o => o.textContent.trim() === nm); if (s.selectedIndex !== i) { s.selectedIndex = i; s.dispatchEvent(new Event('change')); } }, sch);
      for (let i = 0; i < 40 && !(await p.evaluate(() => document.querySelectorAll('#fgPages svg.fg-page .mp-n').length)); i++) await sleep(300);
      const fg = await p.evaluate(() => ({ sel: document.getElementById('fgSong').selectedOptions[0].textContent.trim(), n: document.querySelectorAll('#fgPages svg.fg-page .mp-n').length, txt: document.querySelector('#fgPages svg.fg-page').textContent.slice(0, 200) }));
      ok(fg.sel === sch && fg.n > 50 && /Ave Maria \(Schubert\)/.test(fg.txt) && /Schubert/.test(fg.txt), 'Fingerings: ' + fg.sel + ', ' + fg.n + ' notes, title block ' + fg.txt.slice(0, 60));
      await p.evaluate(() => APP.show('playalong')); await sleep(2000);
      const pa = await p.evaluate(() => ({ sel: document.getElementById('mpSong').selectedOptions[0].textContent.trim(), n: (APP.mpNotes() || []).length }));
      ok(pa.sel === sch && pa.n > 50, 'Play-along: ' + pa.sel + ', ' + pa.n + ' notes');
    }
    ok(!errs.length, lang + ': no page errors ' + JSON.stringify(errs)); await b.close();
  }
  console.log(bad ? bad + ' FAILED' : 'all passed'); process.exit(bad ? 1 : 0);
})();
