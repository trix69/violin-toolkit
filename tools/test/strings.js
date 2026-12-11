// String Tracker screen: node tools/test/strings.js dist/standalone.html [shotDir]
// One violin; strings G D A E left to right; brand and set name optional; last string change = MM/YYYY or "Don't remember".
// Acceptance: the card matches the forecast formula; changing strings retires the old set and keeps it; data survives a
// reload; no network requests; every text in Chinese too.
const { open, sleep } = require('./common.js'), F = require('../../src/strings-forecast.js');
const shots = process.argv[3];
const CATN = (() => { const c = require('../../src/strings-catalogue.json'); return [...c.brands.map(b => b.brand), ...c.sets.map(x => x.line), 'Thomastik', 'Pirastro', 'Prelude', 'Chromcor', 'Eudoxa', 'Oliv', 'Dominant', 'Evah Pirazzi', 'Perlon', 'hydronalium'].sort((a, b) => b.length - a.length); })();
const noNames = t => CATN.reduce((x, n) => x.split(n).join(''), t).replace(/D[’']Addario/g, '');
(async () => {
  const { b, p, errs } = await open(process.argv[2], 'strings', { init: true }); let bad = 0; const out = [];
  const ok = (c, msg) => { if (!c) bad++; out.push((c ? 'ok   ' : 'FAIL ') + msg); };
  const reqs = []; p.on('request', r => { if (!r.url().startsWith('file:') && !r.url().startsWith('data:')) reqs.push(r.url()); });
  const txt = sel => p.evaluate(s => { const e = document.querySelector(s); return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; }, sel);
  const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  ok(await p.evaluate(() => !document.getElementById('view-strings').hidden), 'opens from #strings');
  const first = await txt('.st-card'), fo0 = await p.evaluate(() => APP.strings.data().firstOpened);
  ok(/Not logged yet/.test(first) && /counted as a full set put on when you first used the app \(\d+ \w+ \d{4}\)/.test(first) && !(await p.$('.st-card .st-head .st-badge')) && !(await p.$('.st-card > .st-bar')) && !(await p.$('.st-line')) && (await p.evaluate(() => document.querySelectorAll('.st-card').length)) === 1 && !(await p.$('#stAddInst')) && !(await p.evaluate(() => APP.strings.data().installs.length)), 'nothing logged: a set assumed from first use (' + fo0 + '), not stored: ' + first.slice(0, 160));
  { const MO = ['January','February','March','April','May','June','July','August','September','October','November','December'];
    const rows = await p.evaluate(() => [...document.querySelectorAll('.st-each-due')].map(e => e.innerText.replace(/\s+/g, ' ')));
    const de = F.addDays(fo0, Math.round(6 * 365.25 / 12)), dg = F.addDays(fo0, Math.round(12 * 365.25 / 12)), lab = k => 'Due around ' + MO[+k.slice(5, 7) - 1] + ' ' + k.slice(0, 4);
    const whens = await p.evaluate(() => [...document.querySelectorAll('.st-each-when')].map(e => e.textContent));
    ok(!(await p.$('p.st-due')) && rows.length === 4 && rows.every(r => r === 'Fresh') && whens.slice(0, 3).every(r => r === lab(dg)) && whens[3] === lab(de), 'type rule (1.59), nothing logged = steel: G D A ' + whens[0] + ', E ' + whens[3] + ' (12 and 6 months after first use)'); }

  // Change strings: G D A E, no date (a change logged today)
  await p.click('.st-card [data-act="strings"]'); await sleep(200);
  const pick = await p.evaluate(() => [...document.querySelectorAll('.st-pick b')].map(x => x.textContent).join(''));
  ok(pick === 'GDAE' && !(await p.$('#stfWhen')), 'Change strings: ' + pick + ', no date field');
  await p.keyboard.press('Escape'); await sleep(150);
  await p.click('.st-card [data-act="inst"]'); await sleep(200);
  ok(!(await p.$('#stfWhen')), 'Edit violin: no Last string change (Trix)');
  await p.keyboard.press('Escape'); await sleep(150);

  // a string's row: its last change and brand (Trix); saving it unchanged writes nothing
  await p.click('.st-each li[data-st="G"]'); await sleep(200);
  const opts = await p.evaluate(() => [...document.querySelectorAll('#stfWhen option')].map(o => o.textContent));
  ok((await txt('#stDlgTitle')) === 'G string' && opts[0] === 'Don’t remember' && (await p.inputValue('#stfWhen')) === 'unknown' && /^\d{2}\/\d{4}$/.test(opts[1]) && opts.length === 26 && !!(await p.$('#stfBrands')), 'G row: last change ' + opts.slice(0, 3).join(' | ') + ' … ' + opts.length + ', brand pictures');
  const brands = await p.evaluate(() => [...document.querySelectorAll('#stfBrands .st-tile')].map(t => t.querySelector('span').textContent + (t.querySelector('svg') ? '' : ' (no picture)')));
  ok(brands.length === require('../../src/strings-catalogue.json').brands.length + 1 && brands[brands.length - 1] === 'Other' && !brands.some(x => /no picture/.test(x)) && (await p.evaluate(() => document.getElementById('stfSetF').hidden)), 'brand pictures: ' + brands.join(', '));
  await p.click('#stDlgSave'); await sleep(200);
  const fo = await p.evaluate(() => APP.strings.data().firstOpened), want = await p.evaluate(() => STRF.addDays(STRF.dayKey(new Date()), -40));
  ok(fo === want && /first used the app/.test(await txt('.st-assumed')) && (await p.evaluate(() => APP.strings.data().installs.length)) === 0, 'unchanged: nothing saved, still the assumed set from first use (' + want + ')');

  // 10 h logged; G, D and A rows: this month, Thomastik-Infeld Dominant. Always after first use (40 days ago); the month of
  // 30 days ago tied with or came before first use from the 11th of a month on, and the checks below expect E (first use) earliest
  const today = await p.evaluate(() => STRF.dayKey(new Date())), m30 = today.slice(0, 7);
  await p.evaluate(t => { const u = JSON.parse(localStorage.getItem('violin-usage') || '{}'); for (let i = 0; i < 30; i++) u[STRF.addDays(t, -i)] = 1200; localStorage.setItem('violin-usage', JSON.stringify(u)); APP.strings.reload(); }, today);
  for (const st of ['G', 'D', 'A']) {
    await p.click('.st-each li[data-st="' + st + '"]'); await sleep(200); await p.selectOption('#stfWhen', m30);
    await p.click('#stfBrands [data-brand="Thomastik-Infeld"]'); await sleep(80);
    if (st === 'G') { const sets = await p.evaluate(() => [...document.querySelectorAll('#stfSets .st-tile')].map(t => t.querySelector('span').textContent)); ok(sets.join('|') === require('../../src/strings-catalogue.json').sets.filter(x => x.brand === 'Thomastik-Infeld').map(x => x.line).concat('Other').join('|'), 'Thomastik sets: ' + sets.join(', ')); }
    await p.click('#stfSets [data-set="ti-dominant"]'); await p.click('#stDlgSave'); await sleep(200);
  }
  const cur0 = await p.evaluate(() => { const d = APP.strings.data(), c = STRF.current(d.installs, d.instruments[0].id); return ['G', 'D', 'A', 'E'].map(s => [c[s].strings.join(''), c[s].when, c[s].installedAt, c[s].productId].join(' ')); });
  ok(cur0.slice(0, 3).every((x, n) => x === 'GDA'[n] + ' month ' + m30 + '-01 ti-dominant') && /^E unknown /.test(cur0[3]), 'each row split off on its own: ' + cur0.join(' / '));
  await p.evaluate(() => document.querySelector('.st-hist').open = true);
  await p.click('.st-hist .st-item'); await sleep(200);
  ok(!(await p.$('#stfWhen')) && (await txt('#stfDate')) === m30.slice(5) + '/' + m30.slice(0, 4) && (await p.evaluate(() => document.getElementById('stfDate').tagName)) === 'OUTPUT', 'history entry: change date shown read only (' + await txt('#stfDate') + ')');
  await p.keyboard.press('Escape'); await sleep(150);
  await p.click('.st-card [data-act="strings"]'); await sleep(200);
  ok(!(await p.$('#stfDate')), 'Change strings (a new change): no date shown');
  await p.keyboard.press('Escape'); await sleep(150);
  const d0 = await p.evaluate(() => APP.strings.data()), us = await p.evaluate(() => JSON.parse(localStorage.getItem('violin-usage'))), f = F.forecast({ coreOf: x => { const c = require('../../src/strings-catalogue.json').sets.find(q => q.id === x.productId); return c ? c.coreType : x.core || null; }, instrumentId: d0.instruments[0].id, installs: d0.installs, sessions: Object.keys(us).map(k => { const q = k.split('-'); return { instrumentId: d0.instruments[0].id, startedAt: new Date(+q[0], q[1] - 1, +q[2], 12).getTime(), durationMinutes: us[k] / 60 }; }), settings: d0.settings, today });
  const card = await txt('.st-card'), due = MON[+f.dueDate.slice(5, 7) - 1] + ' ' + f.dueDate.slice(0, 4), mm = m30.slice(5) + '/' + m30.slice(0, 4);
  ok(card.includes(Math.round(f.hoursUsed) + ' h practised') && card.includes('Due around ' + due) && card.includes('changed ' + mm),
    'month chosen: ' + card.slice(0, 140));
  const bar = await p.evaluate(() => document.querySelector('.st-each-bar i').style.width);
  const gw = f.parts.filter(q => q.strings.includes('G'))[0].wear;
  ok(bar === Math.min(100, Math.round(gw * 100)) + '%', 'G row wear bar ' + bar + ' (formula ' + (gw * 100).toFixed(1) + '%)');
  ok(!(await p.$('#stToday')) && !(await p.$('#stWeek')) && (await txt('#stAvg')) === '20 min', 'totals: only the daily average and the total since the strings were changed (Trix); avg ' + (await txt('#stAvg')));
  const sinceM = Math.round(Object.keys(us).filter(k => { const q = k.split('-'); return F.dayKey(new Date(+q[0], q[1] - 1, +q[2])) >= d0.firstOpened; }).reduce((a, k) => a + us[k] / 60, 0));
  const fmtM = m => m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + m % 60 + ' min' : '');
  ok((await txt('#stSinceT')) === 'Since the strings were changed (first use)' && (await txt('#stSince')) === fmtM(sinceM), 'G D A changed, E never logged: from first use: ' + (await txt('#stSinceT')) + ' ' + (await txt('#stSince')) + ' (expected ' + fmtM(sinceM) + ')');

  // change only the E string (this month), then the whole set
  const thisM = today.slice(0, 7);
  await p.click('.st-card [data-act="strings"]'); await sleep(200);
  for (const s of ['G', 'D', 'A']) await p.click('.st-pick label.st-s' + s);
  await p.click('#stDlgSave'); await sleep(200);
  const on = await p.evaluate(() => [...document.querySelectorAll('.st-each li')].map(li => { const c = li.cloneNode(true); c.querySelectorAll('svg').forEach(x => x.remove()); document.body.appendChild(c); const t = c.innerText.replace(/\s+/g, ' ').trim(); c.remove(); return t; }));
  ok(on.length === 4 && ['G', 'D', 'A'].every((st, n) => on[n].startsWith(st + ' Thomastik-Infeld Dominant changed ' + mm + ' · ' + Math.round(Object.keys(us).filter(k => k >= m30 + '-01').reduce((a, k) => a + us[k] / 3600, 0)) + ' h practised · synthetic')) && /^E Strings changed \d{2}\/\d{4} · \d+ h practised · steel Due around \w+ \d{4} Fresh/.test(on[3]), 'each string on its own: ' + on.join(' / '));
  ok((await p.evaluate(() => APP.strings.data().installs.filter(x => x.productId === 'ti-dominant').length)) === 3, 'catalogue set saved by id');
  ok((await txt('#stSinceT')) === 'Since the strings were changed (' + mm + ')', 'E changed today, G D A earlier: counted from the earliest change: ' + (await txt('#stSinceT')));
  await p.click('.st-card [data-act="strings"]'); await sleep(200);
  await p.click('#stfBrands [data-brand="other"]'); await sleep(80);
  ok(await p.evaluate(() => !document.getElementById('stfBrand').hidden && !document.getElementById('stfSet').hidden && document.getElementById('stfSets').hidden && document.activeElement.id === 'stfBrand'), 'Other brand: two text fields, focus in Brand');
  await p.fill('#stfBrand', 'Fiddlewire'); await p.fill('#stfSet', 'Student'); await p.click('#stDlgSave'); await sleep(200);
  const last = await p.evaluate(() => { const d = APP.strings.data(); return d.installs[d.installs.length - 1]; });
  ok(last.brand === 'Fiddlewire' && last.name === 'Student' && last.productId === null, 'typed brand and set saved: ' + last.brand + ' ' + last.name);
  await p.click('.st-card [data-act="strings"]'); await sleep(200); await p.click('#stfBrands [data-brand="Pirastro"]'); await p.click('#stfSets [data-set="other"]'); await sleep(80);
  ok(await p.evaluate(() => document.getElementById('stfBrand').hidden && !document.getElementById('stfSet').hidden), 'Other set under a brand: set name field only');
  await p.keyboard.press('Escape'); await sleep(150);
  const d1 = await p.evaluate(() => APP.strings.data());
  ok(d1.installs.length === 6 && d1.installs.filter(x => x.retiredAt === today).length === 5 && d1.installs.filter(x => !x.retiredAt).length === 1, 'full change: all five older records retired, history kept (' + d1.installs.length + ')');
  // Other with nothing typed: saved, and shown as "Other" (Trix); reopened with Other still chosen
  await p.click('.st-each li[data-st="E"]'); await sleep(200); await p.fill('#stfBrand', ''); await p.fill('#stfSet', ''); await p.click('#stDlgSave'); await sleep(200);
  const eRow = await p.evaluate(() => document.querySelector('.st-each li[data-st="E"] .st-each-name').textContent);
  await p.evaluate(() => document.querySelector('.st-hist').open = true);
  const hist = await p.evaluate(() => [...document.querySelectorAll('.st-hist .st-what')].map(e => e.textContent));
  await p.click('.st-each li[data-st="E"]'); await sleep(200);
  const reo = await p.evaluate(() => document.querySelector('#stfBrands [data-brand="other"]').getAttribute('aria-checked'));
  await p.keyboard.press('Escape'); await sleep(150);
  ok(eRow === 'Other' && hist.includes('Other') && reo === 'true', 'Other with no name: row "' + eRow + '", history ' + JSON.stringify(hist) + ', reopens on Other ' + reo);
  await p.click('.st-each li[data-st="A"]'); await sleep(200); await p.click('#stfBrands [data-brand="Pirastro"]'); await p.click('#stfSets [data-set="other"]'); await p.click('#stDlgSave'); await sleep(200);
  const aRow = await p.evaluate(() => document.querySelector('.st-each li[data-st="A"] .st-each-name').textContent);
  ok(aRow === 'Pirastro Other', 'brand with Other set and no name: "' + aRow + '"');
  // String type (1.59): asked only when the set isn't in the catalogue; a steel string gets steel's 6-12 months
  await p.click('.st-each li[data-st="D"]'); await sleep(200); await p.click('#stfBrands [data-brand="Pirastro"]'); await p.click('#stfSets [data-set="pi-chromcor"]'); await sleep(80);
  const hidK = await p.evaluate(() => document.getElementById('stfCoreF').hidden);
  await p.click('#stfSets [data-set="other"]'); await sleep(80);
  const showO = await p.evaluate(() => !document.getElementById('stfCoreF').hidden);
  await p.selectOption('#stfCore', 'steel'); await p.click('#stDlgSave'); await sleep(200);
  const dRow = await p.evaluate(() => document.querySelector('.st-each li[data-st="D"]').innerText.replace(/\s+/g, ' '));
  const dCore = await p.evaluate(() => { const d = APP.strings.data(); return STRF.current(d.installs, d.instruments[0].id).D.core; });
  ok(hidK && showO && dCore === 'steel' && / · steel /.test(dRow + ' '), 'String type: hidden for Chromcor ' + hidK + ', shown for Other ' + showO + ', saved ' + dCore + ': ' + dRow.slice(0, 80));
  if (shots) { await p.evaluate(() => { document.querySelector('.st-hist').open = true; window.scrollTo(0, 0); }); await p.screenshot({ path: shots + '/strings-en.png', fullPage: true }); }

  ok(!(await p.$('#stAddSess')) && !(await p.$('#stSess')) && !(await p.$('#stLife')) && !(await p.evaluate(() => /Forecast/.test(document.getElementById('view-strings').innerText))), 'no Add practice, no list, no Forecast section');
  await p.click('.st-card [data-act="inst"]'); await sleep(200);
  ok(!(await p.$('#stfDef')) && !(await p.$('#stfNotes')) && !!(await p.$('#stfName')) && !!(await p.$('#stfSize')) && (await p.evaluate(() => document.getElementById('stDlgDel').hidden)), 'Edit violin: name and size only');
  await p.keyboard.press('Escape'); await sleep(150);

  // reload: everything still there
  const before = JSON.stringify(await p.evaluate(() => APP.strings.data()));
  await p.reload(); await sleep(1500);
  const after = JSON.stringify(await p.evaluate(() => { APP.show('strings'); return APP.strings.data(); }));
  ok(before === after, 'reload keeps all data (' + before.length + ' bytes)');

  // Chinese: no English left except what the user typed
  await p.evaluate(() => I18N.set('zh')); await sleep(300);
  await p.evaluate(() => document.querySelectorAll('.st-hist').forEach(d => d.open = true));
  const zhText = await p.evaluate(() => { const c = document.getElementById('view-strings').cloneNode(true); c.querySelectorAll('svg').forEach(x => x.remove()); document.body.appendChild(c); c.hidden = false; const t = c.innerText; c.remove(); return t + ' ' + document.getElementById('ttl-strings').innerText; });   // the drawn packs (VIOLIN, brand) are pictures
  const left = (noNames(zhText).replace(/Fiddlewire|Student/g, '').match(/[A-Za-z]{2,}/g) || []);
  ok(!left.length, 'Chinese page: English words left: ' + (left.join(' ') || 'none'));
  ok(/\d{4}年\d{1,2}月换/.test(zhText) && !/\d{2}\/\d{4}/.test(zhText), 'Chinese dates as yyyy年m月: ' + (zhText.match(/\d{4}年\d{1,2}月换/) || ['none'])[0]);
  await p.click('.st-each li[data-st="E"]'); await sleep(200);
  const zo = await p.evaluate(() => [...document.querySelectorAll('#stfWhen option')].slice(0, 3).map(o => o.textContent));
  ok(zo[0] === '不记得了' && /^\d{4}年\d{1,2}月$/.test(zo[1]) && (await txt('#stDlgTitle')) === 'E 弦', 'Chinese string window: ' + (await txt('#stDlgTitle')) + ' ' + zo.join(' | '));
  await p.keyboard.press('Escape'); await sleep(150);
  await p.click('.st-card [data-act="strings"]'); await sleep(200);
  await p.click('#stfBrands [data-brand="Pirastro"]'); await sleep(80);
  const dz = await p.evaluate(() => { const c = document.getElementById('stDlgCard').cloneNode(true); c.querySelectorAll('svg').forEach(x => x.remove()); document.body.appendChild(c); const t = c.innerText; c.remove(); return t; });
  ok(!(noNames(dz).match(/[A-Za-z]{2,}/g) || []).length, 'Chinese window: ' + (noNames(dz).match(/[A-Za-z]{2,}/g) || []).join(' ') + ' | ' + dz.replace(/\s+/g, ' ').slice(0, 60));
  if (shots) await p.screenshot({ path: shots + '/strings-zh-dlg.png' });
  await p.keyboard.press('Escape'); await sleep(150);
  ok(!reqs.length, 'network requests: ' + (reqs.join(' ') || 'none'));
  console.log(out.join('\n') + '\nerrors ' + (errs.join('; ') || 'none'));
  await b.close(); process.exit(bad || errs.length ? 1 : 0);
})();
