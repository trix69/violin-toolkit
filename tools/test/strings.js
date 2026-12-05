// String Tracker screen (milestone 1): node tools/test/strings.js dist/standalone.html [shotDir]
// acceptance checks: 30-days-ago install + 10 h matches the formula; changing strings retires the old set and keeps it;
// data survives a reload; no network requests from the tool; every text on the page in Chinese too.
const { open, sleep } = require('./common.js'), F = require('../../src/strings-forecast.js');
const shots = process.argv[3];
(async () => {
  const { b, p, errs } = await open(process.argv[2], 'strings'); let bad = 0; const out = [];
  const ok = (c, msg) => { if (!c) bad++; out.push((c ? 'ok   ' : 'FAIL ') + msg); };
  const reqs = []; p.on('request', r => { if (!r.url().startsWith('file:') && !r.url().startsWith('data:')) reqs.push(r.url()); });
  const txt = sel => p.evaluate(s => { const e = document.querySelector(s); return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; }, sel);
  ok(await p.evaluate(() => !document.getElementById('view-strings').hidden), 'opens from #strings');
  ok(/No strings logged yet/.test(await txt('.st-card')), 'first use: one default instrument, no strings: ' + await txt('.st-card h4'));

  // log strings dated 30 days ago through the window
  const today = await p.evaluate(() => STRF.dayKey(new Date())), inst = F.addDays(today, -30);
  await p.click('.st-card [data-act="strings"]'); await sleep(200);
  await p.click('#stDlgSave'); await sleep(150);
  ok(/brand or a set name/.test(await txt('#stErr')), 'empty brand and set: ' + await txt('#stErr'));
  await p.fill('#stfBrand', 'Thomastik'); await p.fill('#stfSet', 'Dominant'); await p.fill('#stfDate', inst);
  await p.click('#stDlgSave'); await sleep(200);
  ok(await p.evaluate(() => document.getElementById('stDlg').hidden), 'saved and closed');
  // 10 h of practice: 30 sessions of 20 min, one a day
  await p.evaluate(t => { for (let i = 0; i < 30; i++) { const d = STRF.addDays(t, -i).split('-'); APP.strings.addSession({ startedAt: new Date(+d[0], d[1] - 1, +d[2], 6).getTime(), durationMinutes: 20, source: 'tuner' }); } APP.strings.reload(); }, today);
  const card = await txt('.st-card'), due = F.addMonths(inst, 6), MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const dueTxt = +due.slice(8) + ' ' + MON[+due.slice(5, 7) - 1] + ' ' + due.slice(0, 4), span = F.diffDays(inst, due), wear = Math.max(10 / 300, 30 / span);
  ok(card.includes('10 h of 300 h') && card.includes('on for 30 days') && card.includes('Due around ' + dueTxt) && card.includes('Fresh'), '30 days + 10 h: ' + card.slice(0, 120));
  const bar = await p.evaluate(() => document.querySelector('.st-bar').getAttribute('aria-label'));
  ok(bar === Math.round(wear * 100) + '% worn', 'wear bar ' + bar + ' (formula ' + (wear * 100).toFixed(1) + '%)');
  ok((await txt('#stToday')) === '20 min' && (await txt('#stWeek')) === '2 h 20 min' && (await txt('#stAvg')) === '20 min', 'totals ' + [await txt('#stToday'), await txt('#stWeek'), await txt('#stAvg')].join(' / '));
  if (shots) await p.screenshot({ path: shots + '/strings-en.png', fullPage: true });

  // change only the E string, then the whole set
  await p.click('.st-card [data-act="strings"]'); await sleep(200);
  for (const s of ['A', 'D', 'G']) await p.click('.st-pick label.st-s' + s);
  await p.fill('#stfBrand', 'Pirastro'); await p.fill('#stfSet', 'Gold E'); await p.click('#stDlgSave'); await sleep(200);
  ok((await p.evaluate(() => document.querySelectorAll('.st-on li').length)) === 2, 'single E change: two sets on: ' + await txt('.st-on'));
  await p.click('.st-card [data-act="strings"]'); await sleep(200);
  await p.fill('#stfBrand', 'Thomastik'); await p.fill('#stfSet', 'Vision'); await p.click('#stDlgSave'); await sleep(200);
  const d1 = await p.evaluate(() => APP.strings.data());
  ok(d1.installs.length === 3 && d1.installs.filter(x => x.retiredAt === today).length === 2 && d1.installs.filter(x => !x.retiredAt).length === 1, 'full change: old two retired today, history kept (' + d1.installs.length + ')');
  ok(/Fresh/.test(await txt('.st-badge')) && (await txt('.st-line')).startsWith('0.3 h of 300 h'), 'new set: ' + await txt('.st-line'));

  // manual practice: validation, add, edit, delete
  await p.click('#stAddSess'); await sleep(200); await p.fill('#stfMin', '0'); await p.click('#stDlgSave'); await sleep(100);
  ok(/1 to 600/.test(await txt('#stErr')), 'minutes check');
  await p.fill('#stfMin', '45'); await p.click('#stDlgSave'); await sleep(200);
  ok((await txt('#stToday')) === '1 h 5 min', 'added 45 min today: ' + await txt('#stToday'));
  await p.click('#stSess li:first-child .st-item'); await sleep(200); await p.fill('#stfMin', '50'); await p.click('#stDlgSave'); await sleep(200);
  await p.click('#stSess li:first-child .st-item'); await sleep(200); await p.click('#stDlgDel'); await sleep(80);
  ok(!(await p.evaluate(() => document.getElementById('stDlg').hidden)) && /Tap again/.test(await txt('#stDlgDel')), 'delete asks for a second tap');
  await p.click('#stDlgDel'); await sleep(200);
  ok((await txt('#stToday')) === '20 min', 'deleted: today ' + await txt('#stToday'));

  // a second instrument; settings range
  await p.click('#stAddInst'); await sleep(200); await p.fill('#stfName', 'School violin'); await p.selectOption('#stfSize', '3/4'); await p.click('#stDlgSave'); await sleep(200);
  ok((await p.evaluate(() => document.querySelectorAll('.st-card').length)) === 2, 'two instruments');
  await p.fill('#stLife', '50'); await p.press('#stLife', 'Tab'); await sleep(150);
  ok((await p.inputValue('#stLife')) === '100', 'string life clamps to 100');
  await p.fill('#stLife', '300'); await p.press('#stLife', 'Tab'); await sleep(150);

  // reload: everything still there
  const before = JSON.stringify(await p.evaluate(() => APP.strings.data()));
  await p.reload(); await sleep(1500);
  const after = JSON.stringify(await p.evaluate(() => { APP.show('strings'); return APP.strings.data(); }));
  ok(before === after, 'reload keeps all data (' + before.length + ' bytes)');

  // Chinese: no English left except what the user typed and the string letters / sizes
  await p.evaluate(() => I18N.set('zh')); await sleep(300);
  await p.evaluate(() => document.querySelectorAll('.st-hist').forEach(d => d.open = true));
  const zhText = await p.evaluate(() => document.getElementById('view-strings').innerText + ' ' + document.getElementById('ttl-strings').innerText);
  const left = (zhText.replace(/Thomastik|Pirastro|Dominant|Vision|Gold E|School violin/g, '').match(/[A-Za-z]{2,}/g) || []);
  ok(!left.length, 'Chinese page: English words left: ' + (left.join(' ') || 'none'));
  await p.click('.st-card [data-act="strings"]'); await sleep(200);
  const dz = await p.evaluate(() => document.getElementById('stDlgCard').innerText);
  ok(!(dz.match(/[A-Za-z]{2,}/g) || []).length, 'Chinese window: ' + dz.replace(/\s+/g, ' ').slice(0, 60));
  await p.keyboard.press('Escape'); await sleep(150);
  if (shots) await p.screenshot({ path: shots + '/strings-zh.png', fullPage: true });
  ok(!reqs.length, 'network requests: ' + (reqs.join(' ') || 'none'));
  console.log(out.join('\n') + '\nerrors ' + (errs.join('; ') || 'none'));
  await b.close(); process.exit(bad || errs.length ? 1 : 0);
})();
