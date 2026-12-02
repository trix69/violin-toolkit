// Fingerings print on iPhone/iPad Safari (Trix): Safari keeps header/footer margins, so exact A4 pages spilled onto
// an extra sheet. Simulate those margins with page.pdf and count sheets: iPhone UA (fit) = page count; desktop = exact A4.
const pw = require('playwright'), path = require('path'); const sleep = ms => new Promise(r => setTimeout(r, ms));
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
(async () => {
  const b = await pw.chromium.launch(); const out = [];
  for (const [ua, label] of [[IPHONE, 'iPhone Safari'], [null, 'desktop']]) for (const tune of ['Twinkle', 'Canon']) {
    const c = await b.newContext(Object.assign({ viewport: { width: 402, height: 874 } }, ua ? { userAgent: ua } : {})); const p = await c.newPage();
    await p.addInitScript(() => { localStorage.setItem('violin-tips-seen', '["*"]'); localStorage.setItem('violin-pp', '9999-12-31'); window.print = () => { window.__printed = 1; }; });
    await p.goto('file://' + path.resolve(process.argv[2]) + '#fingering'); await sleep(1500);
    await p.evaluate(t => { const s = document.getElementById('fgSong'); const i = Array.from(s.options).findIndex(o => o.textContent.indexOf(t) === 0); s.selectedIndex = i; s.dispatchEvent(new Event('change')); }, tune); await sleep(5000);
    const pages = await p.evaluate(() => document.querySelectorAll('#fgPages .fg-page').length);
    await p.click('#fgPdf'); await sleep(300);
    const cls = await p.evaluate(() => document.documentElement.className);
    await p.addStyleTag({ content: '@media print { @page { margin: 0.5in 0.25in !important; } }' });   /* what Safari does: its margins win */
    const pdf = await p.pdf({ format: 'A4', margin: { top: '0.5in', bottom: '0.5in', left: '0.25in', right: '0.25in' }, preferCSSPageSize: false });
    const sheets = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
    out.push(label + ' ' + tune + ': ' + pages + ' page(s) -> ' + sheets + ' sheet(s) with Safari-like margins' + (/fg-print-fit/.test(cls) ? ' [fit]' : '') + (sheets === pages ? ' ok' : ' SPILLS'));
    await c.close();
  }
  console.log(out.join('\n')); await b.close();
})();
