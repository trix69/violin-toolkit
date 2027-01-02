import hashlib
import re, sys

import os
SP = os.path.dirname(os.path.abspath(__file__)) + '/'   # sources live next to this file
DIST = os.path.join(os.path.dirname(SP.rstrip('/')), 'dist') + '/'   # build output (not committed)
os.makedirs(DIST, exist_ok=True)
board = open(SP + 'board.html', encoding='utf-8').read()
tuner = open(SP + 'tuner.html', encoding='utf-8').read()


def must(s, x, y, count=1):
    assert s.count(x) == count, (x, s.count(x))
    return s.replace(x, y)


# ---------------------------------------------------------------- CSS prefixer
def strip_comments(css):
    return re.sub(r'/\*.*?\*/', '', css, flags=re.S)


def split_top(s, sep=','):
    out, depth, cur = [], 0, ''
    for ch in s:
        if ch in '([':
            depth += 1
        elif ch in ')]':
            depth -= 1
        if ch == sep and depth == 0:
            out.append(cur)
            cur = ''
        else:
            cur += ch
    out.append(cur)
    return out


def prefix_css(css, prefix, keep=('*', 'html', 'body')):
    css = strip_comments(css)
    out = []
    i = 0
    n = len(css)
    while i < n:
        j = css.find('{', i)
        if j < 0:
            break
        head = css[i:j].strip()
        depth, k = 1, j + 1
        while depth and k < n:
            if css[k] == '{':
                depth += 1
            elif css[k] == '}':
                depth -= 1
            k += 1
        body = css[j + 1:k - 1]
        if head.startswith('@media'):
            out.append(head + ' {\n' + prefix_css(body, prefix, keep) + '}\n')
        elif head.startswith('@keyframes'):
            out.append(head + ' {' + body + '}\n')
        else:
            sels = []
            for sel in split_top(head):
                sel = sel.strip()
                if sel in keep:
                    sels.append(sel)
                else:
                    sels.append(prefix + ' ' + sel)
            out.append(',\n'.join(sels) + ' {' + body + '}\n')
        i = k
    return ''.join(out)


def remove_rule(css, selector):
    pat = re.compile(r'(?m)^' + re.escape(selector) + r' \{.*?\n\}\n?', re.S)
    m = pat.search(css)
    assert m, selector
    return css[:m.start()] + css[m.end():], m.group(0)


def remove_inline_rule(css, line):
    assert css.count(line) == 1, line
    return css.replace(line + '\n', '', 1)


# ---------------------------------------------------------------- board parts
b_css = board[board.index('<style>') + 7:board.index('</style>')]
b_tokens, b_rest = b_css.split('\n* { box-sizing: border-box; }', 1)
b_rest = '* { box-sizing: border-box; }' + b_rest

b_tokens = re.sub(r"--font-display:[^;]*;", "--font-display: 'Outfit', 'DM Sans', 'VT Ord', system-ui, sans-serif;", b_tokens)
b_tokens = re.sub(r"--font-note:[^;]*;", "--font-note: 'Outfit', 'DM Sans', 'VT Ord', system-ui, sans-serif;\n  --font-body: 'DM Sans', 'VT Ord', system-ui, -apple-system, 'Segoe UI', sans-serif;", b_tokens)
assert '--font-body' in b_tokens

# global bits that stay unprefixed (page chrome + header)
b_rest, body_rule = remove_rule(b_rest, 'body')
b_rest, h1_rule = remove_rule(b_rest, 'h1')
b_rest, sub_rule = remove_rule(b_rest, '.sub')
sub_rule = sub_rule.replace('.sub {', '.appsub {')
body_rule = body_rule.replace('var(--font-note)', 'var(--font-body)')
b_rest = re.sub(r'(?m)^\* \{ box-sizing: border-box; \}\n?', '', b_rest)

# fonts: controls use the body face, note names and key letters use Outfit
b_rest = b_rest.replace('font: 500 15px var(--font-note);', 'font: 500 15px var(--font-body);')
board_css = prefix_css(b_rest, '#view-board')

# ---------------------------------------------------------------- tuner CSS
t_css = tuner[tuner.index('<style>') + 7:tuner.index('</style>')]
t_tokens, t_rest = t_css.split('\n* { box-sizing: border-box; }', 1)
t_rest = '* { box-sizing: border-box; }' + t_rest
t_tokens = strip_comments(t_tokens)
rename = lambda s: re.sub(r'(?<![\w-])--([a-z][a-z0-9-]*)', r'--t-\1', s)
t_tokens = rename(t_tokens)
t_rest = rename(t_rest)
for nm, val in [('s-g', '#66AEE6'), ('s-d', '#74C493'), ('s-a', '#E3A24C'), ('s-e', '#E0457B'), ('on-sc', '#15110F')]:
    t_tokens, n = re.subn(r'(--t-' + nm + r': )#[0-9A-Fa-f]{6};', r'\g<1>' + val + ';', t_tokens)
    assert n == 3, (nm, n)
# audio-file upload is removed (keep .vh: the tuner's screen-reader-only #hintSr needs it, Hermes F6)
t_rest = re.sub(r'(?m)^\.(upload p|filebtn) \{[^\n]*\}\n', '', t_rest)
t_rest = t_rest.replace(', .filebtn:focus-within', '')
t_rest = re.sub(r'(?m)^\* \{ box-sizing: border-box; \}\n', '', t_rest)
t_rest = remove_inline_rule(t_rest, 'html { color-scheme: light; }')
t_rest = remove_inline_rule(t_rest, '[hidden] { display: none !important; }')
t_rest, _ = remove_rule(t_rest, 'body')
t_rest = remove_inline_rule(t_rest, 'header h1 { font: 600 clamp(32px, 6.5vw, 42px)/1.05 var(--t-sans-display); margin: 0; letter-spacing: -0.02em; }')
t_rest = re.sub(r'(?m)^\.eyebrow \{[^\n]*\}\n', '', t_rest)
tuner_css = prefix_css(t_rest, '#view-tuner')
assert '#view-tuner .vh {' in tuner_css, 'the tuner lost its visually-hidden utility (#hintSr would show on screen)'

# ---------------------------------------------------------------- chrome CSS
chrome_css = '''
/* ---- shared chrome ---- */
''' + body_rule + '''
body[data-view="tuner"] { background: var(--t-bg); color: var(--t-fg); }
.shell { max-width: 720px; margin: 0 auto; }
html.page-full .shell { max-width: none; }   /* full screen (Trix): the whole screen, not the 720 px column */
.skip { position: absolute; left: 12px; top: -60px; z-index: 200; padding: 10px 14px; border-radius: 10px; background: var(--accent); color: var(--on-accent); font: 600 15px var(--font-note); text-decoration: none; }
.skip:focus { top: 12px; }
#main:focus { outline: none; }
.appbar {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  margin-bottom: 10px;
}
.appbar > div { min-width: 0; }
''' + h1_rule + sub_rule + '''
.tabs { display: flex; gap: 6px; flex: none; }
.tab {
  width: 44px; height: 44px; padding: 0;
  display: grid; place-items: center;
  border: 1px solid var(--line); border-radius: 10px;
  background: var(--panel); color: var(--fg);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.tab svg {
  width: 24px; height: 24px;
  fill: none; stroke: currentColor; stroke-width: 1.6;
  stroke-linecap: round; stroke-linejoin: round;
}
.tab[aria-current="page"] { background: var(--accent); color: var(--on-accent); border-color: var(--accent); }
.shell[data-view="tuner"] .tab[aria-current="page"] { background: var(--t-fg); color: var(--t-bg); border-color: var(--t-fg); }
.tab:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
.shell, .shell * { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; touch-action: manipulation; }
#view-tuner { padding-bottom: 16px; font: 400 16px/1.5 var(--t-body); }
/* A4 value: same face and size as the fingerboard's "Auto vibrato" label (.lbl), but Hz keeps its case */
#view-board .a4v { font: 500 13px/1 var(--font-mono); letter-spacing: 0.08em; color: var(--muted); white-space: nowrap; }
#view-tuner .a4v { white-space: nowrap; }
/* "A4" and "= 442 Hz" are separate spans (A4 may become La4); a one-space gap makes them read "A4 = 442 Hz" */
#view-board .inl:has(> .a4v), #view-tuner .a4 { gap: calc(1ch + 0.08em); }
'''

# ---------------------------------------------------------------- board HTML
b_main = board[board.index('<main class="app">'):board.index('</main>') + len('</main>')]
b_main = re.sub(r'\n  <header>.*?</header>\n', '\n', b_main, flags=re.S)
b_main = b_main.replace('<main class="app">', '<div class="app">').replace('</main>', '</div>')
# A4 is chosen once in Settings; the board only shows it
b_main = must(b_main, """    <label class="inl" for="tuning">
      <span class="lbl lbl-a4">A<sub class="oc">4</sub></span>
      <select id="tuning">
        <option value="442">442 Hz</option>
        <option value="440">440 Hz</option>
      </select>
    </label>""", """    <span class="inl">
      <span class="lbl lbl-a4">A<sub class="oc">4</sub></span>
      <span class="a4v" id="tuning">= 442 Hz</span>
    </span>""")
assert '<header' not in b_main

# ---------------------------------------------------------------- tuner HTML
t_body = tuner[tuner.index('</header>') + len('</header>'):tuner.index('</main>')]
t_body = t_body.strip('\n')
t_body = must(t_body, '<label class="a4">A4 <select id="a4"></select></label>', '<span class="a4"><span>A<sub class="oc">4</sub></span> <span class="a4v" id="a4">= 442 Hz</span></span>')
# move the Start tuning row to the top of the panel so it is visible on small screens
a0 = t_body.index('    <div class="actions">')
a1 = t_body.index('</div>', t_body.index('id="status"', a0)) + len('</div>')
actions = t_body[a0:a1]
t_body = t_body[:a0].rstrip(' \n') + '\n' + t_body[a1:].lstrip('\n')
g0 = t_body.index('    <svg id="gauge"')
t_body = t_body[:g0] + actions + '\n' + t_body[g0:]
u0 = t_body.index('  <section class="panel upload"')
u1 = t_body.index('</section>', u0) + len('</section>')
t_body = t_body[:u0] + t_body[u1:].lstrip('\n')

# ---------------------------------------------------------------- scripts
b_js = board[board.index('<script>') + 8:board.rindex('</script>')]
b_js = must(b_js, "var state = { key: 'G', vibrato: true, tuning: 442, pos: '1' };", "var state = { key: 'G', vibrato: true, tuning: APP.a4, pos: '1' };")
b_js = must(b_js, "    if (['440', '442'].indexOf(String(saved.tuning)) >= 0) state.tuning = +saved.tuning;\n", "")
b_js = must(b_js, "key: state.key, vibrato: state.vibrato, tuning: state.tuning", "key: state.key, vibrato: state.vibrato")
b_js = must(b_js, "  tuningSel.value = String(state.tuning);", "  tuningSel.textContent = '= ' + state.tuning + ' Hz';")
b_js = must(b_js, "  tuningSel.addEventListener('change', function () { state.tuning = +tuningSel.value; persist(); });",
            "  APP.onA4.push(function (v) { state.tuning = v; tuningSel.textContent = '= ' + v + ' Hz'; render(); });\n"
            "  APP.onTemper.push(function () { render(); updateSub(); });   /* just intonation moves the notes */")
b_js = must(b_js, "  render();\n  setTimeout(layout, 300);\n})();",
            "  render();\n  setTimeout(layout, 300);\n\n"
            "  APP.views.board = {\n"
            "    show: function () { layout(); if (state.pos === 'pc') startMic(); },\n"
            "    hide: function () { stopAll(); if (APP.closeKeys) APP.closeKeys(true); if (state.pos === 'pc') stopMic(); }\n"
            "  };\n})();")


ACCENTS = [
    ('teal',   'Calm teal',  '#2F7377', '#6DBBC0'),
    ('sage',   'Sage green', '#4F7A66', '#86C2A5'),
    ('slate',  'Slate blue', '#4D6F93', '#8DB0D6'),
    ('violet', 'Soft violet','#6A5F93', '#B0A6DC'),
    ('classic','Classic',    '#16201B', '#E5ECE7'),
]
def _vars(light, c):
    on = '#FFFFFF' if light else '#0E1512'
    if c == '#16201B': on = '#ECEFEB'
    return '--accent:%s;--on-accent:%s;--t-accent:%s;--t-on-accent:%s;' % (c, on, c, on)
accent_css = '\n/* ---- accent colours (set by data-accent on <html>) ---- */\n'
for key, name, lc, dc in ACCENTS:
    accent_css += ':root[data-accent="%s"]{%s}\n' % (key, _vars(True, lc))
    accent_css += '@media (prefers-color-scheme: dark){:root[data-accent="%s"]:not([data-theme="light"]){%s}}\n' % (key, _vars(False, dc))
    accent_css += ':root[data-accent="%s"][data-theme="dark"]{%s}\n' % (key, _vars(False, dc))
accent_css += """#view-tuner .seg button[aria-pressed="true"] { background: var(--t-accent); color: var(--t-on-accent); }
.shell[data-view="tuner"] .tab[aria-current="page"] { background: var(--accent); color: var(--on-accent); border-color: var(--accent); }
"""
swatch_html = ''.join('<button type="button" class="swatch" role="radio" aria-checked="false" data-accent="%s" style="--sw:%s;--sw-d:%s"><i></i><span>%s</span></button>' % (k, lc, dc, n) for k, n, lc, dc in ACCENTS)

settings_css = """
.segc.two { grid-template-columns: repeat(2, 1fr); }
.segc.dev4 { grid-template-columns: 1.45fr 1.1fr 1.2fr .8fr; }   /* Use offline: iPhone / iPad, Android, Mac / PC, TV (Trix) */
.segc.dev4 button { padding: 0 4px; white-space: nowrap; font-size: 14px; }
.segc.fglv { grid-template-columns: 1.4fr 1.15fr 1.2fr 1fr; }   /* Fingerings shown: Full + A4, Medium, Minimum, More (Trix: like A4) */
.segc.fglv button { padding: 0 2px; white-space: nowrap; }
@media (max-width: 360px) { .segc.fglv button { font-size: 14px; } }
#fgLvPop { z-index: 130; }
html[lang="zh-CN"] {
  --font-display: 'Outfit', 'VT Ord', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans CJK SC', sans-serif;
  --font-note: 'Outfit', 'VT Ord', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans CJK SC', sans-serif;
  --font-body: 'DM Sans', 'VT Ord', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans CJK SC', sans-serif;
  --font-mono: 'DM Mono', ui-monospace, 'PingFang SC', 'Microsoft YaHei', 'Noto Sans CJK SC', monospace;
  --t-sans-display: 'Outfit', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans CJK SC', sans-serif;
  --t-body: 'DM Sans', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans CJK SC', sans-serif;
  --t-mono: 'DM Mono', ui-monospace, 'PingFang SC', 'Microsoft YaHei', 'Noto Sans CJK SC', monospace;
}
.tab { position: relative; }
.tab.live::after { content: ""; position: absolute; top: 5px; right: 5px; width: 9px; height: 9px; border-radius: 50%; background: var(--accent); box-shadow: 0 0 0 2px var(--panel); }
.tab.blink::after { animation: tabBlink 1s ease-in-out infinite; }   /* the MIDI player plays on behind Fingerings (Trix) */
@keyframes tabBlink { 0%, 100% { opacity: 1; } 50% { opacity: .15; } }
@media (prefers-reduced-motion: reduce) { .tab.blink::after { animation: none; } }
.tab[aria-current="page"].live::after, .tab.pulsing::after { background: var(--on-accent); box-shadow: 0 0 0 2px var(--accent); }   /* .pulsing: the beat pulse fills the tab with --accent (Hermes R10.1) */
.appsub { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
@media (max-width: 480px) { .appsub { letter-spacing: -0.02em; font-size: 11px; } }
/* the fingerboard's line (key · intonation · position or Pitch Check status) may take two lines, then ends in … */
#sub { white-space: normal; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; }
/* narrow Android phones (360 px): keep the title clear of the tool buttons */
@media (max-width: 380px) { .appbar h1 { font-size: 23px; } .appbar { gap: 8px; } .tabs { gap: 4px; } }
/* header buttons (Trix, 2026-11-06): switch tool (opens the start screen) and Settings on every page, plus the
   metronome on the fingerboard; the other tool buttons stay in the markup for show() but are not shown */
.tabs .tab[data-view] { display: none; }
.shell[data-view="board"] .tabs .tab[data-view="metronome"] { display: grid; }
.shell[data-view="midi"] .tabs .tab[data-view="fingering"], .shell[data-view="fingering"] .tabs .tab[data-view="midi"] { display: grid; }   /* the two tools, one tap apart (Trix) */
@media (max-width: 480px) { .tab { width: 42px; height: 42px; } .tabs { gap: 6px; } .tab svg { width: 22px; height: 22px; } .appbar h1 { font-size: 26px; letter-spacing: -0.02em; } }
@media (max-width: 350px) { .appbar { gap: 6px; } .tabs { gap: 4px; } .tab { width: 40px; height: 40px; } .appbar h1 { font-size: 22px; } }   /* "Fingerboard" clear of the three buttons at 320 px */
/* the tool's icon before each page title (Trix), in the accent colour, sized with the title */
.appbar h1 { text-wrap: balance; }   /* one line as long as it fits; a longer title (a copy override) wraps instead of running under the buttons */
.appbar h1 .ttl-ico { display: inline-block; width: 0.8em; height: 0.8em; margin-right: 0.28em; vertical-align: -0.06em; color: var(--accent); }
.appbar h1 .ttl-ico svg { display: block; width: 100%; height: 100%; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
/* ---- settings sheet ---- */
.tab-set { margin-left: 2px; }
/* full screen (a RedNote user, Trix 2026-12-29): the browser's own, where it has one; the icon flips when on */
#fullScreen svg { fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
#fullScreen .fs-out, #fullScreen[aria-pressed="true"] .fs-in { display: none; }
#fullScreen[aria-pressed="true"] .fs-out { display: inline; }
@media (max-width: 389px) { #fullScreen { display: none; } }   /* no room beside "Fingerboard" under 390 px; a phone's player goes full screen when turned */
.sheet {
  position: fixed; inset: 0; z-index: 110; display: grid; place-items: center; padding: 20px;
  background: rgba(8, 14, 11, .45); -webkit-backdrop-filter: blur(4px); backdrop-filter: blur(4px);
  color: var(--fg); font-family: var(--font-note); overflow-y: auto;
  -webkit-user-select: none; user-select: none; -webkit-touch-callout: none;
}
.sheet[hidden] { display: none; }
#shopAsk .shop-row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 16px; }   /* the full version's window (src/shop.js): Unlock across the top, the price may be long */
#shopAsk .shop-row > button { width: 100%; margin: 0; }
#shopAsk #shopBuy { grid-column: 1 / -1; order: -1; }
.shop-msg { font-weight: 600; }
.shop-msg.shop-err { color: var(--t-bad, #c0392b); }
.sheet-card { width: min(100%, 420px); background: var(--panel); border: 1px solid var(--line); border-radius: 20px; padding: 20px; box-shadow: 0 18px 50px rgba(0,0,0,.3); outline: none; }
.sheet-card h2 { margin: 0 0 14px; font: 700 24px/1.1 var(--font-display); letter-spacing: -0.02em; }
.sheet-card h3 { margin: 14px 0 8px; font: 500 12px/1 var(--font-mono); letter-spacing: .1em; text-transform: uppercase; color: var(--muted); }
.sheet-card h3 .nc { text-transform: none; }   /* a note name keeps its own case: La4, not LA4 */
.segc[hidden] { display: none; }
.segc { display: grid; grid-template-columns: repeat(3, 1fr); border: 1px solid var(--line); border-radius: 12px; overflow: hidden; }
.segc button { height: 42px; border: 0; background: transparent; color: var(--fg); font: 500 15px var(--font-note); cursor: pointer; }
.segc button + button { border-left: 1px solid var(--line); }
.segc button[aria-checked="true"] { background: var(--accent); color: var(--on-accent); }
.swatches { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; }
.swatch { display: grid; justify-items: center; gap: 6px; padding: 8px 2px; border: 1px solid transparent; border-radius: 12px; background: transparent; color: var(--fg); cursor: pointer; }
.swatch i { width: 36px; height: 36px; border-radius: 50%; background: var(--sw); box-shadow: inset 0 0 0 1px rgba(0,0,0,.12); }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) .swatch i { background: var(--sw-d); } }
:root[data-theme="dark"] .swatch i { background: var(--sw-d); }
.swatch span { font: 400 11px/1.2 var(--font-note); color: var(--muted); text-align: center; }
.swatch[aria-checked="true"] { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 10%, transparent); }
.swatch[aria-checked="true"] span { color: var(--fg); font-weight: 600; }
.segc button:focus-visible, .swatch:focus-visible, .sheet-done:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
.howto-btn svg { flex: none; }
/* practice time overlay: last 7 days as bars, today in the accent colour */
#usage { z-index: 130; }
#useAsk { z-index: 135; }   /* the confirmation over the practice-time window (Trix) */
#a4pop { z-index: 130; }
#credits { z-index: 130; }
.cr-note { margin: 0 0 12px; font: 400 13px/1.45 var(--font-body); color: var(--muted); }
.credits { margin: 0; padding: 0; list-style: none; display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; }   /* long OpenScore paths no longer widen every card past the window (Trix, iPhone) */
.credits li { display: grid; grid-template-columns: minmax(0, 1fr); gap: 2px; overflow-wrap: anywhere; padding: 10px 12px; border: 1px solid var(--line); border-radius: 12px; font: 400 13px/1.4 var(--font-body); color: var(--muted); }
.credits li b { font: 600 15px var(--font-note); color: var(--fg); }
.credits .cr-lic { color: var(--fg); }
.credits a.cr-lic { justify-self: start; text-decoration: underline; text-underline-offset: 2px; }
.segc.six { grid-template-columns: repeat(6, 1fr); }
.segc.six button { padding: 0 2px; font-variant-numeric: tabular-nums; }
.segc .a4more[aria-pressed="true"] { background: var(--accent); color: var(--on-accent); }
@media (max-width: 360px) { .segc.six button { font-size: 14px; } }
.a4name { margin: 6px 2px 0; font: 400 13px var(--font-body); color: var(--muted); }
.a4step { display: flex; align-items: center; justify-content: center; gap: 16px; margin: 4px 0 14px; }
.a4step button { width: 48px; height: 48px; border-radius: 50%; border: 1px solid var(--line); background: var(--panel); color: var(--fg); font: 500 24px/1 var(--font-note); cursor: pointer; }
.a4step button:disabled { opacity: .35; cursor: default; }
.a4step output { min-width: 96px; text-align: center; font: 600 22px var(--font-mono); font-variant-numeric: tabular-nums; }
.a4list { display: grid; gap: 6px; }
.a4list button { display: flex; align-items: baseline; gap: 12px; width: 100%; min-height: 44px; padding: 8px 12px; border: 1px solid var(--line); border-radius: 12px; background: transparent; color: var(--fg); text-align: left; cursor: pointer; }
.a4list button b { flex: none; min-width: 64px; font: 600 15px var(--font-mono); font-variant-numeric: tabular-nums; }
.a4list button span { font: 400 14px var(--font-body); color: var(--muted); }
.a4list button[aria-checked="true"] { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
.a4list button[aria-checked="true"] span { color: var(--on-accent); opacity: .85; }
.a4list button:focus-visible, .a4step button:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
/* "new version" popup: Later and Update side by side */
#upd { z-index: 140; }
sub.oc { font-size: .7em; line-height: 0; vertical-align: -.25em; }   /* an octave number (A4): small and lowered (Trix, 2026-12-12) */
#upd.upd-forced .upd-row { justify-content: center; }
#upd.upd-going .upd-row { display: none; }
.upd-prog { display: flex; align-items: center; gap: 12px; margin-top: 14px; }
.upd-prog[hidden] { display: none; }
.upd-bar { flex: 1; height: 10px; border-radius: 999px; background: color-mix(in srgb, var(--fg) 12%, transparent); overflow: hidden; }
.upd-bar i { display: block; height: 100%; width: 0; border-radius: inherit; background: var(--accent); transition: width .15s linear; }
.upd-pct { min-width: 3.2em; text-align: right; font: 600 15px var(--font-body, system-ui); font-variant-numeric: tabular-nums; }
#fgWarn { z-index: 140; }
#delAsk, #repAsk, #lyAsk { z-index: 140; }
/* LilyPond import: which part is the violin (several staves or scores in the file) */
.ly-list { margin: 12px 0 0; max-height: min(52vh, 420px); overflow-y: auto; display: grid; gap: 6px; }
.ly-group { margin: 8px 0 2px; font: 600 13px var(--font-note); color: var(--muted); }
.ly-opt { display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 6px 12px; border: 1px solid var(--line); border-radius: 12px; font: 500 15px/1.3 var(--font-note); cursor: pointer; }
.ly-opt input { flex: none; width: 20px; height: 20px; margin: 0; accent-color: var(--accent); }
.ly-opt:has(input:checked) { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 10%, transparent); }
#extAsk { z-index: 160; }
#tvQr { z-index: 210; }   /* above the privacy screen: its policy link shows here on a TV */
.tvqr-code { width: 220px; height: 220px; margin: 14px auto 6px; padding: 10px; background: #fff; border-radius: 12px; }
.tvqr-code svg { display: block; width: 100%; height: 100%; }
.tvqr-url { margin: 4px 0 0; text-align: center; font: 400 14px/1.4 var(--font-note); word-break: break-all; opacity: .8; }
/* the privacy policy screen (Trix): above everything (start overlay 100, tour 105, sheets 140); the body scrolls,
   the title, date and buttons stay in view */
#pp { z-index: 200; }
.pp-card { display: flex; flex-direction: column; overflow: hidden; }
.pp-card h2 { margin: 0; outline: none; }
.pp-date { margin: 4px 0 0; color: var(--muted); font: 400 13px var(--font-note); }
.pp-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; margin-top: 10px; font: 400 15px/1.5 var(--font-note); }
.pp-body p { margin: 0 0 10px; }
.pp-body a { color: var(--accent); font-weight: 600; }
.pp-msg { color: var(--t-bad, #B5566B); font-weight: 600; }
.pp-card .upd-row { flex: none; }
.pp-card .pp-close { flex: none; position: relative; }
.pp-card .pp-close::before { display: none; }
.upd-msg { margin: 8px 0 0; font: 400 15px/1.5 var(--font-note); }
.upd-note { margin: 6px 0 0; font: 400 13px/1.5 var(--font-note); color: var(--muted); }
.upd-row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.upd-row .sheet-done { position: relative; }   /* two buttons in a row (update prompt, export notice) */
.upd-row .sheet-done::before { display: none; }   /* the Done button's cover reached over Cancel's right edge (Trix) */
.upd-later { margin-top: 18px; height: 46px; border: 1px solid var(--line); border-radius: 12px; background: transparent; color: var(--fg); font: 600 16px var(--font-note); cursor: pointer; }
.upd-later:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
#updNow::before { display: none; }   /* the scroll fade behind Done would cover Later's edge; this card never scrolls */
.ubars { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 6px; height: 200px; margin: 6px 0 0; padding: 0; list-style: none; }
.ubars li { display: flex; flex-direction: column-reverse; align-items: center; gap: 4px; min-width: 0; }
.ubars i { display: block; width: 100%; max-width: 30px; height: var(--h); min-height: 2px; border-radius: 6px 6px 2px 2px; background: color-mix(in srgb, var(--accent) 40%, transparent); }
.ubars .zero i { background: var(--line); }
.ubars .today i { background: var(--accent); }
.ubars .uv { font: 600 13px/1 var(--font-note); font-variant-numeric: tabular-nums; white-space: nowrap; }   /* 1.5h on one line (Hermes F24) */
.ubars .ud { font: 400 12px/1 var(--font-note); color: var(--muted); white-space: nowrap; }
.ubars .today .ud { color: var(--fg); font-weight: 600; }
.uhid { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.usage { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin: 18px 0 0; }
@media (max-width: 360px) { .usage div dd { white-space: normal; font-size: 17px; } }   /* a long total ("11 小时 21 分") wraps inside its box on a narrow phone (Hermes F24) */
.usage div { padding: 10px 12px; border: 1px solid var(--line); border-radius: 12px; }
.usage dt { font: 400 13px/1.2 var(--font-note); color: var(--muted); }
.usage dd { margin: 4px 0 0; font: 600 19px/1.2 var(--font-note); font-variant-numeric: tabular-nums; white-space: nowrap; }
.support { display: flex; align-items: center; gap: 14px; }
/* "Like this app?" and "Support" side by side on phones; stacked on desktop where the QR code shows */
.pair[hidden] { display: none; }
.pair { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.pair .howto-btn, .pair .support-btn { gap: 6px; padding: 0 6px; font-size: 14px; white-space: nowrap; }
.support-btn { flex: 1; display: flex; align-items: center; justify-content: center; gap: 8px; height: 44px; border: 1px solid var(--line); border-radius: 12px; color: var(--fg); text-decoration: none; font: 500 15px var(--font-note); }
.support-btn:hover { border-color: var(--accent); }
.support-btn:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
.support-qr { display: none; width: 128px; height: 128px; border-radius: 10px; border: 1px solid var(--line); background: #fff; }
@media (hover: hover) and (min-width: 700px) { .support-qr { display: block; } .support-btn { height: 128px; flex-direction: column; } .pair { grid-template-columns: 1fr; gap: 0; } }
.howto-btn { width: 100%; display: flex; align-items: center; justify-content: center; gap: 10px; height: 44px; border: 1px solid var(--line); border-radius: 12px; background: transparent; color: var(--fg); font: 500 15px var(--font-note); cursor: pointer; }
/* keep the page in the same place on every tool, whether or not it needs a scrollbar */
html { scrollbar-gutter: stable; }
a.howto-btn { text-decoration: none; box-sizing: border-box; }
#openHowto { height: auto; min-height: 44px; padding: 6px 14px; box-sizing: border-box; text-align: center; text-wrap: balance; line-height: 1.25; }   /* 'phone or tablet' (Trix): two balanced lines on narrow phones */
.apk-btn { margin-top: 10px; }
.howto-sub { margin: 6px 2px 0; font: 400 12.5px/1.45 var(--font-note); color: var(--muted); }
.howto-alt { margin: 18px 0 0; padding-top: 14px; border-top: 1px solid var(--line); font: 600 14px/1.4 var(--font-note); }
#howtoApk .howto-note { margin-top: 14px; }
.howto-btn:hover { border-color: var(--accent); }
.launch-vr svg { fill: none; stroke: var(--accent); }
.howto-btn:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
.howto-btn svg, .howto-steps svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; flex: none; }
#howto { z-index: 120; }
/* metronome beat flash (Settings > Beat flash): a full-screen wash in the accent colour on each beat, animated by met.js.
   z-index 104: over the page, under the tour (105), Settings (110) and Use offline (120), so an open window stays still. */
.beat-flash { position: absolute; left: 0; top: 0; width: 100%; height: 100vh; z-index: 104; pointer-events: none; opacity: 0; background: var(--accent); display: none; }   /* the colour chosen in Settings > Colour.
   Not position: fixed and display: none at rest: iOS Safari tints its toolbar from fixed elements at the screen edge, even invisible ones. */
#howto .sheet-card { box-sizing: border-box; width: min(100%, 440px); max-height: calc(100vh - 40px); max-height: calc(100dvh - 40px); overflow-y: auto; }
.howto-steps { margin: 14px 0 0; padding: 0; list-style: none; counter-reset: st; display: grid; gap: 10px; }
.howto-steps li { counter-increment: st; display: flex; align-items: center; gap: 12px; font: 400 15px/1.4 var(--font-note); }
.howto-steps li::before { content: counter(st); flex: none; width: 26px; height: 26px; border-radius: 50%; display: grid; place-items: center; background: var(--accent); color: var(--on-accent); font: 700 13px var(--font-note); }
.howto-steps li span { flex: 1; }
.howto-steps li svg { color: var(--muted); width: 22px; height: 22px; }
.howto-note { margin: 14px 0 0; padding: 10px 12px; border-radius: 12px; background: color-mix(in srgb, var(--accent) 10%, transparent); font: 400 13px/1.5 var(--font-note); color: var(--fg); }
.howto-note a { color: var(--accent); }
.sheet > .sheet-card { box-sizing: border-box; max-height: calc(100vh - 40px); max-height: calc(100dvh - 40px); overflow-y: auto; }   /* border-box: padding and border inside the limit, so it never reaches the screen edge */
/* desktop: windows keep clear of the top and bottom of the screen (Trix) */
@media (min-width: 700px) and (min-height: 600px) {
  .sheet { padding-block: 56px; }
  .sheet > .sheet-card, #howto .sheet-card { max-height: calc(100vh - 112px); max-height: calc(100dvh - 112px); }
}
.ver { display: block; margin: 10px auto 0; padding: 6px 10px; min-height: 32px; border: 0; border-radius: 8px; background: transparent; text-align: center; font: 500 12px var(--font-mono); letter-spacing: 0.04em; color: var(--muted); cursor: pointer; }
.ver #verMsg { text-decoration: underline; text-underline-offset: 3px; }
.ver:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
.sheet-done { position: sticky; bottom: 0; z-index: 4; }
/* a TV (Trix, 2026-12-15: on a projector the thin accent ring was lost, clipped by the button groups and the same colour
   as a chosen option): a thick dark ring inside the control with a light one inside that, seen on any background, never
   clipped; and what has focus stays clear of the sticky Done button */
html.tv :focus { outline: 5px solid var(--fg) !important; outline-offset: -5px !important; box-shadow: inset 0 0 0 9px var(--panel) !important; }
html.tv .sheet, html.tv .sheet-card { scroll-padding: 24px 0 96px; }
#tvPick { z-index: 220; }
.tvpick-card { width: min(100%, 680px); max-height: calc(100vh - 40px); overflow-y: auto; scroll-padding: 16px; }
.tvpick-list { display: grid; gap: 4px; }
.tvpick-opt { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 48px; padding: 8px 16px; border: 0; border-radius: 12px; background: transparent; color: var(--fg); font: 500 17px/1.3 var(--font-note); text-align: left; cursor: pointer; }
.tvpick-opt[aria-selected="true"] { background: color-mix(in srgb, var(--accent) 14%, transparent); font-weight: 700; }
.tvpick-opt i { font-style: normal; color: var(--accent); font-weight: 700; }
/* nothing shows round or below Done while the window scrolls: ::before is a fade above it and the panel colour
   behind and under it, to the card's edges; ::after is the button's own face. Both sit under the label (z-index
   below 0 inside the button's own stacking context), so the button itself is transparent */
.sheet-done::before, .sheet-done::after { content: ''; position: absolute; pointer-events: none; }
.sheet-done::before { z-index: -2; left: -20px; right: -20px; top: -28px; bottom: -20px; background: linear-gradient(color-mix(in srgb, var(--panel) 0%, transparent), var(--panel) 28px); }
.sheet-done::after { z-index: -1; inset: 0; border-radius: inherit; background: var(--accent); }
.sheet-done { margin-top: 18px; width: 100%; height: 46px; border: 0; border-radius: 12px; background: transparent; color: var(--on-accent); font: 700 16px var(--font-note); cursor: pointer; }
"""

