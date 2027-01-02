// The full version (Trix, 2027-01-03; src/shop.js): in the App Store and Google Play apps ten built-in songs are open and
// the rest ask for one payment; the website and the website's APK have every song; anyone who had the app before keeps all.
// The apps' answers are played by hand here (window.VTShopAnswer). node tools/test/shop.js dist/violin-toolkit.html
const pw = require('playwright'), path = require('path'); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await pw.chromium.launch(); const out = []; let fail = 0; const ok = (c, m) => { out.push((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
  const FILE = 'file://' + path.resolve(process.argv[2]);
  // kind: ios | play | playold (Play build without the purchase bridge) | web; ls: localStorage to start with
  async function open(kind, ls, pp) {
    const ctx = await b.newContext({ viewport: { width: 402, height: 874 } }); const p = await ctx.newPage();
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript(([kind, ls, pp]) => {
      localStorage.setItem('violin-tips-seen', '["*"]'); if (pp) localStorage.setItem('violin-pp', '9999-12-31');
      for (const k in ls) localStorage.setItem(k, ls[k]);
      window.__sent = [];
      if (kind === 'ios') { window.VTiOSApp = true; window.webkit = { messageHandlers: { vt: { postMessage: m => { if (m.shop) window.__sent.push(m.shop); } } } }; }
      if (kind === 'play' || kind === 'playold') { window.VTPlay = true; window.VTApp = kind === 'play' ? { shop: w => window.__sent.push(w) } : {}; }
    }, [kind, ls || {}, pp !== false]);
    await p.goto(FILE + '#midi'); await sleep(1500);
    return { p, ctx, errs };
  }
  const locks = p => p.evaluate(() => [...document.getElementById('mpSong').options].filter(o => o.textContent.startsWith('🔒')).length);
  const opts = p => p.evaluate(() => [...document.getElementById('mpSong').options].map(o => o.textContent));
  const shown = p => p.evaluate(() => !document.getElementById('shopAsk').hidden);
  const choose = (p, title) => p.evaluate(t => { const s = document.getElementById('mpSong'); const o = [...s.options].find(o => o.textContent.replace('🔒 ', '') === t); s.value = o.value; s.dispatchEvent(new Event('change')); }, title);
  const sub = p => p.evaluate(() => document.getElementById('mpSub') ? document.getElementById('mpSub').textContent : [...document.querySelectorAll('.mp-sub, #mpSubT')].map(e => e.textContent).join('|'));
  const cur = p => p.evaluate(() => { const s = document.getElementById('mpSong'); return s.options[s.selectedIndex].textContent; });

  // 1. the iPhone app, a new user
  let { p, ctx, errs } = await open('ios', { 'violin-early': '0' });
  ok(await locks(p) === 62, 'iPhone app, new user: 62 songs locked, got ' + await locks(p));
  ok((await p.evaluate(() => window.__sent)).includes('state'), 'asks the App Store for the state at start');
  ok(await p.evaluate(() => !document.getElementById('shopLink').hidden), 'Settings shows Unlock all songs');
  ok(!(await opts(p)).some(t => /🔒 (Twinkle|Ode to Joy|Canon in D|Jingle Bells)/.test(t)), 'the free songs have no lock');
  await choose(p, 'Ode to Joy'); await sleep(400);
  ok(!(await shown(p)) && (await cur(p)) === 'Ode to Joy', 'a free song opens');
  await choose(p, 'Santa Lucia'); await sleep(400);
  ok(await shown(p), 'a locked song opens the unlock window');
  ok((await cur(p)) === 'Ode to Joy', 'the list goes back to the open song: ' + await cur(p));
  ok(/“Santa Lucia” is in the full version/.test(await p.evaluate(() => document.getElementById('shopLocked').textContent)), 'the window names the song');
  ok(/all 72 built-in songs/.test(await p.evaluate(() => document.getElementById('shopPara').textContent)), 'the window counts 72 songs and 10 free: ' + await p.evaluate(() => document.getElementById('shopPara').textContent));
  await p.evaluate(() => VTShopAnswer({ price: 'A$7.99', owned: false }));
  ok((await p.evaluate(() => document.getElementById('shopBuy').textContent)) === 'Unlock · A$7.99', 'the price in the button');
  await p.click('#shopBuy'); await sleep(100);
  ok((await p.evaluate(() => window.__sent)).includes('buy'), 'Unlock asks the App Store to buy');
  ok(/Connecting to App Store/.test(await p.evaluate(() => document.getElementById('shopMsg').textContent)) && await p.evaluate(() => document.getElementById('shopBuy').disabled), 'while buying: a note, buttons off');
  await p.evaluate(() => VTShopAnswer({ owned: false, done: true, error: 'cancelled' }));
  ok(await p.evaluate(() => !document.getElementById('shopBuy').disabled && document.getElementById('shopMsg').hidden), 'cancelled: quietly back');
  await p.click('#shopRestore'); await p.evaluate(() => VTShopAnswer({ owned: false, done: true, error: 'none' }));
  ok(/No purchase was found for this App Store account/.test(await p.evaluate(() => document.getElementById('shopMsg').textContent)), 'restore with nothing bought says so');
  await p.click('#shopBuy'); await p.evaluate(() => VTShopAnswer({ owned: true, done: true })); await sleep(1500);
  ok(!(await shown(p)), 'bought: the window closes');
  ok((await cur(p)) === 'Santa Lucia', 'bought: the asked-for song opens: ' + await cur(p));
  ok(await locks(p) === 0, 'bought: no locks');
  ok(await p.evaluate(() => localStorage.getItem('violin-full')) === '1', 'kept on the phone (violin-full)');
  ok(await p.evaluate(() => document.getElementById('shopLink').hidden && !document.getElementById('shopOwned').hidden), 'Settings: unlocked line instead of the button');
  ok(errs.length === 0, 'no page errors: ' + errs.join(' | ')); await ctx.close();

  // 2. bought earlier, then refunded: the store says so for sure
  ({ p, ctx, errs } = await open('ios', { 'violin-early': '0', 'violin-full': '1' }));
  ok(await locks(p) === 0, 'owned: no locks');
  await p.evaluate(() => VTShopAnswer({ owned: false })); await sleep(100);
  ok(await locks(p) === 0, 'a not-sure "not owned" (offline) keeps it open');
  await p.evaluate(() => VTShopAnswer({ owned: false, sure: true })); await sleep(100);
  ok(await locks(p) === 62, 'refunded (sure): locked again');
  await ctx.close();

  // 3. had the app before the locks
  ({ p, ctx } = await open('ios', {}));
  ok(await p.evaluate(() => localStorage.getItem('violin-early')) === '1' && await locks(p) === 0, 'earlier user (policy agreed before): everything open');
  ok(await p.evaluate(() => document.getElementById('shopLink').hidden && document.getElementById('shopOwned').hidden), 'earlier user: no shop lines in Settings');
  await ctx.close();
  ({ p, ctx } = await open('ios', {}, false));
  ok(await p.evaluate(() => localStorage.getItem('violin-early')) === '0', 'new install (no policy agreed yet): not an earlier user');
  await ctx.close();
  ({ p, ctx } = await open('ios', { 'violin-early': '0' }));
  await p.evaluate(() => VTShopAnswer({ early: true })); await sleep(100);
  ok(await locks(p) === 0, 'Apple says first downloaded before the locks: everything open');
  await ctx.close();

  // 4. Chinese: titles translated behind the lock
  ({ p, ctx } = await open('ios', { 'violin-early': '0', 'violin-lang': 'zh' }));
  const zo = await opts(p);
  ok(zo.includes('🔒 桑塔露琪亚') && zo.includes('小星星'), 'zh: 🔒 桑塔露琪亚, 小星星 free');
  await choose(p, '桑塔露琪亚'); await sleep(400);
  ok(/“桑塔露琪亚”属于完整版/.test(await p.evaluate(() => document.getElementById('shopLocked').textContent)), 'zh window text');
  await ctx.close();

  // 5. Google Play app, and the Fingerings list
  ({ p, ctx, errs } = await open('play', { 'violin-early': '0' }));
  ok(await locks(p) === 62, 'Google Play app: 62 locked');
  await p.evaluate(() => { const s = document.getElementById('fgSong'); s.value = [...s.options].find(o => /Serenade \(K525\)/.test(o.textContent)).value; s.dispatchEvent(new Event('change')); }); await sleep(400);
  ok(await shown(p), 'Fingerings list: a locked song asks too');
  await p.click('#shopBuy'); ok((await p.evaluate(() => window.__sent)).includes('buy'), 'Play: Unlock calls VTApp.shop(buy)');
  ok(/Connecting to Google Play/.test(await p.evaluate(() => document.getElementById('shopMsg').textContent)), 'Play: store name Google Play');
  ok(errs.length === 0, 'no page errors: ' + errs.join(' | ')); await ctx.close();

  // 6. no locks: website, website APK (no VTPlay), a Play build without the bridge
  for (const k of ['web', 'playold']) {
    ({ p, ctx } = await open(k, { 'violin-early': '0' }));
    ok(await locks(p) === 0 && await p.evaluate(() => document.getElementById('shopLink').hidden), k + ': every song open, no shop');
    await ctx.close();
  }
  await b.close();
  console.log(out.join('\n')); console.log(fail ? fail + ' FAILED' : 'all passed'); process.exit(fail ? 1 : 0);
})();
