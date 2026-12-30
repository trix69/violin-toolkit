"""The /get page (Trix, 2026-12-13): one address for printed QR codes that sends each phone to its own store.

    python3 src/make_get.py [--test]      (make_pwa.py runs it)

Writes get/index.html and get/qr.svg into the site (the repo root, or dist/test-site/ with --test).
iPhone / iPad -> App Store, Android -> Google Play, anything else -> a page with both, the web app and a QR.
China mainland (a zh-CN language and a China time zone): no App Store listing yet (ICP filing) and no Google
Play, so those phones get a choice instead: the web app (iPhone) or the APK (Android) first, the store second.
In-app browsers (WeChat, QQ, Weibo, ...) can't open the stores or download an APK: they get the page with a
hint to open it in the browser. No cookies, no tracking, no outside scripts. ?stay shows the page without
redirecting; ?cn=1 / ?cn=0 force the China choice on or off (both for testing).
"""
import os, sys, json, html, shutil, importlib.util

SRC = os.path.dirname(os.path.abspath(__file__)) + '/'
ROOT = os.path.dirname(SRC.rstrip('/')) + '/'
TEST = '--test' in sys.argv
OUT = (ROOT + 'dist/test-site/' if TEST else ROOT) + 'get/'
SITE = 'https://trix69.github.io/violin-toolkit' + ('-test' if TEST else '') + '/'
URL = SITE + 'get'                     # what the QR holds (GitHub Pages answers /get with get/index.html)
APP_STORE = 'https://apps.apple.com/app/id6840964711'
PLAY = 'https://play.google.com/store/apps/details?id=io.github.trix69.violintoolkit'
APK = 'https://trix69.github.io/violin-toolkit/apk/violin-toolkit-android.apk'   # the live APK, also from the test site
# Trix, 2026-12-13: Google Play was greyed out until the production release went live; 1.62 published 2026-12-13 06:57.
# Set True when Google approves; then Android phones go straight to Play again.
PLAY_LIVE = True

_s = importlib.util.spec_from_file_location('vt_qr', SRC + 'qr.py'); qr = importlib.util.module_from_spec(_s); _s.loader.exec_module(qr)


def qr_svg(text, px=None):
    """The QR at level Q with the app icon in the middle (7 modules on a white square 9 across, as on the
    Fingerings page), a 4-module quiet zone. The icon keeps its own dark colours, like a store icon."""
    n, d = qr.qr_svg_path(text, 'Q')
    q, w = 4, n + 8
    icon = open(SRC + 'icons/icon.svg').read()
    icon = icon[icon.index('>', icon.index('<svg')) + 1:icon.rindex('</svg>')].replace('id="ink"', 'id="vtget-ink"').replace('#ink"', '#vtget-ink"')
    assert 'id="ink"' not in icon
    c = q + n / 2
    size = ' width="%d" height="%d"' % (px, px) if px else ''
    return ('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 %d %d"%s role="img" aria-label="QR code: %s">'
            '<rect width="%d" height="%d" fill="#fff"/><path fill="#000" transform="translate(%d %d)" d="%s"/>'
            '<rect x="%g" y="%g" width="9" height="9" fill="#fff"/>'
            '<svg x="%g" y="%g" width="7" height="7" viewBox="0 0 512 512">%s</svg></svg>'
            % (w, w, size, html.escape(text), w, w, q, q, d, c - 4.5, c - 4.5, c - 3.5, c - 3.5, icon))