met_css = open(SP + 'met.css').read()
launch_css = '''
/* ---- start overlay ---- */
.launch {
  position: fixed; inset: 0; z-index: 100;
  display: grid; place-items: center; padding: 20px;
  background: var(--bg);
  color: var(--fg); font-family: var(--font-note);
  overflow-y: auto;
  -webkit-user-select: none; user-select: none; -webkit-touch-callout: none;
  animation: launch-in .25s ease-out;
}
.launch[hidden] { display: none; }
/* the page under the start screen stays still (Trix, iPhone: the fingerboard scrolled behind it): no page scroll while it is open, and its own scroll does not hand over */
html:has(#launch:not([hidden])), html:has(#launch:not([hidden])) body { overflow: hidden; }
html:has(#launch:not([hidden])) .shell, html.booting .shell { visibility: hidden; }   /* and nothing of the tool behind shows through (Trix): it appears when a tool is chosen */
.launch { overscroll-behavior: contain; }
.tab.launch-set { position: absolute; top: calc(env(safe-area-inset-top, 0px) + 12px); right: calc(env(safe-area-inset-right, 0px) + 12px); }   /* Settings, so the language can be changed before choosing */
/* on wide screens, over the app bar's own gear (the right end of the 720px column) rather than at the window's edge */
@media (min-width: 481px) { .tab.launch-set { top: calc(env(safe-area-inset-top, 0px) + 15px); right: max(calc(env(safe-area-inset-right, 0px) + 12px), calc((100% - 720px) / 2)); } }
@media (min-width: 481px) { html.page-full .tab.launch-set { right: calc(env(safe-area-inset-right, 0px) + 16px); } }   /* full screen: the column is the whole width */
.launch-card { width: min(100%, 720px); text-align: center; outline: none; }
.launch h2 { margin: 0; font: 700 clamp(30px, 6vw, 44px)/1.1 var(--font-display); letter-spacing: -0.02em; }
.launch-sub { margin: 8px 0 22px; font: 400 14px var(--font-mono); letter-spacing: .04em; color: var(--muted); }
.launch.switching .launch-sub { display: none; }   /* opened with Switch tool: no "start with" question (Trix) */
.launch.switching h2 { margin-bottom: 22px; }
.launch-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-rows: 1fr; gap: 10px; }   /* five tools: 2 x 2, the last across */
.launch-grid > :last-child:nth-child(odd) { grid-column: 1 / -1; }
@media (min-width: 640px) { .launch-grid { gap: 16px; } }
@media (min-width: 900px) {   /* five in a row: a wider card so each name fits on one line (Trix) */
  .launch-card { width: min(100%, 900px); }
  .launch-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }   /* seven tools: 3 x 3, the last across */ .launch-grid > :last-child:nth-child(odd) { grid-column: auto; } .launch-grid > :last-child:nth-child(3n+1) { grid-column: 1 / -1; }
  .launch-grid:has(> :nth-child(8):last-child) { grid-template-columns: repeat(4, minmax(0, 1fr)); }   /* eight tools (Strings, 2026-12-05): 2 x 4 */
  .launch-btn b { white-space: nowrap; }
}
@media (max-width: 480px) { .launch-btn { padding: 16px 10px; min-height: 0; gap: 6px; } .launch-btn b { font-size: 18px; } .launch-btn span { font-size: 13px; } }
.launch-btn {
  display: grid; justify-items: center; gap: 8px; align-content: start;   /* icons and titles line up across tiles */
  padding: 22px 16px; min-height: 150px; width: 100%; box-sizing: border-box; min-width: 0;
  border: 1px solid var(--line); border-radius: 18px;
  background: var(--panel); color: var(--fg); cursor: pointer;
  -webkit-tap-highlight-color: transparent; touch-action: manipulation;
  transition: transform .12s, border-color .12s, box-shadow .12s;
}
.launch-btn:hover { border-color: var(--accent); transform: translateY(-2px); }
.launch-btn[aria-current="page"] { border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); }   /* the tool in use, when reopened with Switch tool */
.launch-days { display: inline-flex; align-items: center; gap: 8px; margin-top: 18px; min-height: 40px; padding: 0 16px; border: 1px solid var(--line); border-radius: 999px; background: var(--panel); color: var(--fg); font: 500 15px var(--font-note); cursor: pointer; }
.launch-days[hidden] { display: none; }
.launch-app { margin-left: 8px; text-decoration: none; font: inherit; }   /* Get the iPhone app (Trix): iPhones and iPads not in Safari */
@media (max-width: 480px) { .launch-app { margin-left: 0; } .launch-days + .launch-app, .launch-days[hidden] + .launch-app { margin-left: 4px; } }
.launch-days:hover { border-color: var(--accent); }
.launch-days:focus-visible { outline: 3px solid var(--accent); outline-offset: 3px; }
.launch-days svg { width: 20px; height: 20px; fill: none; stroke: var(--accent); stroke-width: 2; stroke-linecap: round; }
.launch-btn:focus-visible { outline: 3px solid var(--accent); outline-offset: 3px; }
.launch-btn svg { width: 44px; height: 44px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
.launch-btn b { font: 700 20px var(--font-display); }
.launch-btn span { font: 400 14px/1.35 var(--font-note); color: var(--muted); max-width: 22ch; min-width: 0; }
@keyframes launch-in { from { opacity: 0; } to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .launch { animation: none; } .launch-btn { transition: none; } }
'''
met_css += '\n/* tuner gauge: wider on large screens */\n#view-tuner .panel > .actions { margin: 0 0 8px; }\n@media (min-width: 640px) { #view-tuner #gauge { width: 84%; max-width: none; } }\n'
# a phone on its side (Trix: like other tuner apps): the gauge on the left, the mode switch and the pegbox on the right,
# all on one screen; the tips and the wave strip step aside
met_css += '''
@media (orientation: landscape) and (max-height: 600px) {
  .shell[data-view="tuner"] { max-width: none; }
  #view-tuner .wrap { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); grid-template-rows: auto 1fr; column-gap: 18px; row-gap: 8px; align-items: start; max-width: none; }
  #view-tuner .wrap > .controls { grid-column: 2; grid-row: 1; margin: 0; }
  #view-tuner .wrap > .panel { grid-column: 1; grid-row: 1 / span 2; margin: 0; padding: 10px 14px; }
  #view-tuner .wrap > section:nth-child(3) { grid-column: 2; grid-row: 2; margin: 0; }
  #view-tuner .wrap > :nth-child(n+4), #view-tuner #wave, #view-tuner .wrap > section:nth-child(3) .sub { display: none; }
  #view-tuner .wrap > section:nth-child(3) h2 { margin: 0 0 2px; }
  /* in the panel: Start on top, the gauge with the readout beside it, the hint below */
  #view-tuner .wrap > .panel { display: grid; grid-template-columns: minmax(0, 1fr) auto; grid-template-areas: "act act" "gauge read" "hint hint"; column-gap: 12px; align-items: center; }
  #view-tuner .panel > .actions { grid-area: act; margin: 0 0 4px; }
  #view-tuner #gauge { grid-area: gauge; display: block; width: 100%; max-width: 100%; height: auto; max-height: calc(100vh - 190px); max-height: calc(100dvh - 190px); min-height: 120px; margin: 0 auto; }
  #view-tuner .readout { grid-area: read; margin: 0; min-width: 150px; }
  #view-tuner .readout .note { font-size: 64px; }
  #view-tuner .readout .stats div { padding: 4px 0; }
  #view-tuner .hint { grid-area: hint; margin: 4px 0 0; }
  #view-tuner #strings { width: min(100%, calc((100vh - 175px) * 440 / 360)); width: min(100%, calc((100dvh - 175px) * 440 / 360)); margin: 0 auto; }
}
'''
met_html = open(SP + 'met.html').read()
met_js = open(SP + 'met.js').read()
# Symbols page (its own tool since 2026-11-06; was a window on the metronome)
sym_css = open(SP + 'sym.css').read()
sym_html = open(SP + 'sym.html').read()
# each card carries its English name (data-sym), so other pages can find it whatever the language (Trix: Fingerings' note card)
sym_html = re.sub(r'<li ([^>]*data-tip="[^"]*"[^>]*)>(.*?<b>([^<]*)</b>)', lambda m: '<li %s data-sym="%s">%s' % (m.group(1), m.group(3), m.group(2)), sym_html, flags=re.S)
sym_js = open(SP + 'sym.js').read()
# String Tracker (Trix, 2026-12-05): the forecast (pure, unit-tested in tools/unit/strings-forecast.test.js) and the page
str_css = open(SP + 'strings.css').read()
str_html = open(SP + 'strings.html').read()
import json as _json
_strcat = _json.load(open(SP + 'strings-catalogue.json', encoding='utf-8')); _strcat.pop('note', None)
str_js = 'window.STRCAT = ' + _json.dumps(_strcat, ensure_ascii=False, separators=(',', ':')) + ';\n' + open(SP + 'strings-forecast.js').read() + '\n' + open(SP + 'strings.js').read()
# MIDI player (2026-11-06): demo tunes from src/midi/ (made by src/midi/make_demos.py) embedded as base64
import base64, json
midi_css = open(SP + 'midi.css').read()
fing_css = open(SP + 'fing.css').read()   # Fingerings (指法谱): pages + PDF from the MIDI player's drawing
fing_html = open(SP + 'fing.html').read()
trans_html = open(SP + 'trans.html').read()   # Transpose (移调, Trix 2026-12-20): a tune moved to another key, previewed as pages, kept as an import
trans_css = open(SP + 'trans.css').read()
PA_ON = os.environ.get('VT_PA', '1') != '0'   # Play-along ships from 1.47 (Trix); VT_PA=0 builds without it
pa_html = open(SP + 'pa.html').read()   # Play-along (跟音练习): the take bar and the headphone gate
pa_css = open(SP + 'pa.css').read()
if PA_ON:   # the header button beside Switch tool (Trix): MIDI player -> Play-along, Fingerings -> MIDI player, Play-along -> Fingerings
    pa_css += ('\n.shell[data-view="midi"] .tabs .tab.tab[data-view="fingering"] { display: none; }'
               '\n.shell[data-view="midi"] .tabs .tab[data-view="playalong"], .shell[data-view="playalong"] .tabs .tab[data-view="fingering"] { display: grid; }\n')
assess_js = open(SP + 'assess.js').read()   # Play-along's measurement: framer, onsets, alignment, per-note numbers
midi_html = open(SP + 'midi.html').read()
# the built-in tunes (eleven, growing to twenty), easy to hard (Trix, 2026-11-10; Ave Maria added the same day): every one from an edition we may redistribute, recorded
# row for row in docs/score-credits.md (Mutopia Project editions; Twinkle written by us). Existing file names stay
# (phones on 1.38+ fetch src/midi/<f> by name); Minuet, Gavotte, Air, Canon, Spring, Autumn, Winter, Serenade are MusicXML converted
# from the Mutopia LilyPond sources (python-ly + fixes, 2026-11-10); ode/mountain_king are MIDI (.mid since 1.57, Hermes F143);
# the .mid files of the same names (and night_music.mid) hold the same new content for 1.37 apps.
# the Score credits window (Trix, 2026-11-10; required by the CC BY / CC BY-SA editions): title, composer,
# edition (source, typesetter), licence verbatim. Plain text: the store apps have no outside links.
SCORE_CREDITS = [
    ('Twinkle, Twinkle, Little Star', 'Traditional', 'Engraved by Violin Toolkit, 2026', 'CC0 1.0'),
    ('Minuets in G major and G minor, BWV Anh. 114–115', 'Christian Petzold (formerly attributed to J. S. Bach)', 'Mutopia Project no. 75 (Anh. 114) and no. 76 (Anh. 115) (Bach-Gesellschaft), typeset by Allen Garvin; MusicXML by Violin Toolkit; Anh. 115 is the keyboard original: the right hand played on the violin at its own pitch, the left hand as accompaniment (simple slurs added by Violin Toolkit); joined into one piece (I, II, I) by Violin Toolkit', 'Public Domain'),
    ('Minuet in G major, BWV Anh. 116', 'Attributed to J. S. Bach', 'Mutopia Project no. 77 (Bach-Gesellschaft), typeset by Allen Garvin; the keyboard original: the right hand played on the violin at its own pitch, the left hand as accompaniment; converted to MusicXML by Violin Toolkit (simple slurs added by Violin Toolkit)', 'Public Domain'),
    ('Ode to Joy', 'Ludwig van Beethoven', 'Mutopia Project no. 528, typeset by Peter Chubb; violin line arranged by Violin Toolkit', 'Public Domain'),
    ('Gavotte by Martini', 'Giovanni Battista Martini', 'Mutopia Project no. 1785 (C. F. Peters, ca. 1891), typeset by Fabien Mirloup; converted to MusicXML by Violin Toolkit', 'Creative Commons Attribution-ShareAlike 3.0'),
    ('Air (BWV 1068)', 'Johann Sebastian Bach', 'Mutopia Project no. 242 (Bach-Gesellschaft), typeset by Jeff Covey; converted to MusicXML by Violin Toolkit, repeats written out', 'Creative Commons Attribution-ShareAlike 3.0'),
    ('Ave Maria (Schubert)', 'Franz Schubert', "OpenScore Lieder (Ellens Gesang III, D. 839), transcribed by Mark Gotham from IMSLP #16400; the voice part played by the violin", 'CC0 1.0'),
    ('Ave Maria (Bach–Gounod)', 'Charles Gounod', "Méditation sur le premier Prélude de J. S. Bach (1853), violin and piano; Mutopia Project no. 2167 (Heugel, 1856), typeset by Yann Leprince; converted to MusicXML by Violin Toolkit (the violin's fingerings and markings left out)", 'Public Domain'),
    ('Ständchen (Serenade)', 'Franz Schubert', "OpenScore Lieder (Schwanengesang, D. 957 No. 4), transcribed by pental from IMSLP #60828; the voice part played by the violin", 'CC0 1.0'),
    ('The Swan (Le Cygne)', 'Camille Saint-Saëns', "Saint-Saëns's transcription for violin and piano, Paris: Durand & Schoenewerk, n.d. [1888], plate D.S. 3891 (IMSLP #27110); engraved by Violin Toolkit, 2026", 'Public Domain (edition); our engraving CC0 1.0'),
    ('Wiegenlied (Lullaby)', 'Johannes Brahms', 'Op. 49 No. 4; OpenScore Lieder, transcribed from IMSLP #81909 (scores/Brahms,_Johannes/5_Lieder,_Op.49/4_Wiegenlied/lc5701612.mxl, taken 2026-11-15); the voice part played by the violin', 'MusicXML: OpenScore (CC0 1.0)'),
    ('Après un rêve', 'Gabriel Fauré', 'Op. 7 No. 1; OpenScore Lieder, transcribed by ashmoggs from IMSLP #24047 (scores/Fauré,_Gabriel/3_Songs,_Op.7/1_Après_un_rêve/lc6810863.mxl, taken 2026-11-15); the voice part played by the violin', 'MusicXML: OpenScore (CC0 1.0)'),
    ('Méditation (Thaïs)', 'Jules Massenet', "From the opera Thaïs (1894); arranged for solo violin and string orchestra by Duncan McIntyre for the Forrest National Chamber Orchestra (IMSLP #317996, PDF typeset by the arranger); transcribed to MusicXML from that PDF by Violin Toolkit, 2026 (the solo violin played, the strings as accompaniment, pizzicato arpeggios with a pizzicato sound; bowings and dynamics left out)", 'Creative Commons Attribution 4.0'),
    ('Élégie', 'Jules Massenet', 'OpenScore Lieder (scores/Massenet,_Jules/_/Élégie/lc29026391.mxl); the voice part played by the violin, the piano as accompaniment', 'CC0 1.0'),
    ('Humoresque No. 7', 'Antonín Dvořák', "Op. 101 No. 7, from Leoš Soustružník's arrangement for strings, 2025 (IMSLP #989437), in G major as arranged (Dvořák wrote G-flat), tempo as Dvořák's (crotchet = 72); checked by Violin Toolkit, 2026; bar 6 begins on G like bar 2", 'CC0 1.0'),
    ('Habanera (Carmen)', 'Georges Bizet', "Arranged for violin and piano by RSB, 2012 (IMSLP #259809); engraved from that score by Violin Toolkit, 2026 (a grace pair in bar 43 left out, the closing turn written as grace notes)", 'Creative Commons Attribution 3.0'),
    ('Grande Valse brillante (opening)', 'Frédéric Chopin', "Op. 18, bars 1-69, from the arrangement for violin and piano rev. Fr. Seitz, Hamburg: Anton J. Benjamin, Musikalisches Universum, plate A.J.B. 3298 (IMSLP #24059); engraved by Violin Toolkit, 2026", 'Public Domain (edition); our engraving CC0 1.0'),
    ('In the Hall of the Mountain King', 'Edvard Grieg', 'Mutopia Project no. 1888 (The University Society, 1918), typeset by Coyau; violin line arranged by Violin Toolkit', 'Public Domain'),
    ('Swan Lake: Dance of the Little Swans', 'Pyotr Ilyich Tchaikovsky', "Op. 20a No. 3, from Eugene Gajewski's engraving of the Swan Lake Suite, 2024 (IMSLP #917974, Dorico with MusicXML); arranged by Violin Toolkit, 2026: the violin plays the tune (oboe I, and violin I in bars 10-25), the other woodwinds and the strings accompany at sounding pitch (piccolo, brass and timpani left out)", 'CC0 1.0'),
    ("String Quartet 'Emperor', 2nd movement (theme)", 'Joseph Haydn', 'Op. 76 No. 3, Hob. III:77; OpenScore String Quartets, transcribed by mozbadel from IMSLP (scores/Haydn,_Joseph/String_Quartet_in_C_major,_Hob.III77,_Op.76_No.3/sq20428156.mxl, taken 2026-11-15); the theme, before the variations (source bars 129-149)', 'MusicXML: OpenScore (CC0 1.0)'),
    ('String Quartet No. 1, 2nd movement (Andante cantabile)', 'Pyotr Ilyich Tchaikovsky', 'Op. 11; OpenScore String Quartets, transcribed by mooing and mozbadel from IMSLP (scores/Tchaikovsky,_Pyotr_Ilyich/String_Quartet_No.1,_Op.11/sq11738245.mxl, taken 2026-11-15); the whole movement (source bars 184-367)', 'MusicXML: OpenScore (CC0 1.0)'),
    ("String Quartet No. 12 'American', 2nd movement", 'Antonín Dvořák', 'Op. 96; OpenScore String Quartets, transcribed by flutemouse from IMSLP (scores/Dvořák,_Antonín/String_Quartet_No.12,_Op.96_(“American”)/sq8885439.mxl, taken 2026-11-15); the whole movement (source bars 179-275)', 'MusicXML: OpenScore (CC0 1.0)'),
    ('String Quartet No. 2, 3rd movement (Nocturne)', 'Alexander Borodin', 'OpenScore String Quartets, transcribed by markpearse from IMSLP (scores/Borodin,_Alexander/String_Quartet_No.2/sq10675759.mxl, taken 2026-11-15); the whole movement (source bars 604-783)', 'MusicXML: OpenScore (CC0 1.0)'),
    ('Canon in D, P. 37', 'Johann Pachelbel', 'Mutopia Project no. 2047 (Canon per 3 Violini e Basso), typeset by Michael Fischer v. Mollard; converted to MusicXML and tempo changed to crotchet = 50 by Violin Toolkit', 'Creative Commons Attribution 4.0'),
    ('Concerto in A minor (RV 356), 1st movement', 'Antonio Vivaldi', "Mutopia Project no. 2048 (L'estro armonico Op. 3 No. 6, Estienne Roger & Michel Charles Le Cène), typeset by Felix Janda; converted to MusicXML by Violin Toolkit", 'Public Domain'),
    ('Concerto for Two Violins, BWV 1043, 1st movement', 'Johann Sebastian Bach', 'Vivace; Mutopia Project no. 3 (Bach-Gesellschaft, 1874); converted to MusicXML by Violin Toolkit: Violin I as the solo, Violin II, the ripieno violins, viola and continuo as accompaniment; crotchet = 96 ours', 'Public Domain'),
    ('Violin Concerto in A minor, BWV 1041, 1st movement', 'Johann Sebastian Bach', 'Mutopia Project no. 2051 (Breitkopf und Härtel), the violin solo part only, typeset by Federico Bruni and Javier Ruiz-Alma; converted to MusicXML by Violin Toolkit (after-graces as grace notes, fingerings left out, re-barred from the upbeat); crotchet = 92 ours', 'Creative Commons Attribution-ShareAlike 4.0'),
    ('Violin Concerto in E major, BWV 1042, 1st movement', 'Johann Sebastian Bach', 'Allegro; Mutopia Project no. 29 (Bach-Gesellschaft, 1874), typeset by David Chan; converted to MusicXML by Violin Toolkit: the solo, with Violin I and II (as ripieno), viola and continuo as accompaniment; the da capo written out as the edition\'s MIDI plays it; crotchet = 110 (the edition\'s MIDI)', 'Public Domain'),
    ('Romance No. 2 in F major, Op. 50', 'Ludwig van Beethoven', "Mutopia Project no. 911 (Breitkopf & Härtel, 1862–1865), typeset by Stelios Samelis; converted to MusicXML by Violin Toolkit, with the string parts as accompaniment (flute, oboes, bassoons and horns left out)", 'Public Domain'),
    ('Romance No. 1 in G major, Op. 40', 'Ludwig van Beethoven', "Mutopia Project no. 944 (Breitkopf & Härtel), typeset by Stelios Samelis; converted to MusicXML by Violin Toolkit, with the string parts as accompaniment (flute, oboes, bassoons and horns left out); crotchet = 52 ours", 'Public Domain'),
    ('Concerto in B minor, Op. 35, 1st movement', 'Oskar Rieding', 'Allegro moderato; Mutopia Project no. 1781 (Leipzig: Bosworth & Co., 1909), typeset by Michael Fischer v. Mollard, violin and piano; converted to MusicXML by Violin Toolkit; crotchet = 108 ours', 'Creative Commons Attribution 3.0'),
    ('Violin Concerto in E minor, Op. 64, 1st movement (opening)', 'Felix Mendelssohn', "The composer's own edition, Leipzig: Breitkopf und Härtel, n.d. [1845], plate 7210: violin part (IMSLP #913234) and violin and piano score (IMSLP #872023); bars 1–48 (to the orchestra's entry), the piano part as accompaniment; engraved by Violin Toolkit, 2026", 'Public Domain (edition); our engraving CC0 1.0'),
    ('Violin Concerto in D major, Op. 35, 1st movement (opening)', 'Pyotr Ilyich Tchaikovsky', "Mutopia Project no. 466 (Eulenburg, 1920); the solo's entry and first theme (bars 23–41) with the string parts as accompaniment (winds, horns, trumpets and timpani left out); converted to MusicXML by Violin Toolkit", 'Public Domain'),
    ('Violin Concerto in D major, Op. 61, 1st movement (opening)', 'Ludwig van Beethoven', "Mutopia Project no. 990 (Breitkopf & Härtel, 1862–1865); the solo's entry and first dolce theme (bars 89–109) with the string parts as accompaniment (winds, brass, timpani and double bass left out); converted to MusicXML by Violin Toolkit", 'Public Domain'),
    ('Caprice No. 24 in A minor, Op. 1', 'Niccolò Paganini', '24 Capricci per violino solo, No. 24: the theme, eleven variations and the finale; Mutopia Project no. 2000 (Milan: Ricordi, 1836), typeset by Samuel Rummel; converted to MusicXML by Violin Toolkit (all eleven variations, though the edition\'s own MIDI leaves out Var. V); crotchet = 120 ours', 'Creative Commons Attribution-ShareAlike 4.0'),
    ('La Campanella (Violin Concerto No. 2, Rondo)', 'Niccolò Paganini', "Op. 7, 3rd movement (Rondo): the upbeat and bars 1-42: the solo theme, the tutti, the first solo episode, the theme's return, to the next tutti; from Philipp Scharwenka's edition for violin and piano, Leipzig: Breitkopf & Härtel, n.d. [ca. 1896], plate 21008: violin part (IMSLP #774280) and piano score (IMSLP #774279); engraved by Violin Toolkit, 2026 (in the tutti the violin plays the tune, as the violin part prints it; the harmonics of bars 31-33 are written as their top notes; dotted crotchet = 76, near recorded performances)", 'Public Domain (edition); our engraving CC0 1.0'),
    ('Hungarian Dance No. 5', 'Johannes Brahms', "Arranged for 2 violins, 2 violas and cello by Hans Erblich, 2012 (IMSLP #205345, PDF typeset by the arranger); transcribed to MusicXML from that PDF by Violin Toolkit, 2026 (first violin played, the others as accompaniment; the ad lib. 8va played as written)", 'Creative Commons Attribution Share Alike 3.0'),
    ('Orpheus in the Underworld (Can-Can)', 'Jacques Offenbach', "Galop infernal, No. 15b of Orphée aux enfers (Orpheus in der Unterwelt); from the vocal score, Berlin: Bote & Bock, n.d. [ca. 1880], plate 10779 (IMSLP #26815); engraved by Violin Toolkit, 2026: the violin plays the piano's top line in the piano passages and the sung tune elsewhere, the piano as accompaniment (the chorus parts left out)", 'Public Domain (edition); our engraving CC0 1.0'),
    ('Csárdás', 'Vittorio Monti', "Arranged for string quartet by Tolga Karaca, 2011 (IMSLP #157169, PDF typeset by the arranger); transcribed to MusicXML from that PDF by Violin Toolkit, 2026 (first violin played, the others as accompaniment; where the second violin has the tune, bars 38–53 and 86–99, the two violin parts swapped; grace notes, bowings and dynamics left out)", 'Creative Commons Attribution 3.0'),
    ('Gavotte en Rondeau, BWV 1006', 'Johann Sebastian Bach', 'Partita No. 3 in E major, 3rd movement (Sonatas and Partitas for solo violin); LilyPond: Mutopia Project no. 1471, from the Bach-Gesellschaft edition 1879, Band 27.1, typeset 2008 (https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1471, taken 2026-11-15); converted to MusicXML by Violin Toolkit, 2026, tempo crotchet = 120 added (the source has none)', 'Creative Commons Attribution-ShareAlike 3.0'),
    ('Andante, BWV 1003', 'Johann Sebastian Bach', 'Sonata No. 2 in A minor, 3rd movement (Sonatas and Partitas for solo violin); LilyPond: Mutopia Project no. 1456, from the Bach-Gesellschaft edition 1879, Band 27.1, typeset 2008 (https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1456, taken 2026-11-15); converted to MusicXML by Violin Toolkit, 2026, tempo crotchet = 60 added (the source has none)', 'Creative Commons Attribution-ShareAlike 3.0'),
    ('Adagio, BWV 1001', 'Johann Sebastian Bach', 'Sonata No. 1 in G minor, 1st movement (Sonatas and Partitas for solo violin); LilyPond: Mutopia Project no. 1429, from the Bach-Gesellschaft edition 1879, Band 27.1, typeset 2008 (https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1429, taken 2026-11-15); converted to MusicXML by Violin Toolkit, 2026, tempo crotchet = 44 added (the source has none)', 'Creative Commons Attribution-ShareAlike 3.0'),
    ('Preludio, BWV 1006', 'Johann Sebastian Bach', 'Partita No. 3 in E major, 1st movement (Sonatas and Partitas for solo violin); LilyPond: Mutopia Project no. 1469, from the Bach-Gesellschaft edition 1879, Band 27.1, typeset 2008 (https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1469, taken 2026-11-15); converted to MusicXML by Violin Toolkit, 2026, tempo crotchet = 120 added (the source has none)', 'Creative Commons Attribution-ShareAlike 3.0'),
    ('Spring (La primavera), 1st movement', 'Antonio Vivaldi', "Mutopia Project no. 301 (Performers' Facsimiles), typeset by smailliw; converted to MusicXML by Violin Toolkit", 'Creative Commons Attribution-ShareAlike 3.0'),
    ('Autumn (L\'autunno), 1st movement', 'Antonio Vivaldi', "Mutopia Project no. 350 (Performers' Facsimiles), typeset by smailliw; converted to MusicXML by Violin Toolkit, bar 2 made like bar 1", 'Creative Commons Attribution-ShareAlike 3.0'),
    ('Winter (L\'inverno), 1st movement', 'Antonio Vivaldi', "Mutopia Project no. 351 (Performers' Facsimiles), typeset by smailliw; converted to MusicXML and tempo changed to crotchet = 80 by Violin Toolkit", 'Creative Commons Attribution-ShareAlike 3.0'),
    ('Winter (L\'inverno), 2nd movement', 'Antonio Vivaldi', "Mutopia Project no. 351 (Performers' Facsimiles), typeset by smailliw; converted to MusicXML by Violin Toolkit, the ripieno violins marked pizzicato as the edition says in words", 'Creative Commons Attribution-ShareAlike 3.0'),
    ('Summer (L\'estate), 3rd movement', 'Antonio Vivaldi', "Mutopia Project no. 336 (Performers' Facsimiles), typeset by smailliw; converted to MusicXML by Violin Toolkit", 'Creative Commons Attribution-ShareAlike 3.0'),
    ('Serenade (K525), 1st movement', 'Wolfgang Amadeus Mozart', 'Mutopia Project no. 900 (Eine kleine Nachtmusik K. 525); MusicXML by Violin Toolkit', 'Public Domain'),
    ('Sonata in A major, HWV 361, 1st movement (Andante)', 'George Frideric Handel', "Op. 1 No. 3; Mutopia Project no. 652 (Peters Edition, ed. Hans Sitt), violin and piano; converted to MusicXML by Violin Toolkit; crotchet = 60 (the edition's MIDI)", 'Creative Commons Attribution-ShareAlike 2.5'),
    ('Sonata in A major, HWV 361, 2nd movement (Allegro)', 'George Frideric Handel', "Op. 1 No. 3; Mutopia Project no. 652 (Peters Edition, ed. Hans Sitt), violin and piano; converted to MusicXML by Violin Toolkit; crotchet = 120 (the edition's MIDI)", 'Creative Commons Attribution-ShareAlike 2.5'),
    ('Sonata in A major, HWV 361, 3rd movement (Adagio)', 'George Frideric Handel', "Op. 1 No. 3; Mutopia Project no. 652 (Peters Edition, ed. Hans Sitt), violin and piano; converted to MusicXML by Violin Toolkit; crotchet = 40 (the edition's MIDI)", 'Creative Commons Attribution-ShareAlike 2.5'),
    ('Sonata in A major, HWV 361, 4th movement (Allegro)', 'George Frideric Handel', "Op. 1 No. 3; Mutopia Project no. 652 (Peters Edition, ed. Hans Sitt), violin and piano; converted to MusicXML by Violin Toolkit; crotchet = 110 (the edition's MIDI)", 'Creative Commons Attribution-ShareAlike 2.5'),
    ('Sonata in F major, HWV 370, 1st movement (Adagio)', 'George Frideric Handel', "Op. 1 No. 12; Mutopia Project no. 654 (Peters Edition, ed. Hans Sitt), violin and piano; converted to MusicXML by Violin Toolkit; crotchet = 75 (the edition's MIDI)", 'Creative Commons Attribution-ShareAlike 2.5'),
    ('Sonata in F major, HWV 370, 2nd movement (Allegro)', 'George Frideric Handel', "Op. 1 No. 12; Mutopia Project no. 654 (Peters Edition, ed. Hans Sitt), violin and piano; converted to MusicXML by Violin Toolkit; crotchet = 115 (the edition's MIDI)", 'Creative Commons Attribution-ShareAlike 2.5'),
    ('Sonata in F major, HWV 370, 3rd movement (Largo)', 'George Frideric Handel', "Op. 1 No. 12; Mutopia Project no. 654 (Peters Edition, ed. Hans Sitt), violin and piano; converted to MusicXML by Violin Toolkit; crotchet = 70 (the edition's MIDI)", 'Creative Commons Attribution-ShareAlike 2.5'),
    ('Sonata in F major, HWV 370, 4th movement (Allegro)', 'George Frideric Handel', "Op. 1 No. 12; Mutopia Project no. 654 (Peters Edition, ed. Hans Sitt), violin and piano; converted to MusicXML by Violin Toolkit; crotchet = 115 (the edition's MIDI)", 'Creative Commons Attribution-ShareAlike 2.5'),
    ('Sonata in G minor, 1st movement (Grave)', 'Henry Eccles', "Mutopia Project no. 540 (ed. J. Salmon, 1914), the violin part (the edition has no piano part); converted to MusicXML by Violin Toolkit; quaver = 69 (the edition's MIDI)", 'Public Domain'),
    ('Sonata in G minor, 2nd movement (Courante)', 'Henry Eccles', "Mutopia Project no. 540 (ed. J. Salmon, 1914), the violin part (the edition has no piano part); converted to MusicXML by Violin Toolkit; crotchet = 104 (the edition's MIDI)", 'Public Domain'),
    ('Sonata in G minor, 3rd movement (Adagio)', 'Henry Eccles', "Mutopia Project no. 540 (ed. J. Salmon, 1914), the violin part (the edition has no piano part); converted to MusicXML by Violin Toolkit; minim = 42 (the edition's MIDI)", 'Public Domain'),
    ('Sonata in G minor, 4th movement (Vivace)', 'Henry Eccles', "Mutopia Project no. 540 (ed. J. Salmon, 1914), the violin part (the edition has no piano part); converted to MusicXML by Violin Toolkit; dotted crotchet = 76 (the edition's MIDI)", 'Public Domain'),
    ('Greensleeves', 'Traditional', "Mutopia Project no. 1943 (David Kastrup's voice and guitar arrangement), the melody only (the guitar part is written with a Scheme function and is left out), repeated once rather than for all five verses; converted to MusicXML by Violin Toolkit; piano accompaniment by Violin Toolkit, 2026; dotted minim = 40 (the edition's MIDI)", 'Creative Commons Attribution-ShareAlike 4.0'),
    ("Soldier's Joy", 'Traditional', "Mutopia Project no. 510 (fiddle tune for violin and guitar chords, transcribed by ear), the melody; converted to MusicXML by Violin Toolkit; piano accompaniment by Violin Toolkit, 2026; crotchet = 120 (the edition's MIDI)", 'Public Domain'),
    ('The Holly and the Ivy', 'Traditional', "Mutopia Project no. 644 (carol), the melody; converted to MusicXML by Violin Toolkit; piano accompaniment by Violin Toolkit, 2026; crotchet = 120 (the edition's MIDI)", 'Public Domain'),
    ('Silent Night (Stille Nacht)', 'Franz Xaver Gruber', "Mutopia Project no. 1295 (hymn tune for four voices, typeset by Steve Dunlop), the soprano played by the violin with alto, tenor and bass as accompaniment; converted to MusicXML by Violin Toolkit; dotted crotchet = 52 (set by Violin Toolkit)", 'Public Domain'),
    ('Jingle Bells', 'James Lord Pierpont', 'The melody as commonly sung today (The One Horse Open Sleigh, 1857); engraved by Violin Toolkit, 2026, with our own simple piano accompaniment', 'CC0 1.0'),
    ('Home! Sweet Home!', 'Henry Rowley Bishop', "Mutopia Project no. 435 (song for voice and piano), the voice part played by the violin with the piano as accompaniment; converted to MusicXML by Violin Toolkit; crotchet = 90 (the edition's MIDI)", 'Public Domain'),
    ('Santa Lucia', 'Teodoro Cottrau', "Barcarola napoletana, 1849; from the edition Naples: T. Cottrau, ca. 1872, plate 16182 (IMSLP #318686, scan): the voice part played by the violin, the piano's left hand as accompaniment (its right hand doubles the voice); engraved by Violin Toolkit, 2026, played twice; dotted crotchet = 46 (set by Violin Toolkit)", 'Public Domain (edition); our engraving CC0 1.0'),
    ('Heidenröslein', 'Franz Schubert', 'Op. 3 No. 3, D. 257; OpenScore Lieder (scores/Schubert,_Franz/Op.3/3_Heidenröslein,_D.257/lc30321236.mxl, taken 2026-11-16), the voice part played by the violin, the piano as accompaniment; the voice part written an octave lower (the transcription notates it an octave up under an octave treble clef)', 'MusicXML: OpenScore (CC0 1.0)'),
    ('An die Musik', 'Franz Schubert', 'D. 547, transcribed by Mark Gotham; OpenScore Lieder (scores/Schubert,_Franz/_/An_die_Musik,_D.547/lc6180725.mxl, taken 2026-11-16), the voice part played by the violin, the piano as accompaniment', 'MusicXML: OpenScore (CC0 1.0)'),
    ('Die Forelle (The Trout)', 'Franz Schubert', 'Op. 32, D. 550, transcribed by mooing; OpenScore Lieder (scores/Schubert,_Franz/_/Die_Forelle,_Op.32,_D550d/lc6900961.mxl, taken 2026-11-16), the voice part played by the violin, the piano as accompaniment', 'MusicXML: OpenScore (CC0 1.0)'),
    ('Der Lindenbaum', 'Franz Schubert', 'Winterreise, D. 911 No. 5; OpenScore Lieder (scores/Schubert,_Franz/Winterreise,_D.911/05_Der_Lindenbaum/lc5016466.mxl, taken 2026-11-16), the voice part played by the violin, the piano as accompaniment', 'MusicXML: OpenScore (CC0 1.0)'),
]
import html as _h
def lic_url(t):   # the licence's own text, linked from the Score credits window (Trix, 2026-12-22); public domain: nothing to link
    if 'CC0 1.0' in t: return 'https://creativecommons.org/publicdomain/zero/1.0/'
    m = re.search(r'Attribution(?:[- ]Share ?Alike)? (\d\.\d)', t)
    return m and 'https://creativecommons.org/licenses/%s/%s/' % ('by-sa' if re.search(r'Share ?Alike', t) else 'by', m.group(1))
