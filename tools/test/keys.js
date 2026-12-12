// Copy keys (Trix, 2026-12-12): dump every text node and the four text attributes of the page in each state, en and zh,
// so a key migration can be compared line by line with the build before it.
// node tools/test/keys.js <page.html> <out.txt>         -> writes the dump, prints the counts
// node tools/test/keys.js --diff <a.txt> <b.txt>        -> prints the differing lines and their number
const fs = require('fs');
if (process.argv[2] === '--diff') {
  const a = fs.readFileSync(process.argv[3], 'utf8').split('\n'), b = fs.readFileSync(process.argv[4], 'utf8').split('\n');
  const ca = new Map(), cb = new Map(); a.forEach(l => ca.set(l, (ca.get(l) || 0) + 1)); b.forEach(l => cb.set(l, (cb.get(l) || 0) + 1));   // duplicates count
  let n = 0;
  for (const [l, c] of ca) { const d = c - (cb.get(l) || 0); if (d > 0) { n += d; if (n <= 40) console.log('- ' + (d > 1 ? d + 'x ' : '') + l); } }
  for (const [l, c] of cb) { const d = c - (ca.get(l) || 0); if (d > 0) { n += d; if (n <= 40) console.log('+ ' + (d > 1 ? d + 'x ' : '') + l); } }
  console.log('lines ' + a.length + ' / ' + b.length + ' | differing ' + n); process.exit(n ? 1 : 0);
}
const pw = require('playwright'), path = require('path'); const sleep = ms => new Promise(r => setTimeout(r, ms));
// VT_LS=<file.json> {key: value}: localStorage items set before each load (e.g. a promoted content pack, tools/test/copy-override.js)
const LS = process.env.VT_LS ? JSON.parse(fs.readFileSync(process.env.VT_LS, 'utf8')) : null;
const STATES = ['start', 'settings', 'tuner', 'board', 'metronome', 'symbols', 'midi', 'fingering', 'playalong', 'strings'];
(async () => {
  const b = await pw.chromium.launch(), out = [], errs = []; let nodes = 0, attrs = 0, keyedEl = 0, keyedAt = 0, stray = 0; const distinct = new Set();
  for (const lang of ['en', 'zh']) for (const st of STATES) {
    const c = await b.newContext({ viewport: { width: 402, height: 874 } }); const p = await c.newPage();
    p.on('pageerror', e => errs.push(st + ' ' + lang + ': ' + e.message));
    await c.route(/version|workers\.dev|github\.io/, rt => rt.abort());
    if (LS) await p.addInitScript(ls => { for (const k in ls) localStorage.setItem(k, ls[k]); }, LS);
    await p.addInitScript(l => { localStorage.setItem('violin-tips-seen', '["*"]'); localStorage.setItem('violin-pp', '9999-12-31'); localStorage.setItem('violin-lang', l); localStorage.setItem('violin-first', '2026-01-01'); }, lang);
    const hash = st === 'start' ? '' : st === 'settings' ? '#tuner' : st === 'playalong' ? '#fingering' : '#' + st;
    await p.goto('file://' + path.resolve(process.argv[2]) + hash); await sleep(1200);
    if (st === 'settings') await p.click('#openSettings');
    if (st === 'playalong') await p.evaluate(() => { const t = document.querySelector('.tab[data-view="playalong"], [data-view="playalong"]'); if (t) t.click(); });
    await sleep(700);
    const d = await p.evaluate(() => {
      const r = [], A = ['aria-label', 'title', 'placeholder', 'data-label'];
      const where = el => { let s = el.tagName.toLowerCase() + (el.id ? '#' + el.id : ''); let q = el; while (q && !q.id && q.parentElement) { q = q.parentElement; if (q.id) s = q.id + '>' + s; } return s; };
      const vis = el => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode: n => n.nodeType === 1 && /^(SCRIPT|STYLE)$/.test(n.nodeName) ? 2 : 1 });
      let n; while ((n = w.nextNode())) {
        if (n.nodeType === 3) { const t = n.nodeValue.replace(/\s+/g, ' ').trim(); if (t && !n.parentElement.closest('svg.fg-page, .mp-score, #fgPages')) r.push(['t', where(n.parentElement), vis(n.parentElement) ? 'v' : 'h', t]); }
        else A.forEach(a => { const v = n.getAttribute(a); if (v && v.trim()) r.push(['a:' + a, where(n), vis(n) ? 'v' : 'h', v.trim()]); });
      }
      return r;
    });
    const kk = await p.evaluate(() => ({ el: document.querySelectorAll('[data-vt]').length, at: document.querySelectorAll('[data-vt-aria],[data-vt-title],[data-vt-ph],[data-vt-label]').length, stray: (window.VTCopy && VTCopy.stray) || 0 }));
    keyedEl = Math.max(keyedEl, kk.el); keyedAt = Math.max(keyedAt, kk.at); stray += kk.stray;
    d.forEach(x => { out.push([lang, st].concat(x).join('|')); if (x[0] === 't') nodes++; else attrs++; distinct.add(x[3]); });
    await c.close();
  }
  await b.close();
  fs.writeFileSync(process.argv[3], out.join('\n'));
  console.log('states ' + STATES.length + ' x en/zh | text nodes ' + nodes + ' | attributes ' + attrs + ' | distinct strings ' + distinct.size + ' | keyed elements ' + keyedEl + ', keyed attribute holders ' + keyedAt + ' | keyed nodes left to DICT ' + stray + ' | page errors ' + (errs.join('; ') || 'none'));
})();
