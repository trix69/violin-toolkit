#!/bin/bash
# Copies the standalone page into the iPhone app with every built-in tune and the 3D violin inside (Trix, 2026-12-23):
# the iPhone app is fully offline; it only asks Apple's App Store for a newer version.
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
# Fully offline (Trix, 2026-12-23, for the China mainland ICP exemption): every built-in tune and the 3D violin are put
# inside the page, so the app never downloads anything. Each file is checked against the build's fingerprint (sha1, first
# 10 hex). Xcode Cloud has the repo, so src/midi and src/pv3d are there.
import base64, hashlib, os
root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(sys.argv[2]))))   # iOS/ViolinToolkit/Info.plist -> repo
def b64of(path, h):
    raw = open(path, 'rb').read()
    if hashlib.sha1(raw).hexdigest()[:len(h)] != h: raise SystemExit('%s does not match the build (%s)' % (path, h))
    return base64.b64encode(raw).decode()
added = []
def put(m):
    f, h = m.group(1), m.group(2); added.append(f)
    return '"f": "%s", "h": "%s", "b64": "%s"' % (f, h, b64of(os.path.join(root, 'src', 'midi', f), h))
s = re.sub(r'"f": "([A-Za-z0-9_-]+\.(?:mxl|mid))", "h": "([0-9a-f]{10})"(?!, "b64")', put, s)
left = re.findall(r'"f": "[^"]*\.(?:mxl|mid)", "h": "[0-9a-f]{10}"(?!, "b64")', s)
if left or len(added) < 60: raise SystemExit('tunes left without bytes: %s (added %d)' % (left, len(added)))
m = re.search(r"PV3_H = '([0-9a-f]{10,})'", s)
if not m: raise SystemExit('3D model fingerprint not found in the page')
pv = b64of(os.path.join(root, 'src', 'pv3d', 'violin.vtv'), m.group(1))
if s.count('<head>') != 1: raise SystemExit('one <head> expected')
s = s.replace('<head>', '<head><script>window.VTOffline = true; window.VTPV3 = "%s";</script>' % pv, 1)
n = len(re.findall(r'"f": "[^"]*\.(?:mxl|mid)", "h": "[0-9a-f]{10}", "b64"', s))
open(p, 'w', encoding='utf-8').write(s); print('version %s; offline: %d tunes and the 3D violin inside; page %d KB' % (v, n, len(s.encode()) // 1024))
PY
