import re, json, time, shutil, os, sys, subprocess
import version
SRC = os.path.dirname(os.path.abspath(__file__)) + '/'
ROOT = os.path.dirname(SRC.rstrip('/')) + '/'   # the repo root is what GitHub Pages serves
src = open(ROOT + 'dist/violin-toolkit.html', encoding='utf-8').read()
ver = time.strftime('%Y%m%d-%H%M%S')
# --test: build the test site (trix69.github.io/violin-toolkit-test/) into dist/test-site/ instead of the repo root.
# Both sites share the trix69.github.io origin, so each keeps its own cache names (PREFIX) and only ever touches those.
TEST = '--test' in sys.argv
OUT = ROOT + 'dist/test-site/' if TEST else ROOT
PREFIX = 'violin-toolkit-test-' if TEST else 'violin-toolkit-'
NAME = 'Violin Toolkit (Test)' if TEST else 'Violin Toolkit'
app_version = version.bumped(version.current()) if TEST else version.current()
shown = app_version + ('-test' if TEST else '')
head_add = '''<link rel="manifest" href="manifest.webmanifest">
<meta name="theme-color" content="#2f7679">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="%(name)s">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
<meta name="apple-itunes-app" content="app-id=6840964711, app-argument=https://trix69.github.io/violin-toolkit/">
<script>/* Safari's Smart App Banner (Trix): "Open" takes the iPhone app to the same tool or piece (#tuner, #t=cs) */
(function () { function arg() { var m = document.querySelector('meta[name=apple-itunes-app]'); if (m) m.content = 'app-id=6840964711, app-argument=https://trix69.github.io/violin-toolkit/' + location.hash; }
  arg(); window.addEventListener('hashchange', arg); })();</script>
<meta name="description" content="Free violin tuner, fingerboard, metronome and music symbols, plus a MIDI player, fingered sheet music as PDF and play-along with pitch and timing feedback. Works offline, in English and 中文.">
<meta property="og:type" content="website">
<meta property="og:title" content="Violin Toolkit">
<meta property="og:description" content="Free violin tuner, fingerboard, metronome and music symbols, plus a MIDI player, fingered sheet music as PDF and play-along with pitch and timing feedback. Works offline, in English and 中文.">
<meta property="og:url" content="https://trix69.github.io/violin-toolkit/">
<meta property="og:image" content="https://trix69.github.io/violin-toolkit/og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="Violin Toolkit">
<meta name="twitter:description" content="Free violin tuner, fingerboard, metronome and music symbols, plus a MIDI player, fingered sheet music as PDF and play-along with pitch and timing feedback. Works offline, in English and 中文.">
<meta name="twitter:image" content="https://trix69.github.io/violin-toolkit/og-image.png">
<script type="application/ld+json">
{"@context": "https://schema.org", "@type": "SoftwareApplication", "name": "Violin Toolkit",
 "description": "Free violin tuner, fingerboard, metronome and music symbols, plus a MIDI player, fingered sheet music as PDF and play-along with pitch and timing feedback. Works offline, in English and Chinese.",
 "url": "https://trix69.github.io/violin-toolkit/", "applicationCategory": "MusicApplication", "operatingSystem": "Any",
 "inLanguage": ["en", "zh-CN"], "isAccessibleForFree": true,
 "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"},
 "image": "https://trix69.github.io/violin-toolkit/og-image.png",
 "screenshot": ["https://trix69.github.io/violin-toolkit/screenshots/fingerboard.png", "https://trix69.github.io/violin-toolkit/screenshots/tuner.png", "https://trix69.github.io/violin-toolkit/screenshots/metronome.png"]}
</script>
'''
head_add = head_add.replace('%(name)s', NAME)
import hashlib as _hl
head_add = head_add.replace('og-image.png"', 'og-image.png?v=' + _hl.md5(open(SRC + 'icons/og-image.png', 'rb').read()).hexdigest()[:8] + '"')   # new picture -> new URL, so chat apps fetch it again (Trix, 2026-11-17)
if TEST:
    head_add += '''<meta name="robots" content="noindex">
<style>.test-ribbon { position: fixed; z-index: 300; top: 0; left: 50%; transform: translateX(-50%); padding: 2px 10px; border-radius: 0 0 8px 8px; background: #c2410c; color: #fff; font: 700 11px/1.4 ui-monospace, monospace; letter-spacing: .1em; pointer-events: none; }</style>
'''
    src = src.replace('<title>Violin Toolkit</title>', '<title>Violin Toolkit (Test)</title>', 1)
    # The two sites share trix69.github.io, so they share localStorage. Settings should follow the
    # user between them; once-only records must not, or trying them on the test site uses them up
    # on the live one. Rename those in the test page, in any quote style, and fail the build if
    # one is missed. (SystemExit, not assert, so python -O can't skip the checks.)
    for k in ('violin-tips-seen', 'violin-usage', 'violin-midi-files', 'violin-strings', 'violin-content', 'violin-content-next'):   # content updates: each site its own   # String Tracker data: the test site keeps its own   # imported MIDI files: the test site keeps its own
        pat = re.compile(r"""(['"`])%s\1""" % re.escape(k))
        if not pat.search(src):
            raise SystemExit('test build: key %s is no longer in the page' % k)
        src = pat.sub(lambda m: m.group(1) + k + '-test' + m.group(1), src)
        if pat.search(src):
            raise SystemExit('test build: %s still used under the live name' % k)
    # built-in tunes (Trix: only Twinkle and Ode are in the page): the test page downloads them from the test site, which
    # carries its own copy of src/midi (the dev versions, unknown to the live site), and keeps them under its own key
    LIVE_MIDI, TEST_MIDI = "'https://trix69.github.io/violin-toolkit/src/midi/'", "'https://trix69.github.io/violin-toolkit-test/src/midi/'"
    if src.count(LIVE_MIDI) != 1 or src.count("'violin-midi-demo:'") != 1:
        raise SystemExit('test build: DEMO_URL or the tune key is no longer in the page as expected')
    assert src.count('/*COPYTEST*/false') == 1
    src = src.replace('/*COPYTEST*/false', '/*COPYTEST*/true')   # copy keys: a missing key throws on the test site
    src = src.replace(LIVE_MIDI, TEST_MIDI).replace("'violin-midi-demo:'", "'violin-midi-demo-test:'")
    os.makedirs(OUT + 'src/midi', exist_ok=True)
    for f in os.listdir(OUT + 'src/midi'):
        os.remove(OUT + 'src/midi/' + f)
    for f in sorted(os.listdir(SRC + 'midi')):
        if f.endswith(('.mxl', '.mid', '.json')): shutil.copy(SRC + 'midi/' + f, OUT + 'src/midi/' + f)
    # the player's view's 3D violin: the test page downloads the test site's copy (the dev version)
    LIVE_PV3, TEST_PV3 = "'https://trix69.github.io/violin-toolkit/src/pv3d/'", "'https://trix69.github.io/violin-toolkit-test/src/pv3d/'"
    if src.count(LIVE_PV3) != 1:
        raise SystemExit('test build: PV3_URL is no longer in the page as expected')
    src = src.replace(LIVE_PV3, TEST_PV3)
    os.makedirs(OUT + 'src/pv3d', exist_ok=True)
    shutil.copy(SRC + 'pv3d/violin.vtv', OUT + 'src/pv3d/violin.vtv')
    # Every other quoted violin-* / vt-* key must be one that is meant to be shared. A new key fails
    # the build here until it is added to SHARED (a setting) or to the rename list above (once-only).
    # Any case, - or _; a bare 'violin-' fragment means a key built by concatenation, also flagged.
    SHARED = {'violin-full', 'violin-early', 'violin-lang', 'violin-theme', 'violin-names', 'violin-a4', 'violin-temper', 'violin-metronome-v2', 'violin-flash', 'violin-dialclick', 'violin-keys', 'violin-autoupdate', 'violin-midi-loop', 'violin-midi-mix', 'violin-midi-vib', 'violin-midi-pv', 'violin-midi-wf', 'violin-pv3d', 'violin-midi-pv3', 'violin-fg-level', 'violin-fg-size', 'violin-rate', 'violin-pa-view', 'violin-pa-sub', 'violin-pa-show',
              'violin-fingerboard-v2', 'vt-mode',
              'vt-a4-v2', 'vt-id', 'violin-pp', 'violin-pp-due',                                # tuner.html's old A4 select, cut out by build.py
              'violin-toolkit-', 'violin-toolkit-test-'}   # cache-name prefixes (data-cache), not keys
    keylike = re.compile(r"""(['"`])((?:violin|vt)[_-][A-Za-z0-9_-]+)\1""", re.I)
    frag = re.compile(r"""(['"`])((?:violin|vt)[_-])\1""", re.I)
    found = {m[1] for m in keylike.findall(src)}
    unknown = sorted(k for k in found if k not in SHARED and not k.endswith('-test'))
    unknown += sorted({m[1] for m in frag.findall(src)})
    if unknown:
        raise SystemExit('test build: decide whether these keys are shared settings or once-only: %s' % ', '.join(unknown))
    # a prefix put together at runtime: `violin-${x}`, or 'violin' + '-x'
    tpl = re.compile(r"""(?:violin|vt)[_-]\$\{""", re.I)
    cat = re.compile(r"""(['"`])(?:violin|vt)\1\s*\+\s*(['"`])[_-]""", re.I)
    if tpl.search(src) or cat.search(src):
        raise SystemExit('test build: key prefix assembled at runtime, cannot be checked')
    # i18n.js sets the title when the language changes; keep the test marker there too
    src = src.replace("document.title = lang === 'zh' ? '小提琴工具箱' : 'Violin Toolkit';",
                      "document.title = (lang === 'zh' ? '小提琴工具箱' : 'Violin Toolkit') + ' (Test)';", 1)
    src = src.replace('<body>', '<body><div class="test-ribbon" aria-hidden="true">TEST</div>', 1) if '<body>' in src else re.sub(r'(<body[^>]*>)', r'\1<div class="test-ribbon" aria-hidden="true">TEST</div>', src, 1)
