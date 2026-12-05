// "Get the iPhone app" pill on the start screen (Trix, 1.59): only on iPhone / iPad browsers other than Safari.
// node tools/test/app-link.js dist/standalone.html
const pw = require('playwright'), path = require('path'); const sleep = ms => new Promise(r => setTimeout(r, ms));
const IOS = v => 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ' + v;
const CASES = [
  ['iPhone Safari', IOS('Version/18.5 Mobile/15E148 Safari/604.1'), {}, null],
  ['iPhone Chrome', IOS('CriOS/138.0.7204.156 Mobile/15E148 Safari/604.1'), {}, 'Get the iPhone app'],
  ['iPhone Firefox', IOS('FxiOS/141.0 Mobile/15E148 Safari/605.1.15'), {}, 'Get the iPhone app'],
  ['iPhone Edge', IOS('EdgiOS/138.0.3351.83 Version/18.0 Mobile/15E148 Safari/604.1'), {}, 'Get the iPhone app'],
  ['iPhone WeChat', IOS('Mobile/15E148 MicroMessenger/8.0.61(0x18003d2c) NetType/WIFI Language/zh_CN'), {}, 'Get the iPhone app'],
  ['iPhone Home Screen app', IOS('Mobile/15E148'), { standalone: true }, null],
  ['iPhone app (WKWebView)', IOS('Mobile/15E148'), { app: true }, null],
  ['iPad Safari (desktop mode)', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15', { ipad: true }, null],
  ['iPad Chrome (desktop mode)', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/138.0 Mobile/15E148 Safari/604.1', { ipad: true }, 'Get the iPad app'],
  ['Android Chrome', 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0 Mobile Safari/537.36', {}, null],
  ['Mac Chrome', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0 Safari/537.36', {}, null],
];
(async () => {
  const b = await pw.chromium.launch(); let bad = 0; const out = [];
  for (const [name, ua, o, want] of CASES) {
    for (const lang of ['en', 'zh']) {
      const c = await b.newContext({ userAgent: ua, viewport: { width: 402, height: 874 } }); const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
      await p.addInitScript(([o, lang]) => { localStorage.setItem('violin-tips-seen', '["*"]'); localStorage.setItem('violin-pp', '9999-12-31'); localStorage.setItem('violin-lang', lang);
        if (o.ipad) { Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' }); Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 5 }); }
        if (o.standalone) Object.defineProperty(navigator, 'standalone', { get: () => true });
        if (o.app) window.VTiOSApp = true; }, [o, lang]);
      await p.goto('file://' + path.resolve(process.argv[2])); await sleep(1200);
      const r = await p.evaluate(() => { const a = document.getElementById('launchApp'); const shown = a && !a.hidden && a.getClientRects().length > 0; return { shown, text: shown ? a.innerText.trim() : null, href: a && a.href }; });
      const exp = want && (lang === 'zh' ? { 'Get the iPhone app': '下载 iPhone 应用', 'Get the iPad app': '下载 iPad 应用' }[want] : want);
      const ok = (exp ? r.shown && r.text === exp && /apps\.apple\.com\/app\/id6840964711/.test(r.href) : !r.shown) && !errs.length;
      if (!ok) bad++; out.push((ok ? 'ok   ' : 'FAIL ') + name + ' (' + lang + '): ' + (r.shown ? '"' + r.text + '"' : 'hidden') + (errs.length ? ' errors ' + errs.join(';') : ''));
      await c.close();
    }
  }
  console.log(out.join('\n')); await b.close(); process.exit(bad ? 1 : 0);
})();
