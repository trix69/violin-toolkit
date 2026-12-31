/* Play-along on the waterfall, live (Trix, 2026-12-26): a fake microphone holding D4 through Twinkle's first bar (D D A A):
   the two Ds judged Perfect with a word, the As red with none; a streak; the result after the take replaces the live colours */
const pw = require('playwright'), path = require('path'), fs = require('fs'), os = require('os');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let bad = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
(async () => {
  const sr = 48000, secs = 30, hz = 442 * Math.pow(2, -7 / 12), n = sr * secs, buf = Buffer.alloc(44 + n * 2);   /* D4 at A 442 */
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) { const t = i / sr, v = 0.45 * Math.sin(2 * Math.PI * hz * t) + 0.2 * Math.sin(4 * Math.PI * hz * t) + 0.1 * Math.sin(6 * Math.PI * hz * t); buf.writeInt16LE(Math.round(v * 20000), 44 + i * 2); }
  const wav = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pa-live-')), 'd4.wav'); fs.writeFileSync(wav, buf);
  const b = await pw.chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=' + wav, '--autoplay-policy=no-user-gesture-required'] });
  const p = await (await b.newContext({ viewport: { width: 402, height: 874 } })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(() => { localStorage.setItem('violin-tips-seen', '["*"]'); localStorage.setItem('violin-pp', '9999-12-31'); localStorage.setItem('violin-pa-view', 'fall'); });
  await p.goto('file://' + path.resolve(process.argv[2])); await sleep(1500);
  await p.click('.launch-btn[data-view="playalong"]'); await sleep(2000);
  const name = await p.evaluate(() => { const s = document.querySelector('#view-playalong #fgSong'); return s ? s.options[s.selectedIndex].text : ''; });
  ok(/Twinkle/.test(name), 'the tune: ' + name);
  await p.evaluate(() => { window.__rm = 0; APP.rateMoment = () => window.__rm++; });   // the App Store rating's good moment (1.70)
  await p.click('#paRec'); await sleep(400); if (await p.$('#paMute')) await p.click('#paMute').catch(() => {});
  let seen = null, words = 0;
  for (let i = 0; i < 80; i++) {
    await sleep(150); const s = await p.evaluate(() => { const st = APP.paState(); return { take: st.take, live: st.live, streak: st.streak, pops: st.pops }; });
    if (s.pops) words = Math.max(words, s.pops); seen = s;
    if (s.live && s.live[3]) break;
  }
  const L = seen.live || {};
  ok(L[0] && L[0].kind === 'ok' && L[1] && L[1].kind === 'ok', 'the Ds: Perfect ' + JSON.stringify([L[0], L[1]]));
  ok(L[2] && L[2].kind === 'red' && L[3] && L[3].kind === 'red', 'the As against D: red (heard as Sharp: D wraps to +500 cents) ' + JSON.stringify([L[2], L[3]]));
  ok(words >= 1, 'a word shown (' + words + ')');
  ok(seen.streak === 0, 'the streak broken by the red notes');
  await p.click('#paRec');
  for (let i = 0; i < 40 && await p.evaluate(() => !APP.paState().result || APP.paState().take); i++) await sleep(500);
  ok(await p.evaluate(() => !APP.paState().take && !!APP.paState().result), 'the result after the take');
  { const r = await p.evaluate(() => { const e = document.querySelector('#paStats .pa-sb-pitch .pa-sb-big span'); return { pc: e ? parseInt(e.textContent, 10) : -1, rm: window.__rm }; });
    ok(r.pc >= 0 && r.rm === (r.pc >= 50 ? 1 : 0), 'rating moment only with half the notes in tune: pitch ' + r.pc + '%, asked ' + r.rm); }
  ok(errs.length === 0, 'no page errors ' + JSON.stringify(errs));
  await b.close(); console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0);
})();