# the Settings version button: which build this is and which saved copies belong to this site
src, n = re.subn(r'data-version="[^"]*"><span>Version [^<]*</span>',
                 'data-version="%s" data-build="%s" data-cache="%s"><span>Version %s</span>' % (app_version, ver, PREFIX, shown), src)
assert n == 1
# drop the old data-URI apple-touch-icon so the real file is used
src = re.sub(r'<link rel="apple-touch-icon"[^>]*>', '', src)
assert src.count('</head>') == 1 and src.count('</body>') == 1
reg = '''<script>
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
}
</script>
'''
out = src.replace('</head>', head_add + '</head>').replace('</body>', reg + '</body>')
os.makedirs(OUT + 'screenshots', exist_ok=True)
for f in ('fingerboard.png', 'tuner.png', 'metronome.png'):
    if os.path.exists(SRC + 'screenshots/' + f):
        shutil.copy(SRC + 'screenshots/' + f, OUT + 'screenshots/' + f)
for f in ('icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png', 'og-image.png'):
    shutil.copy(SRC + 'icons/' + f, OUT + f)
open(OUT + 'index.html', 'w', encoding='utf-8').write(out)
shutil.copy(ROOT + 'dist/content.json', OUT + 'content.json')   # content updates (src/content.js): text and the tune list, number in version.json "content"
# read by the Settings version button to see whether a newer release is online
json.dump({'version': app_version, 'build': ver, 'pp': open(SRC + 'PP_VERSION').read().strip(), 'play': open(SRC + 'PLAY_VERSION').read().strip(), 'appstore': open(SRC + 'APPSTORE_VERSION').read().strip(), 'min': open(SRC + 'MIN_VERSION').read().strip(), 'content': json.load(open(ROOT + 'dist/content.json'))['v']}, open(OUT + 'version.json', 'w'))   # min: the oldest version still supported (src/MIN_VERSION); older apps with the automatic check on must update (Trix, 2026-12-12)   # play: the version Google Play offers (src/PLAY_VERSION, raised when Trix says Play approved a release); the Play app compares with it, not with the website's   # pp: the privacy policy's date (the app re-asks when it is newer)
json.dump({
  "name": NAME, "short_name": "VT Test" if TEST else "Violin Toolkit", "description": "Violin tuner, fingerboard, metronome, symbols, MIDI player, fingered sheet music and play-along.",
  "id": "/violin-toolkit-test/" if TEST else "/violin-toolkit/", "lang": "en", "dir": "ltr", "categories": ["music", "education", "utilities"],
  "start_url": "./", "scope": "./", "display": "standalone", "orientation": "portrait",
  "background_color": "#16201b", "theme_color": "#2f7679",
  "icons": [
    {"src": "icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any"},   # rounded corners, transparent outside (Trix: Chrome on a computer shows "any" icons as they are); the maskable one stays square for Android to shape
    {"src": "icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any"},
    {"src": "icon-maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable"}
  ],
  "screenshots": [
    {"src": "screenshots/fingerboard.png", "sizes": "1080x1920", "type": "image/png", "form_factor": "narrow", "label": "Fingerboard: press and hold any note"},
    {"src": "screenshots/tuner.png", "sizes": "1080x1920", "type": "image/png", "form_factor": "narrow", "label": "Tuner for G, D, A and E"},
    {"src": "screenshots/metronome.png", "sizes": "1080x1920", "type": "image/png", "form_factor": "narrow", "label": "Metronome with tap tempo"}
  ]}, open(OUT + 'manifest.webmanifest', 'w'), indent=2)