PAGE = r'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Get Violin Toolkit</title>
<meta name="description" content="Violin Toolkit for iPhone, iPad and Android: tuner, fingerboard, metronome, MIDI player and more. Free, offline, no ads.">
<link rel="icon" href="../icon-192.png">
<link rel="apple-touch-icon" href="../apple-touch-icon.png">
<meta property="og:title" content="Violin Toolkit">
<meta property="og:description" content="Free violin practice app for iPhone, iPad and Android.">
<meta property="og:image" content="__SITE__og-image.png">
__NOINDEX__<style>
:root { color-scheme: light dark; --bg: #f4f6f4; --card: #fff; --ink: #16201b; --mute: #5b665f; --line: #d9dfda; --acc: #1f6f4a; --acc-ink: #fff; --note: #fff7e0; --note-line: #e8d48a; }
@media (prefers-color-scheme: dark) { :root { --bg: #101512; --card: #1a211d; --ink: #e9efea; --mute: #9aa59e; --line: #2c3530; --acc: #4fbf86; --acc-ink: #0d1410; --note: #2a2614; --note-line: #5c5020; } }
* { box-sizing: border-box; }
body { margin: 0; min-height: 100vh; background: var(--bg); color: var(--ink); font: 16px/1.5 system-ui, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; display: flex; align-items: center; justify-content: center; padding: 24px 16px; }
main { width: 100%; max-width: 420px; background: var(--card); border: 1px solid var(--line); border-radius: 18px; padding: 28px 22px 22px; text-align: center; }
.icon { width: 84px; height: 84px; border-radius: 19px; display: block; margin: 0 auto 12px; }
h1 { font-size: 1.5rem; margin: 0 0 4px; }
.tag { color: var(--mute); margin: 0 0 18px; }
.note { text-align: left; background: var(--note); border: 1px solid var(--note-line); border-radius: 12px; padding: 12px 14px; margin: 0 0 16px; font-size: .95rem; }
.note b { display: block; margin-bottom: 4px; }
.note ol { margin: 6px 0 0; padding-left: 1.3em; }
.btns { display: flex; flex-direction: column; gap: 10px; }
.btn { display: flex; align-items: center; justify-content: center; gap: 10px; min-height: 50px; padding: 10px 16px; border-radius: 12px; border: 1px solid var(--line); color: var(--ink); text-decoration: none; font-weight: 600; }
.btn svg { width: 22px; height: 22px; flex: none; fill: currentColor; }
.btn.off { opacity: .45; pointer-events: none; cursor: default; }
.btn.main { background: var(--acc); border-color: var(--acc); color: var(--acc-ink); }
.btn small { display: block; font-weight: 400; font-size: .8rem; opacity: .8; }
.btn span { text-align: left; }
.status { color: var(--mute); min-height: 1.5em; margin: 14px 0 0; font-size: .9rem; }
.qr { margin: 20px auto 0; }
.qr svg { width: 168px; height: 168px; display: block; margin: 0 auto 6px; border-radius: 8px; }
.qr p { margin: 0; color: var(--mute); font-size: .85rem; }
.lang { margin-top: 16px; font-size: .85rem; }
.lang a { color: var(--mute); }
.vr { margin: 22px 0 0; padding-top: 18px; border-top: 1px solid var(--line); }   /* Violin Toolkit VR teaser + trailer (Trix, 2026-12-27) */
.vr h2 { font-size: 1.15rem; margin: 0 0 6px; }
.vr p { color: var(--mute); margin: 0 0 12px; font-size: .95rem; }
.vr .btn + .btn { margin-top: 10px; }   /* SteamVR, greyed until released (Trix, 2026-12-31) */
.vr video { display: block; width: 100%; aspect-ratio: 16 / 9; border-radius: 12px; background: #000; margin: 0 0 10px; }
[hidden] { display: none !important; }
</style>
</head>
<body>
<main>
  <img class="icon" src="../icon-192.png" alt="">
  <h1 id="name">Violin Toolkit</h1>
  <p class="tag" id="tag">Tuner, fingerboard, metronome, MIDI player and more. Free, offline, no ads.</p>
  <div class="note" id="note" hidden></div>
  <div class="btns">
    <a class="btn" id="ios" href="__APPSTORE__"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16.4 12.6c0-2.4 2-3.6 2.1-3.7-1.1-1.7-2.9-1.9-3.5-1.9-1.5-.2-2.9.9-3.7.9-.8 0-1.9-.9-3.2-.8-1.6 0-3.1 1-4 2.4-1.7 3-.4 7.4 1.2 9.8.8 1.2 1.8 2.5 3 2.4 1.2 0 1.7-.8 3.1-.8 1.5 0 1.9.8 3.2.8 1.3 0 2.2-1.2 3-2.4.9-1.4 1.3-2.7 1.3-2.8 0 0-2.5-1-2.5-3.9zM14 5.5c.7-.8 1.1-1.9 1-3-1 0-2.1.7-2.8 1.5-.6.7-1.2 1.8-1 2.9 1 .1 2.1-.6 2.8-1.4z"/></svg><span id="iosT">App Store<small>iPhone · iPad</small></span></a>
    <a class="btn" id="play" href="__PLAY__"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.2 2.6 13.6 12l-9.4 9.4c-.4-.2-.7-.7-.7-1.3V3.9c0-.6.3-1.1.7-1.3zm10.4 10.4 2.6 2.6-11.1 6.4 8.5-9zm3.9-3.6 2.7 1.6c.8.5.8 1.6 0 2l-2.7 1.6-2.9-2.6 2.9-2.6zM6.1 2 17.2 8.4 14.6 11 6.1 2z"/></svg><span id="playT">Google Play<small>Android</small></span></a>
    <a class="btn" id="apk" href="__APK__" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 3h2v10.2l3.6-3.6 1.4 1.4-6 6-6-6 1.4-1.4 3.6 3.6V3zM4 18h16v2H4z"/></svg><span id="apkT">Android APK<small>Direct download</small></span></a>
    <a class="btn" id="web" href="../"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm6.9 6h-3a15.7 15.7 0 0 0-1.3-3.9A8 8 0 0 1 18.9 8zM12 4c.8 1.2 1.5 2.5 1.9 4h-3.8c.4-1.5 1.1-2.8 1.9-4zM4.3 14a8 8 0 0 1 0-4h3.4a16 16 0 0 0 0 4H4.3zm.8 2h3a15.7 15.7 0 0 0 1.3 3.9A8 8 0 0 1 5.1 16zm3-8h-3a8 8 0 0 1 4.3-3.9C8.9 5.3 8.4 6.6 8.1 8zM12 20c-.8-1.2-1.5-2.5-1.9-4h3.8c-.4 1.5-1.1 2.8-1.9 4zm2.3-6H9.7a14.6 14.6 0 0 1 0-4h4.6a14.6 14.6 0 0 1 0 4zm.3 5.9c.6-1.2 1-2.5 1.3-3.9h3a8 8 0 0 1-4.3 3.9zm1.7-5.9a16 16 0 0 0 0-4h3.4a8 8 0 0 1 0 4h-3.4z"/></svg><span id="webT">Use in the browser<small>Same app, works offline</small></span></a>
  </div>
  <p class="status" id="status" role="status"></p>
  <div class="qr" id="qr" hidden>__QR__<p id="qrT">Scan with your phone</p></div>
  <section class="vr" aria-labelledby="vrH">
    <h2 id="vrH">New: Violin Toolkit VR for Meta Quest 3 and 3S</h2>
    <p id="vrP">Pick up a controller and play the violin in VR. No violin and no experience needed: your controller is the bow, and the faster you bow, the louder it sounds. Play in twenty virtual rooms, from a grand concert hall to the Moon and a sleigh under the northern lights. Already play? Bring your own violin and practise with your hands and bow in view. Made for Meta Quest 3 and Meta Quest 3S.</p>
    <video id="vrV" controls playsinline preload="none" poster="vr-trailer.jpg" aria-label="Violin Toolkit VR trailer"><source src="vr-trailer.mp4" type="video/mp4"></video>
    <a class="btn" id="vr" href="https://www.meta.com/experiences/app/1634122346447172/" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14a3 3 0 0 1 3 3v4a3 3 0 0 1-3 3h-3.2a2 2 0 0 1-1.7-1l-.6-1a1.7 1.7 0 0 0-3 0l-.6 1a2 2 0 0 1-1.7 1H5a3 3 0 0 1-3-3v-4a3 3 0 0 1 3-3zm1.5 3.2a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6zm11 0a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6z"/></svg><span id="vrT">Meta Quest 3 · 3S<small>Violin Toolkit VR · Meta Horizon Store</small></span></a>
    <span class="btn off" id="vrSteam" aria-disabled="true"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h18a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-7v2h3v2H7v-2h3v-2H3a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zm1 2v9h16V6z"/></svg><span id="vrSteamT">SteamVR<small>PC VR headsets · Coming soon</small></span></span>
  </section>
  <p class="lang"><a href="#" id="lang">中文</a></p>
</main>
<script>
(function () {
  var APPSTORE = '__APPSTORE__', PLAY = '__PLAY__', PLAY_LIVE = __PLAYLIVE__;
  /* the Play listing in the page's language (Trix, 2026-12-13): Chinese -> the zh-CN listing text */
  /* the App Store web page in Chinese too (?l=zh-Hans-CN shows the zh-Hans listing; the App Store app itself follows the phone) */
  function appUrl(L) { return APPSTORE + (L === 'zh' ? '?l=zh-Hans-CN' : ''); }
  function playUrl(L) { return PLAY + (L === 'zh' ? '&hl=zh_CN' : '&hl=en'); }
  var T = {
    en: { name: 'Violin Toolkit', tag: 'Tuner, fingerboard, metronome, MIDI player and more. Free, offline, no ads.',
      ios: 'App Store<small>iPhone · iPad</small>', play: 'Google Play<small>Android</small>', playSoon: 'Google Play<small>Coming soon</small>', apk: 'Android APK<small>Direct download</small>', vr: 'Meta Quest 3 · 3S<small>Violin Toolkit VR · Meta Horizon Store</small>', vrSteam: 'SteamVR<small>PC VR headsets · Coming soon</small>', vrH: 'New: Violin Toolkit VR for Meta Quest 3 and 3S', vrV: 'Violin Toolkit VR trailer',
      vrP: 'Pick up a controller and play the violin in VR. No violin and no experience needed: your controller is the bow, and the faster you bow, the louder it sounds. Play in twenty virtual rooms, from a grand concert hall to the Moon and a sleigh under the northern lights. Already play? Bring your own violin and practise with your hands and bow in view. Made for Meta Quest 3 and Meta Quest 3S.',
      web: 'Use in the browser<small>Same app, works offline</small>', qr: 'Scan with your phone', lang: '中文',
      goIos: 'Opening the App Store…', goPlay: 'Opening Google Play…',
      inapp: '<b>Open this page in your browser</b>This app’s browser can’t open the App Store or download apps. Tap ··· or the menu at the top right and choose “Open in browser”.',
      cnIos: '<b>Not on the China mainland App Store yet</b>Use the web version, it works the same and offline:<ol><li>Open it in Safari (button below)</li><li>Tap Share, then “Add to Home Screen”</li></ol>With an Apple ID from another region you can use the App Store.',
      cnId: '<b>China mainland Apple ID?</b>Violin Toolkit is not on the China mainland App Store yet. Use the web version, it works the same and offline.',
      cnDesk: '<b>Not on the China mainland App Store yet</b>With a China mainland Apple ID, scan the code with your iPhone or iPad, choose “Use in the browser”, then Share → “Add to Home Screen”.',
      cnIdWeb: 'Use in the browser<small>For China mainland Apple IDs</small>',
      cnIosWeb: 'Open the web version<small>Then Share → Add to Home Screen</small>', cnIosStore: 'App Store<small>Apple ID from another region</small>',
      cnAnd: '<b>Most Android phones in China have no Google Play</b>Download the app directly (APK). It may take a moment to start.',
      cnApk: 'Download for Android (APK)<small>May take a moment</small>', cnPlay: 'Google Play<small>If your phone has it</small>' },
    zh: { name: '小提琴工具箱', tag: '调音器、指板、节拍器、MIDI 播放器等。免费、离线可用、无广告。',
      ios: 'App Store<small>iPhone · iPad</small>', play: 'Google Play<small>安卓</small>', playSoon: 'Google Play<small>即将上线</small>', apk: '安卓安装包 APK<small>直接下载</small>', vr: 'Meta Quest 3 · 3S<small>小提琴工具箱 VR · Meta Horizon 商店</small>', vrSteam: 'SteamVR<small>PC VR 头显 · 即将上线</small>', vrH: '全新上线：小提琴工具箱 VR（Meta Quest 3 / 3S）', vrV: '小提琴工具箱 VR 宣传视频',
      vrP: '拿起手柄，在 VR 里拉小提琴。不需要小提琴，也不需要任何基础：手柄就是琴弓，运弓越快，琴声越响。在二十个虚拟场景中演奏，从宏伟的音乐厅到月球，再到北极光下的雪橇。已经会拉琴？带上自己的小提琴来练习，双手和琴弓都清晰可见。专为 Meta Quest 3 和 Meta Quest 3S 打造。',
      web: '在浏览器中使用<small>功能相同，可离线使用</small>', qr: '用手机扫码', lang: 'English',
      goIos: '正在打开 App Store…', goPlay: '正在打开 Google Play…',
      inapp: '<b>请在浏览器中打开本页</b>当前应用内的浏览器无法打开应用商店或下载应用。请点右上角“···”，选择“在浏览器打开”。',
      cnIos: '<b>中国区 App Store 暂未上线</b>请使用网页版，功能相同，可离线使用：<ol><li>用 Safari 打开（点下方按钮）</li><li>点“分享”→“添加到主屏幕”</li></ol>如有其他地区的 Apple ID，可前往 App Store。',
      cnId: '<b>使用中国区 Apple ID？</b>小提琴工具箱暂未在中国区 App Store 上线。请使用网页版，功能相同，可离线使用。',
      cnDesk: '<b>中国区 App Store 暂未上线</b>使用中国区 Apple ID 的 iPhone / iPad：请用手机扫码，选择“在浏览器中使用”，再点“分享”→“添加到主屏幕”。',
      cnIdWeb: '在浏览器中使用<small>中国区 Apple ID 用户适用</small>',
      cnIosWeb: '打开网页版<small>然后 分享 → 添加到主屏幕</small>', cnIosStore: 'App Store<small>其他地区 Apple ID</small>',
      cnAnd: '<b>国内安卓手机一般没有 Google Play</b>请直接下载安装包（APK），开始下载可能需要稍等片刻。',
      cnApk: '下载安卓版（APK）<small>可能需要稍等</small>', cnPlay: 'Google Play<small>手机已装 Google Play 时</small>' }
  };
  var q = location.search, nav = navigator, ua = nav.userAgent || '';
  var langs = (nav.languages && nav.languages.length ? nav.languages : [nav.language || 'en']).map(function (l) { return String(l).toLowerCase(); });
  var zh = /[?&]lang=zh/.test(q) || (!/[?&]lang=en/.test(q) && /^zh/.test(langs[0]));
  var ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && nav.maxTouchPoints > 1);   /* iPadOS presents itself as a Mac */
  var android = !ios && /Android/.test(ua);
  var inapp = /MicroMessenger|WeChat|\bQQ\/|MQQBrowser.*\bQQ|Weibo|DingTalk|AliApp|XiaoHongShu|discover|Douyin|aweme|FBAN|FBAV|Instagram|Line\//i.test(ua);
  var tz = ''; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) {}
  var cn = /[?&]cn=1/.test(q) || (!/[?&]cn=0/.test(q) && /^Asia\/(Shanghai|Chongqing|Chungking|Harbin|Urumqi|Kashgar)$/.test(tz)
    && langs.some(function (l) { return /^zh(-hans)?(-cn)?$|^zh-cn|^zh-hans-cn/.test(l); }));
  /* Simplified Chinese = any zh except Traditional (iOS may say zh-AU or zh-Hans-AU) (Trix, 2026-12-13): the visitor may have a China mainland Apple ID wherever they are (the page
     can't see the Apple ID region), so iPhones get the page with the China note instead of a jump to the store */
  var hans = /[?&]lang=zh/.test(q) || (!/[?&]lang=en/.test(q) && /^zh(-|$)/.test(langs[0]) && !/^zh-(hant|tw|hk|mo)/.test(langs[0]));
  var stay = /[?&]stay\b/.test(q), stKey = '';
  function $(id) { return document.getElementById(id); }
  function show(L) {
    var t = T[L]; document.documentElement.lang = L === 'zh' ? 'zh-CN' : 'en';
    document.title = (L === 'zh' ? '下载' : 'Get ') + t.name;
    $('name').textContent = t.name; $('tag').textContent = t.tag; $('qrT').textContent = t.qr; $('lang').textContent = t.lang;
    $('iosT').innerHTML = t.ios; $('playT').innerHTML = t.play; $('apkT').innerHTML = t.apk; $('webT').innerHTML = t.web; $('vrT').innerHTML = t.vr; $('vrSteamT').innerHTML = t.vrSteam; $('vrH').textContent = t.vrH; $('vrP').textContent = t.vrP; $('vrV').setAttribute('aria-label', t.vrV);
    var note = '', order = ['ios', 'play', 'apk', 'web'], main = null;
    $('apk').hidden = true;
    if (ios && cn) { note = t.cnIos; order = ['web', 'ios']; main = 'web'; $('webT').innerHTML = t.cnIosWeb; $('iosT').innerHTML = t.cnIosStore; }
    else if (android && cn) { note = t.cnAnd; order = ['apk', 'play', 'web']; main = 'apk'; $('apkT').innerHTML = t.cnApk; $('playT').innerHTML = t.cnPlay; }
    else if (ios && L === 'zh') { note = t.cnId; order = ['ios', 'web']; main = 'ios'; $('webT').innerHTML = t.cnIdWeb; }
    else if (ios) { order = ['ios', 'web']; main = 'ios'; }
    else if (android) { order = PLAY_LIVE ? ['play', 'apk', 'web'] : ['apk', 'play', 'web']; main = PLAY_LIVE ? 'play' : 'apk'; }
    if (L === 'zh' && !ios && !android) note = t.cnDesk;   /* the note follows the language shown (also after the 中文 switch) */
    if (inapp && (ios || android)) note = t.inapp + (note ? '<br><br>' + note : '');
    $('note').innerHTML = note; $('note').hidden = !note;
    var box = document.querySelector('.btns');
    ['ios', 'play', 'apk', 'web'].forEach(function (id) { $(id).hidden = order.indexOf(id) < 0; $(id).classList.toggle('main', id === main); });
    order.forEach(function (id) { box.appendChild($(id)); });
    if (!PLAY_LIVE) { $('playT').innerHTML = t.playSoon; $('play').classList.remove('main'); }
    $('ios').setAttribute('href', appUrl(L));
    $('play').classList.toggle('off', !PLAY_LIVE);
    if (PLAY_LIVE) { $('play').setAttribute('href', playUrl(L)); $('play').removeAttribute('aria-disabled'); $('play').removeAttribute('tabindex'); }
    else { $('play').removeAttribute('href'); $('play').setAttribute('aria-disabled', 'true'); $('play').setAttribute('tabindex', '-1'); }
    $('qr').hidden = ios || android;
    if (stKey) $('status').textContent = t[stKey];   /* the 'Opening…' line follows the 中文 / English switch */
    return t;
  }
  var L = zh ? 'zh' : 'en', t = show(L);
  $('lang').addEventListener('click', function (e) { e.preventDefault(); L = L === 'zh' ? 'en' : 'zh'; t = show(L); });
  if (stay || cn || inapp || (ios && hans)) return;
  if (ios) { stKey = 'goIos'; $('status').textContent = t.goIos; location.replace(appUrl(L)); }
  else if (android && PLAY_LIVE) { stKey = 'goPlay'; $('status').textContent = t.goPlay; location.replace(playUrl(L)); }
})();
</script>
</body>
</html>
'''


def build():
    os.makedirs(OUT, exist_ok=True)
    page = (PAGE.replace('__APPSTORE__', APP_STORE).replace('__PLAY__', PLAY).replace('__APK__', APK).replace('__SITE__', SITE)
            .replace('__QR__', qr_svg(URL)).replace('__PLAYLIVE__', 'true' if PLAY_LIVE else 'false').replace('__NOINDEX__', '<meta name="robots" content="noindex">\n' if TEST else ''))
    assert '__' not in page.replace('__proto__', ''), 'unfilled placeholder'
    open(OUT + 'index.html', 'w', encoding='utf-8').write(page)
    for f in ('vr-trailer.mp4', 'vr-trailer.jpg'):   # 720p web copy of the VR store trailer (src/get/)
        shutil.copyfile(SRC + 'get/' + f, OUT + f)
    open(OUT + 'qr.svg', 'w', encoding='utf-8').write('<?xml version="1.0" encoding="UTF-8"?>\n' + qr_svg(URL, 1024))
    print('get page:', URL)


if __name__ == '__main__':
    build()
