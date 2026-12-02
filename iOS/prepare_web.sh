#!/bin/bash
# Copies the standalone page into the iPhone app, without the built-in MIDI tunes' bytes (Trix): like the Android
# app, each tune downloads from the website the first time it is played (src/midi.js DEMO_URL) and is kept.
# The page's version (Settings, the App Store update check) is set to the app's own (Info.plist
# CFBundleShortVersionString), so a TestFlight build made before the website's release says the same as the app.
# Usage: iOS/prepare_web.sh [page.html]   (default dist/standalone.html). Xcode Cloud runs it from ci_scripts/ci_post_clone.sh.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd); ROOT=$(dirname "$HERE")
PAGE=${1:-$ROOT/dist/standalone.html}; OUT=$HERE/ViolinToolkit/web/index.html
mkdir -p "$(dirname "$OUT")"   # a fresh clone (Xcode Cloud) has no web/: the page is not in git
cp "$PAGE" "$OUT"
python3 -I - "$OUT" "$HERE/ViolinToolkit/Info.plist" <<'PY'
import re, sys, plistlib
p = sys.argv[1]; s = open(p, encoding='utf-8').read()
v = plistlib.load(open(sys.argv[2], 'rb'))['CFBundleShortVersionString']
s, n = re.subn(r'data-version="[^"]*"([^<]*)<span>Version [^<]*</span>', lambda m: 'data-version="%s"%s<span>Version %s</span>' % (v, m.group(1), v), s)
if n != 1: raise SystemExit('the version button should appear once, found %d' % n)
# Twinkle (小星星) and Ode to Joy (欢乐颂) are the only tunes inside the app (src/build.py BUNDLED, the same in every
# build): the first tune works offline (store review; Trix). The others download on first choice. Checked, not stripped.
b64 = re.findall(r'"f": "([^"]*)", "h": "[^"]*", "b64": "[A-Za-z0-9+/=]*"', s)
if sorted(b64) != ['ode.mxl', 'twinkle.mxl'] or not re.search(r'"f": "twinkle\.mxl", "h": "[^"]*", "b64": "[A-Za-z0-9+/=]{100,}"', s) or not re.search(r'"f": "ode\.mxl", "h": "[^"]*", "b64": "[A-Za-z0-9+/=]{100,}"', s):
    raise SystemExit('built-in tunes inside the page should be exactly Twinkle and Ode, found: %s' % b64)
n = len(re.findall(r'"f": "[^"]*\.(?:mxl|mid)", "h": "[0-9a-f]{10}"', s)) - 2
open(p, 'w', encoding='utf-8').write(s); print('version %s; built-in tunes: Twinkle and Ode inside, %d downloaded on first choice; page %d KB' % (v, n, len(s.encode()) // 1024))
PY