open(OUT + 'sw.js', 'w').write('''/* Violin Toolkit service worker. VERSION changes on every build, which makes phones fetch it.
   A new release is saved as soon as it is out, but the page shown stays the one the user is on until
   they choose Update (Settings version line, or the "new version" popup): the page writes that build
   stamp to META 'current'. So Later, or Settings > Automatic update check Off, keeps the old version. */
const VERSION = '%(prefix)s%(ver)s';
const PREFIX = '%(prefix)s', META = PREFIX + 'meta';
/* only this site's saved copies: production and test share trix69.github.io, so never touch the other's */
const MINE = k => /^%(prefix)s\\d{8}-\\d{6}$/.test(k);
const CORE = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(async c => {
    /* index.html is essential; the rest is best effort so one failure cannot block the install */
    await c.add(new Request('index.html', { cache: 'reload' }));
    await Promise.all(CORE.filter(u => u !== 'index.html').map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => {})));
  }).then(() => self.skipWaiting()));
});
/* the saved copy to show: the one chosen, else this release (first install, or a phone coming from
   1.20 or earlier, whose page never records a choice) */
async function chosen() {
  const m = await caches.open(META), r = await m.match('current');
  const cur = r ? PREFIX + (await r.text()) : null;
  if (cur && await caches.has(cur)) return cur;
  await m.put('current', new Response(VERSION.slice(PREFIX.length)));
  return VERSION;
}
self.addEventListener('activate', e => {
  e.waitUntil(chosen().then(keep => caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION && k !== keep && MINE(k)).map(k => caches.delete(k)))))
    .then(() => self.clients.claim()));
});
async function page() {
  for (const k of [await chosen(), VERSION]) {
    const c = await caches.open(k), hit = (await c.match('index.html')) || (await c.match('./'));
    if (hit) return hit;
  }
}
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  /* the page asked for the network on purpose (version check, Update); don't answer from the saved copy */
  if (req.cache === 'no-store') return;
  const url = new URL(req.url);
  const fonts = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (url.origin !== location.origin && !fonts) return;
  /* a built-in tune (src/midi/): always from the network, never from this cache; once downloaded the page keeps it itself */
  if (url.origin === location.origin && url.pathname.indexOf('/src/midi/') >= 0) return;
  if (url.origin === location.origin && url.pathname.indexOf('/src/pv3d/') >= 0) return;   /* the 3D violin: the page keeps it itself */
  /* only the app's own address opens the app; other pages on the site (docs/privacy.html) come from the network */
  const scope = new URL(self.registration.scope).pathname;
  if (req.mode === 'navigate' && url.origin === location.origin && url.pathname !== scope && url.pathname !== scope + 'index.html') return;
  if (req.mode === 'navigate') {
    /* always open from the chosen saved copy; the network only when nothing is saved yet */
    e.respondWith((async () => {
      const hit = await page();
      if (hit) return hit;
      const r = await fetch('index.html', { cache: 'no-cache' }).catch(() => null);
      if (r && r.ok) { (await caches.open(VERSION)).put('index.html', r.clone()); return r; }
      return new Response('Offline and not saved yet. Open this app once with internet.', { status: 503, headers: { 'Content-Type': 'text/plain' } });
    })());
    return;
  }
  e.respondWith((async () => {
    const c = await caches.open(VERSION);
    const hit = await c.match(req);
    const net = fetch(req).then(r => { if (r && (r.ok || r.type === 'opaque')) c.put(req, r.clone()); return r; }).catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }
    return (await net) || Response.error();
  })());
});
''' % {'prefix': PREFIX, 'ver': ver})
print('built', ver, len(out))
# the /get page (Trix, 2026-12-13): one QR address that sends each phone to its store (src/make_get.py)
subprocess.check_call([sys.executable, SRC + 'make_get.py'] + (['--test'] if TEST else []))
