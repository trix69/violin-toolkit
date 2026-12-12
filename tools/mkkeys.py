#!/usr/bin/env python3
"""Copy keys (Trix, 2026-12-12): propose ids for the UI strings in an area's markup, then write the reviewed ones.

  python3 tools/mkkeys.py propose <area>     scan the area's markup; write tools/keys/<area>.tsv with one row per string
                                             (status ?, proposed key, slot, file:line, English, Chinese, note) and print it
  python3 tools/mkkeys.py apply <area>       for each row whose status a person changed to ok: add data-vt / data-vt-<slot>
                                             to the markup and the record to src/content/copy.json (sorted). Rows still ?
                                             are listed and left alone: a guessed key is never kept silently.
  python3 tools/mkkeys.py left               strings still on the English->DICT path in the markup, counted by reason
  python3 tools/mkkeys.py prune [--write]    DICT entries whose English is now only in keyed markup (removed with --write)

Areas and their markup: start / settings / common = the page's own markup in src/build.py (launch overlay, Settings and
the update window, the app bar and tabs); tuner, board, metronome, midi, fingering, playalong, symbols, strings = their
src/*.html. coach and the strings scripts build are keyed by hand (I18N.put / I18N.t), not by this tool.
Chinese comes from i18n.js (CTX when the element sits in one of its contexts, else DICT); a string with no Chinese there
is shown unchanged today, so its record gets zh = en and the note says so.
"""
import sys, os, re, json, html

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))) + '/'
SRC = ROOT + 'src/'
KEYS = ROOT + 'tools/keys/'
AREAS = ['start', 'tuner', 'board', 'metronome', 'midi', 'fingering', 'playalong', 'symbols', 'strings', 'settings', 'coach', 'common']
FILES = {'tuner': 'tuner.html', 'board': 'board.html', 'metronome': 'met.html', 'midi': 'midi.html', 'fingering': 'fing.html',
         'playalong': 'pa.html', 'symbols': 'sym.html', 'strings': 'strings.html'}
KEY = re.compile(r'^vt\.(' + '|'.join(AREAS) + r')(\.[a-z]+[0-9]*){0,3}\.(text|aria|title|ph|label|hint|error|tip|note)$')
SLOT = {'aria-label': 'aria', 'title': 'title', 'placeholder': 'ph', 'data-label': 'label'}
VOID = {'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'}
TAG = re.compile(r'<(/?)([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[a-zA-Z_:][-a-zA-Z0-9_:.]*(?:="[^"]*")?)*)\s*(/?)>')
ATTR = re.compile(r'\s([a-zA-Z_:][-a-zA-Z0-9_:.]*)="([^"]*)"')
WS = re.compile(r'[ \t\r\n]+')   # not U+00A0: a no-break space stays
STOP = set('the a an to of and or your you for on in with is it this that its at by as be are from then into our'.split())
ROLE = {'button': 'button', 'a': 'link', 'h1': 'title', 'h2': 'title', 'h3': 'title', 'h4': 'title', 'label': 'label',
        'option': 'option', 'li': 'item', 'p': 'para', 'legend': 'title', 'summary': 'title', 'th': 'head', 'td': 'cell', 'caption': 'title', 'dt': 'term', 'dd': 'desc'}

def norm(s): return WS.sub(' ', html.unescape(s)).strip(' \t\r\n')

def jsun(s):   # a JS string literal's body -> text
    return re.sub(r'\\(u[0-9a-fA-F]{4}|.)', lambda m: chr(int(m.group(1)[1:], 16)) if m.group(1)[0] == 'u' and len(m.group(1)) == 5 else {'n': '\n', 't': '\t'}.get(m.group(1), m.group(1)), s)

def i18n():
    js = open(SRC + 'i18n.js', encoding='utf-8').read()
    lit = r"""(['"])((?:(?!\1)[^\\]|\\.)*)\1\s*:\s*(['"])((?:(?!\3)[^\\]|\\.)*)\3"""
    un = jsun
    d = js[js.index('var DICT = {'):js.index('\n  };', js.index('var DICT = {'))]
    D = {un(a): un(b) for q1, a, q2, b in re.findall(lit, d)}
    c = js[js.index('var CTX = ['):js.index('\n  ];', js.index('var CTX = ['))]
    P = js[js.index('var P = {'):js.index('};', js.index('var P = {'))]
    Pd = {un(a): un(b) for q1, a, q2, b in re.findall(lit, P)}
    C = []
    for sel, body in re.findall(r"\['([^']+)',\s*(P|\{[^\]]*?\})\]", c, re.S):
        C.append(([x.strip() for x in sel.split(',')], Pd if body == 'P' else {un(a): un(b) for q1, a, q2, b in re.findall(lit, body)}))
    return D, C

