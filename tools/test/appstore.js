// iPhone app update check: the App Store's version from the wrapper (VTStoreVersion), else version.json "appstore"; never the website version
// store: what the fake wrapper answers (undefined: no bridge; '': lookup failed; 'SAME': this build's version; 'offline': no answer, version.json fails too)
const pw = require('playwright'), path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await pw.chromium.launch(); const out = [];
  for (const [label, body, store] of [['no appstore field, web newer', { version: '9.99', build: 'x' }], ['appstore same, web newer', { version: '9.99', build: 'x', appstore: 'SAME' }], ['appstore newer', { version: '9.99', build: 'x', appstore: '9.98' }],
      ['store newer, appstore field same', { version: '9.99', build: 'x', appstore: 'SAME' }, '9.97'],
      ['store same, appstore field newer', { version: '9.99', build: 'x', appstore: '9.98' }, 'SAME'],
      ['store lookup failed, appstore newer', { version: '9.99', build: 'x', appstore: '9.98' }, ''],
      ['store newer, version.json down', null, '9.96'],
      ['both down', null, '']]) {
    const c = await b.newContext(); const p = await c.newPage();
    await p.addInitScript(() => { window.VTiOSApp = true; localStorage.setItem('violin-tips-seen', '["*"]'); localStorage.setItem('violin-pp', '9999-12-31'); });
    await p.goto('file://' + path.resolve(process.argv[2]) + '#tuner'); await sleep(1200);
    const mine = await p.evaluate(() => document.getElementById('verBtn').dataset.version);
    await c.route(/version\.json/, rt => body ? rt.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body).replace('SAME', mine) }) : rt.abort());
    if (store !== undefined) await p.evaluate(v => { window.webkit = { messageHandlers: { vt: { postMessage: m => { if (m.storeVersion) setTimeout(() => window.VTStoreVersion && window.VTStoreVersion(v), 100); } } } }; }, store === 'SAME' ? mine : store);
    await p.evaluate(() => { document.getElementById('verBtn').click(); }); await sleep(1500);
    out.push(label + ' -> ' + (await p.evaluate(() => document.getElementById('verBtn').textContent.trim())));
    await c.close();
  }
  console.log(out.join('\n')); await b.close();
})();
