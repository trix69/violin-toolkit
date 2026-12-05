// A string with no logged change (e.g. its history entry deleted) is assumed from first use, never "Missing" (Trix 2026-12-06)
// node tools/test/strings-gap.js dist/standalone.html
const { open, sleep } = require('./common.js');
(async () => {
  const { b, p, errs } = await open(process.argv[2], 'strings', { init: true }); let bad = 0; const out = [];
  const ok = (c, m) => { if (!c) bad++; out.push((c ? 'ok   ' : 'FAIL ') + m); };
  const row = st => p.evaluate(s => document.querySelector('.st-each li[data-st="' + s + '"]').innerText.replace(/\s+/g, ' ').trim(), st);
  await p.click('.st-card [data-act="strings"]'); await sleep(200);
  await p.uncheck('.st-pick input[value="E"]'); await p.click('#stDlgSave'); await sleep(200);
  const e = await row('E'), g = await row('G'), note = await p.evaluate(() => (document.querySelector('.st-assumed') || {}).innerText || '');
  ok(!/Missing/.test(e) && /Not logged yet/.test(e) && /change date not known/.test(e) && /Due around/.test(e), 'E not changed: ' + e);
  ok(/changed \d\d\/\d{4}/.test(g) && !/Not logged/.test(g), 'G changed today: ' + g);
  ok(/^Strings not logged yet: counted as put on when you first used the app/.test(note), 'note: ' + note);
  // delete every history entry: back to the full assumed set
  await p.evaluate(() => { const d = APP.strings.data(); d.installs.length = 0; }); await p.evaluate(() => APP.strings.render && APP.strings.render());
  await p.click('.st-each li[data-st="E"]'); await sleep(200);
  ok((await p.inputValue('#stfWhen')) === 'unknown', 'E dialog opens on Don’t remember');
  await p.click('#stDlgSave'); await sleep(200);
  ok((await p.evaluate(() => APP.strings.data().installs.length)) === 0, 'saving E unchanged writes nothing');
  console.log(out.join('\n') + '\nerrors ' + (errs.join('; ') || 'none')); await b.close(); process.exit(bad || errs.length ? 1 : 0);
})();