def sel_match(sel, anc):   # a tiny subset: #id, .class, .class[data-x="y"]
    m = re.fullmatch(r'#([\w-]+)', sel)
    if m: return any(a.get('id') == m.group(1) for a in anc)
    m = re.fullmatch(r'\.([\w-]+)(?:\[([\w-]+)="([^"]*)"\])?', sel)
    if m: return any(m.group(1) in a.get('class', '').split() and (not m.group(2) or a.get(m.group(2)) == m.group(3)) for a in anc)
    raise ValueError('selector not understood: ' + sel)

def regions():
    """(area, file, start, end) markup ranges for every area, by character offset"""
    out = []
    for a, f in FILES.items():
        s = open(SRC + f, encoding='utf-8').read()
        out.append((a, f, 0, len(s)))
    s = open(SRC + 'build.py', encoding='utf-8').read()
    m0 = s.index('markup = f"""'); m1 = s.index('\n"""', m0)
    sh, se, up, la = (s.index(x, m0) for x in ('<div class="sheet" id="sheet"', '<div class="sheet" id="upd"', '<div class="sheet" id="upd"', '<div class="launch" id="launch"'))
    out += [('common', 'build.py', m0, sh), ('settings', 'build.py', sh, la), ('start', 'build.py', la, m1)]
    return out

def scan(area_filter=None):
    D, C = i18n()
    rows, left = [], {}
    def leave(reason, en, f, line):
        left.setdefault(reason, []).append((f, line, en))
    class Rows(list):
        def append(self, r):
            if 'leave' in r: leave(r['leave'], r['en'], r['file'], r['line'])
            else: list.append(self, r)
    rows = Rows()
    for area, f, a0, a1 in regions():
        if area_filter and area != area_filter: continue
        s = open(SRC + f, encoding='utf-8').read()
        # script/style bodies and build.py's {PLACEHOLDER}s are blanked (same length, offsets kept)
        s = re.sub(r'(<(script|style)\b[^>]*>)(.*?)(</\2>)', lambda m: m.group(1) + re.sub(r'[^\n]', ' ', m.group(3)) + m.group(4), s, flags=re.S)
        if f == 'build.py': s = re.sub(r'\{[A-Za-z_][A-Za-z0-9_]*\}', lambda m: ' ' * len(m.group(0)), s)
        stack, skip = [], 0
        pos = a0
        # script/style blocks are code, not markup
        blocks = [(m.start(), m.end()) for m in re.finditer(r'<(script|style)\b[^>]*>.*?</\1>', s[a0:a1], re.S)]
        blocks = [(x + a0, y + a0) for x, y in blocks]
        def in_block(i): return any(x <= i < y for x, y in blocks)
        texts = {}   # id(element) -> list of (offset, raw text)
        for m in TAG.finditer(s, a0, a1):
            if in_block(m.start()): continue
            close, name, attrs, selfc = m.group(1), m.group(2).lower(), m.group(3), m.group(4)
            # direct text before this tag belongs to the element on top of the stack
            if stack:
                raw = s[pos:m.start()]
                if raw.strip(): stack[-1]['texts'].append((pos, raw))
            pos = m.end()
            if close:
                while stack and stack[-1]['name'] != name: stack.pop()
                if stack: done(stack.pop(), stack, area, f, s, D, C, rows, leave)
                continue
            av = dict(ATTR.findall(' ' + attrs))
            el = {'name': name, 'av': av, 'tag': m.group(0), 'start': m.start(), 'texts': []}
            for a, sl in SLOT.items():
                v = av.get(a)
                if v is None or 'data-vt-' + sl in av: continue
                en = norm(v)
                line = s.count('\n', 0, m.start()) + 1
                if not re.search(r'[A-Za-z]{2}', en): continue
                if '{' in v: leave('built from values ({…} in the markup)', en, f, line); continue
                if any(x['av'].get('translate') == 'no' for x in stack) or av.get('translate') == 'no': leave('translate="no" (shown as written)', en, f, line); continue
                rows.append(row(area, name, sl, en, f, line, m.start(), m.group(0), [x['av'] for x in stack] + [av], D, C))
            if name in VOID or selfc: continue
            stack.append(el)
    return rows, left

