// note-length cards (Hermes F141/F142): the notes Hermes listed, a few Winter 32nds, and the new Symbols tile
const { open, tune, card, sleep } = require('./common');
(async () => {
  for (const lang of ['', 'zh']) {
    const { b, p, errs } = await open(process.argv[2], 'fingering', { lang });
    const all = await p.evaluate(() => [...document.getElementById('fgSong').options].map(o => o.textContent));
    for (const [key, ks] of [['Humoresque', [0, 1]], ['Mountain King', [460, 481, 502, 506]], ['1001', [423]], ['Winter', null]]) {
      const nm = all.find(t => t.includes(key)); if (!nm) { console.log('no tune', key); continue; }
      await tune(p, nm);
      const keys = ks || await p.evaluate(() => [...document.querySelectorAll('#fgPages .mp-n[data-k]:not(.mp-grace)')].map(e => +e.dataset.k).slice(20, 26));
      for (const k of keys) console.log(lang || 'en', nm.slice(0, 18), k, '::', (await card(p, k) || 'no card').slice(0, 140));
    }
    await p.evaluate(() => { location.hash = 'symbols'; }); await sleep(900);
    const r = await p.evaluate(() => { const li = [...document.querySelectorAll('li')].find(l => /Demisemiquaver|三十二分音符/.test(l.textContent)); if (!li) return null; li.scrollIntoView({ block: 'center' }); const q = li.getBoundingClientRect(); return { y: q.top, h: q.height, t: li.textContent.replace(/\s+/g, ' ') }; });
    console.log(lang || 'en', 'tile', r && r.t);
    if (r) await p.screenshot({ path: '/private/tmp/claude-501/-Users-trix-projects/7aa384ad-c3d0-4b93-b687-6eb6c93710e7/scratchpad/f142/tile-' + (lang || 'en') + '.png', clip: { x: 0, y: Math.max(0, r.y - r.h * 1.6), width: 402, height: r.h * 4.2 } });
    console.log('errors', errs.length ? errs : 'none'); await b.close();
  }
})();
