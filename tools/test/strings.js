// String Tracker screen: node tools/test/strings.js dist/standalone.html [shotDir]
// One violin; strings G D A E left to right; brand and set name optional; last string change = MM/YYYY or "Don't remember".
// Acceptance: the card matches the forecast formula; changing strings retires the old set and keeps it; data survives a
// reload; no network requests; every text in Chinese too.
const { open, sleep } = require('./common.js'), F = require('../../src/strings-forecast.js');
const shots = process.argv[3];
(async () => {
  const { b, p, errs } = await open(process.argv[2], 'strings', { init: true }); let bad = 0; const out = [];
  const ok = (c, msg) => { if (!c) bad++; out.push((c ? 'ok   ' : 'FAIL ') + msg); };
  const reqs = []; p.on('request', r => { if (!r.url().startsWith('file:') && !r.url().startsWith('data:')) reqs.push(r.url()); });
  const txt = sel => p.evaluate(s => { const e = document.querySelector(s); return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; }, sel);
  const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  ok(await p.evaluate(() => !document.getElementById('view-strings').hidden), 'opens from #strings');
  ok(/No strings logged yet/.test(await txt('.st-card')) && (await p.evaluate(() => document.querySelectorAll('.st-card').length)) === 1 && !(await p.$('#stAddInst')), 'one violin, no Add instrument');

  // the window: G D A E, "Don't remember" first and chosen, MM/YYYY months, nothing required but a string
  await p.click('.st-card [data-act="strings"]'); await sleep(200);
  const pick = await p.evaluate(() => [...document.querySelectorAll('.st-pick b')].map(x => x.textContent).join(''));
  const opts = await p.evaluate(() => [...document.querySelectorAll('#stfWhen option')].map(o => o.textContent));
  ok(pick === 'GDAE', 'string order ' + pick);
  ok(opts[0] === 'Don’t remember' && (await p.inputValue('#stfWhen')) === 'unknown' && /^\d{2}\/\d{4}$/.test(opts[1]) && opts.length === 26, 'last change: ' + opts.slice(0, 3).join(' | ') + ' … ' + opts.length);
  await p.click('#stDlgSave'); await sleep(200);
  ok(await p.evaluate(() => document.getElementById('stDlg').hidden), 'saved with no brand, set name or date');
  const fo = await p.evaluate(() => APP.strings.data().firstOpened), want = await p.evaluate(() => STRF.addDays(STRF.dayKey(new Date()), -40));
  ok(fo === want && /counted from first use/.test(await txt('.st-line')) && (await p.evaluate(() => APP.strings.data().installs[0].installedAt)) === fo, 'Don’t remember = first use (earliest practice day ' + want + '): ' + await txt('.st-line'));

  // 10 h logged, then edit the entry to the month of 30 days ago
  const today = await p.evaluate(() => STRF.dayKey(new Date())), m30 = F.addDays(today, -30).slice(0, 7);
  await p.evaluate(t => { for (let i = 0; i < 30; i++) { const d = STRF.addDays(t, -i).split('-'); APP.strings.addSession({ startedAt: new Date(+d[0], d[1] - 1, +d[2], 6).getTime(), durationMinutes: 20, source: 'tuner' }); } APP.strings.reload(); }, today);
  await p.evaluate(() => document.querySelector('.st-hist').open = true);
  await p.click('.st-hist .st-item'); await sleep(200);
  await p.selectOption('#stfWhen', m30);
  const brands = await p.evaluate(() => [...document.querySelectorAll('#stfBrands .st-tile')].map(t => t.querySelector('span').textContent + (t.querySelector('svg') ? '' : ' (no picture)')));
  ok(brands.length === 7 && brands[6] === 'Other' && !brands.some(x => /no picture/.test(x)) && (await p.evaluate(() => document.getElementById('stfSetF').hidden)), 'brand pictures: ' + brands.join(', '));
  await p.click('#stfBrands [data-brand="Thomastik-Infeld"]'); await sleep(80);
  const sets = await p.evaluate(() => [...document.querySelectorAll('#stfSets .st-tile')].map(t => t.querySelector('span').textContent));
  ok(sets.join('|') === 'Dominant|Dominant Pro|Vision|Peter Infeld|Spirocore|Other', 'Thomastik sets: ' + sets.join(', '));
  await p.click('#stfSets [data-set="ti-dominant"]'); await p.click('#stDlgSave'); await sleep(200);
  const d0 = await p.evaluate(() => APP.strings.data()), f = F.forecast({ instrumentId: d0.instruments[0].id, installs: d0.installs, sessions: d0.sessions, settings: d0.settings, today });
  const card = await txt('.st-card'), due = MON[+f.dueDate.slice(5, 7) - 1] + ' ' + f.dueDate.slice(0, 4), mm = m30.slice(5) + '/' + m30.slice(0, 4);
  ok(d0.installs[0].installedAt === m30 + '-01' && card.includes(Math.round(f.hoursUsed * 10) / 10 + ' h practised') && card.includes('on for ' + f.worst.daysOn + ' days') && card.includes('Due around ' + due) && card.includes('since ' + mm),
    'month chosen: ' + card.slice(0, 140));
  const bar = await p.evaluate(() => document.querySelector('.st-bar').getAttribute('aria-label'));
  ok(bar === Math.round(f.wear * 100) + '% worn', 'wear bar ' + bar + ' (formula ' + (f.wear * 100).toFixed(1) + '%)');
  ok((await txt('#stToday')) === '20 min' && (await txt('#stWeek')) === '2 h 20 min' && (await txt('#stAvg')) === '20 min', 'totals ' + [await txt('#stToday'), await txt('#stWeek'), await txt('#stAvg')].join(' / '));

  // change only the E string (this month), then the whole set
  const thisM = today.slice(0, 7);
  await p.click('.st-card [data-act="strings"]'); await sleep(200);
  for (const s of ['G', 'D', 'A']) await p.click('.st-pick label.st-s' + s);
  await p.selectOption('#stfWhen', thisM); await p.click('#stDlgSave'); await sleep(200);
  const on = await p.evaluate(() => [...document.querySelectorAll('.st-on li')].map(li => li.innerText.replace(/\s+/g, ' ')));
  ok(on.length === 2 && on.some(x => /^Do ?G ?D ?A ?Thomastik-Infeld Dominant/.test(x)) && on.some(x => /^\? ?E ?since/.test(x)), 'single E change: ' + on.join(' / '));
  ok((await p.evaluate(() => APP.strings.data().installs[0].productId)) === 'ti-dominant', 'catalogue set saved by id');
  await p.click('.st-card [data-act="strings"]'); await sleep(200);
  await p.selectOption('#stfWhen', thisM); await p.click('#stfBrands [data-brand="other"]'); await sleep(80);
  ok(await p.evaluate(() => !document.getElementById('stfBrand').hidden && !document.getElementById('stfSet').hidden && document.getElementById('stfSets').hidden && document.activeElement.id === 'stfBrand'), 'Other brand: two text fields, focus in Brand');
  await p.fill('#stfBrand', 'Fiddlewire'); await p.fill('#stfSet', 'Student'); await p.click('#stDlgSave'); await sleep(200);
  const last = await p.evaluate(() => { const d = APP.strings.data(); return d.installs[d.installs.length - 1]; });
  ok(last.brand === 'Fiddlewire' && last.name === 'Student' && last.productId === null, 'typed brand and set saved: ' + last.brand + ' ' + last.name);
  await p.click('.st-card [data-act="strings"]'); await sleep(200); await p.click('#stfBrands [data-brand="Pirastro"]'); await p.click('#stfSets [data-set="other"]'); await sleep(80);
  ok(await p.evaluate(() => document.getElementById('stfBrand').hidden && !document.getElementById('stfSet').hidden), 'Other set under a brand: set name field only');
  await p.keyboard.press('Escape'); await sleep(150);
  const d1 = await p.evaluate(() => APP.strings.data());
  ok(d1.installs.length === 3 && d1.installs.filter(x => x.retiredAt === thisM + '-01').length === 2 && d1.installs.filter(x => !x.retiredAt).length === 1, 'full change: old two retired, history kept (' + d1.installs.length + ')');
  if (shots) { await p.evaluate(() => { document.querySelector('.st-hist').open = true; window.scrollTo(0, 0); }); await p.screenshot({ path: shots + '/strings-en.png', fullPage: true }); }

  // practice: no Add button, no Forecast section; a logged session can still be edited and deleted
  ok(!(await p.$('#stAddSess')) && !(await p.$('#stLife')) && !(await p.evaluate(() => /Forecast/.test(document.getElementById('view-strings').innerText))), 'no Add practice, no Forecast section');
  await p.click('#stSess li:first-child .st-item'); await sleep(200);
  ok(!(await p.$('#stfInst')), 'practice window has no instrument choice');
  await p.fill('#stfMin', '0'); await p.click('#stDlgSave'); await sleep(100);
  ok(/1 to 600/.test(await txt('#stErr')), 'minutes check');
  await p.fill('#stfMin', '45'); await p.click('#stDlgSave'); await sleep(200);
  ok((await txt('#stToday')) === '45 min', 'edited today to 45 min: ' + await txt('#stToday'));
  await p.click('#stSess li:first-child .st-item'); await sleep(200); await p.click('#stDlgDel'); await sleep(80);
  ok(/Tap again/.test(await txt('#stDlgDel')), 'delete asks for a second tap');
  await p.click('#stDlgDel'); await sleep(200);
  ok((await txt('#stToday')) === '0 min', 'deleted: today ' + await txt('#stToday'));
  await p.click('.st-card [data-act="inst"]'); await sleep(200);
  ok(!(await p.$('#stfDef')) && (await p.evaluate(() => document.getElementById('stDlgDel').hidden)), 'Edit violin: name, size, notes only');
  await p.keyboard.press('Escape'); await sleep(150);

  // reload: everything still there
  const before = JSON.stringify(await p.evaluate(() => APP.strings.data()));
  await p.reload(); await sleep(1500);
  const after = JSON.stringify(await p.evaluate(() => { APP.show('strings'); return APP.strings.data(); }));
  ok(before === after, 'reload keeps all data (' + before.length + ' bytes)');

  // Chinese: no English left except what the user typed
  await p.evaluate(() => I18N.set('zh')); await sleep(300);
  await p.evaluate(() => document.querySelectorAll('.st-hist').forEach(d => d.open = true));
  const zhText = await p.evaluate(() => document.getElementById('view-strings').innerText + ' ' + document.getElementById('ttl-strings').innerText);
  const left = (zhText.replace(/Thomastik-Infeld|Dominant|Fiddlewire|Student/g, '').match(/[A-Za-z]{2,}/g) || []);
  ok(!left.length, 'Chinese page: English words left: ' + (left.join(' ') || 'none'));
  await p.click('.st-card [data-act="strings"]'); await sleep(200);
  await p.click('#stfBrands [data-brand="Pirastro"]'); await sleep(80);
  const dz = await p.evaluate(() => { const c = document.getElementById('stDlgCard').cloneNode(true); c.querySelectorAll('svg').forEach(x => x.remove()); document.body.appendChild(c); const t = c.innerText; c.remove(); return t; });
  ok(!(dz.replace(/Thomastik-Infeld|Pirastro|D'Addario|Larsen|Warchal|Corelli|Evah Pirazzi Gold|Evah Pirazzi|Obligato|Tonica|Passione|Chromcor/g, '').match(/[A-Za-z]{2,}/g) || []).length, 'Chinese window: ' + dz.replace(/\s+/g, ' ').slice(0, 60));
  if (shots) await p.screenshot({ path: shots + '/strings-zh-dlg.png' });
  await p.keyboard.press('Escape'); await sleep(150);
  ok(!reqs.length, 'network requests: ' + (reqs.join(' ') || 'none'));
  console.log(out.join('\n') + '\nerrors ' + (errs.join('; ') || 'none'));
  await b.close(); process.exit(bad || errs.length ? 1 : 0);
})();