def done(el, stack, area, f, s, D, C, rows, leave):
    words = [(o, t) for o, t in el['texts'] if re.search(r'[A-Za-z]{2}', html.unescape(t))]
    if not words: return
    line = s.count('\n', 0, el['start']) + 1
    en = norm(words[0][1])
    if 'data-vt' in el['av']: return
    if any(x['av'].get('translate') == 'no' for x in stack) or el['av'].get('translate') == 'no':
        leave('translate="no" (shown as written)', en, f, line); return
    if el['name'] in ('style', 'script', 'title', 'head') or '<' in en: return   # not page copy
    if el['name'] in ('svg', 'text', 'tspan', 'g'): leave('inside a drawing (SVG)', en, f, line); return
    if len(words) > 1 or len([1 for o, t in el['texts'] if t.strip()]) > 1:
        leave('mixed markup (several text pieces in one element)', ' / '.join(norm(t) for o, t in el['texts'] if t.strip()), f, line); return
    if '{' in words[0][1]: leave('built from values ({…} in the markup)', en, f, line); return
    rows.append(row(area, el['name'], 'text', en, f, line, el['start'], el['tag'], [x['av'] for x in stack] + [el['av']], D, C))

def row(area, name, slot, en, f, line, off, tag, anc, D, C):
    zh, note = None, ''
    for sels, d in C:
        if en in d and any(sel_match(x, anc) for x in sels): zh, note = d[en], 'CTX'
    if zh is None:
        if en in D: zh = D[en]
        elif re.search(r'[0-9]', en): return {'leave': 'runtime value (a placeholder a script fills; RX patterns)', 'en': en, 'file': f, 'line': line}
        else: zh, note = en, 'no Chinese in i18n.js: zh = en (shown unchanged today)'
    return {'area': area, 'role': ROLE.get(name, 'text'), 'slot': slot, 'en': en, 'zh': zh, 'file': f, 'line': line, 'off': off, 'tag': tag, 'note': note}

def slug(en):
    w = [re.sub(r'[^a-z]', '', x) for x in re.sub(r'[’\']', '', en.lower()).split()]
    w = [x for x in w if x and x not in STOP] or [x for x in (re.sub(r'[^a-z]', '', y) for y in en.lower().split()) if x] or ['x']
    out = ''
    for x in w:
        if len(out) + len(x) > 24: break
        out += x
    return out or w[0][:24]

def propose(area):
    rows, left = scan()
    # a string (same wording, same slot, same Chinese) used by more than one area is one common key
    seen = {}
    for r in rows: seen.setdefault((r['en'], r['slot'], r['zh']), set()).add(r['area'])
    copy = json.load(open(SRC + 'content/copy.json', encoding='utf-8'))
    have = {(v['en'], k.rsplit('.', 1)[1], v['zh']): k for k, v in copy.items()}
    mine = [r for r in rows if r['area'] == area or (area == 'common' and len(seen[(r['en'], r['slot'], r['zh'])]) > 1)]
    if area != 'common': mine = [r for r in mine if len(seen[(r['en'], r['slot'], r['zh'])]) == 1]
    roles = {}
    for r in mine: roles.setdefault((r['en'], r['slot'], r['zh']), set()).add(r['role'])
    keys, out = {}, []
    for r in mine:
        k3 = (r['en'], r['slot'], r['zh'])
        if k3 in have: k = have[k3]; r['note'] = (r['note'] + '; ' if r['note'] else '') + 'existing key'
        elif k3 in keys: k = keys[k3]
        else:
            rl = roles[k3]
            role = '.' + list(rl)[0] if len(rl) == 1 and list(rl)[0] != 'text' else ''   # one kind of element: named; several: left out
            k, n = 'vt.%s.%s%s.%s' % (area, slug(r['en']), role, r['slot']), 2
            taken = set(keys.values()) | set(copy)
            while k in taken: k = 'vt.%s.%s%d%s.%s' % (area, slug(r['en'])[:22], n, role, r['slot']); n += 1
            keys[k3] = k
        r['key'] = k
        out.append(r)
    os.makedirs(KEYS, exist_ok=True)
    with open(KEYS + area + '.tsv', 'w', encoding='utf-8') as fh:
        fh.write('# status\tkey\tslot\tfile:line\toffset\tEnglish\t中文\tnote   (change ? to ok to keep a row; edit the key freely)\n')
        for r in out:
            fh.write('?\t%s\t%s\t%s:%d\t%d\t%s\t%s\t%s\n' % (r['key'], r['slot'], r['file'], r['line'], r['off'], r['en'], r['zh'], r['note']))
    for r in out: print('%-58s %-5s %-16s %s%s' % (r['key'], r['slot'], '%s:%d' % (r['file'], r['line']), r['en'][:60], '   [' + r['note'] + ']' if r['note'] else ''))
    print('%d rows -> %s (all ?)' % (len(out), os.path.relpath(KEYS + area + '.tsv', ROOT)))

