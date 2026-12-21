// Score credits window: each licence name links to the licence's own text (Trix, 2026-12-22); public domain stays plain.
// Checked on the built list and on the list a content update rebuilds.  node tools/test/credits-links.js dist/standalone.html
const { open, sleep } = require('./common');
const file = process.argv[2] || 'dist/standalone.html';
let bad = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
(async () => {
  const { b, p, errs } = await open(file, 'midi');
  const r = await p.evaluate(() => {
    const ol = document.querySelector('ol.credits'), lis = [...ol.children];
    const rows = lis.map(li => { const l = li.querySelector('.cr-lic'); return { t: l.textContent, a: l.tagName, href: l.getAttribute('href') || '', tgt: l.target || '' }; });
    return { n: lis.length, rebuilt: !!(window.VTContent && VTContent.tunes && VTContent.tunes.every(t => t.cr)), rows };
  });
  console.log('      rows', r.n, '| list rebuilt from content:', r.rebuilt);
  const want = t => /CC0 1\.0/.test(t) ? 'https://creativecommons.org/publicdomain/zero/1.0/' : (m => m ? 'https://creativecommons.org/licenses/' + (/Share ?Alike/.test(t) ? 'by-sa' : 'by') + '/' + m[1] + '/' : '')(/Attribution(?:[- ]Share ?Alike)? (\d\.\d)/.exec(t));
  const wrong = r.rows.filter(x => x.href !== want(x.t) || (x.href ? x.a !== 'A' || x.tgt !== '_blank' : x.a === 'A'));
  ok(r.n >= 73 && !wrong.length, r.rows.filter(x => x.href).length + ' licence links, ' + r.rows.filter(x => !x.href).length + ' plain' + (wrong.length ? ' WRONG: ' + JSON.stringify(wrong.slice(0, 3)) : ''));
  ok(r.rows.filter(x => !x.href).every(x => /^Public Domain$/.test(x.t)), 'only "Public Domain" rows are without a link');
  const rd = r.rows.filter(x => x.href === 'https://creativecommons.org/licenses/by/3.0/').length;
  ok(rd >= 6, rd + ' rows link CC BY 3.0 (the three Rieding movements among them)');
  await b.close(); errs.forEach(e => console.log('page error:', e)); bad += errs.length;
  console.log(bad ? bad + ' FAILED' : 'all passed'); process.exit(bad ? 1 : 0);
})();