def _lic_html(t):
    u = lic_url(t)
    return ('<a class="cr-lic" translate="no" href="%s" target="_blank" rel="noopener noreferrer">%s</a>' % (u, _h.escape(t))) if u else '<span class="cr-lic" translate="no">%s</span>' % _h.escape(t)
# CREDITS_HTML is made after MIDI_DEMOS below, in the dropdown's order (Trix)
# the source line in the bottom-left footer of every Fingerings page (Trix): short form of the credits above
SCORE_SOURCE = {
    'twinkle.mxl': 'Engraved by Violin Toolkit, 2026 · CC0 1.0',
    'minuets.mxl': 'Mutopia Project #75 and #76 (typeset by Allen Garvin), MusicXML by Violin Toolkit · Public Domain',
    'minuet116.mxl': 'Mutopia Project #77 (typeset by Allen Garvin), MusicXML by Violin Toolkit · Public Domain',
    'ode.mid': 'Mutopia Project #528 (typeset by Peter Chubb), violin line arr. Violin Toolkit · Public Domain',
    'gavotte.mxl': 'Mutopia Project #1785 (typeset by Fabien Mirloup), MusicXML by Violin Toolkit · CC BY-SA 3.0',
    'air.mxl': 'Mutopia Project #242 (typeset by Jeff Covey), MusicXML by Violin Toolkit · CC BY-SA 3.0',
    'ave_maria.mxl': 'OpenScore Lieder (transcribed by Mark Gotham), voice part as violin · CC0 1.0',
    'gounod_ave_maria.mxl': 'Mutopia Project #2167 (typeset by Yann Leprince), MusicXML by Violin Toolkit · Public Domain',
    'standchen.mxl': 'OpenScore Lieder (transcribed by pental), voice part as violin · CC0 1.0',
    'cygne.mxl': 'Durand 1888 violin transcription (public domain), engraved by Violin Toolkit · CC0 1.0',
    'habanera.mxl': 'Arranged by RSB (2012, IMSLP #259809), engraved by Violin Toolkit · CC BY 3.0',
    'meditation.mxl': 'Arr. Duncan McIntyre (IMSLP #317996), transcribed by Violin Toolkit · CC BY 4.0',
    'massenet_elegie.mxl': 'OpenScore Lieder, the voice part played by the violin · CC0 1.0',
    'humoresque.mxl': 'Soustružník\'s string arrangement (2025, CC0), in G major · CC0 1.0',
    'valse.mxl': 'Seitz violin + piano arrangement (Benjamin, public domain), engraved by Violin Toolkit · CC0 1.0',
    'mountain_king.mid': 'Mutopia Project #1888 (typeset by Coyau), violin line arr. Violin Toolkit · Public Domain',
    'canon.mxl': 'Mutopia Project #2047 (typeset by Michael Fischer v. Mollard), MusicXML and tempo by Violin Toolkit · CC BY 4.0',
    'rv356.mxl': 'Mutopia Project #2048 (typeset by Felix Janda), MusicXML by Violin Toolkit · Public Domain',
    'bach1043.mxl': 'Mutopia Project #3 (Bach-Gesellschaft 1874), MusicXML by Violin Toolkit · Public Domain',
    'bach1041.mxl': 'Mutopia Project #2051 (typeset by Federico Bruni and Javier Ruiz-Alma), MusicXML by Violin Toolkit · CC BY-SA 4.0',
    'bach1042.mxl': 'Mutopia Project #29 (Bach-Gesellschaft 1874, typeset by David Chan), MusicXML by Violin Toolkit · Public Domain',
    'winter_largo.mxl': 'Mutopia Project #351 (typeset by smailliw), MusicXML by Violin Toolkit · CC BY-SA 3.0',
    'romance.mxl': 'Mutopia Project #911 (typeset by Stelios Samelis), MusicXML by Violin Toolkit · Public Domain',
    'romance40.mxl': 'Mutopia Project #944 (typeset by Stelios Samelis), MusicXML by Violin Toolkit · Public Domain',
    'rieding35.mxl': 'Mutopia Project #1781 (Bosworth 1909, typeset by Michael Fischer v. Mollard), MusicXML by Violin Toolkit · CC BY 3.0',
    'mendelssohn.mxl': 'Breitkopf & Härtel 1845 (public domain), engraved by Violin Toolkit · CC0 1.0',
    'tchaikovsky35.mxl': 'Mutopia Project #466, MusicXML by Violin Toolkit · Public Domain',
    'beethoven61.mxl': 'Mutopia Project #990, MusicXML by Violin Toolkit · Public Domain',
    'paganini24.mxl': 'Mutopia Project #2000 (typeset by Samuel Rummel), MusicXML by Violin Toolkit · CC BY-SA 4.0',
    'campanella.mxl': 'Scharwenka edition (Breitkopf & Härtel, ca. 1896, public domain), engraved by Violin Toolkit · CC0 1.0',
    'hungarian5.mxl': 'Arr. Hans Erblich (2012, IMSLP #205345), transcribed by Violin Toolkit · CC BY-SA 3.0',
    'little_swans.mxl': 'Eugene Gajewski\'s engraving of the Op. 20a suite (2024, IMSLP #917974), violin line arr. Violin Toolkit · CC0 1.0',
    'brahms_wiegenlied.mxl': 'OpenScore Lieder (Op. 49 No. 4), the voice part played by the violin · CC0 1.0',
    'faure_reve.mxl': 'OpenScore Lieder (Op. 7 No. 1, transcribed by ashmoggs), the voice part played by the violin · CC0 1.0',
    'haydn_emperor.mxl': 'OpenScore String Quartets (transcribed by mozbadel), the theme of the 2nd movement · CC0 1.0',
    'tchaikovsky_cantabile.mxl': 'OpenScore String Quartets (transcribed by mooing and mozbadel), 2nd movement · CC0 1.0',
    'dvorak_american.mxl': 'OpenScore String Quartets (transcribed by flutemouse), 2nd movement · CC0 1.0',
    'borodin_nocturne.mxl': 'OpenScore String Quartets (transcribed by markpearse), 3rd movement · CC0 1.0',
    'cancan.mxl': 'Bote & Bock vocal score (ca. 1880, IMSLP #26815, public domain), engraved by Violin Toolkit · CC0 1.0',
    'bach1006_gavotte.mxl': 'Mutopia Project no. 1471 (Bach-Gesellschaft 1879), MusicXML by Violin Toolkit · CC BY-SA 3.0',
    'bach1003_andante.mxl': 'Mutopia Project no. 1456 (Bach-Gesellschaft 1879), MusicXML by Violin Toolkit · CC BY-SA 3.0',
    'bach1001_adagio.mxl': 'Mutopia Project no. 1429 (Bach-Gesellschaft 1879), MusicXML by Violin Toolkit · CC BY-SA 3.0',
    'bach1006_preludio.mxl': 'Mutopia Project no. 1469 (Bach-Gesellschaft 1879), MusicXML by Violin Toolkit · CC BY-SA 3.0',
    'csardas.mxl': 'Arr. Tolga Karaca (2011, IMSLP #157169), transcribed by Violin Toolkit · CC BY 3.0',
    'spring.mxl': 'Mutopia Project #301 (typeset by smailliw), MusicXML by Violin Toolkit · CC BY-SA 3.0',
    'autumn.mxl': 'Mutopia Project #350 (typeset by smailliw), MusicXML by Violin Toolkit · CC BY-SA 3.0',
    'winter.mxl': 'Mutopia Project #351 (typeset by smailliw), MusicXML and tempo by Violin Toolkit · CC BY-SA 3.0',
    'summer.mxl': 'Mutopia Project #336 (typeset by smailliw), MusicXML by Violin Toolkit · CC BY-SA 3.0',
    'serenade.mxl': 'Mutopia Project #900, MusicXML by Violin Toolkit · Public Domain',
    'handel361_1.mxl': 'Mutopia Project #652 (Peters, ed. Hans Sitt), MusicXML by Violin Toolkit · CC BY-SA 2.5',
    'handel361_2.mxl': 'Mutopia Project #652 (Peters, ed. Hans Sitt), MusicXML by Violin Toolkit · CC BY-SA 2.5',
    'handel361_3.mxl': 'Mutopia Project #652 (Peters, ed. Hans Sitt), MusicXML by Violin Toolkit · CC BY-SA 2.5',
    'handel361_4.mxl': 'Mutopia Project #652 (Peters, ed. Hans Sitt), MusicXML by Violin Toolkit · CC BY-SA 2.5',
    'handel370_1.mxl': 'Mutopia Project #654 (Peters, ed. Hans Sitt), MusicXML by Violin Toolkit · CC BY-SA 2.5',
    'handel370_2.mxl': 'Mutopia Project #654 (Peters, ed. Hans Sitt), MusicXML by Violin Toolkit · CC BY-SA 2.5',
    'handel370_3.mxl': 'Mutopia Project #654 (Peters, ed. Hans Sitt), MusicXML by Violin Toolkit · CC BY-SA 2.5',
    'handel370_4.mxl': 'Mutopia Project #654 (Peters, ed. Hans Sitt), MusicXML by Violin Toolkit · CC BY-SA 2.5',
    'eccles_1.mxl': 'Mutopia Project #540 (ed. J. Salmon, 1914), MusicXML by Violin Toolkit · Public Domain',
    'eccles_2.mxl': 'Mutopia Project #540 (ed. J. Salmon, 1914), MusicXML by Violin Toolkit · Public Domain',
    'eccles_3.mxl': 'Mutopia Project #540 (ed. J. Salmon, 1914), MusicXML by Violin Toolkit · Public Domain',
    'eccles_4.mxl': 'Mutopia Project #540 (ed. J. Salmon, 1914), MusicXML by Violin Toolkit · Public Domain',
    'greensleeves.mxl': 'Mutopia Project #1943 (David Kastrup), melody, MusicXML and piano by Violin Toolkit · CC BY-SA 4.0',
    'soldiers_joy.mxl': 'Mutopia Project #510, melody, MusicXML and piano by Violin Toolkit · Public Domain',
    'holly_ivy.mxl': 'Mutopia Project #644, melody, MusicXML and piano by Violin Toolkit · Public Domain',
    'silent_night.mxl': 'Mutopia Project #1295 (typeset by Steve Dunlop), MusicXML by Violin Toolkit · Public Domain',
    'jingle_bells.mxl': 'Engraved by Violin Toolkit, 2026, with our piano accompaniment · CC0 1.0',
    'home_sweet_home.mxl': 'Mutopia Project #435, voice part played by the violin, MusicXML by Violin Toolkit · Public Domain',
    'santa_lucia.mxl': 'Cottrau edition ca. 1872 (IMSLP #318686), voice part played by the violin, engraved by Violin Toolkit · Public Domain',
    'schubert_heidenroeslein.mxl': 'OpenScore Lieder (Op. 3 No. 3, D. 257), the voice part played by the violin · CC0 1.0',
    'schubert_an_die_musik.mxl': 'OpenScore Lieder (D. 547, transcribed by Mark Gotham), the voice part played by the violin · CC0 1.0',
    'schubert_forelle.mxl': 'OpenScore Lieder (Op. 32, D. 550, transcribed by mooing), the voice part played by the violin · CC0 1.0',
    'schubert_lindenbaum.mxl': 'OpenScore Lieder (Winterreise, D. 911 No. 5), the voice part played by the violin · CC0 1.0'
}
MIDI_DEMOS = [('twinkle.mxl', 'Twinkle, Twinkle, Little Star', 'Traditional'),
              ('ode.mid', 'Ode to Joy', 'Ludwig van Beethoven'),
              ('greensleeves.mxl', 'Greensleeves', 'Traditional'),
              ('soldiers_joy.mxl', "Soldier's Joy", 'Traditional'),
              ('holly_ivy.mxl', 'The Holly and the Ivy', 'Traditional'),
              ('silent_night.mxl', 'Silent Night (Stille Nacht)', 'Franz Xaver Gruber'),
              ('jingle_bells.mxl', 'Jingle Bells', 'James Lord Pierpont'),
              ('home_sweet_home.mxl', 'Home! Sweet Home!', 'Henry Rowley Bishop'),
              ('santa_lucia.mxl', 'Santa Lucia', 'Teodoro Cottrau'),
              ('minuets.mxl', 'Minuets in G major and G minor, BWV Anh. 114–115', 'Christian Petzold (formerly attributed to J. S. Bach)'),
              ('minuet116.mxl', 'Minuet in G major, BWV Anh. 116', 'Attributed to J. S. Bach'),
              ('gavotte.mxl', 'Gavotte by Martini', 'Giovanni Battista Martini'),
              ('air.mxl', 'Air (BWV 1068)', 'Johann Sebastian Bach'),
              ('ave_maria.mxl', 'Ave Maria (Schubert)', 'Franz Schubert'),
              ('gounod_ave_maria.mxl', 'Ave Maria (Bach–Gounod)', 'Charles Gounod'),
              ('standchen.mxl', 'Ständchen (Serenade)', 'Franz Schubert'),
              ('brahms_wiegenlied.mxl', 'Wiegenlied (Lullaby)', 'Johannes Brahms'),
              ('faure_reve.mxl', 'Après un rêve', 'Gabriel Fauré'),
              ('schubert_heidenroeslein.mxl', 'Heidenröslein', 'Franz Schubert'),
              ('schubert_an_die_musik.mxl', 'An die Musik', 'Franz Schubert'),
              ('schubert_forelle.mxl', 'Die Forelle (The Trout)', 'Franz Schubert'),
              ('schubert_lindenbaum.mxl', 'Der Lindenbaum', 'Franz Schubert'),
              ('cygne.mxl', 'The Swan (Le Cygne)', 'Camille Saint-Saëns'),
              ('meditation.mxl', 'Méditation (Thaïs)', 'Jules Massenet'),
              ('massenet_elegie.mxl', 'Élégie', 'Jules Massenet'),
              ('humoresque.mxl', 'Humoresque No. 7', 'Antonín Dvořák'),
              ('habanera.mxl', 'Habanera (Carmen)', 'Georges Bizet'),
              ('valse.mxl', 'Grande Valse brillante (opening)', 'Frédéric Chopin'),
              ('mountain_king.mid', 'In the Hall of the Mountain King', 'Edvard Grieg'),
              ('little_swans.mxl', 'Swan Lake: Dance of the Little Swans', 'Pyotr Ilyich Tchaikovsky'),
              ('haydn_emperor.mxl', "String Quartet 'Emperor', 2nd movement (theme)", 'Joseph Haydn'),
              ('tchaikovsky_cantabile.mxl', 'String Quartet No. 1, 2nd movement (Andante cantabile)', 'Pyotr Ilyich Tchaikovsky'),
              ('dvorak_american.mxl', "String Quartet No. 12 'American', 2nd movement", 'Antonín Dvořák'),
              ('borodin_nocturne.mxl', 'String Quartet No. 2, 3rd movement (Nocturne)', 'Alexander Borodin'),
              ('canon.mxl', 'Canon in D, P. 37', 'Johann Pachelbel'),
              ('handel361_1.mxl', 'Sonata in A major, HWV 361, 1st movement (Andante)', 'George Frideric Handel'),
              ('handel361_2.mxl', 'Sonata in A major, HWV 361, 2nd movement (Allegro)', 'George Frideric Handel'),
              ('handel361_3.mxl', 'Sonata in A major, HWV 361, 3rd movement (Adagio)', 'George Frideric Handel'),
              ('handel361_4.mxl', 'Sonata in A major, HWV 361, 4th movement (Allegro)', 'George Frideric Handel'),
              ('handel370_1.mxl', 'Sonata in F major, HWV 370, 1st movement (Adagio)', 'George Frideric Handel'),
              ('handel370_2.mxl', 'Sonata in F major, HWV 370, 2nd movement (Allegro)', 'George Frideric Handel'),
              ('handel370_3.mxl', 'Sonata in F major, HWV 370, 3rd movement (Largo)', 'George Frideric Handel'),
              ('handel370_4.mxl', 'Sonata in F major, HWV 370, 4th movement (Allegro)', 'George Frideric Handel'),
              ('eccles_1.mxl', 'Sonata in G minor, 1st movement (Grave)', 'Henry Eccles'),
              ('eccles_2.mxl', 'Sonata in G minor, 2nd movement (Courante)', 'Henry Eccles'),
              ('eccles_3.mxl', 'Sonata in G minor, 3rd movement (Adagio)', 'Henry Eccles'),
              ('eccles_4.mxl', 'Sonata in G minor, 4th movement (Vivace)', 'Henry Eccles'),
              ('rv356.mxl', 'Concerto in A minor (RV 356), 1st movement', 'Antonio Vivaldi'),
              ('bach1043.mxl', 'Concerto for Two Violins, BWV 1043, 1st movement', 'Johann Sebastian Bach'),
              ('bach1041.mxl', 'Violin Concerto in A minor, BWV 1041, 1st movement', 'Johann Sebastian Bach'),
              ('bach1042.mxl', 'Violin Concerto in E major, BWV 1042, 1st movement', 'Johann Sebastian Bach'),
              ('romance.mxl', 'Romance No. 2 in F major, Op. 50', 'Ludwig van Beethoven'),
              ('romance40.mxl', 'Romance No. 1 in G major, Op. 40', 'Ludwig van Beethoven'),
              ('rieding35.mxl', 'Concerto in B minor, Op. 35, 1st movement', 'Oskar Rieding'),
              ('mendelssohn.mxl', 'Violin Concerto in E minor, Op. 64, 1st movement (opening)', 'Felix Mendelssohn'),
              ('tchaikovsky35.mxl', 'Violin Concerto in D major, Op. 35, 1st movement (opening)', 'Pyotr Ilyich Tchaikovsky'),
              ('beethoven61.mxl', 'Violin Concerto in D major, Op. 61, 1st movement (opening)', 'Ludwig van Beethoven'),
              ('paganini24.mxl', 'Caprice No. 24 in A minor, Op. 1', 'Niccolò Paganini'),
              ('campanella.mxl', 'La Campanella (Violin Concerto No. 2, Rondo)', 'Niccolò Paganini'),
              ('hungarian5.mxl', 'Hungarian Dance No. 5', 'Johannes Brahms'),
              ('cancan.mxl', 'Orpheus in the Underworld (Can-Can)', 'Jacques Offenbach'),
              ('csardas.mxl', 'Csárdás', 'Vittorio Monti'),
              ('bach1006_gavotte.mxl', 'Gavotte en Rondeau, BWV 1006', 'Johann Sebastian Bach'),
              ('bach1003_andante.mxl', 'Andante, BWV 1003', 'Johann Sebastian Bach'),
              ('bach1001_adagio.mxl', 'Adagio, BWV 1001', 'Johann Sebastian Bach'),
              ('bach1006_preludio.mxl', 'Preludio, BWV 1006', 'Johann Sebastian Bach'),
              ('spring.mxl', 'Spring (La primavera), 1st movement', 'Antonio Vivaldi'),
              ('autumn.mxl', 'Autumn (L\'autunno), 1st movement', 'Antonio Vivaldi'),
              ('winter.mxl', 'Winter (L\'inverno), 1st movement', 'Antonio Vivaldi'),
              ('winter_largo.mxl', 'Winter (L\'inverno), 2nd movement', 'Antonio Vivaldi'),
              ('summer.mxl', 'Summer (L\'estate), 3rd movement', 'Antonio Vivaldi'),
              ('serenade.mxl', 'Serenade (K525), 1st movement', 'Wolfgang Amadeus Mozart')]
midi_js = open(SP + 'midi.js').read()
# the full version (Trix, 2027-01-03; src/shop.js): the store apps open these ten built-ins free, the rest with one payment.
# The same ten as the VR app's free songs (toolkit_page.py FREE_SONGS). The website and the website's APK have every song.
FREE_SONGS = ['twinkle.mxl', 'ode.mid', 'ave_maria.mxl', 'canon.mxl', 'cancan.mxl', 'jingle_bells.mxl', 'greensleeves.mxl',
              'minuets.mxl', 'mountain_king.mid', 'little_swans.mxl']
assert set(FREE_SONGS) <= {f for f, t, c in MIDI_DEMOS}, 'free songs not built in: ' + str(set(FREE_SONGS) - {f for f, t, c in MIDI_DEMOS})
shop_js = open(SP + 'shop.js').read()
assert shop_js.count('/*FREE*/[]') == 1 and '</script' not in shop_js.lower()
shop_js = shop_js.replace('/*FREE*/[]', json.dumps(FREE_SONGS))
ly_js = open(SP + 'ly.js').read()   # LilyPond import, on the device (2026-12-22): read by midi.js
fall_js = open(SP + 'fall.js').read()   # the waterfall (2026-12-26): drawn for midi.js
assert '</script' not in fall_js.lower()
assert '</script' not in ly_js.lower()
assert midi_js.count('/*DEMOS*/[]') == 1
# each tune: title, file name, a short hash of its bytes, and the bytes last ("b64"), so the Android app's build
# (Android/wrapper/build.sh) can drop the bytes and fetch the tune from the website the first time it is played (Trix)
# Only these two tunes are inside every build (web page, standalone, artifact, phone apps): the first tune works offline
# and in store review (Trix). Every other built-in is downloaded from the website the first time it is chosen
# (src/midi.js fetchDemo, DEMO_URL) and kept on the device. Android/wrapper/build.sh and iOS/prepare_web.sh assert this.
BUNDLED = {'twinkle.mxl', 'ode.mid'}
def _demo(f, t, c):
    raw = open(SP + 'midi/' + f, 'rb').read()
    d = {'title': t, 'c': c, 's': SCORE_SOURCE[f], 'f': f, 'h': hashlib.sha1(raw).hexdigest()[:10]}   # c before f: the phone builds' check expects f, h, b64 in a row
    if f in BUNDLED: d['b64'] = base64.b64encode(raw).decode()
    return d
_demos = [_demo(f, t, c) for f, t, c in MIDI_DEMOS]
assert BUNDLED <= {f for f, t, c in MIDI_DEMOS} and sum('b64' in d for d in _demos) == len(BUNDLED)
_DEMOS_LEAN = json.dumps(_demos)
# the claude.ai artifact may fetch only from its own origin (Hermes F106), so its page keeps every tune's bytes
_DEMOS_FULL = json.dumps([dict(d, b64=d.get('b64') or base64.b64encode(open(SP + 'midi/' + d['f'], 'rb').read()).decode()) for d in _demos])
midi_js = midi_js.replace('/*DEMOS*/[]', _DEMOS_LEAN)
# the player's view's 3D violin (Trix, 2026-12-14): not in the page; the page knows its fingerprint and downloads it
assert midi_js.count("'/*PV3DH*/'") == 1
midi_js = midi_js.replace("'/*PV3DH*/'", "'" + hashlib.sha1(open(SP + 'pv3d/violin.vtv', 'rb').read()).hexdigest()[:10] + "'")
# the website's fingerprints of the built-in tunes (Trix): phone apps check a saved tune against this before playing it,
# and ask for the app update when the website's piece has changed. Committed with the tunes; live once shipped.
# F143 (Hermes): ode and mountain_king are MIDI, named .mid from 1.57; apps up to 1.56 still ask for the old .mxl names
# (the same bytes, kept in src/midi/), so the fingerprints list those names too
LEGACY_NAMES = {'ode.mxl': 'ode.mid', 'mountain_king.mxl': 'mountain_king.mid'}
for _o, _n in LEGACY_NAMES.items():
    assert open(SP + 'midi/' + _o, 'rb').read() == open(SP + 'midi/' + _n, 'rb').read(), _o + ' must stay a copy of ' + _n
_fp = json.dumps(dict({d['f']: d['h'] for d in _demos}, **{o: next(d['h'] for d in _demos if d['f'] == n) for o, n in LEGACY_NAMES.items()}), indent=0, sort_keys=True) + '\n'
if not os.path.exists(SP + 'midi/hashes.json') or open(SP + 'midi/hashes.json').read() != _fp:
    open(SP + 'midi/hashes.json', 'w').write(_fp)
# the Fingerings page's QR (Trix): the app's address, encoded here by src/qr.py (no library), drawn as vector squares
import importlib.util as _ilu
_qs = _ilu.spec_from_file_location('vt_qr', SP + 'qr.py'); _qr = _ilu.module_from_spec(_qs); _qs.loader.exec_module(_qr)
_qn, _qd = _qr.qr_svg_path('https://trix69.github.io/violin-toolkit/', 'Q')
# on a TV a link cannot open (often no browser, and no way to type there): its QR code instead, to open on a phone
# (Trix, 2026-12-15). Keyed by the address without query or hash (Report an issue adds its text in a query)
TV_LINKS = ['https://github.com/trix69/violin-toolkit/issues/new', 'https://github.com/trix69/violin-toolkit',
            'https://buymeacoffee.com/trinks', 'https://trix69.github.io/violin-toolkit/docs/privacy.html', 'https://trix69.github.io/violin-toolkit/docs/terms.html',
            'https://trix69.github.io/violin-toolkit/apk/violin-toolkit-android.apk', 'https://www.meta.com/experiences/app/1634122346447172/',
            'https://vr.meta.me/s/1Y7z7oTvnQ0x2mv']   # the VR link on a TV (the APK's Meta short link)
TV_LINKS += sorted(set(filter(None, (lic_url(r[3]) for r in SCORE_CREDITS))))   # the Score credits' licence links
_tv_qr = {}
for _u in TV_LINKS:
    _n, _d = _qr.qr_svg_path(_u, 'M')
    _tv_qr[_u] = {'n': _n, 'd': _d}   # level Q (25 %): room for the app icon in the middle (Trix)
# each built-in piece's own QR (Trix): its Fingerings page, the piece chosen. The codes are printed on paper, so they never
# change and are never reused for another piece; a new built-in gets a new code. #t=xx keeps the address at 43 + 2
# characters, so the QR stays version 4 (33 modules, as the default one) at level Q
TUNE_CODES = {'twinkle.mxl': 'tw', 'ode.mid': 'od', 'minuets.mxl': 'mn', 'minuet116.mxl': 'm6', 'gavotte.mxl': 'gv', 'air.mxl': 'ai',
              'ave_maria.mxl': 'am', 'gounod_ave_maria.mxl': 'gm', 'standchen.mxl': 'st', 'cygne.mxl': 'sw', 'meditation.mxl': 'me', 'massenet_elegie.mxl': 'el', 'humoresque.mxl': 'hu',
              'habanera.mxl': 'hb', 'valse.mxl': 'va', 'mountain_king.mid': 'mk', 'little_swans.mxl': 'ls', 'brahms_wiegenlied.mxl': 'wg', 'faure_reve.mxl': 'ar', 'haydn_emperor.mxl': 'he', 'tchaikovsky_cantabile.mxl': 'tq', 'dvorak_american.mxl': 'da', 'borodin_nocturne.mxl': 'bn', 'canon.mxl': 'cn',
              'rv356.mxl': 'rv', 'bach1043.mxl': 'b4', 'bach1041.mxl': 'b1', 'bach1042.mxl': 'b2', 'romance.mxl': 'ro', 'romance40.mxl': 'r4', 'rieding35.mxl': 'ri', 'mendelssohn.mxl': 'mc', 'tchaikovsky35.mxl': 'tc', 'beethoven61.mxl': 'bc',
              'hungarian5.mxl': 'hd', 'campanella.mxl': 'lc', 'paganini24.mxl': 'p4', 'handel361_1.mxl': 'h1', 'handel361_2.mxl': 'h2', 'handel361_3.mxl': 'h3', 'handel361_4.mxl': 'h4', 'handel370_1.mxl': 'f1', 'handel370_2.mxl': 'f2', 'handel370_3.mxl': 'f3', 'handel370_4.mxl': 'f4', 'eccles_1.mxl': 'e1', 'eccles_2.mxl': 'e2', 'eccles_3.mxl': 'e3', 'eccles_4.mxl': 'e4', 'greensleeves.mxl': 'gs', 'soldiers_joy.mxl': 'sj', 'holly_ivy.mxl': 'hi', 'silent_night.mxl': 'sn', 'home_sweet_home.mxl': 'hs', 'jingle_bells.mxl': 'jb', 'santa_lucia.mxl': 'sl', 'schubert_heidenroeslein.mxl': 'hr', 'schubert_an_die_musik.mxl': 'dm', 'schubert_forelle.mxl': 'fo', 'schubert_lindenbaum.mxl': 'lb', 'csardas.mxl': 'cs', 'bach1006_gavotte.mxl': 'bg', 'bach1003_andante.mxl': 'ba', 'bach1001_adagio.mxl': 'bd', 'bach1006_preludio.mxl': 'bp', 'cancan.mxl': 'cc', 'spring.mxl': 'sp', 'autumn.mxl': 'au', 'winter.mxl': 'wi',
              'winter_largo.mxl': 'wl', 'summer.mxl': 'su', 'serenade.mxl': 'se'}
# the Score credits window lists the tunes in the same order as the tune dropdown (Trix, 2026-11-17)
_DEMO_ORDER = [t for f, t, c in MIDI_DEMOS]
assert sorted(_DEMO_ORDER) == sorted(r[0] for r in SCORE_CREDITS), 'credits and dropdown differ: ' + str(set(_DEMO_ORDER) ^ set(r[0] for r in SCORE_CREDITS))
SCORE_CREDITS = sorted(SCORE_CREDITS, key=lambda r: _DEMO_ORDER.index(r[0]))
CREDITS_HTML = ''.join('<li><b>%s</b><span translate="no">%s</span><span translate="no">%s</span>' % tuple(_h.escape(x) for x in r[:3]) + _lic_html(r[3]) + '</li>' for r in SCORE_CREDITS)
assert set(TUNE_CODES) == set(f for f, t, c in MIDI_DEMOS), 'every built-in needs its QR code: ' + str(set(f for f, t, c in MIDI_DEMOS) ^ set(TUNE_CODES))
assert len(set(TUNE_CODES.values())) == len(TUNE_CODES)
_tune_qr = {}
for _f, _c in TUNE_CODES.items():
    _u = 'https://trix69.github.io/violin-toolkit/#t=' + _c
    _n, _d = _qr.qr_svg_path(_u, 'Q')
    assert _n == _qn, (_u, _n, _qn)   # the same size as the default code
    _tune_qr[_f] = {'c': _c, 'd': _d}
_icon = open(SP + 'icons/icon.svg').read()
_icon = _icon[_icon.index('>', _icon.index('<svg')) + 1:_icon.rindex('</svg>')].replace('id="ink"', 'id="vtqr-ink"').replace('#ink"', '#vtqr-ink"').replace('#16201B', '#FFFFFF').replace('#E9EFEA', '#777777')   # light: grey ink on white, like the QR (Trix)
assert 'id="ink"' not in _icon and midi_js.count('/*QR*/null') == 1
midi_js = midi_js.replace('/*QR*/null', json.dumps({'n': _qn, 'd': _qd, 'icon': _icon, 'tunes': _tune_qr}))
i18n_js = open(SP + 'i18n.js').read()
# content updates (Trix, 2026-12-12; src/content.js): text replacements (src/content/text.json) and the built-in tune list,
# published as content.json with a number in version.json "content". The number changes by itself when the content does:
# src/content/stamp.json keeps the content's hash and its number (UTC yyyymmddhhmm of the change), committed with it
_ct = json.load(open(SP + 'content/text.json', encoding='utf-8'))
assert re.match(r'^[0-9]+(\.[0-9]+)?$', _ct['app']), 'content app version'
for _l in ('en', 'zh'):
    assert all(isinstance(k, str) and isinstance(v, str) and '<' not in v for k, v in _ct[_l].items()), 'content text: plain strings only'
