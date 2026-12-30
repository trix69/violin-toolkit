#!/usr/bin/env python3
"""Add our own piano accompaniment (bass + chords, one bass-clef staff, as in Twinkle) to a one-part built-in .mxl,
leaving the violin part untouched. Trix 2026-12-31: Greensleeves, The Holly and the Ivy, Soldier's Joy.

  python3 tools/scores/add_piano.py tools/scores/accomp/<tune>.txt src/midi/<tune>.mxl

Plan file: '# comment' lines; 'style waltz|oompah|hold'; then one line per bar: '<bar number>: <chord per beat ...>'
('-' = rest, '=' = same chord held). Bars not listed (pickups, empty bars) get a rest of the bar's own length.
waltz (3/4): beat 1 bass + chord tied over? no: bass crotchet then chord minim if beats 2-3 share a chord, else crotchets.
oompah (2/4, 4/4): bass on odd beats (root, or the fifth when the chord repeats), chord on even beats.
Repeat barlines and endings are copied from the violin bar so both parts agree.
"""
import re, sys, zipfile, io

PC = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
SPELL = {0: ('C', 0), 1: ('C', 1), 2: ('D', 0), 3: ('E', -1), 4: ('E', 0), 5: ('F', 0), 6: ('F', 1), 7: ('G', 0),
         8: ('G', 1), 9: ('A', 0), 10: ('B', -1), 11: ('B', 0)}
QUAL = {'': (0, 4, 7), 'm': (0, 3, 7), '7': (0, 4, 7, 10)}
TYPES = {1: 'quarter', 2: 'half', 3: 'half', 4: 'whole'}   # in beats (crotchet beats)


def chord(name):
    m = re.fullmatch(r'([A-G])(b|#)?(m|7)?', name)
    if not m: raise SystemExit('unknown chord ' + name)
    root = (PC[m.group(1)] + {'b': -1, '#': 1, None: 0}[m.group(2)]) % 12
    return root, [(root + i) % 12 for i in QUAL[m.group(3) or '']]


def voicing(pcs, prev):
    """close chord between E3 (52) and F4 (65); the one nearest the previous chord (first: nearest A3 = 57)"""
    best = None
    tones = pcs[1:] if len(pcs) == 4 else pcs        # seventh chords: leave the root to the bass
    for lo in range(52, 60):
        notes = sorted(n for p in tones for n in range(lo, lo + 12) if n % 12 == p)
        if len(notes) != len(tones) or notes[-1] > 65: continue
        c = sum(notes) / len(notes)
        d = abs(c - (sum(prev) / len(prev) if prev else 57))
        if best is None or d < best[0]: best = (d, notes)
    return best[1]


def bass(root, fifth=False):
    p = (root + (7 if fifth else 0)) % 12
    return next(n for n in range(40, 52) if n % 12 == p)   # E2 .. D#3


