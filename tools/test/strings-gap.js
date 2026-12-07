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
  ok(/\(first use\)$/.test(await p.evaluate(() => document.getElementById('stSinceT').textContent)), 'E never logged: practice total counted from first use');
  ok(/^Strings not logged yet: counted as put on when you first used the app/.test(note), 'note: ' + note);
  // Trix's exact steps: delete the history entry with its own button (a second tap deletes): back to the full assumed set
  await p.click('.st-hist summary'); await p.click('.st-hist [data-act="install"]'); await sleep(200);
  await p.click('#stDlgDel'); await p.click('#stDlgDel'); await sleep(200);
  const rows = await p.evaluate(() => [...document.querySelectorAll('.st-each li')].map(l => l.innerText.replace(/\s+/g, ' ')).join(' | '));
  ok((await p.evaluate(() => APP.strings.data().installs.length)) === 0 && !/Missing/.test(rows) && (rows.match(/Not logged yet/g) || []).length === 4 && !(await p.$('.st-hist')), 'history entry deleted with its button: ' + rows.slice(0, 120));
  await p.click('.st-each li[data-st="E"]'); await sleep(200);
  ok((await p.inputValue('#stfWhen')) === 'unknown', 'E dialog opens on Don’t remember');
  await p.click('#stDlgSave'); await sleep(200);
  ok((await p.evaluate(() => APP.strings.data().installs.length)) === 0, 'saving E unchanged writes nothing');
  console.log(out.join('\n') + '\nerrors ' + (errs.join('; ') || 'none')); await b.close(); process.exit(bad || errs.length ? 1 : 0);
})();