# wording overrides (Trix, 2026-12-13): src/content/copy-overrides.json -> the pack's "copy" (1.63+ apps, src/content.js);
# only keys copy.json has, plain text, the same {placeholders} as the key's own wording; left out of the pack when empty
_cpk = json.load(open(SP + 'content/copy.json', encoding='utf-8'))
_cov = json.load(open(SP + 'content/copy-overrides.json', encoding='utf-8'))
_cph = lambda x: sorted(re.findall(r'\{([a-z0-9]+)\}', x))
_cbad = []
for _l in ('en', 'zh'):
    for _k, _v in _cov.get(_l, {}).items():
        if _k not in _cpk: _cbad.append('%s %s: no such key in copy.json' % (_l, _k))
        elif not isinstance(_v, str) or not _v.strip() or len(_v) > 2000 or '<' in _v: _cbad.append('%s %s: plain text, 1-2000 characters, no <' % (_l, _k))
        elif _cph(_v) != _cph(_cpk[_k][_l]): _cbad.append('%s %s: placeholders %s, the key has %s' % (_l, _k, _cph(_v), _cph(_cpk[_k][_l])))
if set(_cov) - {'_', 'en', 'zh'}: _cbad.append('only en and zh: ' + ', '.join(sorted(set(_cov) - {'_', 'en', 'zh'})))
if _cbad: sys.exit('copy-overrides.json:\n  ' + '\n  '.join(_cbad))
_ccopy = {_l: dict(sorted(_cov.get(_l, {}).items())) for _l in ('en', 'zh') if _cov.get(_l)}
_cr = {r[0]: list(r) for r in SCORE_CREDITS}
_pack = {'app': _ct['app'], 'text': {'en': _ct['en'], 'zh': _ct['zh']},
         'tunes': [dict({k: d[k] for k in ('title', 'c', 's', 'f', 'h')}, cr=_cr[d['title']], q=_tune_qr[d['f']]) for d in _demos]}
if _ccopy: _pack['copy'] = _ccopy   # no key at all when empty, so the content number stays as it was
# the privacy policy's date (Trix, 2026-12-14): in the pack too, so a policy change goes out with publish_content.py (no app
# release): apps that read it (1.64+) ask again from the launch that brings the new summary (a wording override)
_pack['pp'] = open(SP + 'PP_VERSION').read().strip()
assert re.fullmatch(r'\d{4}-\d{2}-\d{2}', _pack['pp']), 'src/PP_VERSION must be YYYY-MM-DD'
_chash = hashlib.sha1(json.dumps(_pack, sort_keys=True, ensure_ascii=False).encode()).hexdigest()
try: _stamp = json.load(open(SP + 'content/stamp.json'))
except FileNotFoundError: _stamp = {}
if _stamp.get('hash') != _chash:
    import datetime as _dt
    _stamp = {'hash': _chash, 'v': max(int(_dt.datetime.now(_dt.timezone.utc).strftime('%Y%m%d%H%M')), _stamp.get('v', 0) + 1)}
    open(SP + 'content/stamp.json', 'w').write(json.dumps(_stamp) + '\n')
_pack['v'] = _stamp['v']
os.makedirs(SP + '../dist', exist_ok=True)
open(SP + '../dist/content.json', 'w', encoding='utf-8').write(json.dumps(_pack, ensure_ascii=False, separators=(',', ':')))
content_js = open(SP + 'content.js').read()
assert content_js.count("/*CONTENT*/{ v: 0, app: '0', text: { en: {}, zh: {} } }") == 1
content_js = content_js.replace("/*CONTENT*/{ v: 0, app: '0', text: { en: {}, zh: {} } }", json.dumps({'v': _pack['v'], 'app': _pack['app'], 'text': _pack['text'], 'copy': _pack.get('copy', {}), 'qr': sorted(q['c'] + ':' + f for f, q in _tune_qr.items())}, ensure_ascii=False).replace('</', '<\\/'))
# copy keys (Trix, 2026-12-12): UI strings addressed by stable ids, src/content/copy.json holds both languages; the
# markup carries data-vt="key" (text) and data-vt-aria / -title / -ph / -label (attributes). copy_page() below checks
# the page against the file and fills empty keyed text; the table is baked into content.js as COPY
COPY_KEY = re.compile(r'^vt\.(start|tuner|board|metronome|midi|fingering|playalong|symbols|strings|transpose|settings|coach|common)(\.[a-z]+[0-9]*){0,3}\.(text|aria|title|ph|label|hint|error|tip|note)$')
COPY = json.loads(open(SP + 'content/copy.json', encoding='utf-8').read())
_bad = [k for k in COPY if not COPY_KEY.match(k) or len(k) > 64]
if _bad: sys.exit('copy.json: keys break the grammar: ' + ', '.join(_bad))
if list(COPY) != sorted(COPY): sys.exit('copy.json: keys must be sorted (tools/mkkeys.py writes them sorted)')
for _k, _r in COPY.items():
    if not isinstance(_r, dict) or set(_r) != {'en', 'zh'} or not all(isinstance(_r[_l], str) and _r[_l].strip() for _l in ('en', 'zh')):
        sys.exit('copy.json: %s must have both en and zh' % _k)
_dict = i18n_js[i18n_js.index('var DICT = {'):i18n_js.index('\n  };', i18n_js.index('var DICT = {'))]
_jsun = lambda s: re.sub(r'\\(u[0-9a-fA-F]{4}|.)', lambda m: chr(int(m.group(1)[1:], 16)) if m.group(1)[0] == 'u' and len(m.group(1)) == 5 else {'n': '\n', 't': '\t'}.get(m.group(1), m.group(1)), s)
_dict = {_jsun(_m.group(2)): _jsun(_m.group(4)) for _m in re.finditer(r"""(['"])((?:(?!\1)[^\\]|\\.)*)\1\s*:\s*(['"])((?:(?!\3)[^\\]|\\.)*)\3""", _dict)}
_ctxb = i18n_js[i18n_js.index('var CTX = ['):i18n_js.index('\n  ];', i18n_js.index('var CTX = ['))]
_ctx = {(_jsun(_m.group(2)), _jsun(_m.group(4))) for _m in re.finditer(r"""(['"])((?:(?!\1)[^\\]|\\.)*)\1\s*:\s*(['"])((?:(?!\3)[^\\]|\\.)*)\3""", _ctxb)}   # a context's own Chinese (Strings = 琴弦 in the String Tracker)
_clash = ['%s: copy.json %r, i18n.js DICT %r' % (_k, _r['zh'], _dict[_r['en']]) for _k, _r in COPY.items() if _r['en'] in _dict and _dict[_r['en']] != _r['zh'] and (_r['en'], _r['zh']) not in _ctx]
if _clash: sys.exit('copy.json and DICT disagree on the Chinese:\n  ' + '\n  '.join(_clash))
_TAG = re.compile(r'<([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[a-zA-Z_:][-a-zA-Z0-9_:.]*(?:="[^"]*")?)*)\s*(/?)>')
_SLOTATTR = {'aria': 'aria-label', 'title': 'title', 'ph': 'placeholder', 'label': 'data-label'}
_VOID = {'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'}
def _own_text(doc, m):
    """the first piece of the element's own text with words (what i18n.js keys), or None if it has none"""
    if m.group(1).lower() in _VOID or m.group(3): return None
    depth, pos = 0, m.end()
    for t in re.finditer(r'<(/?)([a-zA-Z][a-zA-Z0-9-]*)(?:\s[^<>]*?)?(/?)>', doc[m.end():]):
        if depth == 0:
            piece = doc[pos:m.end() + t.start()]
            if re.search(r'\S', piece): return piece
        name = t.group(2).lower()
        if t.group(1): depth -= 1
        elif not t.group(3) and name not in _VOID: depth += 1
        if depth < 0: return None
        pos = m.end() + t.end()
    return None
