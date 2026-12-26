/* Play-along live, double stops and chords (Trix, 2026-12-26: "Double stop should have 2 perfect or 2 goods, or 1 good, 1 perfect over the
   finish line. Chord should have 3 or 4"): a simulated player on a fake microphone (sawtooth-like tones that follow the take's place),
   each note off by a set error (0, +17, -6, +38, -38 cents, by its index), 3- and 4-note chords rolled (the lower notes for the first
   40 %). For the first ~secs seconds of a tune: every note's live word against its error; a double stop's notes get a word each;
   the streak and best by the chord rule.
   node tools/test/pa-chords.js dist/standalone.html "<tune title regex>" [secs] [roll|noroll] [drop]   (drop: the top note of each double stop not played) */
const pw = require('playwright'), path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const file = process.argv[2], re = process.argv[3] || 'Andante, BWV 1003', secs = +(process.argv[4] || 30), roll = process.argv[5] !== 'noroll', drop = process.argv[6] === 'drop';
let bad = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const ERR = [0, 17, 0, -6, 38, 0, -38, 0, 17, -6, 0];
(async () => {
  const b = await pw.chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  const p = await (await b.newContext({ viewport: { width: 402, height: 874 } })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(([ERR, roll, drop]) => {
    localStorage.setItem('violin-tips-seen', '["*"]'); localStorage.setItem('violin-pp', '9999-12-31'); localStorage.setItem('violin-pa-view', 'fall');
    window.simPlayed = {};
    window.uniKey = (ns, k) => {   /* the note whose error a note takes: itself, or for a unison the first note of its run of unisons on that pitch */
      const grp = t => ns.map((o, j) => j).filter(j => !ns[j].grace && Math.abs(ns[j].t - t) < 1e-4), uni = g => g.length > 1 && g.every(j => Math.round(ns[j].m) === Math.round(ns[g[0]].m));
      let g = grp(ns[k].t); if (!uni(g)) return k;
      for (;;) { const f = Math.min(...g); let j = f - 1; while (j >= 0 && ns[j].grace) j--; if (j < 0) return f; const h = grp(ns[j].t); if (!uni(h) || Math.round(ns[h[0]].m) !== Math.round(ns[g[0]].m)) return f; g = h; }
    };
    navigator.mediaDevices.getUserMedia = async () => {
      const ctx = new AudioContext(), out = ctx.createMediaStreamDestination(), real = new Float32Array(13), imag = new Float32Array(13);
      for (let h = 1; h <= 12; h++) imag[h] = 1 / h;
      const wave = ctx.createPeriodicWave(real, imag), on = {};
      setInterval(() => {
        const st = APP.paState(), song = APP.midiSong(); if (!song || st.take !== 'rec') { for (const k in on) { on[k].g.gain.setTargetAtTime(0, ctx.currentTime, 0.01); delete on[k]; } return; }
        const pos = st.pos, ns = song.notes, want = {};
        for (let k = 0; k < ns.length; k++) {
          const n = ns[k]; if (n.t > pos + 0.01) break; if (n.e <= pos || n.grace) continue;
          const g = ns.filter(o => !o.grace && Math.abs(o.t - n.t) < 1e-4).sort((u, v) => u.m - v.m), r = g.indexOf(n);
          if (drop && g.length === 2 && r === 1) continue;
          if (roll && g.length >= 3 && r < g.length - 2 && pos > n.t + (n.e - n.t) * 0.4) continue;
          const k0 = uniKey(ns, k);   /* a unison: both strings at one pitch, and one tuning through repeated unisons */
          want[k] = APP.board.hz(n.m, n.si, n.fg === 0) * Math.pow(2, ERR[k0 % ERR.length] / 1200);
        }
        for (const k in on) if (!(k in want)) { on[k].g.gain.setTargetAtTime(0, ctx.currentTime, 0.008); const o = on[k].o; setTimeout(() => o.stop(), 100); delete on[k]; }
        for (const k in want) if (!on[k]) {
          const o = ctx.createOscillator(), g = ctx.createGain(); o.setPeriodicWave(wave); o.frequency.value = want[k]; g.gain.value = 0; g.gain.setTargetAtTime(0.12, ctx.currentTime, 0.01);
          o.connect(g).connect(out); o.start(); on[k] = { o, g }; window.simPlayed[k] = 1;
        }
      }, 5);
      return out.stream;
    };
  }, [ERR, roll, drop]);
  await p.goto('file://' + path.resolve(file)); await sleep(1500);
  await p.click('.launch-btn[data-view="playalong"]'); await sleep(1500);
  const name = await p.evaluate(re => { const s = document.querySelector('#view-playalong #fgSong'), i = [...s.options].findIndex(o => new RegExp(re).test(o.textContent)); s.selectedIndex = i; s.dispatchEvent(new Event('change')); return i >= 0 ? s.options[i].textContent : ''; }, re);
  ok(!!name, 'the tune: ' + name); await sleep(2500);
  const from = await p.evaluate(() => APP.paState().pos);
  await p.click('#paRec'); await sleep(300); await p.click('#paMute').catch(() => {});
  let maxPops = 0;
  for (let i = 0; i < secs * 10 + 80; i++) { await sleep(100); const s = await p.evaluate(() => APP.paState()); maxPops = Math.max(maxPops, s.pops); if (s.take === 'rec' && s.pos > from + secs) break; }
  const R = await p.evaluate(() => { const st = APP.paState(), ns = APP.midiSong().notes; return { uk: ns.map((n, k) => uniKey(ns, k)), live: st.live, streak: st.streak, best: st.best, pos: st.pos, played: window.simPlayed, ns: ns.map(n => ({ t: n.t, e: n.e, m: n.m, grace: !!n.grace })) }; });
  await p.click('#paRec');
  for (let i = 0; i < 120 && await p.evaluate(() => !APP.paState().result || APP.paState().take); i++) await sleep(500);
  const AN = await p.evaluate(() => { const r = APP.paState().result, out = []; (r && r.bars || []).forEach(b => b.notes.forEach(x => { if (x.each) x.each.forEach(o => out.push([o.k, o.cents === undefined ? null : o.cents])); })); return out; });
  const word = c => Math.abs(c) <= 10 ? 'ok' : Math.abs(c) <= 25 ? 'amber' : 'red';
  const groups = {}; R.ns.forEach((n, k) => { if (!n.grace && n.e < R.pos - 0.1 && n.t >= from) (groups[n.t.toFixed(4)] = groups[n.t.toFixed(4)] || []).push(k); });
  const tally = { 1: [0, 0, 0], 2: [0, 0, 0], 3: [0, 0, 0] }, wrong = [], uni = [0, 0];   /* per size: right, wrong, no word */
  let streak = 0, best = 0;
  Object.keys(groups).sort((u, v) => u - v).forEach(t => {
    const g = groups[t], split = g.some(k => Math.round(R.ns[k].m) !== Math.round(R.ns[g[0]].m)), sz = Math.min(3, g.length), ks = [];
    g.forEach(k => {
      const L = R.live[k] || { kind: '?' }, played = !!R.played[k];
      const octUp = R.ns[k].m - Math.min(...g.map(j => R.ns[j].m)) >= 12 && g.some(j => (R.ns[k].m - R.ns[j].m) % 12 === 0 && j !== k), others = octUp || R.ns.some((o, j) => !o.grace && g.indexOf(j) < 0 && o.t < R.ns[k].e && o.e > R.ns[k].t + 0.1);   /* an octave's upper note, or another voice sounding with it: a note left out may be heard from those (known) */
      if (!played && others) { tally[sz][2]++; ks.push(L.c !== undefined ? L.kind : null); return; }
      if (!L.c && L.c !== 0) { tally[sz][2]++; if (process.env.NOWORD && sz === 2) console.log('  no word: note ' + k + ' m' + R.ns[k].m + ' t ' + R.ns[k].t.toFixed(2) + ' len ' + (R.ns[k].e - R.ns[k].t).toFixed(2) + ' with ' + g.filter(j => j !== k).map(j => R.ns[j].m) + ' kind ' + L.kind + ' played ' + played + ' others ' + others); if (played && !(sz >= 3 && roll) && L.kind !== 'none') wrong.push(k + ' ' + R.ns[k].m + ' ' + L.kind + ' (played)'); if (!played) {} ks.push(L.kind === 'miss' ? 'red' : null); return; }
      const ek = R.uk[k], w = word(ERR[ek % ERR.length]); if (g.length > 1 && !split) { uni[1]++; if (L.kind === w) uni[0]++; } if (L.kind === w && played) tally[sz][0]++; else { tally[sz][1]++; wrong.push('note ' + k + ' m' + R.ns[k].m + ' size ' + g.length + ' err ' + ERR[ek % ERR.length] + ' with ' + g.filter(j => j !== k).map(j => R.ns[j].m) + ' got ' + L.kind + ' ' + Math.round(L.c) + (played ? '' : ' (not played)')); }
      ks.push(L.kind);
    });
    if (ks.indexOf('red') >= 0) streak = 0; else if (ks.some(x => x)) best = Math.max(best, ++streak);
  });
  console.log('to ' + R.pos.toFixed(1) + ' s: single notes right/wrong/no word ' + tally[1] + '; double stops ' + tally[2] + '; chords of 3-4 ' + tally[3]);
  if (wrong.length) console.log('  ' + wrong.slice(0, +(process.env.SHOW || 12)).join('\n  ') + (wrong.length > 12 ? '\n  ...' + wrong.length : ''));
  if (process.env.UNISON) ok(uni[1] > 0 && uni[0] === uni[1], 'unison notes: each its own word, right ' + uni[0] + ' of ' + uni[1]);
  { const an = [0, 0, 0], aw = []; AN.forEach(([k, c]) => { if (!R.played[k] || R.ns[k].t < from) return; if (c === null) { an[2]++; return; } const w = word(ERR[R.uk[k] % ERR.length]); if (w === word(c)) an[0]++; else { an[1]++; aw.push(k + ' m' + R.ns[k].m + ' err ' + ERR[R.uk[k] % ERR.length] + ' read ' + c + ' with ' + R.ns.map((o, j) => j).filter(j => j !== k && !R.ns[j].grace && Math.abs(R.ns[j].t - R.ns[k].t) < 1e-4).map(j => 'm' + R.ns[j].m + ' err ' + ERR[R.uk[j] % ERR.length]) + (R.ns.some((o, j) => Math.abs(o.t - R.ns[k].t) > 1e-4 && o.t < R.ns[k].e && o.e > R.ns[k].t + 0.05) ? ', another voice sounding' : '')); } });
    console.log('analysed after the take, notes of double stops and chords right/wrong/no reading ' + an + (aw.length ? '\n  ' + aw.slice(0, 8).join('\n  ') : '')); }
  ok(tally[2][0] + tally[3][0] > 0 || tally[2][2] + tally[3][2] > 0, 'double stops or chords judged');
  if (!drop) ok(tally[2][1] === 0 && tally[2][2] === 0, 'every double stop note: its own right word');
  if (!drop && !roll) ok(tally[3][1] === 0, 'chord notes: no wrong words');
  if (drop) ok(tally[2][1] === 0, 'a double stop note not played: no word, the other its own');
  ok(maxPops >= 2 || tally[2][0] + tally[3][0] === 0, 'two words at once (' + maxPops + ')');
  ok(R.best === best, 'best by the chord rule: ' + R.best + ' (expected ' + best + ')');
  ok(errs.length === 0, 'no page errors ' + JSON.stringify(errs));
  await b.close(); console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0);
})();