def apply(area):
    rows = [l.rstrip('\n').split('\t') for l in open(KEYS + area + '.tsv', encoding='utf-8') if not l.startswith('#') and l.strip()]
    ok = [r for r in rows if r[0] == 'ok']; todo = [r for r in rows if r[0] != 'ok']
    copy = json.load(open(SRC + 'content/copy.json', encoding='utf-8'))
    bad = [r[1] for r in ok if not KEY.match(r[1]) or len(r[1]) > 64]
    if bad: sys.exit('keys break the grammar: ' + ', '.join(bad))
    edits = {}
    for st, key, slot, fl, off, en, zh, note in ok:
        if key in copy and (copy[key]['en'], copy[key]['zh']) != (en, zh): sys.exit('%s is already in copy.json with other text' % key)
        copy[key] = {'en': en, 'zh': zh}
        edits.setdefault(fl.split(':')[0], []).append((int(off), slot, key))
    for f, es in edits.items():
        s = open(SRC + f, encoding='utf-8').read()
        for off, slot, key in sorted(set(es), reverse=True):
            m = TAG.match(s, off)
            assert m and not m.group(1), '%s:%d: no tag at the recorded place (re-run propose)' % (f, off)
            a = ' data-vt="%s"' % key if slot == 'text' else ' data-vt-%s="%s"' % (slot, key)
            if a.strip() in m.group(0): continue
            end = m.end() - 1 - len(m.group(4))
            s = s[:end] + a + s[end:]
        open(SRC + f, 'w', encoding='utf-8').write(s)
    open(SRC + 'content/copy.json', 'w', encoding='utf-8').write(json.dumps(dict(sorted(copy.items())), ensure_ascii=False, indent=1) + '\n')
    print('%d rows written, %d keys now in copy.json; %d rows not ok (left alone):' % (len(ok), len(copy), len(todo)))
    for r in todo: print('  ' + '\t'.join(r[:2] + r[5:6]))

def report_left():
    rows, left = scan()
    tot = 0
    for reason, xs in sorted(left.items(), key=lambda x: -len(x[1])):
        print('%4d  %s' % (len(xs), reason)); tot += len(xs)
        for f, line, en in xs[:6]: print('        %s:%d  %s' % (f, line, en[:70]))
    print('%4d  unkeyed markup strings the tool can key (run propose)' % len(rows))
    print('%4d  left in the markup by reason' % tot)
    # rule 10: outside the key set by design (they stay on English->DICT or in their own tables)
    sym = open(SRC + 'sym.html', encoding='utf-8').read(); bp = open(SRC + 'build.py', encoding='utf-8').read()
    js = open(SRC + 'i18n.js', encoding='utf-8').read(); D, C = i18n()
    tips = len(re.findall(r'<li\b[^>]*\sdata-tip="', sym))
    demos = bp[bp.index('MIDI_DEMOS = ['):]; demos = len(re.findall(r"\('[\w-]+\.(?:mxl|mid)',", demos[:demos.index(')]') + 2]))
    cred = bp[bp.index('SCORE_CREDITS = ['):]; cred = len(re.findall(r"^    \('", cred[:cred.index('\n]')], re.M))
    rx = js[js.index('var RX = ['):]; rx = len(re.findall(r'^\s*\[\s*/', rx[:rx.index('\n  ];')], re.M))
    print('rule 10, outside the key set:')
    print('%4d  symbol explanations (data-tip, sym.html)' % tips)
    print('%4d  built-in tunes: title, composer, source (MIDI_DEMOS, build.py; content.json "tunes" overrides them)' % demos)
    print('%4d  score credits (SCORE_CREDITS, build.py)' % cred)
    print('%4d  text with runtime values: RX patterns in i18n.js' % rx)
    print('   -  privacy policy: docs/privacy.html, not in the page (the in-app prompt\'s summary line is keyed)')
    print('   -  solfège: a conversion applied at render to keyed and unkeyed text alike, no strings')
    print('%4d  DICT entries left for not-yet-keyed strings (scripts, messages, unkeyed markup), %d CTX rules' % (len(D), len(C)))

