// iPad (no haptics): each BPM step on the metronome dial is a faint click; Settings > Dial click (iPad only) turns it off
const pw = require('playwright'), path = require('path'); const sleep = ms => new Promise(r => setTimeout(r, ms));
const PAD = 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
async function run(b, ua, off, app) {
  const c = await b.newContext({ viewport: { width: 820, height: 1180 }, userAgent: ua, hasTouch: true }); const p = await c.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(([off, app]) => { localStorage.setItem('violin-tips-seen', '["*"]'); localStorage.setItem('violin-pp', '9999-12-31'); if (off) localStorage.setItem('violin-dialclick', 'off');
    window.__osc = 0; window.__msgs = []; if (app) { window.VTiOSApp = true; window.webkit = { messageHandlers: { vt: { postMessage: m => window.__msgs.push(JSON.stringify(m)) } } }; }
    const AC = window.AudioContext || window.webkitAudioContext; const co = AC.prototype.createOscillator; AC.prototype.createOscillator = function () { window.__osc++; return co.call(this); }; }, [off, app]);
  await p.goto('file://' + path.resolve(process.argv[2]) + '#metronome'); await sleep(1200);
  const shown = await p.evaluate(() => !document.getElementById('segDial').hidden);
  const box = await p.locator('#mDial').boundingBox(), k = box.width / 300, cx = box.x + 150 * k, cy = box.y + 150 * k, R = 118 * k;
  const at = d => [cx + R * Math.sin(d * Math.PI / 180), cy - R * Math.cos(d * Math.PI / 180)];
  const b0 = await p.evaluate(() => +document.getElementById('mBpm').textContent);
  await p.mouse.move(...at(-30)); await p.mouse.down(); for (let a = -30; a < 0; a += 2) await p.mouse.move(...at(a + 2)); await p.mouse.up(); await sleep(100);
  const r = await p.evaluate(() => [window.__osc, window.__msgs.filter(m => /tick/.test(m)).length]);
  const steps = (await p.evaluate(() => +document.getElementById('mBpm').textContent)) - b0;
  await c.close(); return { shown, steps, clicks: r[0], ticks: r[1], errs };
}
(async () => {
  const b = await pw.webkit.launch(); const out = []; let ok = true;
  const chk = (name, r, want) => { const good = r.shown === want.shown && r.steps === 10 && (want.clicks ? r.clicks === 10 : r.clicks === 0) && r.ticks === want.ticks && !r.errs.length; ok = ok && good;
    out.push((good ? 'ok   ' : 'FAIL ') + name + ': setting ' + (r.shown ? 'shown' : 'hidden') + ', ' + r.steps + ' steps, ' + r.clicks + ' clicks, ' + r.ticks + ' haptic ticks' + (r.errs.length ? ' errors ' + r.errs.join('; ') : '')); };
  chk('iPad app', await run(b, PAD, false, true), { shown: true, clicks: true, ticks: 0 });
  chk('iPad Safari', await run(b, PAD, false, false), { shown: true, clicks: true, ticks: 0 });
  chk('iPad, Dial click off', await run(b, PAD, true, true), { shown: true, clicks: false, ticks: 0 });
  chk('iPhone app', await run(b, PHONE, false, true), { shown: false, clicks: false, ticks: 10 });
  console.log(out.join('\n')); await b.close(); process.exit(ok ? 0 : 1);
})();