def pitch(n):
    st, al = SPELL[n % 12]
    return '<pitch><step>%s</step>%s<octave>%d</octave></pitch>' % (st, '<alter>%d</alter>' % al if al else '', n // 12 - 1)


def note(ns, beats, div, dot=False):
    if beats == 3: dot = True
    d = int(beats * div)
    ty = TYPES[2 if beats == 3 else beats]
    if not ns:
        return '<note><rest/><duration>%d</duration><voice>1</voice><type>%s</type>%s</note>' % (d, ty, '<dot/>' if dot else '')
    out = ''
    for i, n in enumerate(ns):
        out += '<note>%s%s<duration>%d</duration><voice>1</voice><type>%s</type>%s</note>' % ('<chord/>' if i else '', pitch(n), d, ty, '<dot/>' if dot else '')
    return out


def rest_of(divs, div):
    """rests filling divs divisions (crotchet = div)"""
    out, left = '', divs
    for beats in (4, 3, 2, 1, 0.5):
        while left >= beats * div:
            if beats == 0.5:
                out += '<note><rest/><duration>%d</duration><voice>1</voice><type>eighth</type></note>' % (div // 2)
            else:
                out += note([], beats, div)
            left -= beats * div
    assert left == 0, divs
    return out


def main(plan_path, mxl_path):
    plan, style = {}, None
    for line in open(plan_path, encoding='utf-8'):
        line = line.split('#')[0].strip()
        if not line: continue
        if line.startswith('style '): style = line.split()[1]; continue
        b, rest = line.split(':', 1); plan[b.strip()] = rest.split()
    zin = zipfile.ZipFile(mxl_path)
    names = zin.namelist(); xn = [n for n in names if not n.startswith('META') and n.endswith(('.xml', '.musicxml'))][0]
    s = zin.read(xn).decode('utf-8')
    assert s.count('<score-part ') == 1, 'already has more than one part'
    div = int(re.search(r'<divisions>(\d+)', s).group(1))
    beats, btype = map(int, re.search(r'<beats>(\d+)</beats>\s*<beat-type>(\d+)', s).groups())
    assert btype == 4
    fifths = re.search(r'<fifths>(-?\d+)', s).group(1); mode = (re.search(r'<mode>(\w+)', s) or [None, 'major'])[1]
    part1 = re.search(r'<part id="(P\d+)">(.*?)</part>', s, re.S)
    out, prev, first, last = [], None, True, None
    for m in re.finditer(r'(<measure number="([^"]+)"[^>]*>)(.*?)</measure>', part1.group(2), re.S):
        head, num, body = m.groups()
        # bar length from the violin's own notes (voice 1, chords and backups ignored)
        length = 0
        for nm in re.finditer(r'<(note|backup|forward)[ >](.*?)</\1>', body, re.S):
            kind, t = nm.groups(); d = re.search(r'<duration>(\d+)', t)
            if not d or '<grace' in t or '<chord' in t: continue
            if kind == 'backup': length -= int(d.group(1))
            else: length += int(d.group(1))
        x = ''
        if first:
            x += ('<attributes><divisions>%d</divisions><key><fifths>%s</fifths><mode>%s</mode></key><time><beats>%d</beats>'
                  '<beat-type>4</beat-type></time><clef><sign>F</sign><line>4</line></clef></attributes>' % (div, fifths, mode, beats))
            first = False
        bl = re.findall(r'<barline location="left">.*?</barline>', body, re.S)
        x += ''.join(bl)
        cs = plan.get(num)
        if cs is None:
            x += rest_of(length, div)
        elif length != beats * div:   # a short closing bar: one held chord with its bass
            r, pcs = chord(cs[0]); v = voicing(pcs, prev); prev = v
            assert length % div == 0 and length // div in TYPES, (num, length)
            x += note(sorted([bass(r)] + v), length // div, div)
        else:
            assert len(cs) == beats, (num, cs)
            seq = []
            for c in cs: seq.append(seq[-1] if c == '=' else c)
            if style == 'waltz':
                r, pcs = chord(seq[0]); v = voicing(pcs, prev); prev = v
                x += note([bass(r)], 1, div)
                if seq[1] == seq[2]:
                    x += note(voicing(chord(seq[1])[1], prev), 2, div)
                else:
                    for c in seq[1:]:
                        v = voicing(chord(c)[1], prev); prev = v; x += note(v, 1, div)
            elif style == 'oompah':
                for i, c in enumerate(seq):
                    r, pcs = chord(c)
                    if i % 2 == 0:
                        x += note([bass(r, fifth=(i > 0 and c == seq[i - 2]))], 1, div)
                    else:
                        v = voicing(pcs, prev); prev = v; x += note(v, 1, div)
            elif style == 'hold':
                i = 0
                while i < beats:
                    j = i
                    while j + 1 < beats and seq[j + 1] == seq[i]: j += 1
                    n = j - i + 1; r, pcs = chord(seq[i]); v = voicing(pcs, prev); prev = v
                    x += note(sorted([bass(r)] + v), n, div); i = j + 1
            else:
                raise SystemExit('style?')
        x += ''.join(re.findall(r'<barline location="right">.*?</barline>', body, re.S))
        out.append('%s%s</measure>' % (head, x))
    np = '<part id="P2">' + ''.join(out) + '</part>'
    s2 = s.replace('</part-list>', '<score-part id="P2"><part-name>Piano</part-name><score-instrument id="P2-I1"><instrument-name>Piano</instrument-name></score-instrument>'
                   '<midi-instrument id="P2-I1"><midi-channel>2</midi-channel><midi-program>1</midi-program></midi-instrument></score-part></part-list>', 1)
    s2 = s2.replace('</score-partwise>', np + '</score-partwise>', 1)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as zout:
        for n in names:
            data = s2.encode('utf-8') if n == xn else zin.read(n)
            zout.writestr(zin.getinfo(n), data) if n == 'mimetype' else zout.writestr(n, data)
    open(mxl_path, 'wb').write(buf.getvalue())
    print(mxl_path, 'bars', len(out), 'with chords', sum(1 for k in plan), 'divisions', div)


if __name__ == '__main__':
    main(*sys.argv[1:3])
