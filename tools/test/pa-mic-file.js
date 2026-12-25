// Play-along records from a page opened as a file (the iPhone app; Android serves https://appassets…): the capture module must load
// (blob: worklets are refused there; Trix 2026-12-25 "无法使用麦克风"). Chromium with a fake microphone, and WebKit if it gives one.
const pw = require('playwright'), path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  let fail = 0;
  for (const name of ['chromium', 'webkit']) {
    const opts = name === 'chromium' ? { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] } : {};
    const b = await pw[name].launch(opts);
    const c = await b.newContext(name === 'chromium' ? { permissions: ['microphone'] } : {}); const p = await c.newPage();
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript(() => { localStorage.setItem('violin-tips-seen', '["*"]'); localStorage.setItem('violin-pp', '9999-12-31'); });
    await p.goto('file://' + path.resolve(process.argv[2])); await sleep(1500);
    await p.click('.launch-btn[data-view="playalong"]'); await sleep(2000);
    const take = async () => {
      await p.click('#paRec'); await sleep(400); await p.click('#paMute'); await sleep(2500);
      const r = await p.evaluate(() => ({ warn: document.getElementById('paWarn').hidden ? '' : document.getElementById('paWarn').textContent, rec: document.getElementById('paRec').textContent.trim() }));
      if (r.rec === 'Stop') { await p.click('#paRec'); await sleep(2500); } else await p.keyboard.press('Escape');
      return r;
    };
    const gum = await p.evaluate(() => navigator.mediaDevices.getUserMedia({ audio: true }).then(s => { s.getTracks().forEach(t => t.stop()); return 'ok'; }, e => e.name));
    if (gum !== 'ok') { console.log(name, 'no fake microphone here (' + gum + '), skipped'); await b.close(); continue; }
    for (const n of [1, 2]) {
      const r = await take(); const ok = !r.warn;
      console.log(name, 'take', n, ok ? 'recording' : 'FAIL', JSON.stringify(r)); if (!ok) fail++;
    }
    if (errs.length) { console.log(name, 'page errors', errs); fail++; }
    await b.close();
  }
  console.log(fail ? fail + ' failed' : 'all passed'); process.exit(fail ? 1 : 0);
})();