def copy_page(doc):
    import html as _h
    errs, out, pos, used = [], [], 0, set()
    for m in _TAG.finditer(doc):
        attrs = m.group(2)
        if 'data-vt' not in attrs: continue
        av = dict(re.findall(r'\s([a-zA-Z_:][-a-zA-Z0-9_:.]*)="([^"]*)"', attrs))
        tag = m.group(0)
        for slot, a in _SLOTATTR.items():
            k = av.get('data-vt-' + slot)
            if not k: continue
            used.add(k)
            if k not in COPY: errs.append('missing key %s (data-vt-%s)' % (k, slot)); continue
            en = COPY[k]['en']
            if a in av:
                if 'data-vt-%s-v' % slot not in av and _h.unescape(av[a]) != en: errs.append('%s: %s="%s" but copy.json en is "%s"' % (k, a, av[a], en))
            else:
                tag = tag[:-1 - len(m.group(3))] + ' %s="%s"' % (a, _h.escape(en)) + tag[len(tag) - 1 - len(m.group(3)):]
        k = av.get('data-vt')
        tail = ''
        if k:
            used.add(k)
            txt = _own_text(doc, m)
            if k not in COPY: errs.append('missing key %s (data-vt)' % k)
            elif txt is None:
                tail = _h.escape(COPY[k]['en'], quote=False) if 'data-vt-v' not in av else ''
            elif 'data-vt-v' not in av and ' '.join(_h.unescape(txt).split()) != COPY[k]['en']:
                errs.append('%s: the markup says "%s" but copy.json en is "%s"' % (k, ' '.join(txt.split()), COPY[k]['en']))
        out.append(doc[pos:m.start()]); out.append(tag); out.append(tail); pos = m.end()
    out.append(doc[pos:]); doc = ''.join(out)
    for k in re.findall(r'(?<![\w.])(vt\.(?:start|tuner|board|metronome|midi|fingering|playalong|symbols|strings|transpose|settings|coach|common)(?:\.[a-z]+[0-9]*)+)(?![\w.])', doc):
        used.add(k)
        if k not in COPY: errs.append('missing key %s (script)' % k)
    orphans = sorted(set(COPY) - used)
    if orphans: errs.append('orphan keys (nothing asks for them): ' + ', '.join(orphans))
    if errs: sys.exit('copy keys:\n  ' + '\n  '.join(sorted(set(errs))))
    blob = json.dumps({_k: [_r['en'], _r['zh']] for _k, _r in COPY.items()}, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')
    assert doc.count('/*COPY*/{}') == 1
    doc = doc.replace('/*COPY*/{}', '/*COPY*/' + blob)
    if os.environ.get('VT_COPYTEST') == '1': doc = doc.replace('/*COPYTEST*/false', '/*COPYTEST*/true')
    return doc
coach_js = open(SP + 'coach.js').read()
coach_css = open(SP + 'coach.css').read()
app_version = open(SP + 'VERSION').read().strip()   # bumped by release.py, once per commit

dsp_start = tuner.index('<script id="dsp">') + len('<script id="dsp">')
dsp = tuner[dsp_start:tuner.index('</script>', dsp_start)]
t_start = tuner.index('<script>') + 8
t_js = tuner[t_start:tuner.index('</script>', t_start)]
t_js = must(t_js, "  var a4 = 442, mode = 'violin';", "  var a4 = APP.a4, mode = 'violin';")
t_js = must(t_js, "    var sa = +localStorage.getItem('vt-a4-v2');\n    if (A4S.indexOf(sa) >= 0) a4 = sa;\n", "")
t_js = must(t_js, """  A4S.forEach(function (v) {
    var o = document.createElement('option');
    o.value = v; o.textContent = v + ' Hz';
    if (v === a4) o.selected = true;
    sel.appendChild(o);
  });""", "  sel.textContent = '= ' + a4 + ' Hz';")
t_js = must(t_js, """  sel.addEventListener('change', function () {
    a4 = +sel.value;
    try { localStorage.setItem('vt-a4-v2', String(a4)); } catch (e) {}
    if (tone) tone.osc.frequency.value = hz(STR[tone.i].midi);
    refreshStrings(); refreshFoot();
    if (last) setFreq(last);
  });""", """  APP.onA4.push(function (v) {
    a4 = v;
    sel.textContent = '= ' + v + ' Hz';
    if (tone) tone.osc.frequency.value = shz(STR[tone.i].midi);
    refreshStrings(); refreshFoot();
    if (last) setFreq(last);
  });
  APP.onTemper.push(function () {
    if (tone) tone.osc.frequency.value = shz(STR[tone.i].midi);
    refreshStrings(); refreshFoot();
    if (last) setFreq(last);
  });""")
# Settings > Intonation: in just or Pythagorean intonation the open strings (shz) are pure fifths from A; Chromatic mode
# has no key, so its notes (hz) stay equal tempered
t_js = must(t_js, "  function hz(m) { return a4 * Math.pow(2, (m - 69) / 12); }",
            "  function hz(m) { return a4 * Math.pow(2, (m - 69) / 12); }\n"
            "  function shz(m) { return hz(m) * Math.pow(2, (APP.temper ? APP.temper.open(m) : 0) / 1200); }")
for a in ('hz(s.midi)', 'hz(best.s.midi)', 'hz(STR[i].midi)', 'hz(STR[tone.i].midi)', 'hz(55)', 'hz(62)', 'hz(69)', 'hz(76)'):
    assert a in t_js, a
    t_js = t_js.replace(a, 's' + a)
t_js = t_js.replace('sshz(', 'shz(')
u0 = t_js.index('  /* ---------- recording upload ---------- */')
u1 = t_js.index("  window.addEventListener('pagehide'")
t_js = t_js[:u0] + t_js[u1:]
t_js = must(t_js, "  fit();\n  startMic(true);\n})();", """  fit();
  /* the phone apps may turn sideways in the tuner too (Trix): the Android app's VTApp, the iPhone app's vt handler */
  function appTurn(on) {
    try { if (window.VTApp && VTApp.rotate) VTApp.rotate(on); } catch (e) {}
    try { if (window.webkit && webkit.messageHandlers && webkit.messageHandlers.vt) webkit.messageHandlers.vt.postMessage({ rotate: on }); } catch (e) {}
  }
  APP.views.tuner = {
    show: function () { appTurn(true); fit(); startMic(true); },
    hide: function () { appTurn(false); stopTone(); if (running) stopMic(); setStatus(''); setIdle(); setMode('violin'); }   /* Chromatic lasts only while the tuner is open (Trix) */
  };
})();""")

app_js = """var APP = window.APP = { views: {}, a4: 442, onA4: [], busy: [] };   /* busy: functions, true while a tool is running (practice time) */
/* a TV or TV box (Trix, 2026-12-15): the Android app says so (VTApp.tv); there the remote's arrow keys move between buttons, so
   the page-wide ← → shortcuts (MIDI player speed, metronome tempo) stay off */
APP.onTV = function () { try { return !!(window.VTApp && VTApp.tv && VTApp.tv()); } catch (e) { return false; } };
if (APP.onTV()) document.documentElement.classList.add('tv');   /* the remote's focus ring (CSS html.tv) */
/* the Android app's Back key (Trix, 2026-12-15; a TV remote's main way out): close what is open (as Escape does), else leave
   full screen, else go to the start screen; on the start screen (first or switching) it is not handled, so the app closes: Back, Back always leaves.
   Returns true when the page took it. Called by Android/wrapper MainActivity */
APP.back = function () {
  function sig() {
    return Array.prototype.map.call(document.querySelectorAll('[role="dialog"], [role="alertdialog"], .sheet, #coach, [id$="Pop"], #launch'), function (e) { return e.hidden ? 0 : 1; }).join('')
      + '|' + location.hash + '|' + document.documentElement.className + '|' + document.body.className
      + '|' + document.querySelectorAll('[aria-expanded="true"]').length;   /* a menu closed (the fingerings-shown menus): Back was taken */
  }
  var st = APP.launchState ? APP.launchState() : '';
  var esc = function (el) { el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true, cancelable: true })); };
  var top = document.querySelector('#tvPick:not([hidden]), #tvQr:not([hidden])');   /* the TV's list and QR windows sit over everything: first */
  if (top) { esc(top.querySelector('.sheet-card') || top); return true; }
  var before = sig(), pops = document.querySelectorAll('[id$="Pop"]:not([hidden])');
  if (st && !pops.length && document.querySelectorAll('.sheet:not([hidden]), #coach:not([hidden])').length === 0) return false;   /* the first screen: leave the app */
  if (pops.length) Array.prototype.forEach.call(pops, esc); else esc(document.activeElement || document.body);
  if (sig() !== before) return true;
  if (APP.midiFullExit && APP.midiFullExit()) return true;
  if (!st && APP.openLaunch) { APP.openLaunch(); return true; }
  return false;
};
/* a TV's list picker (Trix, 2026-12-15, photo on a projector): the system's pop-up list for a <select> showed no
   highlight, only the tick. On a TV, OK on a list opens our own: the options as buttons (the chosen one ticked and
   focused), the remote's focus ring on them; OK picks (input + change, as the real list), Back closes */
(function () {
  var box = null, list = null, ttl = null, cur = null;
  function build() {
    box = document.createElement('div'); box.className = 'sheet'; box.id = 'tvPick'; box.hidden = true;
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'tvPickTitle');
    box.innerHTML = '<div class="sheet-card tvpick-card" tabindex="-1"><h2 id="tvPickTitle"></h2><div class="tvpick-list" role="listbox"></div></div>';
    document.body.appendChild(box); list = box.querySelector('.tvpick-list'); ttl = box.querySelector('h2');
    box.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } });
    box.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('button[data-i]'); if (b) pick(+b.getAttribute('data-i')); else if (e.target === box) close(); });
  }
  function close() { box.hidden = true; var s = cur; cur = null; if (s) try { s.focus({ preventScroll: true }); } catch (x) {} }
  function pick(i) {
    var s = cur; close(); if (!s || s.selectedIndex === i) return;
    s.selectedIndex = i; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function title(s) {
    var l = s.id && document.querySelector('label[for="' + s.id + '"]'), by = s.getAttribute('aria-labelledby');
    if (!l && by) l = document.getElementById(by.split(' ')[0]);
    if (!l) l = s.closest('label');
    if (l && l.contains(s)) { l = l.cloneNode(true); Array.prototype.forEach.call(l.querySelectorAll('select'), function (x) { x.remove(); }); }   /* the list inside its label: the label's own words */
    var t = s.getAttribute('aria-label') || (l ? l.textContent : '');
    return t.replace(/\s+/g, ' ').trim();
  }
  function open(s) {
    if (!box) build();
    cur = s; list.innerHTML = ''; ttl.textContent = title(s); ttl.hidden = !ttl.textContent;
    var on = null;
    Array.prototype.forEach.call(s.options, function (o, i) {
      if (o.hidden || o.disabled) return;
      var b = document.createElement('button'); b.type = 'button'; b.className = 'tvpick-opt'; b.setAttribute('data-i', i); b.setAttribute('role', 'option');
      b.setAttribute('aria-selected', i === s.selectedIndex ? 'true' : 'false');
      var t = document.createElement('span'); t.textContent = o.textContent; b.appendChild(t);
      if (i === s.selectedIndex) { var k = document.createElement('i'); k.setAttribute('aria-hidden', 'true'); k.textContent = '✓'; b.appendChild(k); on = b; }
      list.appendChild(b);
    });
    box.hidden = false;
    var f = on || list.firstChild; if (f) { f.focus({ preventScroll: true }); f.scrollIntoView({ block: 'center' }); }
  }
  document.addEventListener('keydown', function (e) {
    var s = e.target;
    if (!s || s.tagName !== 'SELECT' || s.disabled || (e.key !== 'Enter' && e.key !== ' ') || !APP.onTV()) return;
    e.preventDefault(); e.stopPropagation(); open(s);
  }, true);
  ['mousedown', 'click'].forEach(function (t) {   /* the remote's OK can come as a click: never the system list on a TV */
    document.addEventListener(t, function (e) {
      var s = e.target && e.target.closest && e.target.closest('select');
      if (!s || s.disabled || !APP.onTV()) return;
      e.preventDefault(); e.stopPropagation(); if (t === 'click' && box && !box.hidden) return; if (t === 'click') open(s);
    }, true);
  });
})();
/* a TV remote's arrows (Trix, 2026-12-15): the TV's own spatial navigation only moves among controls already on screen, so
   long pages (Symbols, Strings, Settings) could not be gone down. On a TV the page moves focus itself: to the nearest
   control that way, on screen or not (scrolled into view), inside the dialog or popup that is open; nothing that way:
   the page scrolls instead (the Fingerings pages are pictures). Left alone: keys a control already used (preventDefault:
   radio groups, the dial, the tour), a slider along its own axis, a text field's caret moving inside the text */
var TV_SCOPE = '[role="dialog"]:not([hidden]), [role="alertdialog"]:not([hidden]), .sheet:not([hidden]), #launch:not([hidden]), #coach:not([hidden]), [id$="Pop"]:not([hidden])';
function tvControls(scope) {
  return Array.prototype.filter.call(scope.querySelectorAll('button, select, input, textarea, a[href], [tabindex]'), function (el) {
    if (el.disabled || el.tabIndex < 0 || el.closest('[inert], [hidden]')) return false;
    if (scope === document && el.closest(TV_SCOPE)) return false;   /* an overlay's controls belong to the overlay */
    var cs = getComputedStyle(el); if (cs.visibility !== 'visible' || cs.display === 'none') return false;
    var q = el.getBoundingClientRect(); return q.width > 1 && q.height > 1;
  });
}
function tvScroller(el) {
  for (var p = el && el.parentElement; p && p !== document.body; p = p.parentElement) {
    var cs = getComputedStyle(p); if (/(auto|scroll)/.test(cs.overflowY) && p.scrollHeight > p.clientHeight + 2) return p;
  }
  return document.scrollingElement || document.documentElement;
}
/* a text field reached by the arrows is only highlighted: the TV's keyboard opens on OK (it would take over the remote at
   once), and Back closes it again */
function tvFocus(el) {
  if (el.tagName === 'INPUT' && /^(text|search|email|number|url|tel|password|)$/.test(el.type) && !el.readOnly) {
    el.readOnly = true;
    var undo = function () { el.readOnly = false; el.removeEventListener('blur', undo); el.removeEventListener('keydown', ok); };
    var ok = function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); undo(); el.blur(); el.focus(); } };
    el.addEventListener('blur', undo); el.addEventListener('keydown', ok);
  }
  el.focus({ preventScroll: true });
}
window.addEventListener('keydown', function (e) {
  var t = e.target, k = e.key;
  if (!/^Arrow(Up|Down|Left|Right)$/.test(k) || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !APP.onTV()) return;
  if (!t || t === document.body || t === document.documentElement) return;
  var dx = k === 'ArrowRight' ? 1 : k === 'ArrowLeft' ? -1 : 0, dy = k === 'ArrowDown' ? 1 : k === 'ArrowUp' ? -1 : 0;
  var r = t.getBoundingClientRect();
  if (t.type === 'range' && (r.height > r.width) === !!dy) return;   /* along the slider: its value */
  if ((t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && /^(text|search|email|number|url|tel|password|)$/.test(t.type))) && dx) {
    try { if (dx < 0 ? t.selectionStart > 0 : t.selectionEnd < t.value.length) return; } catch (err) { return; }   /* the caret moves in the text */
  }
  var scope = t.closest(TV_SCOPE) || document;
  if (t.classList.contains('sheet-card')) {   /* a window just opened (focus on itself): the first arrow goes to what is chosen in it */
    var ch = Array.prototype.filter.call(t.querySelectorAll('[aria-checked="true"], [aria-selected="true"], [aria-pressed="true"]'), function (el) { return tvControls(scope).indexOf(el) >= 0; })[0];
    if (ch) { e.preventDefault(); tvFocus(ch); ch.scrollIntoView({ block: 'nearest' }); return; }
  }
  var cx = r.left + r.width / 2, cy = r.top + r.height / 2, o = [];
  tvControls(scope).forEach(function (el) {
    if (el === t || el.contains(t)) return;
    var q = el.getBoundingClientRect(), ex = q.left + q.width / 2, ey = q.top + q.height / 2;
    var along = dx ? (ex - cx) * dx : (ey - cy) * dy, side = dx ? Math.abs(ey - cy) : Math.abs(ex - cx);
    /* overlapping across the move counts as in line (a row of buttons, a column of notes) */
    var over = dx ? Math.min(q.bottom, r.bottom) - Math.max(q.top, r.top) : Math.min(q.right, r.right) - Math.max(q.left, r.left);
    /* a sticky button (a sheet's Done) sits over the list: last, after everything that way, or the list could not be gone down */
    if (along > 1) o.push([along + (over > 0 ? 0 : 2 * side) + (getComputedStyle(el).position === 'sticky' ? 1e6 : 0), el]);
  });
  e.preventDefault();
  o.sort(function (a, b) { return a[0] - b[0]; });
  for (var i = 0; i < o.length && document.activeElement === t; i++) {
    tvFocus(o[i][1]);
    if (document.activeElement === o[i][1]) o[i][1].scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  if (document.activeElement === t && dy) { var sc = tvScroller(t); sc.scrollBy(0, dy * sc.clientHeight * 0.6); }   /* nothing that way: read on */
});
/* Music signs drawn as shapes, so they sit exactly on the staff in any font (Trix: as printed key and time
   signatures). APP.accSvg(kind, x, y, sp): a sharp ('#'), flat ('b') or natural ('n') centred on the line or
   space at y, for a staff with spaces sp apart: a sharp about 2.8 spaces tall with thick rising bars, a flat's
   stem 2 spaces above its bowl. APP.digitRatio(font): how tall the digits' ink is per font-size unit, measured
   once, so a time-signature number can be sized to fill exactly two spaces with whatever serif the device has. */
APP.accSvg = function (kind, x, y, sp) {
  function P(pts) { return pts.map(function (q, i) { return (i ? 'L' : 'M') + (x + q[0] * sp).toFixed(2) + ' ' + (y + q[1] * sp).toFixed(2); }).join('') + 'Z'; }
  function bar(yc, x0, x1, rise, t) { return P([[x0, yc + rise - t], [x1, yc - rise - t], [x1, yc - rise + t], [x0, yc + rise + t]]); }
  var d = '';
  if (kind === '#') {
    d = P([[-0.29, -1.2], [-0.17, -1.24], [-0.17, 1.5], [-0.29, 1.54]]) + P([[0.17, -1.54], [0.29, -1.5], [0.29, 1.24], [0.17, 1.2]]) +
        bar(-0.42, -0.55, 0.55, 0.14, 0.2) + bar(0.58, -0.55, 0.55, 0.14, 0.2);
  } else if (kind === 'b') {
    var X = function (v) { return (x + v * sp).toFixed(2); }, Y = function (v) { return (y + v * sp).toFixed(2); };
    d = P([[-0.42, -2.05], [-0.3, -2.05], [-0.3, 0.5], [-0.42, 0.5]]) +
        'M' + X(-0.3) + ' ' + Y(0.5) + 'C' + X(0.25) + ' ' + Y(0.2) + ' ' + X(0.62) + ' ' + Y(-0.12) + ' ' + X(0.55) + ' ' + Y(-0.4) +
        'C' + X(0.48) + ' ' + Y(-0.68) + ' ' + X(0.05) + ' ' + Y(-0.62) + ' ' + X(-0.3) + ' ' + Y(-0.22) +
        'L' + X(-0.3) + ' ' + Y(-0.02) + 'C' + X(-0.05) + ' ' + Y(-0.32) + ' ' + X(0.26) + ' ' + Y(-0.42) + ' ' + X(0.3) + ' ' + Y(-0.24) +
        'C' + X(0.34) + ' ' + Y(-0.05) + ' ' + X(0.05) + ' ' + Y(0.2) + ' ' + X(-0.3) + ' ' + Y(0.38) + 'Z';
  } else if (kind === 'n') {
    d = P([[-0.36, -1.45], [-0.24, -1.45], [-0.24, 0.62], [-0.36, 0.66]]) + P([[0.24, -0.66], [0.36, -0.62], [0.36, 1.45], [0.24, 1.45]]) +
        bar(-0.42, -0.36, 0.36, 0.1, 0.17) + bar(0.42, -0.36, 0.36, 0.1, 0.17);
  }
  return '<path class="accp" fill="currentColor" stroke="none" fill-rule="nonzero" d="' + d + '"/>';
};
APP.digitRatio = function (font) {
  APP.digitRatio.c = APP.digitRatio.c || {};
  if (APP.digitRatio.c[font]) return APP.digitRatio.c[font];
  var r = 0.66;
  try {
    var cx = document.createElement('canvas').getContext('2d'); cx.font = '900 100px ' + font;
    var m = cx.measureText('0123456789');
    if (m.actualBoundingBoxAscent > 0) r = (m.actualBoundingBoxAscent + Math.max(0, m.actualBoundingBoxDescent)) / 100;
  } catch (e) {}
  if (!(r > 0.4 && r < 1)) r = 0.66;
  return (APP.digitRatio.c[font] = r);
};
APP.TS_FONT = "'Times New Roman', 'Noto Serif', 'DejaVu Serif', Georgia, serif";
try { APP.flash = localStorage.getItem('violin-flash') !== 'off'; } catch (e) { APP.flash = true; }
try { APP.dialClick = localStorage.getItem('violin-dialclick') !== 'off'; } catch (e) { APP.dialClick = true; }   /* iPad: a faint click per BPM step on the metronome dial (no haptics), on unless turned off */   /* beat flash is on unless turned off */
APP.keysAll = false;   /* the key list is always folded: one button opens the 24 keys (Trix: no longer a setting) */
try { APP.autoUpd = localStorage.getItem('violin-autoupdate') !== 'off'; } catch (e) { APP.autoUpd = true; }   /* look for a new version on opening unless turned off */   /* fingerboard keys folded into one button unless set to All */
/* iPhones and iPads on silent (the ring/silent switch) mute a page's sound. iOS 16.4+ lets it play like a
   music app instead (Audio Session API). Asked for just before the first sound, not at load, so opening the
   page doesn't stop other music; while a microphone is on it is play-and-record (also not muted), even before
   any sound, and back to auto if nothing has played yet. */
APP.sound = false; APP.mics = {};
APP.session = function () {
  try {
    var s = navigator.audioSession, mic = false, k;
    if (!s) return;
    for (k in APP.mics) if (APP.mics[k]) mic = true;
    var t = mic ? 'play-and-record' : APP.sound ? 'playback' : 'auto';
    if (s.type !== t) s.type = t;
  } catch (e) {}
};
APP.playThroughSilent = function () { APP.sound = true; APP.session(); };
APP.mic = function (who, on) { APP.mics[who] = !!on; APP.session(); };
/* Leaving the app (another app, the home screen, a locked phone): iOS interrupts the page's audio, and a
   context resumed afterwards can stay silent until the app is force-quit. So while hidden the audio session
   is let go, and each tool starts a fresh AudioContext for its first sound afterwards: APP.made() stamps a
   new context, APP.renew() closes one from before the page was last hidden and says to make another. */
APP.audioGen = 0;
APP.made = function (ctx) { if (ctx) ctx.vtGen = APP.audioGen; return ctx; };
APP.renew = function (ctx) {
  if (!ctx) return true;
  if (ctx.state !== 'closed' && ctx.vtGen === APP.audioGen) return false;
  try { var p = ctx.close(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
  return true;
};
(function () {
  function away() { APP.audioGen++; APP.sound = false; APP.session(); }
  document.addEventListener('visibilitychange', function () { if (document.hidden) away(); });
  window.addEventListener('pagehide', away);
})();
try {
  var savedA4 = +localStorage.getItem('violin-a4');
  if (savedA4 >= 380 && savedA4 <= 470 && savedA4 === Math.round(savedA4)) APP.a4 = savedA4;   /* any whole Hz in range: presets and custom values (Trix) */
} catch (e) {}
APP.setA4 = function (v) {
  APP.a4 = v;
  try { localStorage.setItem('violin-a4', String(v)); } catch (e) {}
  APP.onA4.forEach(function (fn) { fn(v); });
};
/* Settings > Intonation: equal temperament (APP.temper null), just intonation or Pythagorean. APP.temper
   gives each note's offset in cents from equal temperament.
   - Just: each stopped note is a pure (5-limit) interval above the key's tonic, measured from where equal
     temperament puts the tonic.
   - Pythagorean: every note is a chain of pure fifths from A, the tonic placed by its spelling (E♭ is six
     fifths below A, D♯ six above), so the scale's whole tones are 9/8, its thirds wide and its leading
     tones high, and the open strings fall on the scale exactly.
   In both, the open strings (and their octave harmonics) are pure fifths from A, so an open-string tonic
   (G, D, A, E) sounds up to 3.9 cents from equal. */
(function () {
  var R = [1, 16/15, 9/8, 6/5, 5/4, 4/3, 45/32, 3/2, 8/5, 5/3, 9/5, 15/8];
  var JI = R.map(function (r, d) { return 1200 * Math.log(r) / Math.LN2 - 100 * d; });
  var FIFTH = 1200 * Math.log(3 / 2) / Math.LN2 - 700;   /* 1.955 cents wider than equal */
  var PY = [0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5];        /* fifths from the tonic to each semitone above it */
  var LETTER = [-3, -1, 1, -4, -2, 0, 2], NAT = [0, 2, 4, 5, 7, 9, 11];   /* C D E F G A B: fifths from A */
  var OPEN = { 55: 4/9, 62: 2/3, 69: 1, 76: 3/2 };   /* G3 D4 A4 E5 against A4 */
  function open(midi) { return OPEN[midi] ? 1200 * Math.log(OPEN[midi]) / Math.LN2 - 100 * (midi - 69) : 0; }
  function d(midi, root) { return ((midi - root) % 12 + 12) % 12; }
  var T = {
    just: { id: 'just', open: open, cents: function (midi, key) { return JI[d(midi, key.root)]; } },
    pyth: { id: 'pyth', open: open, cents: function (midi, key) {
      var alt = ((key.root - NAT[key.letter]) % 12 + 18) % 12 - 6;   /* the tonic's ♯ (+1) or ♭ (-1) */
      return (LETTER[key.letter] + 7 * alt + PY[d(midi, key.root)]) * FIFTH;
    },
      /* a note by its name: letter 0-6 (C-B) and accidentals (+1 per ♯, -1 per ♭) */
      chain: function (letter, acc) { return (LETTER[letter] + 7 * acc) * FIFTH; } }
  };
  APP.temper = null; APP.onTemper = [];
  try { APP.temper = T[localStorage.getItem('violin-temper')] || null; } catch (e) {}
  APP.setTemper = function (t) {
    APP.temper = T[t] || null;
    try { localStorage.setItem('violin-temper', t); } catch (e) {}
    APP.onTemper.forEach(function (fn) { fn(); });
  };
})();
"""

nav_js = """(function () {
  /* Each tool registers APP.views[name] = { show, hide } and has a #view-name section,
     a #ttl-name heading block and a .tab button with data-view="name". */
  var names = ['tuner', 'board', 'metronome', 'symbols', 'midi', 'fingering', 'playalong', 'strings', 'transpose'];
  var shell = document.getElementById('shell');
  var tabs = Array.prototype.slice.call(document.querySelectorAll('.tab[data-view]'));
  var cur = null;

  function show(name) {
    if (name === cur || !APP.views[name]) return;
    if (APP.coach) APP.coach.interrupt();   /* a tour for the old tool stops (not marked seen); the new tool's may start below */
    APP.nextView = name;   /* the MIDI player keeps playing into Fingerings (Trix) */
    if (cur && APP.views[cur]) APP.views[cur].hide();
    cur = name;
    /* the metronome keeps going only into the fingerboard (Trix, 2026-12-05); any other tool stops it */
    if (name !== 'board' && name !== 'metronome' && APP.views.metronome && APP.views.metronome.stop) APP.views.metronome.stop();
    names.forEach(function (n) {
      var v = document.getElementById('view-' + n), t = document.getElementById('ttl-' + n);
      if (v) v.hidden = n !== name && !(name === 'midi' && n === 'board') && !(name === 'playalong' && APP.paShows && APP.paShows(n));   /* the MIDI player shows the fingerboard below its own part; Play-along the pages, or the player and the board */
      if (t) t.hidden = n !== name;
    });
    tabs.forEach(function (b) {
      if (b.dataset.view === name) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
    shell.setAttribute('data-view', name);
    document.body.setAttribute('data-view', name);
    APP.views[name].show();
    if (APP.coach) APP.coach.maybe(name);
  }

  tabs.forEach(function (b) {
    b.addEventListener('click', function () { show(b.dataset.view); });
  });
  APP.show = show;
  /* the metronome's Symbols button opens the Symbols page (Trix: keep the button, no window) */
  var mSym = document.getElementById('mSym');
  if (mSym) mSym.addEventListener('click', function () { show('symbols'); window.scrollTo(0, 0); });

  /* settings sheet */
  var sheet = document.getElementById('sheet'), sheetCard = document.getElementById('sheetCard');
  var segLang = document.getElementById('segLang');
  var segNames = document.getElementById('segNames');
  var segA4 = document.getElementById('segA4'), segTemper = document.getElementById('segTemper');
  var segApp = document.getElementById('segApp'), swatches = document.getElementById('swatches');
  var segFlash = document.getElementById('segFlash');
  var segDial = document.getElementById('segDial');
  if (/iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) { segDial.hidden = false; document.getElementById('lblDial').hidden = false; }   /* iPad only: iPhones and Android phones feel the dial */
  var segUpd = document.getElementById('segUpd');
  var openBtn = document.getElementById('openSettings');
  function syncSheet() {
    Array.prototype.forEach.call(segNames.children, function (b) { b.setAttribute('aria-checked', b.dataset.names === I18N.names ? 'true' : 'false'); });
    Array.prototype.forEach.call(segLang.children, function (b) { b.setAttribute('aria-checked', b.dataset.lang === I18N.lang ? 'true' : 'false'); });
    Array.prototype.forEach.call(segA4.children, function (b) { if (b.dataset.a4) b.setAttribute('aria-checked', +b.dataset.a4 === APP.a4 ? 'true' : 'false'); });
    APP.a4Ui();
    Array.prototype.forEach.call(document.getElementById('segFgSz').children, function (b) { b.setAttribute('aria-checked', b.dataset.sz === (APP.fgSize ? APP.fgSize() : 'medium') ? 'true' : 'false'); });
    if (APP.fgLvSetUi) APP.fgLvSetUi();
    Array.prototype.forEach.call(segTemper.children, function (b) { b.setAttribute('aria-checked', b.dataset.temper === (APP.temper ? APP.temper.id : 'equal') ? 'true' : 'false'); });
    Array.prototype.forEach.call(segApp.children, function (b) { b.setAttribute('aria-checked', b.dataset.mode === THEME.mode ? 'true' : 'false'); });
    Array.prototype.forEach.call(swatches.children, function (b) { b.setAttribute('aria-checked', b.dataset.accent === THEME.accent ? 'true' : 'false'); });
    Array.prototype.forEach.call(segFlash.children, function (b) { b.setAttribute('aria-checked', (b.dataset.flash === 'on') === APP.flash ? 'true' : 'false'); });
    Array.prototype.forEach.call(segDial.children, function (b) { b.setAttribute('aria-checked', (b.dataset.dial === 'on') === APP.dialClick ? 'true' : 'false'); });
    Array.prototype.forEach.call(segUpd.children, function (b) { b.setAttribute('aria-checked', (b.dataset.upd === 'on') === APP.autoUpd ? 'true' : 'false'); });
  }
  var opener = openBtn;   /* the gear in the app bar, or the one on the start overlay */
  /* Practice time, per local day: in each visit, the time from the first tap or key press to the
     last one, where a running metronome, listening tuner or Pitch Check counts as a press every 5 s
     (APP.busy). A visit ends when the page is hidden or closed, so time away is never counted.
     Kept on this device only (violin-usage: { "YYYY-MM-DD": seconds }, every day kept, ~20 bytes
     each, so "Practised on N days" counts them all; a day needs a minute). Pending seconds are added
     to what is stored at save time, so two open tabs don't overwrite each other. */
  /* true while the metronome plays or the tuner / Pitch Check listens (each pushes a check to APP.busy) */
  function anyBusy() { return APP.busy.some(function (f) { try { return f(); } catch (e) { return false; } }); }

  /* Keep the screen on while a tool is running, so the phone doesn't go dark mid-practice (Screen Wake
     Lock: Safari 16.4+, Home Screen apps from iOS 18.4, Chrome 84+; elsewhere nothing happens). The
     system drops the lock whenever the page is hidden, so it is asked for again on return. */
  (function () {
    if (!('wakeLock' in navigator)) return;
    var lock = null, asking = false, failed = 0;
    function sync() {
      var want = !document.hidden && anyBusy();
      if (want && !lock && !asking && Date.now() - failed > 10000) {
        asking = true;
        navigator.wakeLock.request('screen').then(function (l) {
          asking = false; lock = l;
          l.addEventListener('release', function () { if (lock === l) lock = null; });
          if (document.hidden || !anyBusy()) sync();
        }, function () { asking = false; failed = Date.now(); });
      } else if (!want && lock) {
        var l = lock; lock = null; l.release().catch(function () {});
      }
    }
    setInterval(sync, 1000);
    document.addEventListener('visibilitychange', sync);
    document.addEventListener('click', function () { setTimeout(sync, 50); }, true);   /* Start / Stop take effect at once */
    APP.wake = function () { return !!lock; };
  })();

  var USAGE = (function () {
    var KEY = 'violin-usage', pend = {}, last = 0;
    function day(t) { var d = new Date(t); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
    function load() {
      var o = null;
      try { o = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
      return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
    }
    function add(a, b) {   /* a..b in ms, split at local midnight */
      while (a < b) {
        var d = new Date(a), e = Math.min(b, new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime()), k = day(a);
        pend[k] = (pend[k] || 0) + (e - a) / 1000; a = e;
      }
    }
    function save() {
      var ks = Object.keys(pend); if (!ks.length) return;
      var o = load();
      ks.forEach(function (k) { o[k] = Math.round(((+o[k] || 0) + pend[k]) * 10) / 10; });
      try { localStorage.setItem(KEY, JSON.stringify(o)); pend = {}; } catch (e) {}
    }
    /* practice time is time with a tool running (Trix, 2026-11-06, Hermes F20): the metronome playing, the
       tuner or Pitch Check listening, the MIDI player playing, a fingerboard note held. Taps and browsing
       add nothing, so opening the app does not make a practice day. Counted in 1/4 s steps while visible. */
    function tick() { var now = Date.now(); if (!document.hidden && last && now > last && anyBusy()) add(last, now); last = document.hidden ? 0 : now; }   /* each busy sample credits the time since the one before, so short notes count at their real length (Hermes F23) */
    function end() { last = 0; save(); }
    document.addEventListener('visibilitychange', function () { if (document.hidden) end(); });
    window.addEventListener('pagehide', end);
    setInterval(function () { save(); if (APP.syncDays) APP.syncDays(true); }, 15000);   /* text only: the pill appearing under an open start screen would move the tiles (Hermes F15); the day count follows along as today is practised (Trix) */
    setInterval(tick, 250);
    function series(n) {   /* [{ d: Date, s: seconds }] for the n days up to today, oldest first */
      save();
      var o = load(), d = new Date(), out = [];
      for (var i = n - 1; i >= 0; i--) { var t = new Date(d.getFullYear(), d.getMonth(), d.getDate() - i); out.push({ d: t, s: +o[day(t.getTime())] || 0 }); }
      return out;
    }
    function fmt(s) { var m = Math.floor(s / 60), r = m % 60; return s > 0 && m < 1 ? '<1 min' : m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (r ? ' ' + r + ' min' : ''); }   /* <1 min (Hermes F19); 1 h, not 1 h 0 min (F21) */   /* some practice under a minute: <1 min, not 0 (Hermes F19) */
    function days() { save(); var o = load(); return Object.keys(o).filter(function (k) { return +o[k] > 0; }).length; }   /* any practice counts as a day (Trix, 2026-11-06; was a minute) */
    function total() { save(); var o = load(), t = 0; Object.keys(o).forEach(function (k) { t += +o[k] || 0; }); return t; }   /* seconds, every day kept */
    /* Settings > Practice time > Clear (Trix): every stored day and anything not yet saved; a tool still running counts on from now */
    function clear() { pend = {}; if (last) last = Date.now(); try { localStorage.removeItem(KEY); } catch (e) {} }
    return { series: series, fmt: fmt, days: days, total: total, clear: clear };
  })();
  APP.usage = USAGE;
  /* App Store rating (Trix 1.57; 1.70: earlier, to climb the "violin" search; 1.70: the Google Play app too, with Play's In-App Review card), iPhone/iPad app: after 3 days of use, then at 10, 30 and 90 in all, the app asks
     iOS for Apple's own rating prompt (App Review 5.6.1 allows no home-made one). iOS decides whether it shows: it never
     shows to someone who has rated, and at most three times a year; Not Now is iOS's. Days of use = days the app was
     opened, not calendar days. Asked at a quiet moment: nothing playing or listening, a few seconds after opening. */
  (function () {
    var PLAYR = !window.VTiOSApp && !!window.VTPlay && !!(window.VTApp && VTApp.review);   /* the Google Play app (1.70): Google's own rating card (In-App Review), same days; Play decides whether it shows */
    if (!window.VTiOSApp && !PLAYR) return;
    var KEY = 'violin-rate', GAPS = [3, 7, 20, 60], st;   /* days of use since the last ask: 3, 10, 30, 90 in all */
    try { st = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
    if (!st || typeof st.d !== 'number') { var d0 = 0; try { d0 = APP.usage.days(); } catch (e) {} st = { d: d0, last: '', i: 0, from: 0 }; }   /* first run of 1.57: the days already practised count */   /* d: days used; i: which ask is next; from: d at the last ask */
    function today() { var t = new Date(); return t.getFullYear() + '-' + (t.getMonth() + 1) + '-' + t.getDate(); }
    function put() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} }
    function count() { var t = today(); if (st.last !== t) { st.last = t; st.d++; put(); } }
    var timer = 0;
    function due() { return st.i < GAPS.length && st.d - st.from >= GAPS[st.i]; }
    function quiet() { return !document.hidden && !APP.busy.some(function (f) { try { return f(); } catch (e) { return false; } }) && !Array.prototype.some.call(document.querySelectorAll('.sheet:not([hidden]), [role="dialog"]:not([hidden]):not(#launch), [role="alertdialog"]:not([hidden])'), function (e) { return e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden' && +getComputedStyle(e).opacity > 0; }); }   /* no window open on screen (the start screen is not one) */
    function tryAsk() {
      clearTimeout(timer);
      if (!due()) return;
      timer = setTimeout(function () {
        if (!due()) return;
        if (!quiet()) { timer = setTimeout(tryAsk, 60000); return; }   /* busy: look again in a minute */
        st.i++; st.from = st.d; put();
        try { if (PLAYR) VTApp.review(); else window.webkit.messageHandlers.vt.postMessage({ review: true }); } catch (e) {}
      }, 5000);
    }
    count(); tryAsk();
    document.addEventListener('visibilitychange', function () { if (!document.hidden) { count(); tryAsk(); } else clearTimeout(timer); });
    APP.rateState = function () { return JSON.parse(JSON.stringify(st)); };   /* tests */
    APP.rateMoment = function () { count(); tryAsk(); };   /* a good moment (a play-along take that went well): ask then, if one is due */
  })();
  function syncDays(textOnly) {
    var n = USAGE.days();
    Array.prototype.forEach.call(document.querySelectorAll('.use-days'), function (e) { e.textContent = 'Practised on ' + n + (n === 1 ? ' day' : ' days'); });
    if (!textOnly) document.getElementById('launchDays').hidden = !n;   /* shown or hidden only as the start screen opens */
  }
  APP.syncDays = syncDays;
  /* the overlay: built in the current language when it opens (translate="no" on the bars) */
  var usage = document.getElementById('usage'), usageOpener = null;
  function openUsage() {
    usageOpener = this;
    fillUsage();
    usage.hidden = false;
    window.addEventListener('keydown', onUsageKey, true);
    document.getElementById('usageCard').focus();
  }
  function fillUsage() {
    var zh = window.I18N && I18N.lang === 'zh', ser = USAGE.series(7), max = 0, tot = 0, html = '';
    var WD = zh ? ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    ser.forEach(function (x) { if (x.s > max) max = x.s; tot += x.s; });
    ser.forEach(function (x, i) {
      var m = Math.floor(x.s / 60), last = i === ser.length - 1;
      var day = last ? (zh ? '今天' : 'Today') : WD[x.d.getDay()], hrs = m >= 60, num = x.s > 0 && m < 1 ? '&lt;1' : hrs ? Math.round(m / 6) / 10 : m;
      html += '<li class="' + (last ? 'today' : '') + (x.s <= 0 ? ' zero' : '') + '"><span class="uhid">' + day + (zh ? ' ' : ', ') + num + (hrs ? (zh ? ' 小时' : ' hours') : (zh ? ' 分钟' : ' min')) + '</span>'
        + '<span class="ud" aria-hidden="true">' + day + '</span>'
        + '<i style="--h:' + (max ? Math.round(x.s / max * 100) : 0) + '%"></i><span class="uv" aria-hidden="true">' + num + (hrs ? 'h' : '') + '</span></li>';   /* screen readers hear one full phrase ("Today, 1.5 hours"), the bar shows the short form (Hermes F25) */   /* an hour or more: 1h, 1.5h (Hermes F21) */   /* some practice, under a minute: <1, not 0 */
    });
    document.getElementById('ubars').innerHTML = html;
    document.getElementById('ubars').setAttribute('aria-label', zh ? '最近 7 天' : 'Last 7 days');   /* translate="no" keeps i18n off this label (Hermes F26) */
    document.getElementById('useToday').textContent = USAGE.fmt(ser[ser.length - 1].s);
    document.getElementById('useWeek').textContent = USAGE.fmt(tot);
    var nd = USAGE.days(); document.getElementById('useDays').textContent = nd + (nd === 1 ? ' day' : ' days');   /* all time (Trix) */
    document.getElementById('useTotal').textContent = USAGE.fmt(USAGE.total());
  }
  function closeUsage() {
    usage.hidden = true;
    window.removeEventListener('keydown', onUsageKey, true);
    try { usageOpener.focus(); } catch (e) {}
  }
  function onUsageKey(e) {   /* capture on window, so the Settings and start-overlay key handlers underneath stay quiet */
    if (!useAsk.hidden) return;   /* the confirmation handles its own keys */
    if (e.key === 'Escape') { e.stopPropagation(); closeUsage(); }
    else if (e.key === 'Tab') { e.stopPropagation(); e.preventDefault(); var c = document.getElementById('usageClear'), d = document.getElementById('usageDone'); (document.activeElement === d ? c : d).focus(); }
  }
  /* Clear (Trix): asks first; only the confirmation's Clear deletes */
  var useAsk = document.getElementById('useAsk');
  function closeUseAsk(focusEl) { useAsk.hidden = true; window.removeEventListener('keydown', onUseAskKey, true); try { (focusEl || document.getElementById('usageClear')).focus(); } catch (e) {} }
  function onUseAskKey(e) {
    if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); closeUseAsk(); }
    else if (e.key === 'Tab') { e.stopPropagation(); e.preventDefault(); var c = document.getElementById('useAskCancel'), g = document.getElementById('useAskGo'); (document.activeElement === c ? g : c).focus(); }
  }
  document.getElementById('usageClear').addEventListener('click', function () {
    useAsk.hidden = false; window.addEventListener('keydown', onUseAskKey, true); document.getElementById('useAskCancel').focus();   /* Cancel first: the safe choice */
  });
  document.getElementById('useAskCancel').addEventListener('click', function () { closeUseAsk(); });
  useAsk.addEventListener('click', function (e) { if (e.target === useAsk) closeUseAsk(); });
  document.getElementById('useAskGo').addEventListener('click', function () {
    USAGE.clear(); fillUsage(); syncDays(true);
    closeUseAsk(document.getElementById('usageDone'));
  });
  /* Tuning pitch (A4), Trix: five common values as buttons, the rest in a window with every historical and
     orchestral pitch and a 1 Hz stepper (380-470) for anything else; violin-a4 stays a plain number */
  var A4P = [[392, 'French Baroque', '法国巴洛克'], [415, 'Baroque', '巴洛克'], [425, 'Mozart era', '莫扎特时期'], [430, 'Classical', '古典'],
    [432, 'Alternative (not a standard)', '另类（非标准）'], [435, 'French standard (1859)', '法国标准（1859）'], [440, 'International standard (ISO 16)', '国际标准（ISO 16）'],
    [441, 'Some orchestras', '部分乐团'], [442, 'European orchestras', '欧洲乐团'], [443, 'Berlin Philharmonic, high-pitch orchestras', '柏林爱乐等高音高乐团'],
    [444, 'High pitch', '高音高'], [445, 'High pitch', '高音高']];
  var A4MIN = 380, A4MAX = 470, CHIPS = [415, 430, 440, 442, 443];
  function a4Name(v) {
    var zh = window.I18N && I18N.lang === 'zh', p = A4P.filter(function (x) { return x[0] === v; })[0];
    return p ? p[zh ? 2 : 1] : (zh ? '自定义' : 'Custom');
  }
  var a4pop = document.getElementById('a4pop'), a4More = document.getElementById('a4More'), a4Opener = null;
  APP.a4Ui = function () {
    var v = APP.a4, off = CHIPS.indexOf(v) < 0, zh = window.I18N && I18N.lang === 'zh';
    a4More.textContent = off ? v + '…' : (zh ? '更多' : 'More');
    a4More.setAttribute('aria-pressed', off ? 'true' : 'false');
    a4More.setAttribute('aria-label', (zh ? '更多音高' : 'More pitches') + (off ? (zh ? '，当前 ' : ', now ') + v + ' Hz' : ''));
    document.getElementById('a4Name').textContent = v + ' Hz · ' + a4Name(v);
    if (a4pop.hidden) return;
    document.getElementById('a4Val').textContent = v + ' Hz';
    document.getElementById('a4Down').disabled = v <= A4MIN;
    document.getElementById('a4Up').disabled = v >= A4MAX;
    Array.prototype.forEach.call(document.querySelectorAll('#a4List button'), function (b) { b.setAttribute('aria-checked', +b.dataset.a4 === v ? 'true' : 'false'); });
  };
  function a4Set(v) { v = Math.max(A4MIN, Math.min(A4MAX, Math.round(v))); if (v !== APP.a4) APP.setA4(v); APP.a4Ui(); syncSheet(); }
  function openA4() {
    a4Opener = a4More;
    document.getElementById('a4List').innerHTML = A4P.map(function (p) {
      return '<button type="button" role="radio" aria-checked="false" data-a4="' + p[0] + '"><b>' + p[0] + ' Hz</b><span>' + a4Name(p[0]) + '</span></button>';
    }).join('');
    a4pop.hidden = false; APP.a4Ui();
    window.addEventListener('keydown', onA4Key, true);
    var cur = document.querySelector('#a4List button[aria-checked="true"]');
    if (cur) cur.scrollIntoView({ block: 'nearest' });
    document.getElementById('a4Card').focus();
  }
  function closeA4() {
    a4pop.hidden = true;
    window.removeEventListener('keydown', onA4Key, true);
    try { a4Opener.focus(); } catch (e) {}
  }
  function onA4Key(e) {   /* capture on window, like Practice time: Settings underneath stays quiet */
    if (e.key === 'Escape') { e.stopPropagation(); closeA4(); return; }
    if (e.key !== 'Tab') return;
    e.stopPropagation();
    var f = Array.prototype.filter.call(a4pop.querySelectorAll('button'), function (b) { return !b.disabled; });
    var i = f.indexOf(document.activeElement), n = e.shiftKey ? i - 1 : i + 1;
    e.preventDefault(); f[(n + f.length) % f.length].focus();
  }
  a4More.addEventListener('click', openA4);
  document.getElementById('a4Done').addEventListener('click', closeA4);
  document.getElementById('a4Down').addEventListener('click', function () { a4Set(APP.a4 - 1); });
  document.getElementById('a4Up').addEventListener('click', function () { a4Set(APP.a4 + 1); });
  document.getElementById('a4List').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) a4Set(+b.dataset.a4); });
  a4pop.addEventListener('click', function (e) { if (e.target === a4pop) closeA4(); });
  document.addEventListener('i18n', function () {   /* names in the current language */
    APP.a4Ui();
    Array.prototype.forEach.call(document.querySelectorAll('#a4List button'), function (b) { b.querySelector('span').textContent = a4Name(+b.dataset.a4); });
  });
  /* Fingerings shown (Trix): D4, Full, Medium, Minimum in the row and every level under More, as A4 has it; the line
     under the row names the level */
  var FGL = [['pitch-oct', 'A4', 'Full fingerings + pitch + octave', '全部指法＋音名＋八度', '', ''],
    ['sol-oct', 'La4', 'Full fingerings + solfège + octave', '全部指法＋唱名＋八度', '', ''],
    ['pitch', 'A', 'Full fingerings + pitch', '全部指法＋音名', '', ''],
    ['sol', 'La', 'Full fingerings + solfège', '全部指法＋唱名', '', ''],
    ['full', '123', 'Full fingerings', '全部指法', '', ''],
    ['medium', '1·3', 'Medium fingerings', '中等指法', 'leaves out repeats', '省略重复的指法'],
    ['minimum', '1', 'Minimum fingerings', '最少指法', 'only where needed', '只标必要的地方']];
  function ocHtml(t) { return String(t).replace(/([A-Za-z])(\d)$/, '$1<sub class="oc">$2</sub>'); }   /* A4 / La4: the octave number small and lowered (Trix); 123 and 1·3 are fingers, left alone */
  var fgLvPop = document.getElementById('fgLvPop'), fgLvMore = document.getElementById('fgLvMore');
  function fgL(lv) { return FGL.filter(function (x) { return x[0] === lv; })[0] || FGL[0]; }
  APP.fgLvSetUi = function () {
    var lv = APP.fgLevel ? APP.fgLevel() : 'pitch-oct', zh = window.I18N && I18N.lang === 'zh', row = document.getElementById('segFgLv'), L = fgL(lv);
    var inRow = !!row.querySelector('[data-lv="' + lv + '"]');
    Array.prototype.forEach.call(row.children, function (b) { if (b.dataset.lv) b.setAttribute('aria-checked', b.dataset.lv === lv ? 'true' : 'false'); });
    document.getElementById('fgLvA4').innerHTML = (zh ? '全部＋' : 'Full + ') + ocHtml('A4');   /* translate="no": Settings' solfège would turn A4 into La4 */
    fgLvMore.innerHTML = inRow ? (zh ? '更多' : 'More') : ocHtml(L[1]) + '…';
    fgLvMore.setAttribute('aria-pressed', inRow ? 'false' : 'true');
    fgLvMore.setAttribute('aria-label', (zh ? '更多指法选项' : 'More fingering options') + (inRow ? '' : (zh ? '，当前 ' : ', now ') + L[zh ? 3 : 2]));
    document.getElementById('fgLvName').textContent = L[zh ? 3 : 2] + (L[4] ? ' · ' + L[zh ? 5 : 4] : '');
    Array.prototype.forEach.call(document.querySelectorAll('#fgLvList button'), function (b) { var x = fgL(b.dataset.lv); b.setAttribute('aria-checked', b.dataset.lv === lv ? 'true' : 'false'); b.querySelector('span').textContent = x[zh ? 3 : 2] + (x[4] ? ' · ' + x[zh ? 5 : 4] : ''); });
  };
  function onFgLvKey(e) {
    if (e.key === 'Escape') { e.stopPropagation(); closeFgLv(); return; }
    if (e.key !== 'Tab') return;
    e.stopPropagation();
    var f = Array.prototype.slice.call(fgLvPop.querySelectorAll('button')), i = f.indexOf(document.activeElement), n = e.shiftKey ? i - 1 : i + 1;
    e.preventDefault(); f[(n + f.length) % f.length].focus();
  }
  function closeFgLv() { fgLvPop.hidden = true; window.removeEventListener('keydown', onFgLvKey, true); try { fgLvMore.focus(); } catch (e) {} }
  fgLvMore.addEventListener('click', function () {
    document.getElementById('fgLvList').innerHTML = FGL.map(function (x) { return '<button type="button" role="radio" aria-checked="false" data-lv="' + x[0] + '"><b>' + ocHtml(x[1]) + '</b><span></span></button>'; }).join('');
    fgLvPop.hidden = false; APP.fgLvSetUi();
    window.addEventListener('keydown', onFgLvKey, true);
    document.getElementById('fgLvCard').focus();
  });
  document.getElementById('fgLvList').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b && APP.fgLevel) { APP.fgLevel(b.dataset.lv); APP.fgLvSetUi(); } });
  document.getElementById('fgLvDone').addEventListener('click', closeFgLv);
  fgLvPop.addEventListener('click', function (e) { if (e.target === fgLvPop) closeFgLv(); });
  document.addEventListener('i18n', function () { APP.fgLvSetUi(); });
  var credits = document.getElementById('credits'), credOpener = null;
  /* a content update's tune list carries each piece's credit (src/content.js): the list follows it, as plain text */
  function licUrl(t) {   /* as lic_url() in build.py: the licence's own text; public domain has none */
    if (/CC0 1\.0/.test(t)) return 'https://creativecommons.org/publicdomain/zero/1.0/';
    var m = /Attribution(?:[- ]Share ?Alike)? (\d\.\d)/.exec(t);
    return m ? 'https://creativecommons.org/licenses/' + (/Share ?Alike/.test(t) ? 'by-sa' : 'by') + '/' + m[1] + '/' : '';
  }
  (function () {
    var T = window.VTContent && VTContent.tunes, ol = credits.querySelector('ol.credits');
    if (!T || !ol || !T.every(function (t) { return t.cr; })) return;
    ol.textContent = '';
    T.forEach(function (t) {
      var li = document.createElement('li');
      t.cr.forEach(function (x, i) { var u = i === 3 && licUrl(x), e = document.createElement(u ? 'a' : i ? 'span' : 'b'); e.textContent = x; if (i) e.setAttribute('translate', 'no'); if (i === 3) e.className = 'cr-lic'; if (u) { e.href = u; e.target = '_blank'; e.rel = 'noopener noreferrer'; } li.appendChild(e); });
      ol.appendChild(li);
    });
  })();
  function onCredKey(e) { if (e.key === 'Escape') { e.stopPropagation(); closeCred(); } else if (e.key === 'Tab') { e.stopPropagation(); e.preventDefault(); document.getElementById('creditsDone').focus(); } }
  function closeCred() { credits.hidden = true; window.removeEventListener('keydown', onCredKey, true); try { credOpener.focus(); } catch (e) {} }
  document.getElementById('openCredits').addEventListener('click', function () { credOpener = this; credits.hidden = false; window.addEventListener('keydown', onCredKey, true); document.getElementById('creditsCard').focus(); });
  document.getElementById('creditsDone').addEventListener('click', closeCred);
  credits.addEventListener('click', function (e) { if (e.target === credits) closeCred(); });
  document.getElementById('openUsage').addEventListener('click', openUsage);
  document.getElementById('launchDays').addEventListener('click', openUsage);
  document.getElementById('usageDone').addEventListener('click', closeUsage);
  usage.addEventListener('click', function (e) { if (e.target === usage) closeUsage(); });
  syncDays();
  function closeSheet() {
    sheet.hidden = true;
    document.removeEventListener('keydown', onSheetKey);
    try { opener.focus(); } catch (e) {}
  }
  function onSheetKey(e) {
    if (!document.getElementById('howto').hidden) return;
    if (e.key === 'Escape') { closeSheet(); return; }
    if (e.key === 'Tab') {
      var els = Array.prototype.slice.call(sheet.querySelectorAll('button'));
      var i = els.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); els[els.length - 1].focus(); }
      else if (!e.shiftKey && i === els.length - 1) { e.preventDefault(); els[0].focus(); }
    }
  }
  /* ---- how to use offline ---- */
  var howto = document.getElementById('howto'), howtoCard = document.getElementById('howtoCard');
  var segDev = document.getElementById('segDev'), openHowto = document.getElementById('openHowto');
  var ua = navigator.userAgent || '';
  var isIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var isAndroid = /Android/i.test(ua);
  var standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  /* the store apps (Google Play, iPhone): no outbound GitHub / support links (store review: minimum functionality,
     payments); the website and the downloaded APK keep them (Trix, via Hermes) */
  if (window.VTPlay || window.VTiOSApp) document.getElementById('linkPair').hidden = true;
  if (window.VTiOSApp || window.VTPlay) document.getElementById('rateLink').hidden = false;   /* Settings > Help: the App Store's write-a-review page (iPhone app), or the app's Play listing, whose rating box sits on it (Google Play install; Trix 1.70) */
  if (standalone || location.hostname === 'appassets.androidplatform.net' || window.VTiOSApp) { document.getElementById('lblOff').hidden = true; openHowto.hidden = true; }   /* installed, the offline Android app, or the iPhone app (iOS/: sets window.VTiOSApp) */
  function showDev(d) {
    Array.prototype.forEach.call(segDev.children, function (b) { b.setAttribute('aria-checked', b.dataset.dev === d ? 'true' : 'false'); });
    document.getElementById('stepsIos').hidden = d !== 'ios';
    document.getElementById('stepsAndroid').hidden = d !== 'android';
    document.getElementById('stepsDesktop').hidden = d !== 'desktop';
    document.getElementById('howtoDesk').hidden = d !== 'desktop';
    document.getElementById('howtoApk').hidden = d !== 'android';
    document.getElementById('howtoAlt').hidden = d !== 'android';
    document.getElementById('howtoIos').hidden = d !== 'ios';
    document.getElementById('howtoAltIos').hidden = d !== 'ios';   /* the offline Android app, from the latest GitHub release (Trix) */
    document.getElementById('howtoTv').hidden = d !== 'tv';
    document.getElementById('howtoNote').hidden = d === 'tv';   /* "after the first visit": the website, not the TV app */
  }
  function closeHowto() {
    howto.hidden = true;
    document.removeEventListener('keydown', onHowtoKey);
    try { openHowto.focus(); } catch (e) {}
  }
  function onHowtoKey(e) {
    if (e.key === 'Escape') { closeHowto(); return; }
    if (e.key === 'Tab') {
      var els = Array.prototype.slice.call(howto.querySelectorAll('button, a[href]')).filter(function (e) { return e.offsetParent; });
      var i = els.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); els[els.length - 1].focus(); }
      else if (!e.shiftKey && i === els.length - 1) { e.preventDefault(); els[0].focus(); }
    }
  }
  document.getElementById('showTips').addEventListener('click', function () {
    closeSheet();
    APP.coach.reset();
    APP.coach.maybe(cur);
  });
  openHowto.addEventListener('click', function () {
    showDev(isIOS ? 'ios' : (isAndroid ? 'android' : 'desktop'));
    howto.hidden = false;
    document.addEventListener('keydown', onHowtoKey);
    howtoCard.focus();
  });
  segDev.addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) showDev(b.dataset.dev); });
  document.getElementById('howtoDone').addEventListener('click', closeHowto);
  howto.addEventListener('click', function (e) { if (e.target === howto) closeHowto(); });
  function openSheet() {
    opener = this;
    syncSheet(); syncDays(); sheet.hidden = false;
    document.addEventListener('keydown', onSheetKey);
    sheetCard.focus();
  }
  openBtn.addEventListener('click', openSheet);
  document.getElementById('launchSettings').addEventListener('click', openSheet);
  segLang.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    I18N.set(b.dataset.lang); syncSheet();
  });
  segNames.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    I18N.setNames(b.dataset.names); syncSheet();
  });
  segFlash.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    APP.flash = b.dataset.flash === 'on';
    try { localStorage.setItem('violin-flash', APP.flash ? 'on' : 'off'); } catch (err) {}
    syncSheet();
  });
  segDial.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    APP.dialClick = b.dataset.dial === 'on';
    try { localStorage.setItem('violin-dialclick', APP.dialClick ? 'on' : 'off'); } catch (err) {}
    syncSheet();
  });
  segUpd.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    APP.autoUpd = b.dataset.upd === 'on';
    try { localStorage.setItem('violin-autoupdate', APP.autoUpd ? 'on' : 'off'); } catch (err) {}
    syncSheet();
  });
  segA4.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b || !b.dataset.a4) return;
    APP.setA4(+b.dataset.a4); syncSheet();
  });
  document.getElementById('segFgSz').addEventListener('click', function (e) {   /* the pages' note size (Trix 1.57): the same as the 123 menu's */
    var b = e.target.closest('button'); if (!b || !APP.fgSize) return;
    APP.fgSize(b.dataset.sz); syncSheet();
  });
  document.getElementById('segFgLv').addEventListener('click', function (e) {   /* fingerings shown: MIDI player and Fingerings (Trix) */
    var b = e.target.closest('button'); if (!b || !b.dataset.lv || !APP.fgLevel) return;   /* More opens its own list */
    APP.fgLevel(b.dataset.lv); syncSheet();
  });
  segTemper.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    APP.setTemper(b.dataset.temper); syncSheet();
  });
  /* Version line: tap to fetch the newest release into the offline copy and reload.
     Without a service worker (local file, artifact) it just reloads. */
  (function () {
    var btn = document.getElementById('verBtn'), msg = document.getElementById('verMsg'), busy = false;
    /* the offline Android app (Android/wrapper: the page served from appassets.androidplatform.net) has no service
       worker, so it cannot update itself: it checks the website's version and offers the new APK instead (Trix) */
    var APK = location.hostname === 'appassets.androidplatform.net' && !window.VTiOSApp;   /* the iPhone mark wins (its page is a file, but be sure) */
    var IOSAPP = !!window.VTiOSApp;   /* the iPhone app (iOS/ WKWebView, page from the app bundle): no service worker either; it only says whether a newer version exists (Trix: it reloaded to the start screen) */
    var APK_URL = 'https://trix69.github.io/violin-toolkit/apk/violin-toolkit-android.apk';
    document.addEventListener('click', function (e) { var l = e.target.closest && e.target.closest('#apkLink'); if (l) l.href = APK_URL + '?v=' + Date.now(); }, true);
    document.addEventListener('click', function (e) { var l = e.target.closest && e.target.closest('#playLink'); if (l) l.href = 'https://play.google.com/store/apps/details?id=io.github.trix69.violintoolkit&hl=' + (window.I18N && I18N.lang === 'zh' ? 'zh_CN' : 'en'); }, true);   /* the Play listing in the app's language (Trix) */
    document.addEventListener('click', function (e) { var l = e.target.closest && e.target.closest('#iosLink, #launchApp'); if (l) l.href = 'https://apps.apple.com/app/id6840964711' + (window.I18N && I18N.lang === 'zh' ? '?l=zh-Hans-CN' : ''); }, true);   /* the App Store page in the app's language (Trix): ?l=zh-Hans-CN shows the Chinese listing on the web; the App Store app follows the phone */
    function storeLinks() { var zh = window.I18N && I18N.lang === 'zh', g = document.getElementById('playLink'), i = document.getElementById('iosLink'), l = document.getElementById('launchApp');   /* also before a tap, so a long-press copy or hover shows the right link */
      if (g) g.href = 'https://play.google.com/store/apps/details?id=io.github.trix69.violintoolkit&hl=' + (zh ? 'zh_CN' : 'en');
      var r = document.getElementById('rateLink'); if (r && window.VTPlay) r.href = 'https://play.google.com/store/apps/details?id=io.github.trix69.violintoolkit&hl=' + (zh ? 'zh_CN' : 'en');   /* the app opens it in the Play Store app */
      [i, l].forEach(function (a) { if (a) a.href = 'https://apps.apple.com/app/id6840964711' + (zh ? '?l=zh-Hans-CN' : ''); }); }
    document.addEventListener('i18n', function () { setTimeout(storeLinks, 0); }); storeLinks();   /* the website's Download button: never a cached older APK */
    /* the Google Play install (Android/wrapper/build.sh marks the .aab page): Play updates it, so no popup and no APK
       download (Play policy); Check for updates opens the app's Play page (Trix) */
    var PLAY = APK && !!window.VTPlay, PLAY_URL = 'https://play.google.com/store/apps/details?id=io.github.trix69.violintoolkit';
    /* the store apps (Trix): they ask the website whether a newer version exists and send the user to the store
       page; they never update themselves. APP_STORE_ID stays empty until the App Store listing exists; until then
       the iPhone app's button opens an App Store search for the app (Trix: check on launch like the others) */
    var APP_STORE_ID = '6840964711';   /* App Store listing live 2026-12-02: apps.apple.com/au/app/violin-toolkit/id6840964711 */
    var STORE = PLAY || IOSAPP;   /* the iPhone app checks on launch too (Trix); until the listing exists its button opens an App Store search */
    function openStore() {
      if (PLAY) {   /* the Play app; if nothing opens it (no Play on the phone) the web listing after 1.5 s */
        location.href = 'market://details?id=io.github.trix69.violintoolkit';
        setTimeout(function () { if (!document.hidden) location.href = PLAY_URL + '&hl=' + (window.I18N && I18N.lang === 'zh' ? 'zh_CN' : 'en'); }, 1500);   /* the public listing, in the app's language */
      } else location.href = APP_STORE_ID ? 'itms-apps://apps.apple.com/app/id' + APP_STORE_ID : 'itms-apps://apps.apple.com/search?term=Violin%20Toolkit';
    }
    function num(v) { var p = String(v).split('.'); return +p[0] * 100 + +((p[1] || '0') + '0').slice(0, 2); }
    function say(t) { msg.textContent = t; }
    function swapIn(reg) {
      /* the new sw.js caches the new page on install and takes over (skipWaiting + claim) */
      return new Promise(function (done) {
        var sw = navigator.serviceWorker, t = setTimeout(done, 15000);
        sw.addEventListener('controllerchange', function () { clearTimeout(t); done(); });
        reg.update().then(function () { if (!reg.installing && !reg.waiting) { clearTimeout(t); done(); } }, function () { clearTimeout(t); done(); });
      });
    }
    /* the release on the site when it is newer than this copy, else null (rejects when offline) */
    /* the check goes to our version service (a Cloudflare Worker), which answers with the site's own version.json
       unchanged and counts the check: which kind of app, its version, and a random id made on this device; no IP,
       no cookies (Trix; docs/privacy.html). If it fails, once more straight to the site, as before. The test site
       keeps asking its own version.json directly (the service only knows the live one) */
    var SERVICE = 'https://violin-toolkit-version.trix69.workers.dev/version.json';
    var SITE = APK || IOSAPP ? 'https://trix69.github.io/violin-toolkit/version.json' : 'version.json';
    var TESTSITE = /-test-$/.test(btn.dataset.cache || '');
    function clientTag() {
      if (APP.onTV()) return 'tv';   /* the Android app on a TV or TV box, counted apart (Trix, 2026-12-15) */
      if (window.VTPlay) return 'play';
      if (IOSAPP) return 'ios';
      if (APK) return 'apk';
      try { if (window.matchMedia('(display-mode: standalone)').matches || navigator.standalone) return 'pwa'; } catch (e) {}
      return 'web';
    }
    /* the Violin Toolkit VR links (start screen, Settings): Meta short links, one per source, so the Meta dashboard shows
       which of our apps a visit came from (Trix, 2026-12-31). They carry only the source, nothing about the user.
       TV = the APK's link; the page's own href (the store page) stays as the fallback */
    var VR_LINK = { web: 'https://vr.meta.me/s/2dtgiEHSKvxOCe9', pwa: 'https://vr.meta.me/s/2dtgiEHSKvxOCe9', ios: 'https://vr.meta.me/s/2nttDIKxzaxUz0A',
      apk: 'https://vr.meta.me/s/1Y7z7oTvnQ0x2mv', tv: 'https://vr.meta.me/s/1Y7z7oTvnQ0x2mv', play: 'https://vr.meta.me/s/29VALVUxRHstWIY' };
    function vrLinks() {
      var u; try { u = VR_LINK[clientTag()]; } catch (e) {}
      if (u) ['launchVr', 'vrLink'].forEach(function (id) { var a = document.getElementById(id); if (a) a.href = u; });
    }
    vrLinks(); document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('#launchVr, #vrLink')) vrLinks(); }, true);
    function installId() {   /* 16 hex characters, made once on this device; none when storage is unavailable */
      try {
        var v = localStorage.getItem('vt-id');
        if (!/^[0-9a-f]{16}$/.test(v || '')) {
          var a = new Uint8Array(8); crypto.getRandomValues(a);
          v = Array.prototype.map.call(a, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
          localStorage.setItem('vt-id', v);
        }
        return v;
      } catch (e) { return ''; }
    }
    APP.installId = installId;   /* Report an issue makes it too when no check has yet (the test site's checks never do) */
    function getJson(u) { return fetch(u, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }); }
    function versionJson() {
      var id = installId(), q = '?c=' + clientTag() + '&v=' + encodeURIComponent(btn.dataset.version || '') + (id ? '&id=' + id : '');
      /* automated test browsers (Playwright: navigator.webdriver) are never counted (2027-01-01: test runs had shown up as
         dozens of one-visit iOS devices); a test page opened as a file asks the live version.json straight */
      var bot = false; try { bot = navigator.webdriver === true; } catch (e) {}
      if (bot && !TESTSITE) return getJson(location.protocol === 'file:' && !APK && !IOSAPP ? 'https://trix69.github.io/violin-toolkit/version.json' : SITE).then(function (j) {
        if (APP.autoUpd && window.VTContent) VTContent.check(j, SITE.replace(/version\.json$/, 'content.json'));
        return j;
      });
      return (TESTSITE ? getJson(SITE) : getJson(SERVICE + q).catch(function () { return getJson(SITE); })).then(function (j) {
        /* content updates (src/content.js, Trix 2026-12-12): with the automatic check on, newer content downloads in the
           background, no window, used from the next launch */
        if (APP.autoUpd && window.VTContent) VTContent.check(j, SITE.replace(/version\.json$/, 'content.json'));
        return j;
      });
    }
    /* the iPhone app asks the App Store itself (Trix): the wrapper looks the app up (itunes.apple.com/lookup, which a
       page cannot read: no CORS) and answers VTStoreVersion('1.56'), or '' when it could not; then version.json's
       appstore number (src/APPSTORE_VERSION) is the fallback */
    function storeVersion() {
      return new Promise(function (ok) {
        var done = function (v) { window.VTStoreVersion = null; ok(/^[0-9]+(\.[0-9]+)*$/.test(v || '') ? v : null); };
        try {
          if (!(window.webkit && webkit.messageHandlers && webkit.messageHandlers.vt)) return done('');
          window.VTStoreVersion = done; setTimeout(function () { if (window.VTStoreVersion === done) done(''); }, 12000);
          webkit.messageHandlers.vt.postMessage({ storeVersion: APP_STORE_ID });
        } catch (e) { done(''); }
      });
    }
    function newer() {
      /* the iPhone app asks only Apple's App Store (Trix, 2026-12-23: fully offline otherwise, for the China mainland ICP
         exemption; window.VTOffline, set in its page by iOS/prepare_web.sh): no version service, so no usage count, no
         forced update and no policy date from the site. Without the flag (older iPhone builds, tests) as before: */
      if (IOSAPP && window.VTOffline) return storeVersion().then(function (v) {
        if (!v) throw new Error('offline');
        return num(v) > num(btn.dataset.version) ? { version: v, build: 'appstore-' + v } : null;
      });
      if (IOSAPP) return Promise.all([versionJson().catch(function () { return null; }), storeVersion()]).then(function (r) {
        var j = r[0], a = j && j.appstore, v = r[1] && (!a || num(r[1]) >= num(a)) ? r[1] : a || r[1];   /* the higher of Apple's answer and version.json's: Apple's lookup can lag a day after approval (2026-12-06), the site's number is set at once */
        if (j && j.pp && APP.ppRemote) APP.ppRemote(j.pp);
        if (!v) { if (!j) throw new Error('offline'); return null; }
        return num(v) > num(btn.dataset.version) ? { version: v, build: 'appstore-' + v, pp: j && j.pp, min: j && j.min } : null;
      });
      return versionJson().then(function (j) {
        if (j && j.pp && APP.ppRemote) APP.ppRemote(j.pp);   /* the policy's date on the site (no extra request) */
        /* the Play app: what Google Play offers, not the website's release, which Play may not have yet (Trix); no Play number: nothing (Hermes) */
        if (PLAY) { if (!j || !j.play) return null; j = { version: j.play, build: 'play-' + j.play, pp: j.pp, min: j.min }; }
        if (APK) return num(j.version) > num(btn.dataset.version) ? j : null;   /* the app: only a higher version number */
        /* a different build stamp means a new release (test builds keep the same version number) */
        return (j.build && btn.dataset.build ? j.build !== btn.dataset.build : num(j.version) > num(btn.dataset.version)) ? j : null;
      });
    }
    /* the update's progress (Trix: show 0-100 % so people see it working): the service worker's own download is not
       reported, so that stage eases towards 40 %; the page itself is read in chunks against its expected size (40-90 %);
       saving and tidying the copies 90-100 %, then the reload */
    var prog = function () {}, progDone = function () { return Promise.resolve(); };
    function install(j) {
      busy = true; say('Updating to ' + j.version + '…'); prog(0);
      var ease = 0, easeT = setInterval(function () { ease += (40 - ease) * 0.08; prog(ease); }, 120);
      return navigator.serviceWorker.getRegistration().then(function (reg) { return reg && swapIn(reg); }).then(function () {
        clearInterval(easeT); prog(40);
        /* save the new page under its own build stamp (normally the new service worker already has), choose it
           (the service worker shows the chosen copy, so Later keeps the old one), then drop older copies.
           Only this site's caches (data-cache prefix + build stamp); the test site shares the origin. */
        var pre = btn.dataset.cache || 'violin-toolkit-', want = pre + j.build, mine = new RegExp('^' + pre + '[0-9]{8}-[0-9]{6}$');
        return fetch('index.html', { cache: 'no-store' }).then(function (r) {
          if (!r.ok) throw new Error('page');
          if (!r.body || !r.body.getReader) return caches.open(want).then(function (c) { return c.put('index.html', r); });
          var len = +(r.headers.get('content-length') || 0), est = Math.max(r.headers.get('content-encoding') ? 0 : len, document.documentElement.outerHTML.length), got = 0, parts = [], rd = r.body.getReader(), hd = new Headers(r.headers);
          hd.delete('content-encoding'); hd.delete('content-length');   /* the body kept is the decoded page */
          return (function pump() {
            return rd.read().then(function (x) {
              if (x.done) return;
              parts.push(x.value); got += x.value.length; prog(40 + 50 * Math.min(1, got / est));
              return pump();
            });
          })().then(function () {
            return caches.open(want).then(function (c) { return c.put('index.html', new Response(new Blob(parts), { status: 200, headers: hd })); });
          });
        }).then(function () {
          prog(92);
          return caches.open(pre + 'meta').then(function (m) { return m.put('current', new Response(j.build)); });
        }).then(function () {
          return caches.keys().then(function (ks) {
            return Promise.all(ks.filter(function (k) { return mine.test(k) && k < want; }).map(function (k) { return caches.delete(k); }));
          });
        }).catch(function () {});
      }).then(function () { prog(100); return progDone(); }).then(function () { return new Promise(function (ok) { setTimeout(ok, 350); }); }).then(function () { location.reload(); });
    }
    btn.addEventListener('click', function () {
      if (busy) return;
      var sw = navigator.serviceWorker;
      if (!APK && !IOSAPP && (!sw || !sw.controller)) { location.reload(); return; }
      busy = true; say('Checking…');
      newer().then(function (j) {
        if (!j) { busy = false; say('Up to date'); return; }
        /* every build asks first (Trix, 2026-11-12): the website's Update installs, the APK downloads, a store app opens its page */
        busy = false; say('Version ' + j.version + ' available'); ask(j, true);
      }).catch(function () { busy = false; say('Can’t check while offline'); });
    });

    /* Automatic check (Settings > Automatic update check, on unless turned off): on opening, and on coming
       back after 6 hours away, since a Home Screen app is often resumed rather than reopened. It asks
       first, waits while the metronome plays, the tuner / Pitch Check listens or a tips tour is up, and asks once per release
       per visit. Offline it stays silent and tries again on the next return. Only where a service worker
       serves the page (not the single-file copy or the artifact). */
    var upd = document.getElementById('upd'), updNow = document.getElementById('updNow'), updLater = document.getElementById('updLater');
    var pending = null, offered = '', lastCheck = 0, updOpener = null, forced = false;
    /* a forced update (Trix, 2026-12-12): this copy is older than version.json "min" (src/MIN_VERSION) and a newer one is
       there to install. Only with the automatic check on: turned off, it never happens. No Later; the window stays */
    function mustUpdate(j) { return !!(APP.autoUpd && j && j.min && /^[0-9]+(\.[0-9]+)?$/.test(j.min) && num(btn.dataset.version) < num(j.min)); }
    function autoCheck() {
      var sw = navigator.serviceWorker;
      if (!APP.autoUpd || busy || (IOSAPP && !STORE) || document.hidden || (APP.ppOpen && APP.ppOpen()) || (!APK && !STORE && (!sw || !sw.controller)) || Date.now() - lastCheck < 6 * 3600e3) return;   /* not before the privacy policy is answered: no count, no install id (Hermes F44) */
      lastCheck = Date.now();
      newer().then(function (j) { if (j && (mustUpdate(j) || (j.build || j.version) !== offered)) ask(j); }).catch(function () { lastCheck = 0; });
    }
    function ask(j, now) {   /* now: asked for (Check for updates), so not held back by the automatic-check setting */
      if ((!APP.autoUpd && !now) || busy) return;
      var tips = document.getElementById('coach');   /* a first-use tour makes the rest of the page inert: wait for it */
      if (anyBusy() || document.hidden || (tips && !tips.hidden) || (APP.ppOpen && APP.ppOpen())) { setTimeout(function () { ask(j, now); }, tips && !tips.hidden ? 1000 : 5000); return; }   /* keeps 'asked for' across the wait (Hermes F43) */
      pending = j; offered = j.build || j.version; forced = mustUpdate(j);
      upd.classList.toggle('upd-forced', forced); updLater.hidden = forced;
      updNow.hidden = false; document.getElementById('updNote').hidden = false; document.getElementById('updMsg').removeAttribute('data-vt');   /* after an in-app APK update that stopped (selfUpdate) */
      I18N.put(document.getElementById('updTitle'), forced ? 'vt.settings.updaterequired.title.text' : 'vt.settings.newversion.title.text');
      var SELF = APK && window.VTApp && typeof VTApp.update === 'function';   /* 1.65+ website APK: downloads and installs the update itself (Trix, 2026-12-15) */
      if (forced) document.getElementById('updMsg').textContent = APK && !SELF ? 'You are using version ' + btn.dataset.version + ', which is no longer supported. Download version ' + j.version + ' from the website and install it before using this app.' : 'You are using version ' + btn.dataset.version + ', which is no longer supported. Please update to version ' + j.version + ' before using this app.';
      else document.getElementById('updMsg').textContent = STORE || SELF ? 'Version ' + j.version + ' is available.' : APK ? 'Version ' + j.version + ' is available. Download the new Android app from the website to update.' : 'Version ' + j.version + ' is ready. Update now?';
      if (STORE) { I18N.put(updNow, 'vt.settings.updatenow.button.text'); }
      else if (SELF) { I18N.put(updNow, 'vt.settings.updatenow.button.text'); I18N.put(document.getElementById('updNote'), 'vt.settings.importedpiecespractice.para.text'); }   /* App Store and Google Play: short, one line in zh too (Trix) */
      else if (APK) { I18N.put(updNow, 'vt.settings.download.button.text'); I18N.put(document.getElementById('updNote'), 'vt.settings.installoverapp.para.text'); }
      updOpener = document.activeElement;
      upd.hidden = false;
      window.addEventListener('keydown', onUpdKey, true);
      updNow.focus();
    }
    function closeUpd() {
      if (upd.classList.contains('upd-going') || forced) return;   /* the update is under way: it ends in the reload; a forced one never closes */
      upd.hidden = true;
      window.removeEventListener('keydown', onUpdKey, true);
      try { updOpener.focus(); } catch (e) {}
    }
    function onUpdKey(e) {   /* capture on window, so the overlays underneath stay quiet */
      if (e.key === 'Escape') { e.stopPropagation(); closeUpd(); }
      else if (e.key === 'Tab') { e.stopPropagation(); e.preventDefault(); (forced || document.activeElement === updLater ? updNow : updLater).focus(); }
    }
    updLater.addEventListener('click', closeUpd);
    upd.addEventListener('click', function (e) { if (e.target === upd) closeUpd(); });
    updNow.addEventListener('click', function () {
      closeUpd();
      if (STORE) { openStore(); return; }   /* the store updates the app; no download, no reload */
      if (!APK && pending && !busy) { updNow.blur(); }
      if (APK && window.VTApp && typeof VTApp.update === 'function' && pending) { selfUpdate(pending); return; }
      if (APK) { location.href = APK_URL + '?v=' + Date.now(); return; }   /* the app opens it in the browser, which downloads the APK; a fresh query each time, or the browser hands back the APK it fetched before (Pages caches 10 min; Trix got 1.59 just after 1.60 shipped) */
      if (pending && !busy) {   /* the window stays, showing the progress (Trix) */
        upd.hidden = false; upd.classList.add('upd-going');
        I18N.put(document.getElementById('updTitle'), 'vt.settings.updating.title.text');
        document.getElementById('updMsg').textContent = 'Version ' + pending.version;
        document.getElementById('updProg').hidden = false;
        /* the bar moves at most 100 % in 1.5 s (Trix: not seen): the new release is usually saved already, so the work itself
           takes a few dozen ms; the reload waits until the bar has reached 100 % */
        var fill = document.getElementById('updFill'), pct = document.getElementById('updPct'), bar = document.getElementById('updBar'), shown = 0, target = 0, tick = null, onFull = null;
        var draw = function () { fill.style.width = shown.toFixed(1) + '%'; pct.textContent = Math.floor(shown) + '%'; bar.setAttribute('aria-valuenow', Math.floor(shown)); };
        prog = function (v) {
          target = Math.max(target, Math.min(100, v));
          if (!tick) tick = setInterval(function () {
            shown = Math.min(target, shown + 2); draw();
            if (shown >= 100) { clearInterval(tick); tick = null; if (onFull) onFull(); }
          }, 30);
        };
        progDone = function () { return new Promise(function (ok) { if (shown >= 100) ok(); else onFull = ok; }); };
        draw();
        install(pending).catch(function () { location.reload(); });
      }
    });
    /* the website APK updates itself (Trix, 2026-12-15): Android/wrapper MainActivity downloads the APK into Android's installer
       and reports back through VTUpdateState(state, n); the window stays, with the download's progress; a problem leaves
       it open with Update now to try again and the USB-drive way for TVs that cannot */
    function selfUpdate(j) {
      var msg = document.getElementById('updMsg'), note = document.getElementById('updNote');
      var fill = document.getElementById('updFill'), pct = document.getElementById('updPct'), bar = document.getElementById('updBar');
      var draw = function (v) { fill.style.width = v + '%'; pct.textContent = v + '%'; bar.setAttribute('aria-valuenow', v); };
      var stop = function (key, noRetry) {   /* back to a window that can be closed, or tried again */
        upd.classList.remove('upd-going'); document.getElementById('updProg').hidden = true;
        I18N.put(document.getElementById('updTitle'), forced ? 'vt.settings.updaterequired.title.text' : 'vt.settings.newversion.title.text');
        I18N.put(msg, key); note.hidden = true; updLater.hidden = forced && !noRetry; updNow.hidden = !!noRetry;
        upd.hidden = false; window.addEventListener('keydown', onUpdKey, true); (noRetry ? updLater : updNow).focus();
      };
      window.VTUpdateState = function (state, n) {
        if (state === 'progress') { draw(Math.max(0, Math.min(100, n | 0))); return; }
        if (state === 'confirm' || state === 'done') {   /* Android's own screen is up; Later closes this one if that is left some other way */
          draw(100); I18N.put(msg, 'vt.settings.apkconfirm.text'); upd.classList.remove('upd-going'); updLater.hidden = forced; return;
        }
        if (state === 'perm') { stop('vt.settings.apkallowinstall.text'); return; }
        if (state === 'noperm') { stop('vt.settings.apknoperm.text', true); return; }   /* only the USB drive is left */
        if (state === 'cancel') { stop('vt.settings.apkcancelled.text'); return; }
        stop('vt.settings.apkfailed.text');
      };
      upd.hidden = false; upd.classList.add('upd-going'); note.hidden = true; updLater.hidden = true; updNow.hidden = true;
      I18N.put(document.getElementById('updTitle'), 'vt.settings.updating.title.text');
      I18N.put(msg, 'vt.settings.apkdownloading.text', { v: j.version });
      document.getElementById('updProg').hidden = false; draw(0);
      try { VTApp.update(); } catch (e) { window.VTUpdateState('fail', -3); }
    }
    APP.autoCheck = autoCheck;
    setTimeout(autoCheck, 1500);
    document.addEventListener('visibilitychange', autoCheck);
  })();
  segApp.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    THEME.mode = b.dataset.mode; THEME.apply(true); syncSheet();
  });
  swatches.addEventListener('click', function (e) {
    var b = e.target.closest('.swatch'); if (!b) return;
    THEME.accent = b.dataset.accent; THEME.apply(true); syncSheet();
  });
  document.getElementById('sheetDone').addEventListener('click', closeSheet);
  sheet.addEventListener('click', function (e) { if (e.target === sheet) closeSheet(); });

  var h = (location.hash || '').replace('#', '').split(/[,&;]/).map(function (t) { return t.trim().toLowerCase(); })
    .filter(function (t) { return ['fingerboard', 'board', 'tuner', 'metronome', 'symbols', 'midi', 'fingering', 'fingerings', 'strings', 'transpose'].indexOf(t) >= 0; })[0] || '';
  if (!h && /(?:^|[#,&;])t=[a-z0-9]{2}(?=$|[,&;])/i.test(location.hash)) h = 'fingering';   /* a piece's QR (#t=cs): its Fingerings page, no start screen (Trix) */
  var map = { fingerboard: 'board', board: 'board', tuner: 'tuner', metronome: 'metronome', symbols: 'symbols', midi: 'midi', fingering: 'fingering', fingerings: 'fingering', strings: 'strings', transpose: 'transpose' };
  show(map[h] || 'board');

  /* start overlay: asked once per load unless the link already names a tool (#tuner, #metronome, #fingerboard) */
  var launch = document.getElementById('launch');
  var lastFocus = null;
  function closeLaunch(choice) {
    launch.hidden = true;
    document.removeEventListener('keydown', onKey);
    if (choice) show(choice);
    if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (e) {} }
    if (APP.coach) APP.coach.maybe(cur);   /* first-use tips wait until the start overlay is gone */
  }
  function onKey(e) {
    if (!document.getElementById('sheet').hidden) return;   /* Settings is open on top */
    if (e.key === 'Escape') { closeLaunch(null); return; }
    if (e.key === 'Tab') {   /* keep focus inside the dialog */
      var els = Array.prototype.slice.call(launch.querySelectorAll('button'));
      var i = els.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); els[els.length - 1].focus(); }
      else if (!e.shiftKey && i === els.length - 1) { e.preventDefault(); els[0].focus(); }
    }
  }
  Array.prototype.forEach.call(launch.querySelectorAll('.launch-btn'), function (b) {
    b.addEventListener('click', function () { closeLaunch(b.dataset.view); });
  });
  /* skip link: move focus without touching the address (a #main hash would read as a tool link) */
  document.getElementById('skip').addEventListener('click', function (e) { e.preventDefault(); document.getElementById('main').focus(); });
  window.addEventListener('hashchange', function () {
    var t = (location.hash || '').replace('#', '').split(/[,&;]/).map(function (x) { return x.trim().toLowerCase().replace(/^(lang|names)=/, ''); });
    var v = t.filter(function (x) { return map[x]; })[0];
    if (v) { if (!launch.hidden) closeLaunch(null); show(map[v]); }
    if (window.I18N) {
      if (t.indexOf('zh') >= 0 || t.indexOf('cn') >= 0) I18N.set('zh'); else if (t.indexOf('en') >= 0) I18N.set('en');
      if (t.indexOf('solfege') >= 0 || t.indexOf('sol') >= 0) I18N.setNames('solfege'); else if (t.indexOf('letter') >= 0) I18N.setNames('letter');
    }
  });
  /* Get the iPhone app (Trix, 1.59): Safari shows Apple's Smart App Banner (the apple-itunes-app meta, make_pwa.py); other
     browsers on an iPhone or iPad (Chrome, Firefox, Edge, in-app browsers such as WeChat) get this pill on the start screen */
  (function () {
    var ua = navigator.userAgent || '', ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    var other = /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|YaBrowser|DuckDuckGo|GSA\/|FBAN|FBAV|Instagram|Line\/|MicroMessenger|QQ\/|Weibo|Twitter|Snapchat/i.test(ua) || !/Safari\//.test(ua);
    var home = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
    var a = document.getElementById('launchApp');
    if (!a || !ios || !other || home || window.VTiOSApp) return;
    if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) I18N.put(document.getElementById('launchAppTxt'), 'vt.start.ipadapp.link.text');   /* an iPad asks for desktop sites (Macintosh) */
    a.hidden = false;
  })();
  function openLaunch(mark, from) {
    if (APP.syncDays) APP.syncDays();   /* up to date when the start screen comes back */
    lastFocus = from || document.activeElement;   /* Safari doesn't focus a clicked button */
    Array.prototype.forEach.call(launch.querySelectorAll('.launch-btn'), function (b) {   /* the tool in use, marked */
      if (mark && b.dataset.view === cur) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    launch.classList.toggle('switching', !!mark);
    launch.hidden = false;
    document.addEventListener('keydown', onKey);
    document.getElementById('launchCard').focus({ preventScroll: true });   /* a focus scroll would push the gear up (Hermes R11.1) */
  }
  /* switch tool (Trix): back to the start screen to pick another tool; Escape returns to this one */
  document.getElementById('switchTool').addEventListener('click', function () { if (APP.coach) APP.coach.interrupt(); openLaunch(true, this); });
  /* full screen (Trix 2026-12-29, a RedNote user: the 3D views want the whole screen): the browser's own full screen of
     the page; shown only where the browser has it (not iPhone Safari) and not in the phone apps, which are full already */
  (function () {
    var fb = document.getElementById('fullScreen'), de = document.documentElement;
    var app = !!(window.VTApp || window.VTiOSApp || window.VTQuest || (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.vt));
    if (app || !(document.fullscreenEnabled || document.webkitFullscreenEnabled) || !(de.requestFullscreen || de.webkitRequestFullscreen)) return;
    fb.hidden = false;
    function el() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
    function sync() {
      var on = !!el();
      fb.setAttribute('aria-pressed', on ? 'true' : 'false');
      de.classList.toggle('page-full', on);   /* the page's column widens to the screen (Trix) */
      window.dispatchEvent(new Event('resize'));
      I18N.put(fb, on ? 'vt.common.exitfullscreen.button.aria' : 'vt.common.fullscreen.button.aria', null, 'aria');
      I18N.put(fb, on ? 'vt.common.exitfullscreen.button.title' : 'vt.common.fullscreen.button.title', null, 'title');
    }
    fb.addEventListener('click', function () {
      try {
        var r = el() ? (document.exitFullscreen || document.webkitExitFullscreen).call(document) : (de.requestFullscreen || de.webkitRequestFullscreen).call(de);
        if (r && r.catch) r.catch(function () {});
      } catch (e) {}
    });
    ['fullscreenchange', 'webkitfullscreenchange'].forEach(function (ev) { document.addEventListener(ev, sync); });
  })();
  if (window.VTQuest) ['launchVr', 'vrMore'].forEach(function (id) { var e = document.getElementById(id); if (e) e.hidden = true; });   /* inside Violin Toolkit VR itself: no advert for it */
  /* the Android app's Back key (APP.back, below): the start screen as a page to go back to, and whether it is the first one */
  APP.openLaunch = function () { if (APP.coach) APP.coach.interrupt(); openLaunch(true, document.getElementById('switchTool')); };
  APP.launchState = function () { return launch.hidden ? '' : launch.classList.contains('switching') ? 'switching' : 'start'; };
  if (!map[h]) openLaunch();
  document.documentElement.classList.remove('booting');

  /* Privacy policy (Trix): its version is its date (src/PP_VERSION, stamped into this page as data-pp). Before the
     app is used, and again whenever that date is newer than the one accepted, a screen asks for agreement: it sits
     above everything, the page behind is inert, no Escape, no tap-outside; Accept stores the date (localStorage
     violin-pp), Decline leaves the app closed with Accept still offered. The page's own date needs no request, so
     it works offline; the update check also passes on the date in version.json (pp), so a newer policy on the
     site is noticed without an extra request. #pp=reset in the address clears the acceptance for this visit
     (for testing; not a visible control). If storage is unavailable the screen shows once per launch. */
  var PPV = document.documentElement.getAttribute('data-pp') || '';
  /* the fully offline iPhone app (window.VTOffline, iOS/prepare_web.sh) has its own summary: it goes online only to
     ask the App Store for a newer version (Trix, 2026-12-23) */
  if (window.VTOffline) I18N.put(document.getElementById('ppText'), 'vt.settings.ppiphoneoffline.para.text');
  /* the content pack's date (published without an app release, src/publish_content.py): a newer one counts from the
     launch that uses that content, together with its summary wording (Trix, 2026-12-14) */
  if (window.VTContent && VTContent.pp > PPV) PPV = VTContent.pp;
  try { var ppDue = localStorage.getItem('violin-pp-due') || ''; if (/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(ppDue) && ppDue > PPV) PPV = ppDue; } catch (e) {}   /* asked once already, not yet accepted: ask at every launch */
  var pp = document.getElementById('pp'), ppTitle = document.getElementById('ppTitle'), ppMsg = document.getElementById('ppMsg');
  var ppMem = null, ppSeen = false, ppDate = '', ppInert = [], ppBack = null, ppView = false;   /* ppView: opened from Settings to read, nothing to agree */
  function ppGet() { try { return localStorage.getItem('violin-pp') || ''; } catch (e) { return ppMem || ''; } }
  function ppPut(v) { ppMem = v; try { localStorage.setItem('violin-pp', v); } catch (e) {} }
  if (/(?:^|[#,&;])pp=reset(?=$|[,&;])/i.test(location.hash)) { try { localStorage.removeItem('violin-pp'); } catch (e) {} }
  function ppState() {
    var a = ppGet(), el = document.getElementById('ppState');
    if (el) el.textContent = a ? 'Accepted ' + a : 'Not accepted';
  }
  function ppKey(e) {
    if (pp.hidden || !document.getElementById('tvQr').hidden) return;   /* the policy link's QR code (TV) is on top: its keys */
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (ppView) ppClose(); return; }   /* asking: no way round it */
    if (e.key === 'Tab') {
      var els = ppView ? [document.getElementById('ppLink'), document.getElementById('ppDone')] : [document.getElementById('ppLink'), document.getElementById('ppNo'), document.getElementById('ppYes')];
      var i = els.indexOf(document.activeElement);
      e.preventDefault(); e.stopPropagation();
      els[(i + (e.shiftKey ? els.length - 1 : 1) + els.length) % els.length].focus();
    }
  }
  function ppOpen(date, updated, view) {
    ppDate = date; ppView = !!view; if (!view) ppSeen = true;
    document.getElementById('ppAsk').hidden = ppView; document.getElementById('ppDone').hidden = !ppView;
    I18N.put(ppTitle, updated ? 'vt.settings.privacypolicyupdated.title.text' : 'vt.settings.privacypolicy.text');
    document.getElementById('ppDate').textContent = 'Last updated ' + date;
    ppMsg.hidden = true;
    if (APP.coach) APP.coach.interrupt();
    ppBack = document.activeElement;
    ppInert = Array.prototype.filter.call(document.body.children, function (el) { return el !== pp && !el.inert; });
    ppInert.forEach(function (el) { el.inert = true; });
    pp.hidden = false;
    window.addEventListener('keydown', ppKey, true);
    ppTitle.focus();
  }
  function ppClose() {
    pp.hidden = true;
    window.removeEventListener('keydown', ppKey, true);
    ppInert.forEach(function (el) { el.inert = false; }); ppInert = [];
    if (!launch.hidden) { try { document.getElementById('launchCard').focus({ preventScroll: true }); } catch (e) {} }
    else if (ppBack && ppBack.focus) { try { ppBack.focus(); } catch (e) {} }
    if (APP.coach) APP.coach.maybe(cur);   /* the tips tour waited for this */
    if (APP.autoCheck) setTimeout(APP.autoCheck, 300);   /* the update check waited for this too (Hermes F44) */
  }
  document.getElementById('ppYes').addEventListener('click', function () { ppPut(ppDate); ppState(); ppClose(); });
  document.getElementById('ppNo').addEventListener('click', function () {
    ppMsg.textContent = 'The app needs your agreement to the privacy policy to run.'; ppMsg.hidden = false;
  });
  document.getElementById('ppLink').addEventListener('click', function (e) {   /* offline: say so rather than open a dead page */
    if (navigator.onLine === false) { e.preventDefault(); ppMsg.textContent = 'You are offline. The full policy opens when you are online; the summary above covers it.'; ppMsg.hidden = false; }
  });
  /* Settings > Help > Report an issue (Trix): GitHub's new-issue form, with the version and kind of app filled in and the device's
     random id (nothing personal; the user sees it all before sending) */
  document.getElementById('reportIssue').addEventListener('click', function () {
    var kind = window.VTPlay ? 'Android app (Google Play)' : window.VTiOSApp ? 'iPhone app' : location.hostname === 'appassets.androidplatform.net' ? 'Android app (website download)' : (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone ? 'Installed web app' : 'Website';
    var v = document.getElementById('verBtn').getAttribute('data-version') || '', bd = document.getElementById('verBtn').getAttribute('data-build') || '';   /* Hermes F58 */
    var zh = window.I18N && I18N.lang === 'zh', tpl = zh   /* a template that says the issue is public (Trix) */
      ? '发生了什么：\\n\\n你期望的结果：\\n\\n（公开问题——请不要写姓名、邮箱或其他个人信息。）'
      : 'What happened:\\n\\nWhat you expected:\\n\\n(Public issue — please don\\'t include names, e-mail addresses or other personal details.)';
    var id = APP.installId ? APP.installId() : '';   /* the random id the version check sends (Trix): lets an issue be matched to its device's checks; made now if no check has yet; none without storage */
    this.href = 'https://github.com/trix69/violin-toolkit/issues/new?body=' + encodeURIComponent(tpl + '\\n\\n---\\nViolin Toolkit ' + v + (bd ? ' (' + bd + ')' : '') + ', ' + kind
      + (id ? '\\n' + (zh ? '设备 ID（本设备生成的随机数）：' : 'Device ID (a random number made on this device): ') + id : ''));
  }, true);
  /* any link that leaves the app asks first (Trix): what opens and where; Google Play and the App Store go straight
     there (the store is where the app lives). Our own site's pages, read in the website, are not leaving it. Links
     only; the update window's Download / store buttons are their own confirmation */
  (function () {
    var box = document.getElementById('extAsk'), go = document.getElementById('extAskGo'), no = document.getElementById('extAskCancel'), pass = false, link = null, back = null;
    /* on a TV (Trix, 2026-12-15): the link's QR code, to open on a phone; Report an issue also lists what to put in it */
    var QR = /*TVQR*/null, qBox = document.getElementById('tvQr'), qBack = null;
    var qInert = false;   /* the privacy screen makes the rest of the page inert: this window too, while it shows over it */
    function qClose() { qBox.hidden = true; if (qInert) { qBox.inert = true; qInert = false; } try { qBack && qBack.focus(); } catch (x) {} }
    document.getElementById('tvQrDone').addEventListener('click', qClose);
    qBox.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); qClose(); } });
    function tvQr(a, u) {
      var key = u.origin + u.pathname, q = QR[key], zh = window.I18N && I18N.lang === 'zh', msg = document.getElementById('tvQrMsg');
      document.getElementById('tvQrCode').innerHTML = q ? '<svg viewBox="-4 -4 ' + (q.n + 8) + ' ' + (q.n + 8) + '" role="img" aria-label="QR code"><path fill="#000" d="' + q.d + '"/></svg>' : '';
      document.getElementById('tvQrCode').hidden = !q;
      document.getElementById('tvQrUrl').textContent = (q ? key : u.href).replace(/^https:\/\//, '');
      msg.hidden = a.id !== 'reportIssue';
      if (a.id === 'reportIssue') {
        var vb = document.getElementById('verBtn'), v = vb.getAttribute('data-version') || '', bd = vb.getAttribute('data-build') || '', id = APP.installId ? APP.installId() : '';
        msg.textContent = (zh ? '请在问题中注明：' : 'Please include in your issue: ') + 'Violin Toolkit ' + v + (bd ? ' (' + bd + ')' : '') + ', Android TV'
          + (id ? (zh ? '，设备 ID：' : ', Device ID: ') + id : '') + (zh ? '。这是公开页面，请不要写个人信息。' : '. The page is public, so leave out personal details.');
      }
      if (qBox.inert) { qBox.inert = false; qInert = true; }
      qBack = a; qBox.hidden = false; document.getElementById('tvQrDone').focus();
    }
    function exempt(u) { return /^(market|itms-apps):/.test(u.protocol) || /(^|\\.)play\\.google\\.com$/.test(u.hostname) || /(^|\\.)apps\\.apple\\.com$/.test(u.hostname); }
    function close(open) {
      box.hidden = true; window.removeEventListener('keydown', key, true);
      var a = link; link = null;
      if (open && a) { pass = true; try { a.click(); } finally { pass = false; } }
      try { back && back.focus(); } catch (e) {}
    }
    function key(e) {
      if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); close(false); }
      else if (e.key === 'Tab') { e.stopPropagation(); e.preventDefault(); (document.activeElement === go ? no : go).focus(); }
    }
    go.addEventListener('click', function () { close(true); });
    no.addEventListener('click', function () { close(false); });
    box.addEventListener('click', function (e) { if (e.target === box) close(false); });
    document.addEventListener('click', function (e) {
      if (pass || e.defaultPrevented || e.button) return;
      var a = e.target.closest && e.target.closest('a[href]');
      if (!a) return;
      var u; try { u = new URL(a.href, location.href); } catch (x) { return; }
      if (APP.onTV() && /^https?:$/.test(u.protocol) && u.origin !== location.origin) { e.preventDefault(); e.stopPropagation(); tvQr(a, u); return; }
      if (exempt(u) || a.id === 'ppLink') return;   /* the privacy screen's own policy link opens straight away (Hermes F60: the ask sat behind that screen) */
      if (!/^https?:$/.test(u.protocol) || u.origin === location.origin) return;   /* in-page, blob, our own site in the website */
      if (navigator.onLine === false) return;   /* the link's own handler says it is offline */
      e.preventDefault(); e.stopPropagation();
      link = a; back = a;
      var zh = window.I18N && I18N.lang === 'zh', host = u.hostname.replace(/^www\\./, '');
      document.getElementById('extAskMsg').textContent = a.id === 'reportIssue'   /* Report an issue: say the page is public (Trix) */
        ? (zh ? 'GitHub——应用之外的公开页面（发帖需要免费的 GitHub 账户）。任何人都能看到你写的内容，请不要写姓名、邮箱或其他个人信息。' : 'GitHub — a public page outside the app (you need a free GitHub account to post). Anyone can read what you write, so leave out names, e-mail addresses and anything else personal.')
        : (zh ? '将在浏览器中打开“' + host + '”。' : '“' + host + '” opens in your browser.');
      box.hidden = false; window.addEventListener('keydown', key, true); go.focus();
    }, true);
  })();
  document.getElementById('ppShow').addEventListener('click', function () {   /* Settings > Help: read it again; asks only if not yet agreed */
    var a = ppGet(); ppOpen(a > PPV ? a : PPV, false, a >= PPV);
  });
  document.getElementById('ppDone').addEventListener('click', function () { ppClose(); });
  pp.addEventListener('click', function (e) { if (ppView && e.target === pp) ppClose(); });
  /* the update check hands over the site's policy date (version.json pp): a newer one than accepted asks again, once */
  APP.ppRemote = function (d) {
    if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(d || '') || d <= PPV || ppGet() >= d || !pp.hidden || ppSeen) return;
    /* with the automatic check on, the content download brings the date and the new summary for the next launch: ask
       then, with the new words; without it (no content downloads) ask now, the full policy a link away */
    if (APP.autoUpd && window.VTContent && VTContent.check) return;
    try { localStorage.setItem('violin-pp-due', d); } catch (e) {}
    ppOpen(d, true);
  };
  APP.ppAsk = function (d) {   /* a content pack this app cannot use carried a newer date: ask now */
    if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(d || '') || d <= PPV || ppGet() >= d || !pp.hidden || ppSeen) return;
    try { localStorage.setItem('violin-pp-due', d); } catch (e) {}
    ppOpen(d, true);
  };
  APP.ppOpen = function () { return !pp.hidden; };
  ppState();
  if (PPV && ppGet() < PPV) ppOpen(PPV, !!ppGet());
})();
"""

init_js = '''<script>
document.documentElement.classList.add('booting');   /* the tools stay out of sight until the start screen (or the tool in the link) is up (Trix) */
/* CSS color-mix() needs Chrome 111 / Safari 16.2. Older Android WebViews (the app runs from Android 7) don't know it, and as
   it is always written with var(), each such declaration resets instead of being skipped: staff lines and ledger lines vanished,
   backgrounds turned see-through (RedNote user, 2026-12-11). There, each color-mix(in srgb, A p%, B q%) becomes its heavier
   colour: mostly A gives A, a faint tint over transparent gives transparent; a weight written as var() counts as 0. */
(function () {
  var T = 'color-mix(';
  if (!window.CSS || !CSS.supports || CSS.supports('color', T + 'in srgb, red, blue)')) return;
  function parts(s) { var out = [], d = 0, from = 0; for (var i = 0; i < s.length; i++) { var c = s[i]; if (c === '(') d++; else if (c === ')') d--; else if (c === ',' && !d) { out.push(s.slice(from, i).trim()); from = i + 1; } } out.push(s.slice(from).trim()); return out; }
  function side(p) { var m = /^(.*\S)\s+(-?[\d.]+%|var\([^()]*\))$/.exec(p); return m ? { c: m[1], w: /%$/.test(m[2]) ? parseFloat(m[2]) : 0 } : { c: p, w: null }; }
  function mix(v) {
    var i, n = 0;
    while ((i = v.indexOf(T)) >= 0 && n++ < 50) {
      var d = 0, j = i + T.length;
      for (; j < v.length; j++) { var ch = v[j]; if (ch === '(') d++; else if (ch === ')') { if (!d) break; d--; } }
      var p = parts(v.slice(i + T.length, j)), a = side(p[1] || ''), b = side(p[2] || '');
      var wa = a.w === null ? (b.w === null ? 50 : 100 - b.w) : a.w, wb = b.w === null ? 100 - wa : b.w;
      v = v.slice(0, i) + (wa >= wb ? a.c : b.c) + v.slice(j + 1);
    }
    return v;
  }
  function walk(rules) {
    for (var r = 0; r < rules.length; r++) {
      var x = rules[r], st = x.style;
      if (st && st.cssText.indexOf(T) >= 0) {   /* from the rule's text: a shorthand with var() (background: …) doesn't show in its longhands */
        var fix = [];
        st.cssText.split(';').forEach(function (dcl) { var c = dcl.indexOf(':'); if (c < 0 || dcl.indexOf(T) < 0) return; var pn = dcl.slice(0, c).trim(), pv = dcl.slice(c + 1).trim(), imp = /!important$/.test(pv); fix.push([pn, mix(pv.replace(/\s*!important$/, '')), imp ? 'important' : '']); });
        fix.forEach(function (q) { st.setProperty(q[0], q[1], q[2]); });
      }
      if (x.cssRules) walk(x.cssRules);
    }
  }
  function run() { for (var s = 0; s < document.styleSheets.length; s++) { try { walk(document.styleSheets[s].cssRules); } catch (e) {} } }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
  window.VT_mixFallback = mix;   /* for tools/test/old-css.js */
})();
</script>
<script>
(function () {
  var ACC = ['teal', 'sage', 'slate', 'violet', 'classic'], mode = 'light', acc = 'teal';   /* new users start in light; a saved choice wins */
  try {
    var s = JSON.parse(localStorage.getItem('violin-theme') || '{}');
    if (['light', 'dark', 'auto'].indexOf(s.mode) >= 0) mode = s.mode;
    if (ACC.indexOf(s.accent) >= 0) acc = s.accent;
  } catch (e) {}
  var root = document.documentElement;
  try {
    var hl = (location.hash || '').toLowerCase().match(/(?:^|[#,&;])(?:lang=)?(zh|cn|en)(?=$|[,&;])/);
    window.HASH_LANG = hl ? (hl[1] === 'en' ? 'en' : 'zh') : null;
    window.HASH_NAMES = /(?:^|[#,&;])(?:names=)?(solfege|sol|letter)(?=$|[,&;])/i.test(location.hash) ? (/solfege|sol/i.test(location.hash.replace(/letter/i, '')) ? 'solfege' : 'letter') : null;
    if ((window.HASH_LANG || localStorage.getItem('violin-lang')) === 'zh') root.setAttribute('lang', 'zh-CN');
  } catch (e) {}
  window.THEME = {
    mode: mode, accent: acc,
    apply: function (save) {   /* save only a choice made in Settings, not the default (Hermes F12) */
      if (this.mode === 'auto') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', this.mode);
      root.setAttribute('data-accent', this.accent);
      if (save) try { localStorage.setItem('violin-theme', JSON.stringify({ mode: this.mode, accent: this.accent })); } catch (e) {}
      this.bar();
    },
    /* the phone's status bar takes the page background, so it matches light/dark */
    bar: function () {
      var m = document.querySelector('meta[name="theme-color"]');
      if (!m) { m = document.createElement('meta'); m.name = 'theme-color'; document.head.appendChild(m); }
      var bg = getComputedStyle(root).getPropertyValue('--bg').trim();
      if (bg) m.content = bg;
    }
  };
  try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () { window.THEME.bar(); }); } catch (e) {}
  window.THEME.apply();
})();
</script>
'''

import base64
LATIN = ('U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,'
         'U+2000-206F,U+2074,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD')
def face(family, file, weight):
    data = base64.b64encode(open(SP + 'fonts/' + file, 'rb').read()).decode()
    return ("@font-face { font-family: '%s'; font-style: normal; font-weight: %s; font-display: swap;\n"
            "  src: url(data:font/woff2;base64,%s) format('woff2'); unicode-range: %s; }\n" % (family, weight, data, LATIN))
# fonts live in src/fonts (SIL Open Font License, see OFL.txt) and are inlined, so nothing is fetched from Google
font_faces = (face('DM Sans', 'dm-sans-latin-wght-normal.woff2', '100 1000') + face('Outfit', 'outfit-latin-wght-normal.woff2', '100 900')
              + face('DM Mono', 'dm-mono-latin-400-normal.woff2', '400') + face('DM Mono', 'dm-mono-latin-500-normal.woff2', '500'))
# raised ordinal letters (1ˢᵗ 2ⁿᵈ 3ʳᵈ 4ᵗʰ): on iOS system-ui and Helvetica Neue Medium have none (? boxes), Helvetica Neue regular has them; one face for every weight
font_faces += ("@font-face { font-family: 'VT Ord'; font-style: normal; font-weight: 100 1000; src: local('HelveticaNeue'), local('Helvetica Neue');\n"
               "  unicode-range: U+02B0-02FF, U+1D2C-1DBF, U+2070-209F; }\n")

head = f"""<title>Violin Toolkit</title>
<meta name="claude:viewport-fit-sides" content="cover">
<style>
{font_faces}</style>
"""

ICON_BOARD = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 3h11"/><path d="M8.4 3.5L7.2 21M10.8 3.5l-.5 17.5M13.2 3.5l.5 17.5M15.6 3.5L16.8 21" opacity=".7"/><path d="M7.7 11h8.6M7.3 17h9.4" opacity=".7"/><circle cx="10.8" cy="7.3" r="1.3" fill="currentColor"/><circle cx="15.6" cy="14" r="1.3" fill="currentColor"/></svg>'
ICON_MET = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.2 3h5.6l3.4 18H5.8z"/><path d="M12 17.5L15.6 6.5"/><circle cx="14.2" cy="10.6" r="1.2" fill="currentColor"/><path d="M8 21h8" opacity=".0"/></svg>'
ICON_SWITCH = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.8"/></svg>'
ICON_FULL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="fs-in" d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/><path class="fs-out" d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5"/></svg>'
ICON_SET = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>'
ICON_SYM = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 5.5c3-1.2 6-1 8.5.8 2.5-1.8 5.5-2 8.5-.8v13.2c-3-1.2-6-1-8.5.8-2.5-1.8-5.5-2-8.5-.8z"/><path d="M12 6.3v13.2"/><path d="M16.2 9v5.2"/><ellipse cx="15.2" cy="14.4" rx="1.3" ry="1" fill="currentColor"/></svg>'
ICON_STR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 3v18M11 3v18M13.5 3v18M16 3v18"/><path d="M6 16.5h12.5"/><path d="M4 21h16"/></svg>'
ICON_PA = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="2.5" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0"/><path d="M12 17.5v4"/><path d="M8.5 21.5h7"/></svg>'
ICON_TRANS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8.5h11M3 12h11M3 15.5h11"/><ellipse cx="6.5" cy="15.5" rx="1.9" ry="1.4" fill="currentColor"/><path d="M18.5 4v9"/><path d="M15.8 6.7l2.7-2.7 2.7 2.7"/><path d="M18.5 20v-4"/><path d="M15.8 17.3l2.7 2.7 2.7-2.7"/></svg>'
ICON_FING = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5h8.5l3.5 3.5v13.5H6z"/><path d="M14.5 3.5V7H18"/><path d="M8.5 14h7M8.5 17h7"/><text x="8.3" y="11.6" font-size="5" font-weight="700" fill="currentColor" stroke="none" font-family="sans-serif">1 3</text></svg>'
ICON_MIDI = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 17.5V5.5l10-2v12"/><ellipse cx="6.6" cy="17.6" rx="2.6" ry="2" fill="currentColor"/><ellipse cx="16.6" cy="15.6" rx="2.6" ry="2" fill="currentColor"/><path d="M9 9.5l10-2"/></svg>'
ICON_TUNER = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 17.5a8.5 8.5 0 0 1 17 0"/><path d="M12 17.5l3.6-7"/><circle cx="12" cy="17.5" r="1.2"/><path d="M12 5.8v1.8M5.6 9l1.3 1.2M18.4 9l-1.3 1.2"/></svg>'

PA_TAB = '      <button type="button" class="tab" data-view="playalong" aria-label="Play-along" title="Play-along">' + ICON_PA + '</button>' if PA_ON else ''
PA_TILE = '      <button type="button" class="launch-btn" data-view="playalong">' + ICON_PA + '<b>Play-along</b><span>Play a piece to the microphone, see each bar</span></button>' if PA_ON else ''
markup = f"""
<div class="shell" id="shell" data-view="board">
  <a class="skip" href="#main" id="skip" data-vt="vt.common.skipcontent.link.text">Skip to content</a>
  <header class="appbar">
    <div id="ttl-board">
      <h1 data-vt="vt.common.fingerboard.text"><span class="ttl-ico">{ICON_BOARD}</span>Fingerboard</h1>
      <p class="appsub" id="sub">G major · first position</p>
    </div>
    <div id="ttl-tuner" hidden>
      <h1 data-vt="vt.common.tuner.text"><span class="ttl-ico">{ICON_TUNER}</span>Tuner</h1>
      <p class="appsub">G · D · A · E</p>
    </div>
    <div id="ttl-metronome" hidden>
      <h1 data-vt="vt.common.metronome.text"><span class="ttl-ico">{ICON_MET}</span>Metronome</h1>
      <p class="appsub" id="ttl-metronome-sub">80 BPM · 4/4</p>
    </div>
    <div id="ttl-symbols" hidden>
      <h1 data-vt="vt.common.symbols.text"><span class="ttl-ico">{ICON_SYM}</span>Symbols</h1>
      <p class="appsub" data-vt="vt.common.tapmeaning.para.text">Tap for the meaning</p>
    </div>
    <div id="ttl-strings" hidden>
      <h1 data-vt="vt.common.strings.text"><span class="ttl-ico">{ICON_STR}</span>Strings</h1>
      <p class="appsub" data-vt="vt.common.practicetimestringwear.para.text">Practice time and string wear</p>
    </div>
    <div id="ttl-midi" hidden>
      <h1 data-vt="vt.common.midiplayer.text"><span class="ttl-ico">{ICON_MIDI}</span>MIDI Player</h1>
      <p class="appsub" id="ttl-midi-sub"></p>
    </div>
    <div id="ttl-playalong" hidden>
      <h1 data-vt="vt.common.playalong.title.text"><span class="ttl-ico">{ICON_PA}</span>Play-along</h1>
      <p class="appsub" id="ttl-playalong-sub" data-vt="vt.common.playpieceseeeachbar.para.text">Play the piece · see each bar</p>
    </div>
    <div id="ttl-transpose" hidden>
      <h1 data-vt="vt.common.transpose.text"><span class="ttl-ico">{ICON_TRANS}</span>Transpose</h1>
      <p class="appsub" data-vt="vt.transpose.sub.para.text">Move a tune to another key · preview</p>
    </div>
    <div id="ttl-fingering" hidden>
      <h1 data-vt="vt.common.fingerings.text"><span class="ttl-ico">{ICON_FING}</span>Fingerings</h1>
      <p class="appsub" data-vt="vt.common.automaticfingeringspdf.para.text">Automatic fingerings · PDF</p>
    </div>
    <nav class="tabs" aria-label="Tools" data-vt-aria="vt.common.tools.aria">
      <button type="button" class="tab" data-view="tuner" aria-label="Tuner" title="Tuner" data-vt-title="vt.common.tuner.button.title" data-vt-aria="vt.common.tuner.aria">{ICON_TUNER}</button>
      <button type="button" class="tab" data-view="board" aria-current="page" aria-label="Fingerboard" title="Fingerboard" data-vt-title="vt.common.fingerboard.button.title" data-vt-aria="vt.common.fingerboard.button.aria">{ICON_BOARD}</button>
      <button type="button" class="tab" data-view="metronome" aria-label="Metronome" title="Metronome" data-vt-title="vt.common.metronome.button.title" data-vt-aria="vt.common.metronome.aria">{ICON_MET}</button>
      <button type="button" class="tab" data-view="midi" aria-label="MIDI Player" title="MIDI Player" data-vt-title="vt.common.midiplayer.button.title" data-vt-aria="vt.common.midiplayer.button.aria">{ICON_MIDI}</button>
      <button type="button" class="tab" data-view="fingering" aria-label="Fingerings" title="Fingerings" data-vt-title="vt.common.fingerings.button.title" data-vt-aria="vt.common.fingerings.aria">{ICON_FING}</button>
      <button type="button" class="tab" data-view="transpose" aria-label="Transpose" title="Transpose" data-vt-title="vt.common.transpose.button.title" data-vt-aria="vt.common.transpose.aria">{ICON_TRANS}</button>
      <button type="button" class="tab" data-view="strings" aria-label="Strings" title="Strings" data-vt-title="vt.common.strings.button.title" data-vt-aria="vt.common.strings.button.aria">{ICON_STR}</button>
      <button type="button" class="tab" data-view="symbols" aria-label="Symbols" title="Symbols" data-vt-title="vt.common.symbols.button.title" data-vt-aria="vt.common.symbols.button.aria">{ICON_SYM}</button>
{PA_TAB}
      <button type="button" class="tab" id="switchTool" aria-label="Switch tool" title="Switch tool" aria-haspopup="dialog" data-vt-title="vt.common.switchtool.button.title" data-vt-aria="vt.common.switchtool.button.aria">{ICON_SWITCH}</button>
      <button type="button" class="tab" id="fullScreen" hidden aria-pressed="false" aria-label="Full screen" title="Full screen" data-vt-title="vt.common.fullscreen.button.title" data-vt-aria="vt.common.fullscreen.button.aria">{ICON_FULL}</button>
      <button type="button" class="tab tab-set" id="openSettings" aria-label="Settings" title="Settings" aria-haspopup="dialog" data-vt-title="vt.common.settings.button.title" data-vt-aria="vt.common.settings.button.aria">{ICON_SET}</button>
    </nav>
  </header>

  <main id="main" tabindex="-1">
  <section id="view-playalong" aria-label="Play-along" hidden data-vt-aria="vt.common.playalong.aria">
{pa_html}
  </section>

  <section id="view-midi" aria-label="MIDI player" hidden data-vt-aria="vt.common.midiplayer.aria">
{midi_html}
  </section>

  <section id="view-fingering" aria-label="Fingerings" hidden data-vt-aria="vt.common.fingerings.aria">
{fing_html}
  </section>

  <section id="view-transpose" aria-label="Transpose" hidden data-vt-aria="vt.common.transpose.aria">
{trans_html}
  </section>

  <section id="view-board" aria-label="Violin fingerboard" data-vt-aria="vt.common.violinfingerboard.aria">
{b_main}
  </section>

  <section id="view-metronome" aria-label="Metronome" hidden data-vt-aria="vt.common.metronome.aria">
{met_html}
  </section>

  <section id="view-symbols" aria-label="Music symbols" hidden data-vt-aria="vt.common.musicsymbols.aria">
{sym_html}
  </section>

  <section id="view-strings" aria-label="String tracker" hidden data-vt-aria="vt.common.stringtracker.aria">
{str_html}
  </section>

  <section id="view-tuner" aria-label="Violin tuner" hidden data-vt-aria="vt.common.violintuner.aria">
    <div class="wrap">
{t_body}
    </div>
  </section>
  </main>

</div>

<div class="beat-flash" id="beatFlash" aria-hidden="true"></div>
<div class="coach" id="coach" hidden>
  <div class="coach-hole" id="coachHole"></div>
  <div class="coach-tip" id="coachTip" role="dialog" aria-modal="true" aria-labelledby="coachTitle" aria-describedby="coachText">
    <span class="coach-arrow" id="coachArrow" aria-hidden="true"></span>
    <p class="coach-step" id="coachStep"></p>
    <h2 id="coachTitle"></h2>
    <p id="coachText"></p>
    <div id="coachPic" hidden></div>
    <div class="coach-btns"><button type="button" class="coach-skip" id="coachSkip" data-vt="vt.common.skip.button.text">Skip</button><button type="button" class="coach-next" id="coachNext" data-vt="vt.common.next.button.text">Next</button></div>
  </div>
</div>

<div class="sheet" id="sheet" role="dialog" aria-modal="true" aria-labelledby="sheetTitle" hidden>
  <div class="sheet-card" id="sheetCard" tabindex="-1">
    <h2 id="sheetTitle" data-vt="vt.settings.settings.title.text">Settings</h2>
    <h3 id="lblLang" data-vt="vt.settings.language.title.text">Language</h3>
    <div class="segc two" role="radiogroup" aria-labelledby="lblLang" id="segLang">
      <button type="button" role="radio" aria-checked="false" data-lang="en">English</button>
      <button type="button" role="radio" aria-checked="false" data-lang="zh">中文</button>
    </div>
    <h3 id="lblOff" data-vt="vt.settings.offline.title.text">Offline</h3>
    <button type="button" class="howto-btn" id="openHowto" aria-haspopup="dialog"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M12 8v6m0 0l-2.5-2.5M12 14l2.5-2.5"/><path d="M11 18.5h2"/></svg><span data-vt="vt.settings.useofflinephonetablet.text">Use offline on your phone or tablet</span></button>
    <h3 id="lblNames" data-vt="vt.settings.notenames.title.text">Note names</h3>
    <div class="segc two" role="radiogroup" aria-labelledby="lblNames" id="segNames">
      <button type="button" role="radio" aria-checked="false" data-names="letter" data-vt="vt.settings.pitchnames.button.text">Pitch names</button>
      <button type="button" role="radio" aria-checked="false" data-names="solfege" data-vt="vt.settings.solfge.button.text">Solfège</button>
    </div>
    <h3 id="lblA4" data-vt="vt.settings.tuningpitch.title.text">Tuning pitch <span class="nc">(A<sub class="oc">4</sub>)</span></h3>
    <div class="segc six" role="radiogroup" aria-labelledby="lblA4" id="segA4">
      <button type="button" role="radio" aria-checked="false" data-a4="415" translate="no">415</button>
      <button type="button" role="radio" aria-checked="false" data-a4="430" translate="no">430</button>
      <button type="button" role="radio" aria-checked="false" data-a4="440" translate="no">440</button>
      <button type="button" role="radio" aria-checked="false" data-a4="442" translate="no">442</button>
      <button type="button" role="radio" aria-checked="false" data-a4="443" translate="no">443</button>
      <button type="button" class="a4more" id="a4More" aria-haspopup="dialog" aria-pressed="false" translate="no">More</button>
    </div>
    <p class="a4name" id="a4Name" translate="no" aria-live="polite"></p>
    <h3 id="lblTemper" data-vt="vt.common.intonation.text">Intonation</h3>
    <div class="segc" role="radiogroup" aria-labelledby="lblTemper" id="segTemper">
      <button type="button" role="radio" aria-checked="false" data-temper="equal" data-vt="vt.common.equal.text">Equal</button>
      <button type="button" role="radio" aria-checked="false" data-temper="just" data-vt="vt.common.just.text">Just</button>
      <button type="button" role="radio" aria-checked="false" data-temper="pyth" data-vt="vt.common.pythagorean.text">Pythagorean</button>
    </div>
    <h3 id="lblFgLv" data-vt="vt.common.fingeringsshown.title.text">Fingerings shown</h3>
    <div class="segc fglv" role="radiogroup" aria-labelledby="lblFgLv" id="segFgLv">
      <button type="button" role="radio" aria-checked="false" data-lv="pitch-oct" id="fgLvA4" translate="no">Full + A4</button>
      <button type="button" role="radio" aria-checked="false" data-lv="medium" data-vt="vt.settings.medium.button.text">Medium</button>
      <button type="button" role="radio" aria-checked="false" data-lv="minimum" data-vt="vt.settings.minimum.button.text">Minimum</button>
      <button type="button" class="a4more" id="fgLvMore" aria-haspopup="dialog" aria-pressed="false" translate="no">More</button>
    </div>
    <p class="a4name" id="fgLvName" translate="no" aria-live="polite"></p>
    <h3 id="lblFgSz" data-vt="vt.settings.notesizepages.title.text">Note size on pages</h3>
    <div class="segc" role="radiogroup" aria-labelledby="lblFgSz" id="segFgSz">
      <button type="button" role="radio" aria-checked="false" data-sz="small" data-vt="vt.settings.small.button.text">Small</button>
      <button type="button" role="radio" aria-checked="true" data-sz="medium" data-vt="vt.settings.medium.button.text">Medium</button>
      <button type="button" role="radio" aria-checked="false" data-sz="large" data-vt="vt.settings.large.button.text">Large</button>
    </div>
    <h3 id="lblFlash" data-vt="vt.settings.beatflash.title.text">Beat flash</h3>
    <div class="segc two" role="radiogroup" aria-labelledby="lblFlash" id="segFlash">
      <button type="button" role="radio" aria-checked="false" data-flash="on" data-vt="vt.common.on.text">On</button>
      <button type="button" role="radio" aria-checked="false" data-flash="off" data-vt="vt.common.off.text">Off</button>
    </div>
    <h3 id="lblDial" hidden data-vt="vt.settings.dialclick.title.text">Dial click</h3>
    <div class="segc two" role="radiogroup" aria-labelledby="lblDial" id="segDial" hidden>
      <button type="button" role="radio" aria-checked="false" data-dial="on" data-vt="vt.common.on.text">On</button>
      <button type="button" role="radio" aria-checked="false" data-dial="off" data-vt="vt.common.off.text">Off</button>
    </div>
    <h3 id="lblUse" data-vt="vt.settings.practicetime.title.text">Practice time</h3>
    <button type="button" class="howto-btn" id="openUsage" aria-haspopup="dialog"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h16"/><path d="M7 16v-4"/><path d="M12 16V7"/><path d="M17 16v-6"/></svg><span class="use-days">Practised on 0 days</span></button>
    <h3 id="lblApp" data-vt="vt.settings.appearance.title.text">Appearance</h3>
    <div class="segc" role="radiogroup" aria-labelledby="lblApp" id="segApp">
      <button type="button" role="radio" aria-checked="false" data-mode="light" data-vt="vt.settings.light.button.text">Light</button>
      <button type="button" role="radio" aria-checked="false" data-mode="dark" data-vt="vt.settings.dark.button.text">Dark</button>
      <button type="button" role="radio" aria-checked="false" data-mode="auto" data-vt="vt.settings.automatic.button.text">Automatic</button>
    </div>
    <h3 id="lblCol" data-vt="vt.settings.colour.title.text">Colour</h3>
    <div class="swatches" role="radiogroup" aria-labelledby="lblCol" id="swatches">{swatch_html}</div>
    <h3 id="lblUpd" data-vt="vt.settings.automaticupdatecheck.title.text">Automatic update check</h3>
    <div class="segc two" role="radiogroup" aria-labelledby="lblUpd" id="segUpd">
      <button type="button" role="radio" aria-checked="false" data-upd="on" data-vt="vt.common.on.text">On</button>
      <button type="button" role="radio" aria-checked="false" data-upd="off" data-vt="vt.common.off.text">Off</button>
    </div>
    <h3 id="lblHelp" data-vt="vt.settings.help.title.text">Help</h3>
    <button type="button" class="howto-btn" id="ppShow" aria-haspopup="dialog"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l7 2.6v5.4c0 4.2-2.9 7.8-7 9-4.1-1.2-7-4.8-7-9V6.1z"/><path d="M9 12l2 2 4-4"/></svg><span data-vt="vt.settings.privacypolicy.text">Privacy policy</span></button>
    <a class="howto-btn" id="termsLink" href="https://trix69.github.io/violin-toolkit/docs/terms.html" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3.5h7l4 4V20.5H7z"/><path d="M14 3.5v4h4"/><path d="M9.5 12h6M9.5 15h6M9.5 18h4"/></svg><span data-vt="vt.settings.termsofuse.text">Terms of use</span></a>
    <button type="button" class="howto-btn" id="shopLink" aria-haspopup="dialog" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8.5 10.5V7.8a3.5 3.5 0 0 1 6.6-1.6"/></svg><span data-vt="vt.settings.shop.unlock.text">Unlock all songs</span></button>
    <p class="howto-sub" id="shopOwned" data-vt="vt.settings.shop.owned.text" hidden>Full version: every song is unlocked.</p>
    <a class="howto-btn" id="rateLink" href="https://apps.apple.com/app/id6840964711?action=write-review" target="_blank" rel="noopener noreferrer" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.8l2.5 5.2 5.7.8-4.1 4 1 5.6-5.1-2.7-5.1 2.7 1-5.6-4.1-4 5.7-.8z"/></svg><span data-vt="vt.settings.rateapp.text">Rate Violin Toolkit</span></a>
    <button type="button" class="howto-btn" id="openCredits" aria-haspopup="dialog"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 17.5V5.5l10-2v12"/><ellipse cx="6.6" cy="17.6" rx="2.6" ry="2"/><ellipse cx="16.6" cy="15.6" rx="2.6" ry="2"/></svg><span data-vt="vt.settings.scorecredits.text">Score credits</span></button>
    <button type="button" class="howto-btn" id="showTips"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.6 9.3a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.5v.6"/><path d="M12 16.8h.01"/></svg><span data-vt="vt.settings.showtipsagain.text">Show tips again</span></button>
    <a class="howto-btn" id="reportIssue" href="https://github.com/trix69/violin-toolkit/issues/new" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/></svg><span data-vt="vt.settings.reportissue.text">Report an issue</span></a>
    <div id="vrMore">
    <h3 id="lblVr" data-vt="vt.settings.morefromus.title.text">More from us</h3>
    <a class="howto-btn" id="vrLink" href="https://www.meta.com/experiences/app/1634122346447172/" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14a3 3 0 0 1 3 3v4a3 3 0 0 1-3 3h-3.2a2 2 0 0 1-1.7-1l-.6-1a1.7 1.7 0 0 0-3 0l-.6 1a2 2 0 0 1-1.7 1H5a3 3 0 0 1-3-3v-4a3 3 0 0 1 3-3z"/><circle cx="7.5" cy="12" r="1.6"/><circle cx="16.5" cy="12" r="1.6"/></svg><span data-vt="vt.settings.vrapp.link.text">Violin Toolkit VR · Meta Quest 3 / 3S</span></a>
    </div>
    <div class="pair" id="linkPair">
      <div>
      <h3 id="lblStar" data-vt="vt.settings.likeapp.title.text">Like this app?</h3>
      <a class="howto-btn" href="https://github.com/trix69/violin-toolkit" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z"/></svg><span data-vt="vt.settings.stargithub.text">Star on GitHub</span></a>
      </div>
      <div>
      <h3 id="lblSup" data-vt="vt.settings.support.title.text">Support</h3>
      <div class="support">
        <a class="support-btn" href="https://buymeacoffee.com/trinks" target="_blank" rel="noopener noreferrer"><span aria-hidden="true">☕</span><span data-vt="vt.settings.buymecoffee.text">Buy me a coffee</span></a>
        <img class="support-qr" alt="QR code for buymeacoffee.com/trinks" width="128" height="128" src="data:image/png;base64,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">
      </div>
      </div>
    </div>
    <button type="button" class="ver" id="verBtn" data-version="{app_version}"><span>Version {app_version}</span> · <span id="verMsg">Check for updates</span></button>
    <button type="button" class="sheet-done" id="sheetDone" data-vt="vt.settings.done.button.text">Done</button>
  </div>
</div>

<div class="sheet" id="howto" role="dialog" aria-modal="true" aria-labelledby="howtoTitle" hidden>
  <div class="sheet-card" id="howtoCard" tabindex="-1">
    <h2 id="howtoTitle" data-vt="vt.settings.useoffline.title.text">Use offline</h2>
    <div class="segc dev4" role="radiogroup" aria-label="Device" id="segDev">
      <button type="button" role="radio" aria-checked="false" data-dev="ios" data-vt="vt.settings.iphoneipad.button.text">iPhone / iPad</button>
      <button type="button" role="radio" aria-checked="false" data-dev="android" data-vt="vt.settings.android.button.text">Android</button>
      <button type="button" role="radio" aria-checked="false" data-dev="desktop" data-vt="vt.settings.macpc.button.text">Mac / PC</button>
      <button type="button" role="radio" aria-checked="false" data-dev="tv" data-vt="vt.settings.tv.button.text">TV</button>
    </div>
    <div id="howtoTv" hidden>   <!-- Android TVs and TV boxes (Trix, 2026-12-15): the APK from a USB drive, no internet on the TV -->
      <p class="howto-note" data-vt="vt.settings.tvinstallusbdrive.para.text">Android TVs and TV boxes: install the Android app (APK) from a USB drive. The TV needs no internet for this.</p>
      <a class="howto-btn apk-btn" href="https://trix69.github.io/violin-toolkit/apk/violin-toolkit-android.apk" download data-vt="vt.settings.downloadandroidappapk.link.text"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11"/><path d="M7.5 10.5L12 15l4.5-4.5"/><path d="M4.5 14.5v4a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-4"/></svg>Download the Android app (APK)</a>
      <ol class="howto-steps">
        <li><span data-vt="vt.settings.tvdownloadcopyusb.text">On a computer or phone, download the APK with the button above and copy it to a USB drive.</span></li>
        <li><span data-vt="vt.settings.tvallowunknownsources.text">On the TV, allow installs from unknown sources for its file manager: usually Settings, then Device Preferences, then Security &amp; restrictions. The names differ by brand.</span></li>
        <li><span data-vt="vt.settings.tvplugopenapk.text">Plug in the USB drive, open the APK in the TV’s file manager and choose Install.</span></li>
        <li><span data-vt="vt.settings.tvopenappslist.text">Open Violin Toolkit from the apps list. If it isn’t there, open it from Settings, then Apps.</span></li>
      </ol>
      <p class="howto-note" data-vt="vt.settings.tvremotemicnote.para.text">A mouse or an air-mouse remote is easiest; the remote’s arrow keys and OK also work. Most TVs have no microphone, so the tuner, Pitch Check and Play-along need a USB microphone.</p>
      <p class="howto-note" data-vt="vt.settings.tvappletvairplay.para.text">Apple TV: there is no Apple TV app. Use AirPlay instead: open Violin Toolkit on your iPhone or iPad, open Control Center, tap Screen Mirroring and choose the Apple TV. Turn the phone sideways for the MIDI player’s full screen. The phone still listens, so the tuner works too.</p>
    </div>
    <div id="howtoApk" hidden>   <!-- Android: Google Play first (public 2026-12-13, Trix), the APK for phones without Play, Chrome as the fallback below -->
      <p class="howto-note" data-vt="vt.settings.installappgoogleplay.para.text">Install the app from Google Play: it carries the whole toolkit and works offline from the start.</p>
      <a class="howto-btn apk-btn" id="playLink" href="https://play.google.com/store/apps/details?id=io.github.trix69.violintoolkit" target="_blank" rel="noopener noreferrer" data-vt="vt.settings.getgoogleplay.link.text"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11"/><path d="M7.5 10.5L12 15l4.5-4.5"/><path d="M4.5 14.5v4a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-4"/></svg>Get it on Google Play</a>
      <p class="howto-sub" data-vt="vt.settings.freeandroidlater.para.text">Free, for Android 7 or later.</p>
      <p class="howto-note" data-vt="vt.settings.nogoogleplaydownload.para.text">No Google Play on your phone? Download the app directly:</p>
      <a class="howto-btn apk-btn" id="apkLink" href="https://trix69.github.io/violin-toolkit/apk/violin-toolkit-android.apk" download data-vt="vt.settings.downloadandroidappapk.link.text"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11"/><path d="M7.5 10.5L12 15l4.5-4.5"/><path d="M4.5 14.5v4a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-4"/></svg>Download the Android app (APK)</a>
      <p class="howto-sub" data-vt="vt.settings.androidwillaskallow.para.text">Android will ask you to allow installs from your browser (Install unknown apps). Then open the downloaded file and tap Install.</p>
    </div>
    <div id="howtoIos" hidden>   <!-- iPhone: the App Store app first (live 2026-12-02, Trix), Safari Add to Home Screen as the fallback below -->
      <p class="howto-note" data-vt="vt.settings.installappappstore.para.text">Install the app from the App Store: it carries the whole toolkit and works offline from the start.</p>
      <a class="howto-btn apk-btn" id="iosLink" href="https://apps.apple.com/app/id6840964711" target="_blank" rel="noopener noreferrer" data-vt="vt.settings.getappstore.link.text"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11"/><path d="M7.5 10.5L12 15l4.5-4.5"/><path d="M4.5 14.5v4a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-4"/></svg>Get it on the App Store</a>
      <p class="howto-sub" data-vt="vt.settings.freeiphoneipadioslater.para.text">Free, for iPhone and iPad with iOS 16 or later.</p>
    </div>
    <p class="howto-alt" id="howtoAltIos" hidden data-vt="vt.settings.addwebsitehomescreen.para.text">Or add the website to your Home Screen from Safari:</p>
    <p class="howto-alt" id="howtoAlt" hidden data-vt="vt.settings.ifappwontinstalladd.para.text">If the app won’t install, add the website from Chrome instead:</p>
    <ol class="howto-steps" id="stepsIos" hidden>
      <li><span data-vt="vt.settings.openpagesafari.text">Open this page in Safari.</span></li>
      <li><span data-vt="vt.settings.tapsharebutton.text">Tap the Share button.</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3m0 0L8 7m4-4l4 4"/><path d="M7 10H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-1"/></svg></li>
      <li><span data-vt="vt.settings.scrolldowntapaddhome.text">Scroll down and tap Add to Home Screen.</span><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8.5v7M8.5 12h7"/></svg></li>
      <li><span data-vt="vt.settings.keepopenwebappswitched.text">Keep Open as Web App switched on, then tap Add.</span></li>
      <li><span data-vt="vt.settings.opennewhomescreenicon.text">Open it from the new Home Screen icon once while you have internet.</span></li>
    </ol>
    <ol class="howto-steps" id="stepsAndroid" hidden>
      <li><span data-vt="vt.settings.openpagechrome.text">Open this page in Chrome.</span></li>
      <li><span data-vt="vt.settings.tapmenubutton.text">Tap the menu button.</span><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="12" cy="19" r="1.2"/></svg></li>
      <li><span data-vt="vt.settings.tapinstallappaddhome.text">Tap Install app, or Add to Home screen.</span><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8.5v7M8.5 12h7"/></svg></li>
      <li><span data-vt="vt.settings.tapinstallconfirm.text">Tap Install to confirm.</span></li>
      <li><span data-vt="vt.settings.opennewicononcewhilehave.text">Open it from the new icon once while you have internet.</span></li>
    </ol>
    <ol class="howto-steps" id="stepsDesktop" hidden>
      <li><span data-vt="vt.settings.openpagechromeedge.text">Open this page in Chrome or Edge.</span></li>
      <li><span data-vt="vt.settings.clickinstalliconrightend.text">Click the install icon at the right end of the address bar.</span><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M12 7.5v6m0 0l-2.5-2.5M12 13.5l2.5-2.5"/><path d="M8 20.5h8"/></svg></li>
      <li><span data-vt="vt.settings.clickinstallconfirm.text">Click Install to confirm.</span></li>
      <li><span data-vt="vt.settings.opennewicononcewhileha2.text">Open it from its new icon once while you have internet.</span></li>
    </ol>
    <p class="howto-note" id="howtoNote" data-vt="vt.settings.afterfirstvisitalsoworks.para.text">After the first visit, it also works offline.</p>
    <p class="howto-note" id="howtoDesk" hidden data-vt="vt.settings.noinstalliconopenbrowser.para.text">No install icon? Open the browser menu and choose Install Violin Toolkit. In Safari on a Mac, use File, then Add to Dock. Firefox cannot install apps, but the page still opens offline in a browser tab after one visit.</p>
    <button type="button" class="sheet-done" id="howtoDone" data-vt="vt.settings.done.button.text">Done</button>
  </div>
</div>
<div class="sheet" id="usage" role="dialog" aria-modal="true" aria-labelledby="usageTitle" hidden>
  <div class="sheet-card" id="usageCard" tabindex="-1">
    <h2 id="usageTitle" data-vt="vt.settings.practicetime.title.text">Practice time</h2>
    <ol class="ubars" id="ubars" translate="no" aria-label="Last 7 days"></ol>
    <dl class="usage">
      <div><dt data-vt="vt.settings.today.term.text">Today</dt><dd id="useToday">0 min</dd></div>
      <div><dt data-vt="vt.settings.lastdays.term.text">Last 7 days</dt><dd id="useWeek">0 min</dd></div>
      <div><dt data-vt="vt.settings.dayspractised.term.text">Days practised</dt><dd id="useDays">0 days</dd></div>
      <div><dt data-vt="vt.settings.totaltime.term.text">Total time</dt><dd id="useTotal">0 min</dd></div>
    </dl>
    <div class="upd-row">
      <button type="button" class="upd-later" id="usageClear" data-vt="vt.settings.clear.button.text">Clear</button>
      <button type="button" class="sheet-done" id="usageDone" data-vt="vt.settings.done.button.text">Done</button>
    </div>
  </div>
</div>
<div class="sheet" id="useAsk" role="dialog" aria-modal="true" aria-labelledby="useAskTitle" aria-describedby="useAskMsg" hidden>
  <div class="sheet-card" id="useAskCard" tabindex="-1">
    <h2 id="useAskTitle" data-vt="vt.settings.clearpracticetime.title.text">Clear practice time?</h2>
    <p class="upd-msg" id="useAskMsg" data-vt="vt.settings.deletesallpracticedates.para.text">This deletes all the practice dates and times stored on this device: the chart, days practised and total time all go back to zero. This can’t be undone.</p>
    <div class="upd-row">
      <button type="button" class="upd-later" id="useAskCancel" data-vt="vt.common.cancel.button.text">Cancel</button>
      <button type="button" class="sheet-done" id="useAskGo" data-vt="vt.settings.clear.button.text">Clear</button>
    </div>
  </div>
</div>
<div class="sheet" id="credits" role="dialog" aria-modal="true" aria-labelledby="creditsTitle" hidden>
  <div class="sheet-card" id="creditsCard" tabindex="-1">
    <h2 id="creditsTitle" data-vt="vt.settings.scorecredits.text">Score credits</h2>
    <p class="cr-note" data-vt="vt.settings.builtintuneseditionsthey.para.text">The built-in tunes and the editions they come from. The compositions are public domain; each edition is used under the licence shown.</p>
    <p class="cr-note" data-vt="vt.settings.fingeringspagesmade.para.text">Fingerings pages made from the built-in tunes carry the licence of their source, shown at the foot of each page; the fingerings and layout added by Violin Toolkit are released under CC0.</p>
    <ol class="credits">{CREDITS_HTML}</ol>
    <p class="cr-note" data-vt="vt.settings.violinmodelcredit.para.text">The 3D violin in the MIDI player is based on “Violin” by Voldepreuss (sketchfab.com/3d-models/violin-0162dea1b1044cd281c57af5e5fc2046), licensed under CC BY 4.0. Violin Toolkit moved, scaled and simplified it.</p>
    <button type="button" class="sheet-done" id="creditsDone" data-vt="vt.settings.done.button.text">Done</button>
  </div>
</div>
<div class="sheet" id="a4pop" role="dialog" aria-modal="true" aria-labelledby="a4Title" hidden>
  <div class="sheet-card" id="a4Card" tabindex="-1">
    <h2 id="a4Title" data-vt="vt.settings.tuningpitch.title.text">Tuning pitch <span class="nc">(A<sub class="oc">4</sub>)</span></h2>
    <div class="a4step"><button type="button" id="a4Down" aria-label="1 Hz lower" data-vt-aria="vt.settings.hzlower.button.aria">−</button><output id="a4Val" translate="no" aria-live="polite">442 Hz</output><button type="button" id="a4Up" aria-label="1 Hz higher" data-vt-aria="vt.settings.hzhigher.button.aria">+</button></div>
    <div class="a4list" id="a4List" role="radiogroup" aria-labelledby="a4Title" translate="no"></div>
    <button type="button" class="sheet-done" id="a4Done" data-vt="vt.settings.done.button.text">Done</button>
  </div>
</div>
<div class="sheet" id="fgLvPop" role="dialog" aria-modal="true" aria-labelledby="fgLvTitle" hidden>
  <div class="sheet-card" id="fgLvCard" tabindex="-1">
    <h2 id="fgLvTitle" data-vt="vt.common.fingeringsshown.title.text">Fingerings shown</h2>
    <div class="a4list" id="fgLvList" role="radiogroup" aria-labelledby="fgLvTitle" translate="no"></div>
    <button type="button" class="sheet-done" id="fgLvDone" data-vt="vt.settings.done.button.text">Done</button>
  </div>
</div>
<div class="sheet" id="upd" role="dialog" aria-modal="true" aria-labelledby="updTitle" aria-describedby="updMsg" hidden>
  <div class="sheet-card" id="updCard" tabindex="-1">
    <h2 id="updTitle" data-vt="vt.settings.newversion.title.text">New version</h2>
    <p class="upd-msg" id="updMsg"></p>
    <p class="upd-note" id="updNote" data-vt="vt.settings.importedpiecespractice.para.text">Your imported pieces, practice time, string change history and settings are all kept.</p>
    <div class="upd-prog" id="updProg" hidden><div class="upd-bar" id="updBar" role="progressbar" aria-label="Update progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" data-vt-aria="vt.settings.updateprogress.aria"><i id="updFill"></i></div><span class="upd-pct" id="updPct" translate="no">0%</span></div>
    <div class="upd-row">
      <button type="button" class="upd-later" id="updLater" data-vt="vt.settings.later.button.text">Later</button>
      <button type="button" class="sheet-done" id="updNow" data-vt="vt.settings.update.button.text">Update</button>
    </div>
  </div>
</div>
<div class="sheet pp-sheet" id="pp" role="dialog" aria-modal="true" aria-labelledby="ppTitle" aria-describedby="ppText" hidden>
  <div class="sheet-card pp-card">
    <h2 id="ppTitle" tabindex="-1" data-vt="vt.settings.privacypolicy.text">Privacy policy</h2>
    <p class="pp-date" id="ppDate"></p>
    <div class="pp-body">
      <p id="ppText" data-vt="vt.settings.violintoolkithasno.para.text">Violin Toolkit has no accounts and no cookies. Your settings, practice time, the strings you log, and downloaded and imported tunes stay on this device. The microphone (tuner, Pitch Check, Play-along) is analysed on this device as you play and never recorded. The app goes online only to check for a new version (it sends the app version, the kind of app and a random number made on this device, which we count), to fetch a built-in tune the first time you play it (only Twinkle and Ode come inside the app) and, in the phone apps, to check that a saved one is still the version on the website, and to download the MIDI player's 3D violin once, the first time its 3D view opens. Links that leave the app, such as Report an issue, open your browser only after you confirm. Report an issue fills in the app version and that random number, which you can delete before posting.</p>
      <p><a id="ppLink" href="https://trix69.github.io/violin-toolkit/docs/privacy.html" target="_blank" rel="noopener" data-vt="vt.settings.readfullpolicy.link.text">Read the full policy</a></p>
      <p class="pp-msg" id="ppMsg" role="status" hidden></p>
    </div>
    <div class="upd-row" id="ppAsk">
      <button type="button" class="upd-later" id="ppNo" data-vt="vt.settings.decline.button.text">Decline</button>
      <button type="button" class="sheet-done" id="ppYes" data-vt="vt.settings.accept.button.text">Accept</button>
    </div>
    <button type="button" class="sheet-done pp-close" id="ppDone" hidden data-vt="vt.settings.close.button.text">Close</button>
  </div>
</div>
<div class="sheet" id="shopAsk" role="dialog" aria-modal="true" aria-labelledby="shopTitle" aria-describedby="shopPara" hidden>
  <div class="sheet-card">
    <h2 id="shopTitle" data-vt="vt.settings.shop.title.text">Unlock all songs</h2>
    <p class="upd-msg" id="shopLocked" translate="no" hidden></p>
    <p class="upd-msg" id="shopPara" translate="no"></p>
    <p class="upd-msg shop-msg" id="shopMsg" role="status" translate="no" hidden></p>
    <div class="upd-row shop-row">
      <button type="button" class="upd-later" id="shopLater" data-vt="vt.settings.shop.later.button.text">Not now</button>
      <button type="button" class="upd-later" id="shopRestore" data-vt="vt.settings.shop.restore.button.text">Restore purchase</button>
      <button type="button" class="sheet-done" id="shopBuy" translate="no">Unlock</button>
    </div>
  </div>
</div>
<div class="sheet" id="delAsk" role="dialog" aria-modal="true" aria-labelledby="delAskTitle" aria-describedby="delAskMsg" hidden>
  <div class="sheet-card" id="delAskCard" tabindex="-1">
    <h2 id="delAskTitle" data-vt="vt.settings.deletefile.title.text">Delete this file?</h2>
    <p class="upd-msg" id="delAskMsg" translate="no"></p>
    <div class="upd-row">
      <button type="button" class="upd-later" id="delAskCancel" data-vt="vt.common.cancel.button.text">Cancel</button>
      <button type="button" class="sheet-done" id="delAskGo" data-vt="vt.settings.delete.button.text">Delete</button>
    </div>
  </div>
</div>
<div class="sheet" id="extAsk" role="dialog" aria-modal="true" aria-labelledby="extAskTitle" aria-describedby="extAskMsg" hidden>
  <div class="sheet-card" tabindex="-1">
    <h2 id="extAskTitle" data-vt="vt.settings.openlink.title.text">Open this link?</h2>
    <p class="upd-msg" id="extAskMsg" translate="no"></p>
    <div class="upd-row">
      <button type="button" class="upd-later" id="extAskCancel" data-vt="vt.common.cancel.button.text">Cancel</button>
      <button type="button" class="sheet-done" id="extAskGo" data-vt="vt.settings.open.button.text">Open</button>
    </div>
  </div>
</div>
<div class="sheet" id="tvQr" role="dialog" aria-modal="true" aria-labelledby="tvQrTitle" aria-describedby="tvQrMsg" hidden>
  <div class="sheet-card" tabindex="-1">
    <h2 id="tvQrTitle" data-vt="vt.settings.tvqr.title.text">Open on your phone</h2>
    <p class="upd-msg" data-vt="vt.settings.tvqr.para.text">Scan the code with your phone's camera.</p>
    <div class="tvqr-code" id="tvQrCode"></div>
    <p class="tvqr-url" id="tvQrUrl" translate="no"></p>
    <p class="upd-msg" id="tvQrMsg" translate="no" hidden></p>
    <div class="upd-row">
      <button type="button" class="sheet-done" id="tvQrDone" data-vt="vt.settings.done.button.text">Done</button>
    </div>
  </div>
</div>
<div class="sheet" id="repAsk" role="dialog" aria-modal="true" aria-labelledby="repAskTitle" aria-describedby="repAskMsg" hidden>
  <div class="sheet-card" tabindex="-1">
    <h2 id="repAskTitle" data-vt="vt.settings.replacefile.title.text">Replace this file?</h2>
    <p class="upd-msg" id="repAskMsg" translate="no"></p>
    <div class="upd-row">
      <button type="button" class="upd-later" id="repAskCancel" data-vt="vt.common.cancel.button.text">Cancel</button>
      <button type="button" class="sheet-done" id="repAskGo" data-vt="vt.settings.replace.button.text">Replace</button>
    </div>
  </div>
</div>
<div class="sheet" id="lyAsk" role="dialog" aria-modal="true" aria-labelledby="lyAskTitle" aria-describedby="lyAskMsg" hidden>
  <div class="sheet-card" tabindex="-1">
    <h2 id="lyAskTitle" data-vt="vt.midi.lypick.title.text">Which part is the violin?</h2>
    <p class="upd-msg" id="lyAskMsg" data-vt="vt.midi.lypick.intro.text">This LilyPond file has more than one part. The one you choose is shown and played as the violin; the other parts of the same piece play along.</p>
    <div class="ly-list" id="lyAskList" role="radiogroup" aria-labelledby="lyAskTitle" translate="no"></div>
    <div class="upd-row">
      <button type="button" class="upd-later" id="lyAskCancel" data-vt="vt.common.cancel.button.text">Cancel</button>
      <button type="button" class="sheet-done" id="lyAskGo" data-vt="vt.midi.lypick.import.button.text">Import</button>
    </div>
  </div>
</div>
<div class="sheet" id="fgWarn" role="dialog" aria-modal="true" aria-labelledby="fgWarnTitle" aria-describedby="fgWarnMsg" hidden>
  <div class="sheet-card" id="fgWarnCard" tabindex="-1">
    <h2 id="fgWarnTitle" data-vt="vt.settings.importedpiece.title.text">Imported piece</h2>
    <p class="upd-msg" id="fgWarnMsg" data-vt="vt.settings.piecewasimportedownfile.para.text">This piece was imported from your own file. The exported pages are for your personal use. Before sharing or selling them, make sure the original score's licence or copyright allows it.</p>
    <p class="upd-note" data-vt="vt.settings.onlyfingeringsadded.para.text">Only the fingerings added by Violin Toolkit are CC0.</p>
    <div class="upd-row">
      <button type="button" class="upd-later" id="fgWarnCancel" data-vt="vt.common.cancel.button.text">Cancel</button>
      <button type="button" class="sheet-done" id="fgWarnGo" data-vt="vt.common.export.button.text">Export</button>
    </div>
  </div>
</div>
<div class="launch" id="launch" role="dialog" aria-modal="true" aria-labelledby="launchTitle" hidden>
  <div class="launch-card" id="launchCard" tabindex="-1">
    <h2 id="launchTitle" data-vt="vt.start.appname.title.text">Violin Toolkit</h2>
    <p class="launch-sub" data-vt="vt.start.question.para.text">What would you like to start with?</p>
    <div class="launch-grid">
      <button type="button" class="launch-btn" data-view="tuner">{ICON_TUNER}<b data-vt="vt.common.tuner.text">Tuner</b><span data-vt="vt.start.tunerdesc.text">Tune G · D · A · E with your microphone</span></button>
      <button type="button" class="launch-btn" data-view="board">{ICON_BOARD}<b data-vt="vt.common.fingerboard.text">Fingerboard</b><span data-vt="vt.start.boarddesc.text">Find and play notes in each position</span></button>
      <button type="button" class="launch-btn" data-view="metronome">{ICON_MET}<b data-vt="vt.common.metronome.text">Metronome</b><span data-vt="vt.start.metronomedesc.text">Keep steady time at any tempo</span></button>
      <button type="button" class="launch-btn" data-view="midi">{ICON_MIDI}<b data-vt="vt.common.midiplayer.text">MIDI Player</b><span data-vt="vt.start.midiplayerdesc.text">Play a tune and watch it on the fingerboard</span></button>
      <button type="button" class="launch-btn" data-view="fingering">{ICON_FING}<b data-vt="vt.common.fingerings.text">Fingerings</b><span data-vt="vt.start.fingeringsdesc.text">Marks the violin part with fingerings, exports a PDF</span></button>
{PA_TILE}
      <button type="button" class="launch-btn" data-view="transpose">{ICON_TRANS}<b data-vt="vt.common.transpose.text">Transpose</b><span data-vt="vt.start.transposedesc.text">Move a tune to another key and save it</span></button>
      <button type="button" class="launch-btn" data-view="strings">{ICON_STR}<b data-vt="vt.common.strings.text">Strings</b><span data-vt="vt.start.stringsdesc.text">See when your strings are due</span></button>
      <button type="button" class="launch-btn" data-view="symbols">{ICON_SYM}<b data-vt="vt.common.symbols.text">Symbols</b><span data-vt="vt.start.symbolsdesc.text">Look up music signs and what they mean</span></button>
    </div>
    <button type="button" class="launch-days" id="launchDays" aria-haspopup="dialog" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h16"/><path d="M7 16v-4"/><path d="M12 16V7"/><path d="M17 16v-6"/></svg><span class="use-days">Practised on 0 days</span></button>
    <a class="launch-days launch-app" id="launchApp" href="https://apps.apple.com/app/id6840964711" target="_blank" rel="noopener" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M10.5 18.5h3"/><path d="M12 7v6.5"/><path d="M9.2 10.8 12 13.6l2.8-2.8"/></svg><span id="launchAppTxt" data-vt="vt.start.iphoneapp.link.text">Get the iPhone app</span></a>
    <a class="launch-days launch-app launch-vr" id="launchVr" href="https://www.meta.com/experiences/app/1634122346447172/" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14a3 3 0 0 1 3 3v4a3 3 0 0 1-3 3h-3.2a2 2 0 0 1-1.7-1l-.6-1a1.7 1.7 0 0 0-3 0l-.6 1a2 2 0 0 1-1.7 1H5a3 3 0 0 1-3-3v-4a3 3 0 0 1 3-3z"/><circle cx="7.5" cy="12" r="1.6"/><circle cx="16.5" cy="12" r="1.6"/></svg><span data-vt="vt.start.vrapp.link.text">Our VR app for Meta Quest 3 and 3S</span></a>
  </div>
  <button type="button" class="tab launch-set" id="launchSettings" aria-label="Settings" title="Settings" aria-haspopup="dialog" data-vt-title="vt.common.settings.button.title" data-vt-aria="vt.common.settings.button.aria">{ICON_SET}</button>
</div>
"""

assert nav_js.count('/*TVQR*/null') == 1
nav_js = nav_js.replace('/*TVQR*/null', json.dumps(_tv_qr))
doc = (head + '<style>\n' + b_tokens.strip() + '\n\n/* Tuner tokens, prefixed --t- so they never clash with the fingerboard */\n' + t_tokens.strip() + '\n'
       + chrome_css + '\n/* ---- fingerboard ---- */\n' + board_css + '\n/* ---- tuner ---- */\n' + tuner_css + '\n/* ---- metronome ---- */\n' + met_css + '\n/* ---- symbols ---- */\n' + sym_css + '\n/* ---- strings ---- */\n' + str_css + '\n/* ---- midi player ---- */\n' + midi_css + '\n/* ---- fingerings ---- */\n' + fing_css + '\n/* ---- transpose ---- */\n' + trans_css + '\n/* ---- play-along ---- */\n' + pa_css + launch_css + settings_css + coach_css + accent_css + '</style>\n'
       + '\n' + init_js + markup
       + '\n<script>\n' + content_js + '</script>\n<script>\n' + app_js + '</script>\n<script>\n' + dsp + '</script>\n<script>' + t_js + '</script>\n<script>' + b_js + '</script>\n<script>\n' + met_js + '</script>\n<script>\n' + sym_js + '</script>\n<script>\n' + str_js + '</script>\n<script>\n' + assess_js + '</script>\n<script>\n' + ly_js + '</script>\n<script>\n' + fall_js + '</script>\n<script>\n' + shop_js + '</script>\n<script>\n' + midi_js + '</script>\n<script>\n' + nav_js + '</script>\n<script>\n' + coach_js + '</script>\n<script>\n' + i18n_js + '</script>\n')

doc = copy_page(doc)
assert doc.count(_DEMOS_LEAN) == 1
open(DIST + 'violin-fingerboard.html', 'w', encoding='utf-8').write(doc.replace(_DEMOS_LEAN, _DEMOS_FULL))   # the artifact: all tunes inside

i = doc.index('<div class="shell"')
h, b = doc[:i], doc[i:]
h = h.replace('<meta name="claude:viewport-fit-sides" content="cover">\n', '')
# The privacy policy's version is its date (Trix): src/PP_VERSION, stamped into docs/privacy.html (meta + the visible
# "Last updated" lines), docs/privacy-version.json and the app page (data-pp on <html>); the build fails if they disagree
PP = open(SP + 'PP_VERSION').read().strip()
assert re.fullmatch(r'\d{4}-\d{2}-\d{2}', PP), 'src/PP_VERSION must be YYYY-MM-DD'
_DOCS = os.path.join(os.path.dirname(SP.rstrip('/')), 'docs') + '/'
_pp = open(_DOCS + 'privacy.html', encoding='utf-8').read()
_pp = re.sub(r'<meta name="pp-version" content="[^"]*">\n?', '', _pp)
_pp = _pp.replace('</title>', '</title>\n<meta name="pp-version" content="%s">' % PP, 1)
_pp = re.sub(r'<p class="date">Last updated [^<]*</p>', '<p class="date">Last updated %s</p>' % PP, _pp)
_pp = re.sub(r'<p class="date">最后更新：[^<]*</p>', '<p class="date">最后更新：%s</p>' % PP, _pp)
open(_DOCS + 'privacy.html', 'w', encoding='utf-8').write(_pp)
open(_DOCS + 'privacy-version.json', 'w').write('{"version":"%s"}\n' % PP)
out = ('<!doctype html>\n<html lang="en" data-pp="' + PP + '">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n'
       + h + '<style>:root{color-scheme:light}[hidden]{display:none!important}body{margin:0;font-size:14px}</style>\n</head>\n<body>\n' + b + '</body>\n</html>\n')
open(DIST + 'standalone.html', 'w', encoding='utf-8').write(out)
# the three places agree, or the build stops
_chk = open(_DOCS + 'privacy.html', encoding='utf-8').read()
_found = {'meta': re.findall(r'<meta name="pp-version" content="([^"]*)">', _chk), 'en date': re.findall(r'<p class="date">Last updated ([^<]*)</p>', _chk),
          'zh date': re.findall(r'<p class="date">最后更新：([^<]*)</p>', _chk), 'json': re.findall(r'"version":"([^"]*)"', open(_DOCS + 'privacy-version.json').read()),
          'page': re.findall(r'<html lang="en" data-pp="([^"]*)">', out)}
for _k, _v in _found.items():
    if _v != [PP]: sys.exit('privacy policy version mismatch: %s has %r, src/PP_VERSION has %s' % (_k, _v, PP))
print('built', len(doc))
