// F143 (Hermes): Ode and Mountain King are MIDI, named .mid from 1.57; a Mountain King saved by 1.56 under mountain_king.mxl opens offline and moves
const pw = require('playwright'), fs = require('fs'), path = require('path'); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const out = []; let fail = 0; const ok = (c, m) => { out.push((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
  const raw = fs.readFileSync(path.join(__dirname, '../../src/midi/mountain_king.mid')).toString('base64');
  const hs = JSON.parse(fs.readFileSync(path.join(__dirname, '../../src/midi/hashes.json')));
  ok(hs['mountain_king.mxl'] === hs['mountain_king.mid'] && hs['ode.mxl'] === hs['ode.mid'], 'hashes.json keeps the old names for apps up to 1.56');
  const b = await pw.chromium.launch(); const c = await b.newContext({ viewport: { width: 402, height: 874 } }); const p = await c.newPage();
  const errs = [], asked = []; p.on('pageerror', e => errs.push(e.message));
  await c.route(/github\.io|workers\.dev/, rt => { asked.push(rt.request().url()); rt.abort(); });   // offline
  await p.addInitScript(([raw, h]) => { if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', 1); localStorage.setItem('violin-tips-seen', '["*"]'); localStorage.setItem('violin-pp', '9999-12-31');
    localStorage.setItem('violin-midi-demo:mountain_king.mxl', JSON.stringify({ h: h, b64: raw })); }, [raw, hs['mountain_king.mid']]);
  await p.goto('file://' + path.resolve(process.argv[2]) + '#fingering'); await sleep(1800);
  const keys = await p.evaluate(() => Object.keys(localStorage).filter(k => /mountain/.test(k)));
  ok(keys.length === 1 && keys[0] === 'violin-midi-demo:mountain_king.mid', 'saved copy moved to the new name: ' + keys);
  await p.evaluate(() => { const s = document.getElementById('fgSong'); s.selectedIndex = [...s.options].findIndex(o => /Mountain King/.test(o.textContent)); s.dispatchEvent(new Event('change')); });
  for (let i = 0; i < 30 && !(await p.evaluate(() => document.querySelectorAll('#fgPages .mp-n').length)); i++) await sleep(300);
  ok(await p.evaluate(() => document.querySelectorAll('#fgPages .mp-n').length) > 50, 'Mountain King opens offline from the moved copy');
  ok(!asked.some(u => /mountain/.test(u)), 'no download asked for it');
  await p.evaluate(() => { const s = document.getElementById('fgSong'); s.selectedIndex = [...s.options].findIndex(o => /Ode to Joy/.test(o.textContent)); s.dispatchEvent(new Event('change')); }); await sleep(1500);
  ok(await p.evaluate(() => document.querySelectorAll('#fgPages .mp-n').length) > 20, 'Ode (built in as ode.mid) opens');
  console.log(out.join('\n') + '\nerrors ' + (errs.join('; ') || 'none')); await b.close(); process.exit(fail || errs.length ? 1 : 0);
})();