def prune(write):
    """DICT entries whose English is now only in keyed markup (rule 3): every other use keeps its entry. Conservative:
    any other occurrence of the English anywhere in the sources (scripts, unkeyed markup, comments) keeps it."""
    copy = json.load(open(SRC + 'content/copy.json', encoding='utf-8'))
    D, C = i18n()
    ens = {v['en'] for v in copy.values()}
    srcs = {}
    for f in sorted(os.listdir(SRC)):
        if f.endswith(('.js', '.html', '.py')) and f not in ('i18n.js',):
            t = open(SRC + f, encoding='utf-8').read()
            # keyed places: an attribute value next to its data-vt-<slot>, and a keyed element's own text, are not uses
            def strip_tag(m):
                tag = m.group(0)
                for sl, a in (('aria', 'aria-label'), ('title', 'title'), ('ph', 'placeholder'), ('label', 'data-label')):
                    if 'data-vt-' + sl + '="' in tag: tag = re.sub(r'\s' + a + r'="[^"]*"', ' ', tag)
                return tag
            t = TAG.sub(strip_tag, t)
            t = re.sub(r'(<[a-zA-Z][^<>]*\sdata-vt="[^"]+"[^<>]*>)((?:\s*<[^<>]*>)*)([^<]*)', lambda m: m.group(1) + m.group(2) + ('' if m.group(3).strip() else m.group(3)), t)
            srcs[f] = html.unescape(t)
    js = open(SRC + 'i18n.js', encoding='utf-8').read()
    rest = js[:js.index('var DICT = {')] + js[js.index('\n  };', js.index('var DICT = {')):]
    gone = []
    for en in sorted(ens):
        if en not in D: continue
        if any(en in t for t in srcs.values()) or en in rest: continue
        if any(en in d for sels, d in C): continue
        gone.append(en)
    print('%d DICT entries now only in keyed markup%s:' % (len(gone), ' (removed)' if write else ''))
    for en in gone: print('  ' + en)
    if write and gone:
        d0 = js.index('var DICT = {'); d1 = js.index('\n  };', d0); body = js[d0:d1]
        lit = r"""(['"])((?:(?!\1)[^\\]|\\.)*)\1\s*:\s*(['"])((?:(?!\3)[^\\]|\\.)*)\3\s*,?[ \t]*"""
        hit = [m for m in re.finditer(lit, body) if jsun(m.group(2)) in set(gone)]
        assert {jsun(m.group(2)) for m in hit} == set(gone), set(gone) - {jsun(m.group(2)) for m in hit}
        cut = [(m.start(), m.end()) for m in hit]   # an English listed twice in DICT goes in both places
        for a, b in reversed(cut): body = body[:a] + body[b:]
        body = re.sub(r'\n[ \t]+\n', '\n', body)
        open(SRC + 'i18n.js', 'w', encoding='utf-8').write(js[:d0] + body + js[d1:])

def writers(area):
    """script lines that quote the English of an area's keys: candidates to ask by key instead"""
    copy = json.load(open(SRC + 'content/copy.json', encoding='utf-8'))
    ens = {}
    for k, v in copy.items():
        if k.split('.')[1] in (area, 'common'): ens.setdefault(v['en'], []).append(k)
    for f in sorted(os.listdir(SRC)):
        if not f.endswith(('.js', '.html', '.py')) or f == 'i18n.js': continue
        s = open(SRC + f, encoding='utf-8').read()
        for en, ks in ens.items():
            for m in re.finditer(r"""(?<![=\w])(['"])""" + re.escape(en.replace("'", "\\'")) + r'\1', s):
                ln = s.count('\n', 0, m.start()) + 1; line = s.split('\n')[ln - 1]
                if re.search(r'(aria-label|title|placeholder|data-label)="' + re.escape(en), line) and 'data-vt' in line: continue
                print('%s:%d  %s  |  %s' % (f, ln, ','.join(ks), line.strip()[:140]))

if __name__ == '__main__':
    cmd = sys.argv[1] if len(sys.argv) > 1 else ''
    if cmd == 'propose' and len(sys.argv) > 2 and sys.argv[2] in AREAS: propose(sys.argv[2])
    elif cmd == 'apply' and len(sys.argv) > 2 and sys.argv[2] in AREAS: apply(sys.argv[2])
    elif cmd == 'left': report_left()
    elif cmd == 'prune': prune('--write' in sys.argv)
    elif cmd == 'writers' and len(sys.argv) > 2: writers(sys.argv[2])
    else: sys.exit(__doc__)
