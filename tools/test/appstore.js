// iPhone app update check follows version.json "appstore", not the website version
const pw = require('playwright'), path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await pw.chromium.launch(); const out = [];
  for (const [label, body] of [['no appstore field, web newer', { version: '9.99', build: 'x' }], ['appstore same, web newer', { version: '9.99', build: 'x', appstore: 'SAME' }], ['appstore newer', { version: '9.99', build: 'x', appstore: '9.98' }]]) {
    const c = await b.newContext(); const p = await c.newPage();
    await p.addInitScript(() => { window.VTiOSApp = true; localStorage.setItem('violin-tips-seen', '["*"]'); localStorage.setItem('violin-pp', '9999-12-31'); });
    await p.goto('file://' + path.resolve(process.argv[2]) + '#tuner'); await sleep(1200);
    const mine = await p.evaluate(() => document.getElementById('verBtn').dataset.version);
    const j = JSON.parse(JSON.stringify(body).replace('SAME', mine));
    await c.route(/version\.json/, rt => rt.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(j) }));
    await p.evaluate(() => { document.getElementById('verBtn').click(); }); await sleep(1500);
    out.push(label + ' -> ' + (await p.evaluate(() => document.getElementById('verBtn').textContent.trim())));
    await c.close();
  }
  console.log(out.join('\n')); await b.close();
})();
