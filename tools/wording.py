"""Wording overrides (Trix, 2026-12-13): change a keyed string's wording in 1.63+ apps without a new app version.

    python3 tools/wording.py find <words>                 keys whose English or Chinese contains the words
    python3 tools/wording.py set <key> [--en TEXT] [--zh TEXT]
    python3 tools/wording.py rm <key> [--en] [--zh]       both languages when neither is named
    python3 tools/wording.py list

Writes src/content/copy-overrides.json only. Then on dev: build / deploy_test.py and check; to send it to apps, on main:
python3 src/publish_content.py, commit (content.json version.json src/content) and push main (a live push: ask Trix).
"""
import json, os, re, sys

SRC = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'content')
COPY = json.load(open(os.path.join(SRC, 'copy.json'), encoding='utf-8'))
OVP = os.path.join(SRC, 'copy-overrides.json')
OV = json.load(open(OVP, encoding='utf-8'))
ph = lambda s: sorted(re.findall(r'\{([a-z0-9]+)\}', s))

def save():
    for l in ('en', 'zh'): OV[l] = dict(sorted(OV.get(l, {}).items()))
    open(OVP, 'w', encoding='utf-8').write(json.dumps(OV, ensure_ascii=False, indent=1) + '\n')

def show(k):
    print(k); print('  en:', COPY[k]['en'], '  ->  ' + OV['en'][k] if k in OV.get('en', {}) else '')
    print('  zh:', COPY[k]['zh'], '  ->  ' + OV['zh'][k] if k in OV.get('zh', {}) else '')

a = sys.argv[1:]
if not a: sys.exit(__doc__)
cmd = a[0]
if cmd == 'find':
    q = ' '.join(a[1:]).lower(); hits = [k for k, r in COPY.items() if q in r['en'].lower() or q in r['zh'] or q in k]
    for k in hits[:40]: show(k)
    print(len(hits), 'keys')
elif cmd == 'list':
    ks = sorted(set(OV.get('en', {})) | set(OV.get('zh', {})))
    for k in ks: show(k)
    print(len(ks), 'keys overridden')
elif cmd in ('set', 'rm'):
    if len(a) < 2 or a[1] not in COPY: sys.exit('no such key: %s (try: find <words>)' % (a[1] if len(a) > 1 else ''))
    k, rest = a[1], a[2:]
    if cmd == 'set':
        vals = {}
        while rest:
            if rest[0] not in ('--en', '--zh') or len(rest) < 2: sys.exit('set <key> [--en TEXT] [--zh TEXT]')
            vals[rest[0][2:]] = rest[1]; rest = rest[2:]
        if not vals: sys.exit('set <key> [--en TEXT] [--zh TEXT]')
        for l, v in vals.items():
            if not v.strip() or '<' in v or len(v) > 2000: sys.exit('%s: plain text, 1-2000 characters, no <' % l)
            if ph(v) != ph(COPY[k][l]): sys.exit('%s: keep the placeholders %s' % (l, ph(COPY[k][l])))
            if v == COPY[k][l]: OV.setdefault(l, {}).pop(k, None); print(l + ': same as the app\'s own wording, no override')
            else: OV.setdefault(l, {})[k] = v
    else:
        ls = [x[2:] for x in rest if x in ('--en', '--zh')] or ['en', 'zh']
        for l in ls: OV.setdefault(l, {}).pop(k, None)
    save(); show(k)
else:
    sys.exit(__doc__)
