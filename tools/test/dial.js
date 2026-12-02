// metronome dial as a jog wheel: no jump on touch, 3 degrees per BPM, many turns, clamps 40-250, turns back at once
const pw = require('playwright'), path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await pw.chromium.launch(); const c = await b.newContext({ viewport: { width: 402, height: 874 }, hasTouch: true }); const p = await c.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message + ' @ ' + (e.stack || '').split('\n')[1]));
  await p.addInitScript(() => { localStorage.setItem('violin-tips-seen', '["*"]'); localStorage.setItem('violin-pp', '9999-12-31'); });
  await p.goto('file://' + path.resolve(process.argv[2]) + '#metronome'); await sleep(1200);
  const box = await p.locator('#mDial').boundingBox(), k = box.width / 300, cx = box.x + 150 * k, cy = box.y + 150 * k, R = 118 * k;
  const at = deg => [cx + R * Math.sin(deg * Math.PI / 180), cy - R * Math.cos(deg * Math.PI / 180)];
  const bpm = () => p.evaluate(() => +document.getElementById('mBpm').textContent);
  async function turn(from, to) {   // drag along the ring from one angle to another in 2-degree moves
    await p.mouse.move(...at(from)); await p.mouse.down();
    const s = to > from ? 2 : -2; for (let a = from; s > 0 ? a < to : a > to; a += s) await p.mouse.move(...at(a + s));
    await p.mouse.up();
  }
  const out = [], start = await bpm();
  await p.mouse.move(...at(100)); await p.mouse.down(); await sleep(50); out.push('touch at 100deg, start ' + start + ' -> ' + (await bpm()) + (await bpm() === start ? ' ok' : ' JUMPED')); await p.mouse.up();
  let v0 = await bpm(); await turn(-30, 60); out.push('turn +90deg: ' + v0 + ' -> ' + (await bpm()) + ((await bpm()) - v0 === 30 ? ' ok' : ' WRONG'));
  v0 = await bpm(); await turn(60, -30); out.push('turn -90deg: ' + v0 + ' -> ' + (await bpm()) + (await bpm() === v0 - 30 ? ' ok' : ' WRONG'));
  await turn(0, 900); out.push('2.5 turns clockwise -> ' + (await bpm()) + ((await bpm()) === 250 ? ' ok (max)' : ' WRONG'));
  await p.mouse.move(...at(0)); await p.mouse.down(); for (let a = 0; a < 60; a += 2) await p.mouse.move(...at(a + 2)); for (let a = 60; a > 30; a -= 2) await p.mouse.move(...at(a - 2)); await p.mouse.up();
  out.push('past max then back 30deg -> ' + (await bpm()) + ((await bpm()) === 240 ? ' ok (turns back at once)' : ' WRONG'));
  await turn(-120, -240); out.push('-120deg through the bottom gap -> ' + (await bpm()) + ((await bpm()) === 200 ? ' ok' : ' WRONG (expected 200)'));
  console.log(out.join('\n') + '\nerrors ' + ([...new Set(errs)].join('; ') || 'none')); await b.close();
})();
