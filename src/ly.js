/* LilyPond (.ly, .ly.in, a Mutopia -lys.zip) -> MusicXML, on the device, offline (tester's request via Trix, 2026-12-22).
   A JavaScript port of tools/scores/ly2xml.py (exact note times as fractions; bars cut afterwards from the time
   signatures, so a bar can never drift), plus \relative, \fixed, \transpose, note names in several languages,
   \include files, and a list of the staves in each \score so the user can choose the violin part.
   No library, no network: the text is read here and handed to the MusicXML reader in midi.js.
   Not supported (listed back to the user, never fatal): Scheme code, the file's own music functions, lyrics,
   chord names, figured bass, tablature, drum staves.
   LY.scan(files, main) -> { scores: [{ label, staves: [{ name, violin }] }], pick: [si, ti], missing: [...], title, composer }
   LY.convert(files, main, si, ti) -> { xml, title, composer, skipped: [...], bars, notes }
   files: { 'name.ly': 'text', ... } (the main file and any files it may include) */
(function (root) {
  'use strict';
  function LyErr(msg, vars) { var e = new Error(msg); e.lyKey = msg; e.vars = vars || {}; return e; }

  /* ---- fractions [n, d] */
  function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { var t = a % b; a = b; b = t; } return a || 1; }
  function Q(n, d) { if (d === undefined) d = 1; if (d < 0) { n = -n; d = -d; } var k = gcd(n, d); return [n / k, d / k]; }
  function add(a, b) { return Q(a[0] * b[1] + b[0] * a[1], a[1] * b[1]); }
  function sub(a, b) { return Q(a[0] * b[1] - b[0] * a[1], a[1] * b[1]); }
  function mul(a, b) { return Q(a[0] * b[0], a[1] * b[1]); }
  function dvd(a, b) { return Q(a[0] * b[1], a[1] * b[0]); }
  function cmp(a, b) { return a[0] * b[1] - b[0] * a[1]; }
  function eq(a, b) { return a[0] === b[0] && a[1] === b[1]; }
  function lt(a, b) { return cmp(a, b) < 0; }
  function le(a, b) { return cmp(a, b) <= 0; }
  function fmax(a, b) { return lt(a, b) ? b : a; }
  function fk(a) { return a[0] + '/' + a[1]; }
  var ZERO = [0, 1];

  /* ---- note names: [step 0-6 (C..B), alteration] or null */
  var STEPS = 'CDEFGAB', SOLF = { 'do': 0, 're': 1, 'mi': 2, 'fa': 3, 'sol': 4, 'la': 5, 'si': 6 };
  var LANGS = {
    nederlands: function (w) {
      var m = /^([a-g])(isis|eses|ases|is|es|as|ses|s)?$/.exec(w); if (!m) return null;
      var s = m[1], a = m[2] || '', alt = { '': 0, is: 1, isis: 2, es: -1, eses: -2, s: -1, ses: -2, as: -1, ases: -2 }[a];
      if (a === 's' || a === 'ses') { if (s !== 'a' && s !== 'e') return null; }
      if (a === 'as' || a === 'ases') { if (s !== 'a') return null; }
      return [STEPS.indexOf(s.toUpperCase()), alt];
    },
    english: function (w) {
      var m = /^([a-g])(ss|x|s|ff|f|sharpsharp|flatflat|sharp|flat|qs|qf)?$/.exec(w); if (!m) return null;
      var alt = { '': 0, s: 1, sharp: 1, ss: 2, x: 2, sharpsharp: 2, f: -1, flat: -1, ff: -2, flatflat: -2 }[m[2] || ''];
      return alt === undefined ? null : [STEPS.indexOf(m[1].toUpperCase()), alt];
    },
    deutsch: function (w) {
      if (w === 'b') return [6, -1]; if (w === 'bes' || w === 'heses') return [6, -2];
      var m = /^([a-h])(isis|eses|ases|is|es|as|s|ses)?$/.exec(w); if (!m) return null;
      var s = m[1] === 'h' ? 'b' : m[1], a = m[2] || '';
      if (m[1] === 'b') return null;
      if ((a === 's' || a === 'ses') && s !== 'a' && s !== 'e') return null;
      if ((a === 'as' || a === 'ases') && s !== 'a') return null;
      return [STEPS.indexOf(s.toUpperCase()), { '': 0, is: 1, isis: 2, es: -1, eses: -2, s: -1, ses: -2, as: -1, ases: -2 }[a]];
    },
    italiano: function (w) { var m = /^(do|re|mi|fa|sol|la|si)(dd|d|bb|b)?$/.exec(w); return m ? [SOLF[m[1]], { '': 0, d: 1, dd: 2, b: -1, bb: -2 }[m[2] || '']] : null; },
    espanol: function (w) { var m = /^(do|re|mi|fa|sol|la|si)(ss|s|x|bb|b)?$/.exec(w); return m ? [SOLF[m[1]], { '': 0, s: 1, ss: 2, x: 2, b: -1, bb: -2 }[m[2] || '']] : null; },
    catalan: function (w) { var m = /^(do|re|mi|fa|sol|la|si)(dd|d|ss|s|bb|b)?$/.exec(w); return m ? [SOLF[m[1]], { '': 0, d: 1, s: 1, dd: 2, ss: 2, b: -1, bb: -2 }[m[2] || '']] : null; },
    vlaams: function (w) { var m = /^(do|re|mi|fa|sol|la|si)(kk|k|bb|b)?$/.exec(w); return m ? [SOLF[m[1]], { '': 0, k: 1, kk: 2, b: -1, bb: -2 }[m[2] || '']] : null; }
  };
  LANGS.portugues = LANGS.espanol; LANGS.svenska = LANGS.deutsch; LANGS.norsk = LANGS.deutsch; LANGS.suomi = LANGS.deutsch; LANGS.francais = LANGS.italiano;
  LANGS.english = LANGS.english; LANGS.espaniol = LANGS.espanol;
  /* the files LilyPond itself provides: an \include of one of these is never "missing" */
  var BUILTIN_INC = /^(nederlands|english|deutsch|italiano|espanol|catalan|portugues|svenska|norsk|suomi|vlaams|francais|gregorian|articulate|event-listener|predefined-[a-z-]+|makam|arabic|hel-arabic|turkish-makam|persian|grace-init|swing|toc-init|lilypond-book-preamble|bagpipe|festival|guile|init|declarations-init|paper-defaults-init|scheme-sandbox|chord-modifiers-init|drumpitch-init|gregorian-init|string-tunings-init|titling-init|engraver-init|music-functions-init|property-init|spanners-init|grace-init|script-init|midi-init|performer-init|dynamic-scripts-init|text-replacements|spanish|italian|german|dutch)(\.ly)?$/i;

  /* ---- text: comments out, Scheme out (kept: #"string" as a string), R1 * 5 -> R1*5 */
  function stripComments(t) {
    var out = [], i = 0, n = t.length;
    while (i < n) {
      var c = t[i];
      if (c === '"') { var j = i + 1; while (j < n && t[j] !== '"') { if (t[j] === '\\') j++; j++; } out.push(t.slice(i, j + 1)); i = j + 1; continue; }
      if (c === '%' && t[i + 1] === '{') { var e = t.indexOf('%}', i + 2); i = e < 0 ? n : e + 2; out.push(' '); continue; }
      if (c === '%') { var nl = t.indexOf('\n', i); i = nl < 0 ? n : nl; continue; }
      out.push(c); i++;
    }
    return out.join('');
  }
  function dropScheme(t, info) {
    var out = [], i = 0, n = t.length;
    while (i < n) {
      var c = t[i];
      if (c === '"') { var q = i + 1; while (q < n && t[q] !== '"') { if (t[q] === '\\') q++; q++; } out.push(t.slice(i, q + 1)); i = q + 1; continue; }
      if (c === '#' && t[i + 1] === '{') { out.push(' '); i += 2; continue; }   /* #{ … #}: LilyPond inside Scheme, read as music */
      if (c === '#' && t[i + 1] === '}') { out.push(' '); i += 2; continue; }
      if (c === '$' && (t[i + 1] === '(' || /[a-zA-Z]/.test(t[i + 1] || ''))) c = '#';
      if (c === '#' && /\\(tag|keepWithTag|removeWithTag|pushToTag|appendToTag|tagGroup)\s*$/.test(t.slice(Math.max(0, i - 20), i))) {   /* a tag's name(s): kept as a string */
        var tj = i + 1; while ("'`".indexOf(t[tj]) >= 0) tj++;
        if (t[tj] === '(') { var te = t.indexOf(')', tj); if (te < 0) te = n - 1; out.push(' "' + t.slice(tj + 1, te).replace(/["\\]/g, ' ') + '" '); i = te + 1; continue; }
        var tw = /^[A-Za-z][A-Za-z0-9_-]*/.exec(t.slice(tj, tj + 60)); if (tw) { out.push(' "' + tw[0] + '" '); i = tj + tw[0].length; continue; }
      }
      if (c === '#') {
        var j = i + 1;
        while (j < n && "#'`".indexOf(t[j]) >= 0) j++;
        if (t[j] === '"') { var k = j + 1; while (k < n && t[k] !== '"') { if (t[k] === '\\') k++; k++; } out.push(' ' + t.slice(j, k + 1) + ' '); i = k + 1; continue; }   /* #"Violin": a string */
        if (t[j] === '(') {
          var depth = 0;
          while (j < n) {
            var d = t[j];
            if (d === '"') { j++; while (j < n && t[j] !== '"') { if (t[j] === '\\') j++; j++; } }
            else if (d === ';') { var nl2 = t.indexOf('\n', j); j = nl2 < 0 ? n - 1 : nl2; }
            else if (d === '(') depth++;
            else if (d === ')') { depth--; if (!depth) { j++; break; } }
            j++;
          }
          if (info) info.scheme++;
        } else { while (j < n && !/\s/.test(t[j]) && '{}'.indexOf(t[j]) < 0) j++; }
        out.push(' '); i = j; continue;
      }
      out.push(c); i++;
    }
    return out.join('');
  }

  /* ---- tokens: [kind, text, (word: octaves, accidental mark, duration) | (chord: duration)] */
  var DUR = "(?:\\d+\\.*|\\\\breve\\.*|\\\\longa\\.*)?(?:\\*\\d+(?:/\\d+)?)*(?::\\d*)?";
  var TOK = new RegExp([
    '("(?:[^"\\\\]|\\\\.)*")',                 /* 1 str */
    '(<<|>>)',                                 /* 2 sim */
    '(\\\\\\\\)',                              /* 3 vsep \\ */
    '(\\\\[<>!()\\[\\]])',                     /* 4 hair \< \> \! \( \) */
    '(\\\\[0-9])',                             /* 5 string number \2 */
    '(\\\\[a-zA-Z]+(?:[-_][a-zA-Z]+)*)',       /* 6 cmd (identifiers may join words with - or _) */
    '([-^_][.>^_!+|\\-](?![\\d"]))',           /* 7 art (-| is the old staccatissimo) */
    '([-^_]\\d+)',                             /* 8 fing */
    '([-^_](?=["\\\\]))',                      /* 9 dir */
    '([<>])(' + DUR + ')',                     /* 10 chord, 11 its duration */
    '([a-zA-Z]+(?:\\.[a-zA-Z-]+)+)',           /* 12 prop */
    '([a-zA-Z]+(?:_[a-zA-Z]+)*)([\',]*(?:=(?:[\',]+(?![\',])|(?=[\\d>)~\\[\\]^_-])))?)([!?]?)(' + DUR + ')', /* 13 word (a name may join words with _), 14 octaves (+ an octave check e'='' ), 15 ! ?, 16 duration */
    '(\\d+/\\d+)',                             /* 17 frac */
    '(\\d+\\.*(?:\\*\\d+(?:/\\d+)?)?)',        /* 18 num */
    '([{}()\\[\\]~|=])',                       /* 19 p */
    '(\\s+)',                                  /* 20 ws */
    '([\\s\\S])'                               /* 21 other */
  ].join('|'), 'g');
  function tokenize(s) {
    var out = [], m; TOK.lastIndex = 0;
    while ((m = TOK.exec(s))) {
      if (m[1] !== undefined) out.push(['str', m[1]]);
      else if (m[2] !== undefined) out.push(['sim', m[2]]);
      else if (m[3] !== undefined) out.push(['vsep', m[3]]);
      else if (m[4] !== undefined) out.push(['hair', m[4]]);
      else if (m[5] !== undefined) out.push(['strnum', m[5].slice(1)]);
      else if (m[6] !== undefined) out.push(['cmd', m[6]]);
      else if (m[7] !== undefined) out.push(['art', m[7]]);
      else if (m[8] !== undefined) out.push(['fing', m[8]]);
      else if (m[9] !== undefined) out.push(['dir', m[9]]);
      else if (m[10] !== undefined) out.push(['chord', m[10], m[11] || '']);
      else if (m[12] !== undefined) out.push(['prop', m[12]]);
      else if (m[13] !== undefined) out.push(['word', m[13], m[14] || '', m[15] || '', m[16] || '']);
      else if (m[17] !== undefined) out.push(['frac', m[17]]);
      else if (m[18] !== undefined) out.push(['num', m[18]]);
      else if (m[19] !== undefined) out.push(['p', m[19]]);
    }
    /* "d 4." / "<a c'> 8": LilyPond allows a space before the duration */
    for (var j = 0; j + 1 < out.length; j++) {
      var a = out[j], b = out[j + 1];
      if (b[0] !== 'num') continue;
      if (a[0] === 'word' && !a[4] && (/^[rRsq]$/.test(a[1]) || anyPitch(a[1])) && !(out[j - 1] && out[j - 1][0] === 'cmd')) { out.splice(j, 2, ['word', a[1], a[2], a[3], b[1]]); }
      else if (a[0] === 'chord' && a[1] === '>' && !a[2]) out.splice(j, 2, ['chord', '>', b[1]]);
    }
    return out;
  }
  function anyPitch(w) { for (var k in LANGS) if (LANGS[k](w)) return true; return false; }
  function is(t, k, v) { return t && t[0] === k && (v === undefined || t[1] === v); }

  /* m4 templates (.ly.in, e.g. Wohlfahrt Op. 45 from a RedNote user, Dec 2026): define(`…', `…'), foreach(…) and the like
     make the scores when the file is built; we cannot run them, so each call is taken out whole (m4 quotes are ` … ').
     Only calls at the start of a line whose first argument is m4-quoted, so LilyPond text is never touched */
  var M4 = /(^|\n)[ \t]*(define|undefine|foreach|forloop|include|sinclude|divert|ifdef|ifelse|changequote|pushdef|popdef)\(\s*`/g;
  function dropM4(t, info) {
    var out = '', last = 0, m;
    M4.lastIndex = 0;
    while ((m = M4.exec(t))) {
      var a = m.index + m[1].length, i = t.indexOf('(', a) + 1, pd = 0, qd = 0;
      for (; i < t.length; i++) {
        var c = t[i];
        if (c === '`') qd++;
        else if (c === "'" && qd) qd--;
        else if (!qd && c === '(') pd++;
        else if (!qd && c === ')') { if (!pd) break; pd--; }
      }
      if (i >= t.length) break;   /* unbalanced: leave the rest as it is */
      out += t.slice(last, a) + ' '; last = i + 1; M4.lastIndex = last;
      info.m4 = (info.m4 || 0) + 1;
    }
    return out + t.slice(last);
  }
  /* ---- reading the files: includes resolved, language, header, variables, scores */
  function baseName(p) { return String(p).replace(/\\/g, '/').split('/').pop(); }
  function load(files, main) {
    var byName = {}, byPath = {}, missing = [], seen = {}, lang = null, info = { scheme: 0 };
    Object.keys(files).forEach(function (k) { var b = baseName(k).toLowerCase(); byName[b] = b in byName ? null : k; byPath[norm(k).toLowerCase()] = k; });   /* null: two files share the name */
    function dirOf(p) { var q = norm(p).split('/'); q.pop(); return q.join('/'); }
    function norm(p) { var out = []; String(p).replace(/\\/g, '/').split('/').forEach(function (x) { if (x === '..') out.pop(); else if (x && x !== '.') out.push(x); }); return out.join('/'); }
    function find(inc, from) {   /* beside the including file, then beside the main file, then by name alone if only one has it */
      var c = [dirOf(from), dirOf(main)];
      for (var i = 0; i < c.length; i++) { var k = byPath[norm((c[i] ? c[i] + '/' : '') + inc).toLowerCase()]; if (k) return k; }
      return byName[baseName(inc).toLowerCase()] || null;
    }
    var total = 0;
    function expand(name, depth) {
      var text = dropM4(stripComments(String(files[name]).replace(/^﻿/, '')), info);
      return text.replace(/\\include\s*"([^"]+)"/g, function (all, inc) {
        var b = baseName(inc).toLowerCase(), lm = /^([a-z]+)\.ly$/.exec(b);
        if (lm && LANGS[lm[1]] && !byName[b]) { if (!lang) lang = lm[1]; return ' '; }
        var k = find(inc, name);
        if (!k) { if (!BUILTIN_INC.test(b) && missing.indexOf(inc) < 0) missing.push(inc); return ' '; }
        if (seen[k] || depth > 12 || total > 2e7) return ' ';   /* every \include is pasted (a part may be included once per movement); only a file including itself is not */
        seen[k] = true;
        var body = expand(k, depth + 1);
        seen[k] = false; total += body.length;
        return ' ' + body + ' ';
      });
    }
    seen[main] = true;
    var text = expand(main, 0);
    var lm2 = /\\language\s*"([a-z]+)"/.exec(text);
    if (lm2) lang = lm2[1];
    var langOk = !lang || !!LANGS[lang];
    /* \set Timing.measurePosition = #(ly:make-moment -1 8): a pickup part-way through (Scheme, so kept before Scheme goes) */
    text = text.replace(/\\set\s+(?:Score\.)?Timing\.measurePosition\s*=\s*#\(ly:make-moment\s+(-?\d+)\s*[\s\/]\s*(\d+)[^)]*\)/g, function (a, n, d) { return ' \\vtMpos "' + n + '/' + d + '" '; });
    text = text.replace(/\\barNumberCheck\s*#\s*(\d+)/g, ' \\vtBarNum "$1" ');   /* the engraver's own bar number: checked in build() */
    var oldRel = /ly:set-option\s+'old-relative/.test(text);
    /* names given a \score in the file itself (before Scheme is dropped: "f = #(define-music-function …)" followed by a
       \score would otherwise look like "f = \score", and the Reger sonata's 1st movement was lost that way) */
    var scoreNames = {}, sm, SN = /(^|[\s}])([A-Za-z][A-Za-z_-]*)\s*=\s*\\score\s*\{/g;
    while ((sm = SN.exec(text))) scoreNames[sm[2]] = 1;
    text = dropScheme(text, info).replace(/([\d.])\s*\*\s*(?=\d)/g, '$1*');
    return { toks: tokenize(text), lang: langOk ? (lang || 'nederlands') : 'nederlands', badLang: langOk ? null : lang, missing: missing, scheme: info.scheme, m4: info.m4 || 0, oldRel: oldRel, scoreNames: scoreNames };
  }

  /* the end of the brace block / << >> starting at k (index after the closing token) */
  function blockEnd(toks, k) {
    var op = toks[k], o = op[1], c = o === '{' ? '}' : '>>', kind = op[0], depth = 0;
    for (var i = k; i < toks.length; i++) {
      var t = toks[i];
      if (t[0] === kind && t[1] === o) depth++;
      else if (t[0] === kind && t[1] === c) { depth--; if (!depth) return i + 1; }
    }
    return toks.length;
  }
  var CTX_WORD = /^[A-Z][A-Za-z]*$/;
  /* the end of one music expression starting at k (for variables, \score contents and staves) */
  function exprEnd(toks, k, vars) {
    var t = toks[k];
    if (!t) return k;
    if (is(t, 'p', '{') || is(t, 'sim', '<<')) return blockEnd(toks, k);
    if (t[0] === 'cmd') {
      var c = t[1].slice(1), j = k + 1;
      if (c === 'relative' || c === 'fixed') { if (toks[j] && toks[j][0] === 'word' && !is(toks[j + 1], 'p', '=')) j++; return exprEnd(toks, j, vars); }
      if (c === 'transpose') return exprEnd(toks, j + 2, vars);
      if (c === 'new' || c === 'context') {
        if (toks[j] && toks[j][0] === 'word') j++;
        if (is(toks[j], 'p', '=')) j += 2;
        if (is(toks[j], 'cmd', '\\with') && is(toks[j + 1], 'p', '{')) j = blockEnd(toks, j + 1);
        if (is(toks[j], 'cmd', '\\lyricsto')) j += 2;
        return exprEnd(toks, j, vars);
      }
      if (c === 'times' || c === 'tuplet') { j++; if (toks[j] && toks[j][0] === 'num') j++; return exprEnd(toks, j, vars); }
      if (c === 'repeat') { j = exprEnd(toks, j + 2, vars); if (is(toks[j], 'cmd', '\\alternative') && is(toks[j + 1], 'p', '{')) j = blockEnd(toks, j + 1); return j; }
      if (/^(grace|acciaccatura|appoggiatura|slashedGrace|lyricmode|chordmode|drummode|figuremode|chords|drums|figures|lyrics|addlyrics|notemode|unfoldRepeats|keepWithTag|removeWithTag|tag|compressMMRests|articulate)$/.test(c)) {
        if (/^(keepWithTag|removeWithTag|tag)$/.test(c) && toks[j] && (toks[j][0] === 'str' || (toks[j][0] === 'word' && !anyPitch(toks[j][1])))) j++;
        return exprEnd(toks, j, vars);
      }
      if (c === 'lyricsto') return exprEnd(toks, j + 1, vars);
      return k + 1;   /* \variable, or a command with no music argument */
    }
    return k + 1;
  }
  function wordsOf(toks, a, b) {   /* a \markup's text: its strings and words */
    var w = [];
    for (var i = a; i < b; i++) { var t = toks[i]; if (t[0] === 'str') w.push(t[1].slice(1, -1)); else if (t[0] === 'word') w.push(t[1]); }
    return w.join(' ').replace(/\s+/g, ' ').trim();
  }
  function valueAt(toks, k) {   /* "x", \markup "x", \markup { … }: -> [text, end] */
    var t = toks[k];
    if (!t) return ['', k];
    if (t[0] === 'str') return [t[1].slice(1, -1), k + 1];
    if (is(t, 'cmd', '\\markup') || is(t, 'cmd', '\\markuplist')) {
      var j = k + 1;
      while (toks[j] && toks[j][0] === 'cmd' && !is(toks[j + 1], 'p', '=')) j++;   /* \markup \bold \italic "x" */
      if (is(toks[j], 'p', '{')) { var e = blockEnd(toks, j); return [wordsOf(toks, j, e), e]; }
      if (toks[j] && toks[j][0] === 'str') return [toks[j][1].slice(1, -1), j + 1];
      return ['', j + 1];
    }
    if (t[0] === 'word' || t[0] === 'num') return [t[1], k + 1];
    return ['', k];
  }
  function header(toks, a, b) {   /* \header { title = "…" … } -> { title: '…' } */
    var h = {};
    for (var i = a; i < b; i++) if (toks[i][0] === 'word' && is(toks[i + 1], 'p', '=')) { var v = valueAt(toks, i + 2); h[toks[i][1]] = v[0]; i = Math.max(i, v[1] - 1); }
    return h;
  }

  function varLabel(n) {   /* studyXLVII -> Study XLVII, violinOne -> Violin One, Etude_3 -> Etude 3 */
    var w = n.replace(/[_-]+/g, ' ').replace(/([a-z])([A-Z0-9])/g, '$1 $2').replace(/\s+/g, ' ').trim();
    return w.charAt(0).toUpperCase() + w.slice(1);
  }
  /* top level: headers, variables, scores (a file with no \score: its top-level music is one) */
  function structure(toks, scoreNames) {
    var vars = {}, own = {}, scores = [], head = {}, loose = [], i = 0, at = {}, scoreVar = {};
    function scoreBody(a, b) {   /* inside \score { }: its header, its music; \layout \midi dropped */
      var sh = {}, music = [], lay = false, mid = false;
      for (var k = a; k < b;) {
        var t = toks[k];
        if (is(t, 'cmd', '\\header') && is(toks[k + 1], 'p', '{')) { var e = blockEnd(toks, k + 1); sh = header(toks, k + 2, e - 1); k = e; continue; }
        if ((is(t, 'cmd', '\\layout') || is(t, 'cmd', '\\midi')) && is(toks[k + 1], 'p', '{')) { if (t[1] === '\\layout') lay = true; else mid = true; k = blockEnd(toks, k + 1); continue; }
        var e2 = exprEnd(toks, k, vars);
        if (e2 <= k) e2 = k + 1;
        music.push([k, e2]); k = e2;
      }
      return { head: sh, music: music, midiOnly: mid && !lay, midi: mid };   /* a \score for the MIDI file only: usually the printed one again, unfolded */
    }
    function walk(a, b, top) {
      for (var k = a; k < b;) {
        var t = toks[k];
        if ((is(t, 'cmd', '\\header')) && is(toks[k + 1], 'p', '{')) { var e = blockEnd(toks, k + 1); var h = header(toks, k + 2, e - 1); Object.keys(h).forEach(function (x) { if (!(x in head)) head[x] = h[x]; }); k = e; continue; }
        if (/^\\(paper|layout|midi)$/.test(t[1]) && t[0] === 'cmd' && is(toks[k + 1], 'p', '{')) { k = blockEnd(toks, k + 1); continue; }
        if ((is(t, 'cmd', '\\book') || is(t, 'cmd', '\\bookpart')) && is(toks[k + 1], 'p', '{')) { var eb = blockEnd(toks, k + 1); walk(k + 2, eb - 1, false); k = eb; continue; }
        if (is(t, 'cmd', '\\score') && is(toks[k + 1], 'p', '{')) { var es = blockEnd(toks, k + 1); var sb = scoreBody(k + 2, es - 1); sb.vars = Object.assign({}, vars); scores.push(sb); k = es; continue; }   /* variables as they stand here: a later file may redefine them */
        if (t[0] === 'cmd' && scoreVar[t[1].slice(1)]) { scores.push(scoreVar[t[1].slice(1)]); k++; continue; }   /* \myScore: a \score kept in a variable, used here */
        if ((t[0] === 'word' || t[0] === 'str') && is(toks[k + 1], 'p', '=')) {   /* name = value */
          var nm = t[0] === 'str' ? t[1].slice(1, -1) : t[1], v0 = k + 2, v = toks[v0];
          if (is(v, 'cmd', '\\score') && is(toks[v0 + 1], 'p', '{') && scoreNames && scoreNames[nm]) {   /* name = \score { … }: a score only where it is used (Wohlfahrt's bowing patterns are never used without m4) */
            var es0 = blockEnd(toks, v0 + 1), sv = scoreBody(v0 + 2, es0 - 1); sv.vars = Object.assign({}, vars); scoreVar[nm] = sv; own[nm] = 1; k = es0; continue;
          }
          if (v && (is(v, 'p', '{') || is(v, 'sim', '<<') || (v[0] === 'cmd' && /^\\(relative|fixed|transpose|new|context|times|tuplet|repeat|grace|chordmode|lyricmode|drummode|figuremode|chords|lyrics|addlyrics|notemode|tag|keepWithTag|removeWithTag)$/.test(v[1])) || (v[0] === 'cmd' && vars[v[1].slice(1)]))) {
            var ev = exprEnd(toks, v0, vars); vars[nm] = toks.slice(v0, ev); at[nm] = [v0, ev]; k = ev; continue;
          }
          own[nm] = 1;   /* defined by the file itself (Scheme, markup, a number): not an unknown command when used */
          if (v && (v[0] === 'word' || v[0] === 'str') && is(toks[v0 + 1], 'p', '=')) { k = v0; continue; }   /* its value was Scheme (dropped): the next word starts the next definition */
          var vv = valueAt(toks, v0); k = Math.max(vv[1], v0); continue;   /* a string, a number or Scheme (dropped): no music */
        }
        if (top && (is(t, 'p', '{') || is(t, 'sim', '<<') || t[0] === 'cmd')) {
          var el = exprEnd(toks, k, vars);
          if (t[0] === 'cmd' && el === k + 1 && !vars[t[1].slice(1)]) { k++; continue; }   /* \version, \language, \pointAndClickOff … */
          loose.push([k, el]); k = el; continue;
        }
        k++;
      }
    }
    walk(0, toks.length, true);
    if (!scores.length && loose.length) scores.push({ head: {}, music: loose, vars: vars });
    if (!scores.length) {   /* only variables (a template made by m4 or a script, or a file meant to be included): each piece of music
                               no other variable uses is offered as a score, named after its variable */
      var used = {};
      Object.keys(vars).forEach(function (n) { vars[n].forEach(function (x) { if (x[0] === 'cmd' && x[1].slice(1) !== n && vars[x[1].slice(1)]) used[x[1].slice(1)] = 1; }); });
      Object.keys(at).forEach(function (n) { if (!used[n]) scores.push({ head: { piece: varLabel(n) }, music: [at[n]], vars: vars, fromVar: true }); });
    }
    return { vars: vars, scores: scores, head: head, own: own };
  }

  /* staves of a score: \new Staff …, inside groups (PianoStaff, StaffGroup …); music with no staff of its own is one */
  var STAFF = /^(Staff|RhythmicStaff)$/, GROUP = /^(PianoStaff|GrandStaff|StaffGroup|ChoirStaff|InnerStaffGroup|InnerChoirStaff|Score)$/,
    NOSTAFF = /^(Lyrics|ChordNames|FiguredBass|Dynamics|NoteNames|FretBoards|TabStaff|TabVoice|DrumStaff|DrumVoice|VaticanaStaff|MensuralStaff|KievanStaff|PetrucciStaff|GregorianTranscriptionStaff|Devnull)$/;
  var VIOLIN = /violin|violino|violon(?!c)|geige|viol[ií]n|vln|vl\.|vn\.|fiddle|小提琴|一提|二提/i;
  function stavesOf(toks, range, vars, skipped) {
    var staves = [];
    function slice(r) { return toks.slice(r[0], r[1]); }
    function hasStaff(tk, depth) {
      for (var i = 0; i < tk.length; i++) {
        var t = tk[i];
        if ((is(t, 'cmd', '\\new') || is(t, 'cmd', '\\context')) && tk[i + 1] && (STAFF.test(tk[i + 1][1]) || GROUP.test(tk[i + 1][1]))) return true;
        if (t[0] === 'cmd' && vars[t[1].slice(1)] && depth < 8 && hasStaff(vars[t[1].slice(1)], depth + 1)) return true;
      }
      return false;
    }
    function nameIn(tk, depth) {   /* \set Staff.instrumentName = "…" (or the older instrument / instr) */
      for (var i = 0; i < tk.length; i++) {
        var t = tk[i];
        if (t[0] === 'prop' && /^(Staff|Voice)\.(instrumentName|instrument)$/.test(t[1]) && is(tk[i + 1], 'p', '=')) { var v = valueAt(tk, i + 2)[0]; if (v) return v; }
        if (t[0] === 'cmd' && vars[t[1].slice(1)] && depth < 8) { var n2 = nameIn(vars[t[1].slice(1)], depth + 1); if (n2) return n2; }
      }
      return '';
    }
    function midiIn(tk, depth) {
      for (var i = 0; i < tk.length; i++) {
        var t = tk[i];
        if (t[0] === 'prop' && /\.midiInstrument$/.test(t[1]) && is(tk[i + 1], 'p', '=')) return valueAt(tk, i + 2)[0];
        if ((t[0] === 'word') && t[1] === 'midiInstrument' && is(tk[i + 1], 'p', '=')) return valueAt(tk, i + 2)[0];
        if (t[0] === 'cmd' && vars[t[1].slice(1)] && depth < 8) { var m2 = midiIn(vars[t[1].slice(1)], depth + 1); if (m2) return m2; }
      }
      return '';
    }
    function groupName(tk) {   /* \set PianoStaff.instrumentName = "Piano" inside the group */
      for (var i = 0; i < tk.length; i++) if (tk[i][0] === 'prop' && /^(PianoStaff|GrandStaff|StaffGroup|ChoirStaff)\.instrumentName$/.test(tk[i][1]) && is(tk[i + 1], 'p', '=')) return valueAt(tk, i + 2)[0];
      return '';
    }
    function withName(tk, a, b) { for (var i = a; i < b; i++) if (tk[i][0] === 'word' && /^(instrumentName|instrument)$/.test(tk[i][1]) && is(tk[i + 1], 'p', '=')) return valueAt(tk, i + 2)[0]; return ''; }
    function withMidi(tk, a, b) { for (var i = a; i < b; i++) if (tk[i][0] === 'word' && tk[i][1] === 'midiInstrument' && is(tk[i + 1], 'p', '=')) return valueAt(tk, i + 2)[0]; return ''; }
    function add(tk, ctxName, wName, wMidi, group, varName, tags) {
      if (!tk.some(function (t) { return t[0] === 'word' || t[0] === 'chord' || (t[0] === 'cmd' && vars[t[1].slice(1)]); })) return;   /* no notes in it */
      var nm = wName || nameIn(tk, 0) || '', mi = wMidi || midiIn(tk, 0);
      staves.push({ toks: tk, name: nm, ctx: ctxName, group: group, varName: varName, midi: mi, tags: tags || [] });
    }
    function walk(tk, group, depth, tags) {   /* tk: one structure-level expression */
      tags = tags || [];
      if (tk[0] && tk[0][0] === 'cmd' && /^\\(tag|keepWithTag|removeWithTag)$/.test(tk[0][1])) {   /* \keepWithTag "vn" …: staves of other tags left out */
        var tn = tk[1] && tk[1][0] === 'str' ? tk[1][1].slice(1, -1).split(/\s+/).filter(Boolean) : [], body = tk.slice(tn.length || (tk[1] && tk[1][0] === 'str') ? 2 : 1);
        if (tk[0][1] === '\\tag') { if (tagFits(tags, tn)) walk(body, group, depth + 1, tags); return; }
        walk(body, group, depth + 1, tags.concat([[tk[0][1] === '\\keepWithTag' ? 'keep' : 'remove', tn]])); return;
      }
      if (depth > 10 || !tk.length) return;
      var t = tk[0];
      if ((is(t, 'cmd', '\\new') || is(t, 'cmd', '\\context')) && tk[1] && tk[1][0] === 'word') {
        var w = tk[1][1], j = 2, ctxName = '', wName = '', wMidi = '';
        if (is(tk[j], 'p', '=')) { ctxName = tk[j + 1][0] === 'str' ? tk[j + 1][1].slice(1, -1) : tk[j + 1][1]; j += 2; }
        if (is(tk[j], 'cmd', '\\with') && is(tk[j + 1], 'p', '{')) { var we = blockEnd(tk, j + 1); wName = withName(tk, j + 2, we - 1); wMidi = withMidi(tk, j + 2, we - 1); j = we; }
        var rest = tk.slice(j);
        if (NOSTAFF.test(w)) { skipped[w] = (skipped[w] || 0) + 1; return; }
        if (STAFF.test(w)) { add(rest, ctxName, wName, wMidi, group, '', tags); return; }
        if (GROUP.test(w)) { inner(rest, wName || groupName(rest) || group, depth + 1, tags); return; }
        add(rest, ctxName, wName, wMidi, group, '', tags);   /* \new Voice: a staff of its own here */
        return;
      }
      if (t[0] === 'cmd' && vars[t[1].slice(1)] && tk.length === 1) {
        var v = vars[t[1].slice(1)];
        if (hasStaff(v, 0)) { walk(v, group, depth + 1, tags); return; }
        add(v, '', '', '', group, t[1].slice(1), tags); return;
      }
      if (!hasStaff(tk, 0)) { add(tk, '', '', '', group, '', tags); return; }
      inner(tk, group, depth + 1, tags);
    }
    function inner(tk, group, depth, tags) {   /* << A B >> or { A B }: each element */
      var a = 0, b = tk.length;
      while (a < b && tk[a][0] === 'cmd' && !vars[tk[a][1].slice(1)] && !/^\\(new|context)$/.test(tk[a][1])) a++;   /* \with? no: \relative … around a group is rare */
      if (is(tk[a], 'sim', '<<') || is(tk[a], 'p', '{')) { b = blockEnd(tk, a) - 1; a++; }
      for (var k = a; k < b;) {
        var t = tk[k];
        if (t[0] === 'vsep') { k++; continue; }
        if (t[0] === 'cmd' && /^\\(set|override|unset|revert)$/.test(t[1])) {   /* a setting, not a staff: \set X.y = value */
          k++; if (tk[k] && (tk[k][0] === 'prop' || tk[k][0] === 'word')) k++;
          if (is(tk[k], 'p', '=')) { k++; var vv = valueAt(tk, k); k = Math.max(vv[1], k + (tk[k] && /^(str|num|word|prop|frac)$/.test(tk[k][0]) ? 1 : 0)); }
          continue;
        }
        if (!(is(t, 'p', '{') || is(t, 'sim', '<<') || t[0] === 'cmd')) { k++; continue; }   /* = "x" 4 …: not music at this level */
        var e = exprEnd(tk, k, vars); if (e <= k) e = k + 1;
        var el = tk.slice(k, e);
        if (el[0][0] === 'cmd' && !vars[el[0][1].slice(1)] && el.length === 1) { k = e; continue; }
        walk(el, group, depth, tags); k = e;
      }
    }
    var all = [];
    range.forEach(function (r) { all = all.concat(slice(r)); });
    /* << A \\ B >> at the top: one staff with two voices */
    var flat = all.some(function (t) { return t[0] === 'vsep'; }) && !hasStaff(all, 0);
    if (flat || !hasStaff(all, 0)) { if (all.length) add(all, '', '', '', '', range.length === 1 && all.length === 1 && all[0][0] === 'cmd' ? all[0][1].slice(1) : ''); }
    else range.forEach(function (r) { walk(slice(r), '', 0, []); });
    /* names: the staff's own, its variable's, its group's with a number */
    var groups = {};
    staves.forEach(function (s) { if (!s.name && s.group) groups[s.group] = (groups[s.group] || 0) + 1; });
    var gi = {};
    staves.forEach(function (s, i) {
      if (!s.name && s.group) { gi[s.group] = (gi[s.group] || 0) + 1; var gn = s.group.replace(/[.:]+$/, '').trim(); s.name = groups[s.group] > 1 ? gn + ' ' + gi[s.group] : gn; }
      if (!s.name && s.ctx && !/^(one|two|three|four|upper|lower|up|down|rh|lh|[a-z]{1,3}\d*)$/i.test(s.ctx)) s.name = s.ctx;
      if (!s.name && s.varName) s.name = s.varName;
      if (!s.name) s.name = s.ctx || 'Staff ' + (i + 1);
      s.name = s.name.replace(/\s+/g, ' ').replace(/[.:]+$/, '').trim();
      s.violin = VIOLIN.test(s.name + ' ' + s.midi + ' ' + s.varName);
    });
    return staves;
  }

  /* ---- converting one staff: events with exact times */
  var DYN = /^(p|pp|ppp|pppp|ppppp|mp|mf|f|ff|fff|ffff|fffff|sf|sfz|fz|fp|rfz|rf|sfp|sff|sffz|n)$/;
  var ARTS = { '.': 'staccato', '>': 'accent', '^': 'strong-accent', '-': 'tenuto', '_': 'detached-legato', '!': 'staccatissimo', '|': 'staccatissimo' };
  var CMD_ART = { staccato: ['art', 'staccato'], accent: ['art', 'accent'], tenuto: ['art', 'tenuto'], marcato: ['art', 'strong-accent'],
    staccatissimo: ['art', 'staccatissimo'], portato: ['art', 'detached-legato'], fermata: ['ferm', 'fermata'], shortfermata: ['ferm', 'fermata'], longfermata: ['ferm', 'fermata'],
    trill: ['orn', 'trill-mark'], prall: ['orn', 'inverted-mordent'], mordent: ['orn', 'mordent'], turn: ['orn', 'turn'], reverseturn: ['orn', 'inverted-turn'],
    upbow: ['tech', 'up-bow'], downbow: ['tech', 'down-bow'], flageolet: ['tech', 'harmonic'], open: ['tech', 'open-string'],
    stopped: ['tech', 'stopped'], snappizzicato: ['tech', 'snap-pizzicato'], startTrillSpan: ['orn', 'trill-mark'], espressivo: ['art', 'accent'] };
  /* layout only: never affects the notes, so never reported */
  var LAYOUT = /^(stem|slur|tie|tuplet|dynamic|phrasingSlur|voice|oneVoice|shift|textLength|break|pageBreak|noBreak|pageTurn|noPageBreak|noPageTurn|allowPageTurn|mBreak|autoBeam|cadenza|once|arpeggio|glissando|laissezVibrer|stopTrillSpan|noBeam|compressFullBarRests|expandFullBarRests|compressEmptyMeasures|expandEmptyMeasures|numericTimeSignature|defaultTimeSignature|accidentalStyle|bar|breathe|pointAndClick|sustain|sostenuto|unaCorda|treCorde|harmonic|italic|bold|small|large|tiny|teeny|normalsize|huge|hideNotes|unHideNotes|hideStaffSwitch|showStaffSwitch|showStartRepeatBar|startStaff|stopStaff|easyHeads|improvisation|xNotesOn|xNotesOff|parenthesize|single|footnote|startGroup|stopGroup|startTextSpan|stopTextSpan|crescTextCresc|dimTextDim|crescHairpin|dimHairpin|deadNotes|predefinedFretboards|override|revert|set|unset|tweak|omit|hide|undo|shape|textSpannerUp|textSpannerDown|textSpannerNeutral|tieDashed|tieDotted|tieSolid|slurDashed|slurDotted|slurSolid|phrasingSlurDashed|halfopen|snappizz|repeatTie|fine|section|sectionLabel|segnoMark|codaMark|jump|caesura|clef|ottava|partcombine|partCombine|partcombineApart|partcombineChords|partcombineUnisono|partcombineSoloI|partcombineSoloII|partcombineAutomatic|unfoldRepeats|articulate|dynamicUp|dynamicDown|dynamicNeutral|grobdescriptions|newSpacingSection|tempoWholesPerMinute|markLengthOn|markLengthOff|markup|pointAndClickOff|pointAndClickOn|version|header|layout|midi|paper|include|language|mergeDifferentlyHeadedOn|mergeDifferentlyDottedOn|mergeDifferentlyHeadedOff|mergeDifferentlyDottedOff|balloonText|staffHighlight|stopStaffHighlight|harmonicsOn|harmonicsOff|ignatzekExceptionMusic|addQuote|quoteDuring|cueDuring|transposition|killCues|ambitusAfter|alterBroken|tabFullNotation|bendAfter|rightHandFinger|label|halfopen|lheel|rheel|ltoe|rtoe|signumcongruentiae|segno|coda|varcoda|downprall|upprall|prallprall|prallmordent|lineprall|downmordent|upmordent|prallup|pralldown|trillSpanner|haydnturn|slashturn|varsegno|thumb|stopped|veryshortfermata|verylongfermata|henzeshortfermata|henzelongfermata|ictus|accentus|circulus|semicirculus|augmentum|espressivo|tempo|mark|default|key|time|partial)/;
  function langPitch(lang, w, octs) {
    var p = (LANGS[lang] || LANGS.nederlands)(w);
    if (!p) return null;
    var o = 3; octs = String(octs).split('=').pop(); for (var i = 0; i < octs.length; i++) o += octs[i] === "'" ? 1 : octs[i] === ',' ? -1 : 0;
    return { s: p[0], a: p[1], o: o };   /* step 0-6 from C, alteration, octave (c = C3, c' = C4) */
  }
  var SEMI = [0, 2, 4, 5, 7, 9, 11];
  function midiOf(p) { return 12 * (p.o + 1) + SEMI[p.s] + p.a; }
  function parseDur(d, last) {
    if (!d || !/^(\d|\\breve|\\longa)/.test(d)) { var tm = /:(\d*)/.exec(d || ''); return [last[0], last[1], last[2], tm ? (+tm[1] || 32) : 0]; }
    var m = /^(\d+|\\breve|\\longa)(\.*)((?:\*\d+(?:\/\d+)?)*)(?::(\d*))?/.exec(d);
    var base = m[1] === '\\breve' ? Q(1, 2) : m[1] === '\\longa' ? Q(1, 4) : Q(+m[1]), mult = Q(1), re = /\*(\d+)(?:\/(\d+))?/g, x;
    while ((x = re.exec(m[3]))) mult = mul(mult, Q(+x[1], +(x[2] || 1)));
    return [base, m[2].length, mult, m[4] !== undefined ? (+m[4] || 32) : 0];
  }
  function length(base, dots, mult) { var v = dvd(Q(1), base), a = v; for (var i = 0; i < dots; i++) { a = mul(a, Q(1, 2)); v = add(v, a); } return mul(v, mult); }

  function tagFits(stack, names) { return stack.every(function (f) { var hit = names.some(function (n) { return f[1].indexOf(n) >= 0; }); return f[0] === 'keep' ? hit : !hit; }); }
  var OWN = {}, OLDREL = false;   /* names the file being read defines itself (set by prepare) */
  function convertStaff(toks, vars, lang, note, tagStack) {
    var TAGS = (tagStack || []).slice();
    function tagOk(names) { return tagFits(TAGS, names); }
    var S = { t: ZERO, voice: 1, factor: Q(1), tup: [], grace: false, last: [Q(4), 0, Q(1)], ev: [], lastev: null, seq: 0, clefs: [], times: [], keys: [],
      partial: null, mpos: [], barNums: [], repeats: [], bars: [], checks: [], pending: [], beamOpen: {}, tupid: 0,
      rel: null, oct: 0, trans: [], lastChord: null };
    function addPending(k, v) { S.pending.push([k, v]); }
    function blank() { return { dirs: [], arts: [], orn: [], tech: [], fing: [], strs: [], ties: false, slStart: 0, slStop: 0, beam: null, ferm: false, voice: S.voice, spacer: true }; }
    function emit(kind, pitches, base, dots, mult, trem, accs) {
      var d = mul(length(base, dots, mult), S.factor);
      var e = { kind: kind, t: S.t, d: S.grace ? ZERO : d, base: base, dots: dots, pitches: pitches, voice: S.voice, grace: S.grace, tup: S.tup.slice(), seq: S.seq++,
        ties: false, slStart: 0, slStop: 0, arts: [], orn: [], tech: [], ferm: false, fing: [], strs: [], dirs: S.pending, beam: null, trem: trem, accs: accs || [], full: false, tuptags: [] };
      S.pending = [];
      if (S.beamOpen[S.voice]) e.beam = 'continue';
      S.tup.forEach(function (tp) { if (!tp.first) { tp.first = e; e.tuptags.push(['start', tp.id]); } tp.lastn = e; });
      S.ev.push(e);
      if (!S.grace) S.t = add(S.t, d);
      S.lastev = e;
      return e;
    }
    /* a written pitch -> the sounding one: \relative, \fixed, then \transpose */
    function resolve(w, octs, inChordRef) {
      var chk = octs.indexOf('=') >= 0 ? octs.split('=')[1] : null;
      if (chk !== null) octs = octs.split('=')[0];
      var p = langPitch(lang, w, octs);
      if (!p) return null;
      if (chk !== null) { var co = langPitch(lang, w, chk); return co; }   /* octave check: the octave written after = is the note's octave */
      if (S.rel) {
        var ref = inChordRef || S.rel, marks = p.o - 3, best = null;
        for (var o = ref.o - 1; o <= ref.o + 1; o++) { var d = (o * 7 + p.s) - (ref.o * 7 + ref.s); if (Math.abs(d) <= 3 && (!best || Math.abs(d) < Math.abs(best[1]))) best = [o, d]; }
        p = { s: p.s, a: p.a, o: best[0] + marks };
      } else if (S.oct) p = { s: p.s, a: p.a, o: p.o + S.oct };
      return p;
    }
    function sounding(p) {   /* \transpose a b around it */
      S.trans.forEach(function (iv) {
        var abs = p.o * 7 + p.s + iv[0], semis = midiOf(p) + iv[1], o = Math.floor(abs / 7), s = abs - o * 7;
        p = { s: s, a: semis - midiOf({ s: s, a: 0, o: o }), o: o };
      });
      return p;
    }
    function P(tk) { this.tk = tk; this.i = 0; }
    P.prototype.peek = function (k) { return this.tk[this.i + (k || 0)] || ['eof', '']; };
    P.prototype.next = function () { var t = this.peek(); this.i++; return t; };
    P.prototype.run = function () { while (this.i < this.tk.length) this.item(); };
    P.prototype.seq = function () {
      while (!is(this.peek(), 'p', '}')) { if (this.peek()[0] === 'eof') { note('unclosed'); return; } this.item(); }
      this.next();
    };
    P.prototype.markup = function () { var v = valueAt(this.tk, this.i - 1); this.i = Math.max(v[1], this.i); return v[0]; };
    P.prototype.skipExpr = function () { var e = exprEnd(this.tk, this.i, vars); this.i = Math.max(e, this.i + 1); };
    P.prototype.postfix = function () {
      var e = S.lastev;
      for (;;) {
        var t = this.peek(), k = t[0], c = t[1];
        if (is(t, 'p', '~')) { this.next(); e.ties = true; }
        else if (is(t, 'p', '(')) { this.next(); e.slStart++; }
        else if (is(t, 'p', ')')) { this.next(); e.slStop++; }
        else if (is(t, 'p', '[')) { this.next(); e.beam = 'begin'; S.beamOpen[e.voice] = true; }
        else if (is(t, 'p', ']')) { this.next(); e.beam = 'end'; S.beamOpen[e.voice] = false; }
        else if (k === 'hair') { this.next(); var h = c[1]; if ('<>!'.indexOf(h) >= 0) e.dirs.push(['wedge', { '<': 'crescendo', '>': 'diminuendo', '!': 'stop' }[h]]); }
        else if (k === 'art') { this.next(); if (c[1] === '+') e.tech.push('stopped'); else e.arts.push(ARTS[c[1]] || 'accent'); }
        else if (k === 'fing') { this.next(); e.fing.push(c.slice(1)); }
        else if (k === 'strnum') { this.next(); e.strs.push(c); }
        else if (k === 'dir') {
          this.next(); var n = this.peek();
          if (n[0] === 'str') { this.next(); e.dirs.push(['words', n[1].slice(1, -1)]); }
          else if (is(n, 'cmd', '\\markup')) { this.next(); e.dirs.push(['words', this.markup()]); }
          else if (n[0] === 'cmd') continue;   /* -\p, ^\fermata: the command itself is read next */
        }
        else if (k === 'cmd' && DYN.test(c.slice(1))) { this.next(); e.dirs.push(['dyn', c.slice(1)]); }
        else if (k === 'cmd' && /^(cresc|dim|decresc)$/.test(c.slice(1))) { this.next(); e.dirs.push(['words', c.slice(1) + '.']); }
        else if (k === 'cmd' && CMD_ART[c.slice(1)]) {
          this.next(); var ca = CMD_ART[c.slice(1)];
          if (ca[0] === 'art') e.arts.push(ca[1]); else if (ca[0] === 'orn') e.orn.push(ca[1]); else if (ca[0] === 'tech') e.tech.push(ca[1]); else e.ferm = true;
        }
        else if (is(t, 'cmd', '\\markup')) { this.next(); e.dirs.push(['words', this.markup()]); }
        else if (is(t, 'cmd', '\\rest') && e.kind === 'note') { this.next(); e.kind = 'rest'; e.pitches = []; }
        else if (k === 'cmd' && /^\\(harmonic|laissezVibrer|repeatTie|arpeggio|glissando|breathe|noBeam|startTextSpan|stopTextSpan|startTrillSpan|stopTrillSpan|sustainOn|sustainOff|sostenutoOn|sostenutoOff|unaCorda|treCorde|footnote|tweak)$/.test(c)) {
          this.next(); if (c === '\\tweak') { this.next(); if (this.peek()[0] !== 'word' && this.peek()[0] !== 'cmd') this.next(); }
        }
        else return;
      }
    };
    P.prototype.noteWord = function (t) {
      var w = t[1], octs = t[2], acc = t[3], d = t[4], pd;
      if (w === 'r' || w === 'R' || w === 's') {
        pd = parseDur(d, S.last); S.last = pd.slice(0, 3);
        if (w === 's') { if (!S.grace) S.t = add(S.t, mul(length(pd[0], pd[1], pd[2]), S.factor)); S.lastev = blank(); return; }
        var r = emit('rest', [], pd[0], pd[1], pd[2], 0); r.full = w === 'R'; return;
      }
      if (w === 'q' && S.lastChord) {   /* q: the chord before, again */
        pd = parseDur(d, S.last); S.last = pd.slice(0, 3);
        emit('note', S.lastChord.slice(), pd[0], pd[1], pd[2], pd[3], S.lastChord.map(function () { return ''; })); return;
      }
      var p = resolve(w, octs);
      if (!p) {
        if (vars[w]) note('varNoBackslash', w); else note('notANote', w);
        S.lastev = blank(); return;
      }
      if (S.rel) S.rel = p;
      pd = parseDur(d, S.last); S.last = pd.slice(0, 3);
      var sp = sounding(p);
      S.lastChord = [sp];
      emit('note', [sp], pd[0], pd[1], pd[2], pd[3], [acc]);
    };
    P.prototype.item = function () {
      var t = this.next(), k = t[0];
      if (is(t, 'p', '{')) { this.seq(); return; }
      if (is(t, 'p', '|')) { S.checks.push(S.t); return; }
      if (k === 'word') {
        this.noteWord(t); if (S.lastev) this.postfix();
        if (S.lastev && S.lastev.spacer) { S.pending = S.pending.concat(S.lastev.dirs); S.lastev = null; }
        return;
      }
      if (k === 'chord' && t[1] === '<') {
        var ps = [], accs = [], ref = null, first = null;
        while (this.peek()[0] !== 'chord' && this.peek()[0] !== 'eof') {
          var n = this.next();
          if (n[0] === 'word') {
            var p = resolve(n[1], n[2], ref);
            if (!p) { note('notANote', n[1]); continue; }
            if (S.rel) ref = p;
            if (!first) first = p;
            ps.push(sounding(p)); accs.push(n[3]);
          }
        }
        var close = this.next();
        if (S.rel && first) S.rel = first;
        var pd = parseDur(close[2], S.last); S.last = pd.slice(0, 3);
        if (!ps.length) {   /* <>\f: marks with no note */
          S.lastev = blank(); this.postfix(); S.pending = S.pending.concat(S.lastev.dirs); S.lastev = null; return;
        }
        S.lastChord = ps.slice();
        emit('note', ps, pd[0], pd[1], pd[2], pd[3], accs); this.postfix(); return;
      }
      if (is(t, 'sim', '<<')) { this.simultaneous(); return; }
      if (k === 'cmd') { this.command(t[1].slice(1)); return; }
      if (k === 'p' && '~()[]'.indexOf(t[1]) >= 0) { if (S.lastev) { this.i--; this.postfix(); } return; }
      /* stray marks, strings, numbers: nothing to play */
    };
    /* << A B >>: A and B together. With \\ the parts between the separators are voices; inside a part the items
       sound together too (LilyPond's voicify-list: << e cis \\ a >> is a chord e+cis over a).
       \relative (as LilyPond): each part starts from where the one before ended; after >> the reference is
       where the last part ended (LilyPond 1.8 'old-relative': the FIRST part, as the Spring files ask) */
    P.prototype.simultaneous = function () {
      var t0 = S.t, v0 = S.voice, ends = [S.t], seg = 0, blocks = 0, relFirst, items = 0;
      var voices = false;
      for (var j = this.i, d = 0; j < this.tk.length; j++) {   /* separators at this level? */
        var q = this.tk[j];
        if (is(q, 'sim', '<<') || is(q, 'p', '{')) d++;
        else if (is(q, 'sim', '>>') || is(q, 'p', '}')) { if (!d) break; d--; }
        else if (!d && q[0] === 'vsep') { voices = true; break; }
      }
      while (!is(this.peek(), 'sim', '>>')) {
        if (this.peek()[0] === 'eof') break;
        if (this.peek()[0] === 'vsep') { this.next(); if (relFirst === undefined) relFirst = S.rel; seg++; S.voice = v0 + seg; ends.push(S.t); S.t = t0; continue; }
        var nx = this.peek();
        if (!voices && (is(nx, 'p', '{') || (nx[0] === 'cmd' && vars[nx[1].slice(1)]) || is(nx, 'cmd', '\\context') || is(nx, 'cmd', '\\new'))) { S.voice = v0 + blocks; blocks++; }
        S.t = t0;
        this.item(); ends.push(S.t); items++;
        if (!voices && items === 1) relFirst = S.rel;
      }
      this.next();
      if (S.rel && relFirst && OLDREL) S.rel = relFirst;
      S.t = ends.reduce(fmax, ZERO); S.voice = v0;
    };
    P.prototype.command = function (c) {
      var self = this;
      if (vars[c]) { new P(vars[c]).run(); return; }
      if (DYN.test(c)) return;
      if (c === 'time') {
        var tt = this.peek();
        if (tt[0] === 'frac') { this.next(); var nm = tt[1].split('/'); S.times.push([S.t, +nm[0], +nm[1]]); }
        else if (tt[0] === 'num' && is(this.peek(1), 'other')) this.next();
        return;
      }
      if (c === 'key') {
        var tn = this.next(), mode = this.peek()[0] === 'cmd' ? this.next()[1].slice(1) : 'major', pk = tn[0] === 'word' ? langPitch(lang, tn[1], '') : null;
        if (!pk) return;
        var MAJ = [0, 2, 4, -1, 1, 3, 5], off = { major: 0, ionian: 0, minor: -3, aeolian: -3, dorian: -2, mixolydian: -1, lydian: 1, phrygian: -4, locrian: -5 }[mode];
        S.keys.push([S.t, MAJ[pk.s] + 7 * pk.a + (off || 0), off === undefined ? 'major' : mode]); return;
      }
      if (c === 'partial') { var dpt = this.next(), pdp = parseDur(dpt[0] === 'num' ? dpt[1] : (dpt[4] || dpt[1]), S.last), pl = length(pdp[0], pdp[1], pdp[2]); if (!lt(ZERO, S.t)) S.partial = pl; else S.mpos.push([S.t, Q(-pl[0], pl[1])]); return; }
      if (c === 'vtBarNum') { var bn = this.next(); if (bn[0] === 'str') S.barNums.push([S.t, +bn[1].slice(1, -1)]); return; }
      if (c === 'vtMpos') { var mp = this.next(); if (mp[0] === 'str') { var mn = mp[1].slice(1, -1).split('/'), mv = Q(+mn[0], +mn[1]); if (!lt(ZERO, S.t) && mv[0] < 0) S.partial = Q(-mv[0], mv[1]); else S.mpos.push([S.t, mv]); } return; }
      if (c === 'tuplet' || c === 'times') {
        var fr = this.next(); if (fr[0] !== 'frac') return;
        var nn = fr[1].split('/').map(Number), n = nn[0], m = nn[1];
        if (c === 'times') { var sw = n; n = m; m = sw; }
        if (this.peek()[0] === 'num') this.next();
        S.factor = mul(S.factor, Q(m, n)); S.tupid++;
        var tp = { n: n, m: m, first: null, lastn: null, id: S.tupid }; S.tup.push(tp);
        this.item();
        S.tup.pop(); S.factor = dvd(S.factor, Q(m, n));
        if (tp.lastn) tp.lastn.tuptags.push(['stop', tp.id]);
        return;
      }
      if (/^(grace|acciaccatura|appoggiatura|slashedGrace)$/.test(c)) {
        var was = S.grace; S.grace = /^(acciaccatura|slashedGrace)$/.test(c) ? 'slash' : true;
        this.item(); S.grace = was; return;
      }
      if (c === 'afterGrace') {   /* \afterGrace [fraction] main { graces }: the graces before the next note */
        if (this.peek()[0] === 'frac') this.next();
        this.item();
        var wg = S.grace; S.grace = true; this.item(); S.grace = wg; return;
      }
      if (c === 'repeat') {
        var kind = this.next()[1], cnt = +this.next()[1] || 2;
        if (kind === 'unfold' || kind === 'percent' || kind === 'tremolo') {
          /* read once, then copied (as LilyPond: durations and \relative octaves are the written ones in every copy) */
          var u0 = S.t, ue = S.ev.length, uc = S.checks.length;
          this.item();
          var ulen = sub(S.t, u0), body = S.ev.slice(ue), bchk = S.checks.slice(uc);
          for (var r = 1; r < cnt; r++) {
            var sh = mul(ulen, Q(r));
            body.forEach(function (e) { var c2 = Object.assign({}, e, { t: add(e.t, sh), seq: S.seq++ }); S.ev.push(c2); S.lastev = c2; });
            bchk.forEach(function (c3) { S.checks.push(add(c3, sh)); });
          }
          S.t = add(u0, mul(ulen, Q(cnt)));
          return;
        }
        if (S.unfold) {   /* inside \unfoldRepeats: played out, body and endings each read once and copied */
          var self = this, cap = function () { var c0 = S.t, e0 = S.ev.length, k0 = S.checks.length; self.item(); var r = { ev: S.ev.splice(e0), ch: S.checks.splice(k0), t0: c0, len: sub(S.t, c0) }; S.t = c0; return r; };
          var place = function (r, at) { var sh = sub(at, r.t0); r.ev.forEach(function (e) { var c2 = Object.assign({}, e, { t: add(e.t, sh), seq: S.seq++ }); S.ev.push(c2); S.lastev = c2; }); r.ch.forEach(function (x) { S.checks.push(add(x, sh)); }); return add(at, r.len); };
          var ub = cap(), ua = [], ut = S.t;
          if (is(this.peek(), 'cmd', '\\alternative')) { this.next(); if (is(this.next(), 'p', '{')) while (!is(this.peek(), 'p', '}') && this.peek()[0] !== 'eof') ua.push(cap()); this.next(); }
          for (var up = 0; up < cnt; up++) { ut = place(ub, ut); if (ua.length) ut = place(ua[Math.max(0, up - (cnt - ua.length))], ut); }   /* more passes than endings: the first ending again */
          S.t = ut; return;
        }
        var t0 = S.t; this.item(); var t1 = S.t, alts = [];
        if (is(this.peek(), 'cmd', '\\alternative')) {
          this.next();
          if (is(this.next(), 'p', '{')) while (!is(this.peek(), 'p', '}') && this.peek()[0] !== 'eof') { var a0 = S.t; this.item(); alts.push([a0, S.t]); }
          this.next();
        }
        S.repeats.push([t0, t1, alts, cnt]); return;
      }
      if (c === 'relative') {
        var refp = { s: 3, a: 0, o: 3 };   /* no start pitch: as if f (LilyPond 2.18+), so the first note reads as absolute */
        if (this.peek()[0] === 'word' && langPitch(lang, this.peek()[1], this.peek()[2])) { var rw = this.next(); refp = langPitch(lang, rw[1], rw[2]); }
        var saved = S.rel, so = S.oct; S.rel = refp; S.oct = 0;
        this.item(); S.rel = saved; S.oct = so; return;
      }
      if (c === 'fixed') {
        var fw = this.next(), fp = fw[0] === 'word' ? langPitch(lang, fw[1], fw[2]) : null, sr = S.rel, so2 = S.oct;
        S.rel = null; S.oct = fp ? fp.o - 3 : 0; this.item(); S.rel = sr; S.oct = so2; return;
      }
      if (c === 'transpose') {
        var fa = this.next(), fb = this.next(), pa = fa[0] === 'word' && langPitch(lang, fa[1], fa[2]), pb = fb[0] === 'word' && langPitch(lang, fb[1], fb[2]);
        if (!pa || !pb) { this.item(); return; }
        S.trans.unshift([(pb.o * 7 + pb.s) - (pa.o * 7 + pa.s), midiOf(pb) - midiOf(pa)]);
        var rs = S.rel; this.item(); S.rel = rs; S.trans.shift(); return;
      }
      if (c === 'skip') { var sk = this.next(), sd = parseDur(sk[0] === 'num' ? sk[1] : '', S.last); if (!S.grace) S.t = add(S.t, mul(length(sd[0], sd[1], sd[2]), S.factor)); return; }
      if (c === 'tempo') {
        var words = null, qv = null, ps2 = this.peek();
        if (ps2[0] === 'str') words = this.next()[1].slice(1, -1);
        else if (is(ps2, 'cmd', '\\markup')) { this.next(); words = this.markup(); }
        if (this.peek()[0] === 'num' && is(this.peek(1), 'p', '=')) {
          var un = this.next()[1]; this.next(); var qq = this.next(); qv = [un, parseInt(qq[1], 10) || 0];
          if (this.peek()[0] === 'other' || (this.peek()[0] === 'num' && /^-/.test(this.peek()[1]))) this.next();
        }
        addPending('tempo', [words, qv]); return;
      }
      if (c === 'mark') {
        var mk = this.peek();
        if (mk[0] === 'str') { this.next(); addPending('words', mk[1].slice(1, -1)); }
        else if (is(mk, 'cmd', '\\markup')) { this.next(); addPending('words', this.markup()); }
        else if (is(mk, 'cmd', '\\default')) this.next();
        else if (mk[0] === 'word' && /^[A-Z]$/.test(mk[1]) || mk[0] === 'num') { this.next(); addPending('words', mk[1]); }   /* \mark A, \mark 3 */
        return;
      }
      if (c === 'bar') { var bt = this.next(); if (bt[0] === 'str') S.bars.push([S.t, bt[1].slice(1, -1)]); return; }
      if (c === 'markup') { addPending('words', this.markup()); return; }
      if (c === 'clef') { var cl = this.next(); S.clefs.push([S.t, cl[0] === 'str' ? cl[1].slice(1, -1) : cl[1]]); return; }
      if (c === 'set' || c === 'override' || c === 'unset' || c === 'revert' || c === 'once' || c === 'temporary') {
        if (c === 'once' || c === 'temporary') return;
        var prop = this.next();
        if (prop[0] === 'word' && is(this.peek(), 'other')) { this.next(); this.next(); }
        if ((c === 'set' || c === 'override') && is(this.peek(), 'p', '=')) {
          this.next(); var v = this.peek();
          if (is(v, 'cmd', '\\markup')) { this.next(); this.markup(); return; }
          if (v[0] === 'str' || v[0] === 'num' || v[0] === 'prop' || v[0] === 'frac' || (v[0] === 'word' && !langPitch(lang, v[1], '') && !/^[rRsq]$/.test(v[1]))) this.next();
        }
        return;
      }
      if (c === 'articulate' || c === 'compressMMRests' || c === 'compressEmptyMeasures' && is(this.peek(), 'p', '{')) { this.item(); return; }   /* wrap music: the music is read as it is */
      if (c === 'unfoldRepeats') { S.unfold = (S.unfold || 0) + 1; this.item(); S.unfold--; return; }
      if (c === 'scaleDurations') {   /* \scaleDurations 2/3 music: lengths scaled, no bracket */
        var sdv = this.next(); if (sdv[0] !== 'frac') return;
        var sq = sdv[1].split('/').map(Number), sf = Q(sq[0], sq[1]);
        S.factor = mul(S.factor, sf); this.item(); S.factor = dvd(S.factor, sf); return;
      }
      if (c === 'transposition') { if (this.peek()[0] === 'word') this.next(); return; }   /* a sounding-pitch note for MIDI only; the written notes stay */
      if (c === 'tweak') { this.next(); var tv = this.peek(); if (tv[0] === 'str' || tv[0] === 'num') this.next(); return; }
      if (c === 'omit' || c === 'hide' || c === 'undo' || c === 'shape') { if (this.peek()[0] === 'word' || this.peek()[0] === 'prop') this.next(); return; }
      if (c === 'change') { this.next(); if (is(this.peek(), 'p', '=')) { this.next(); this.next(); } return; }
      if (c === 'new' || c === 'context') {
        var cw = this.next();
        if (is(this.peek(), 'p', '=')) { this.next(); this.next(); }
        if (is(this.peek(), 'cmd', '\\with') && is(this.peek(1), 'p', '{')) { this.next(); this.i = blockEnd(this.tk, this.i); }
        if (cw[0] === 'word' && NOSTAFF.test(cw[1])) { if (is(this.peek(), 'cmd', '\\lyricsto')) this.i += 2; this.skipExpr(); note('skipCtx', cw[1]); }
        return;
      }
      if (c === 'with' && is(this.peek(), 'p', '{')) { this.i = blockEnd(this.tk, this.i); return; }
      if (/^(lyricmode|addlyrics|lyrics|chordmode|chords|figuremode|figures|drummode|drums)$/.test(c)) { this.skipExpr(); note('skipCtx', /lyric/.test(c) ? 'Lyrics' : /chord/.test(c) ? 'ChordNames' : /fig/.test(c) ? 'FiguredBass' : 'DrumStaff'); return; }
      if (c === 'lyricsto') { this.next(); this.skipExpr(); note('skipCtx', 'Lyrics'); return; }
      if (/^(tag|keepWithTag|removeWithTag)$/.test(c)) {   /* \keepWithTag "x" music: untagged music and music tagged x */
        var tg = this.peek(), names = [];
        if (tg[0] === 'str' || (tg[0] === 'word' && !anyPitch(tg[1]))) { this.next(); names = (tg[0] === 'str' ? tg[1].slice(1, -1) : tg[1]).split(/\s+/).filter(Boolean); }
        if (c === 'tag') { if (!tagOk(names)) this.skipExpr(); return; }
        TAGS.push([c === 'keepWithTag' ? 'keep' : 'remove', names]); this.item(); TAGS.pop(); return;
      }
      if (c === 'header' || c === 'layout' || c === 'midi' || c === 'paper') { if (is(this.peek(), 'p', '{')) this.i = blockEnd(this.tk, this.i); return; }
      if (c === 'language' || c === 'include' || c === 'version' || c === 'sourcefilename' || c === 'sourcefileline') { if (this.peek()[0] === 'str') this.next(); return; }
      if (CMD_ART[c] || /^(cresc|dim|decresc)$/.test(c)) { if (S.lastev) { this.i--; this.postfix(); } return; }
      if (c === 'rest' || c === 'harmonic') return;
      if (c === 'ottava') { if (this.peek()[0] === 'num' || this.peek()[0] === 'other') this.next(); return; }
      if (c === 'partcombine' || c === 'partCombine') { var pt0 = S.t, v1 = S.voice; this.item(); var e1 = S.t; S.t = pt0; S.voice = v1 + 1; this.item(); S.t = fmax(e1, S.t); S.voice = v1; return; }
      if (LAYOUT.test(c) || OWN[c]) return;
      note('unknownCmd', '\\' + c);
    };
    new P(toks).run();
    return { ev: S.ev, times: S.times, keys: S.keys, partial: S.partial, mpos: S.mpos, barNums: S.barNums, repeats: S.repeats, bars: S.bars, checks: S.checks, clefs: S.clefs, end: S.t };
  }

  /* ---- several staves -> one MusicXML score (as ly2xml.py + parts_merge.py) */
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  var TYPES = { '1/2': 'breve', '1/4': 'long', '1/1': 'whole', '2/1': 'half', '4/1': 'quarter', '8/1': 'eighth', '16/1': '16th', '32/1': '32nd', '64/1': '64th', '128/1': '128th' };
  var ALTS = { 2: 'double-sharp', 1: 'sharp', 0: 'natural', '-1': 'flat', '-2': 'flat-flat' };
  var CLEFS = { treble: ['G', 2], violin: ['G', 2], G: ['G', 2], G2: ['G', 2], 'treble_8': ['G', 2], 'treble^8': ['G', 2], french: ['G', 1], alto: ['C', 3], C: ['C', 3], tenor: ['C', 4], bass: ['F', 4], F: ['F', 4], 'bass_8': ['F', 4], soprano: ['C', 1], mezzosoprano: ['C', 2], baritone: ['C', 5] };
  function keymap(f) { var k = { C: 0, D: 0, E: 0, F: 0, G: 0, A: 0, B: 0 }, o = 'FCGDAEB'; if (f > 0) for (var i = 0; i < f; i++) k[o[i]] = 1; else for (var j = 0; j < -f; j++) k[o[6 - j]] = -1; return k; }
  function spell(d) { var bs = [1, 2, 4, 8, 16, 32, 64, 128]; for (var i = 0; i < bs.length; i++) for (var dots = 0; dots < 3; dots++) if (eq(length(Q(bs[i]), dots, Q(1)), d)) return [Q(bs[i]), dots]; return null; }
  function pkey(p) { return p.s + ':' + p.a + ':' + p.o; }

  function build(parts, meta, warn) {
    /* timing shared by every staff (LilyPond's Timing is the score's): time signatures, upbeat, repeats, bar lines */
    var times = {}, partial = null, reps = {}, barsW = {}, END = ZERO, checks = [], mposW = {};
    /* timing is the whole score's (as in LilyPond): every staff's, the chosen part's first where two set it at the same moment */
    parts.forEach(function (R) {
      R.times.forEach(function (x) { if (!(fk(x[0]) in times)) times[fk(x[0])] = [x[0], x[1], x[2]]; });
      if (!partial && R.partial) partial = R.partial;
      (R.mpos || []).forEach(function (m) { if (!(fk(m[0]) in mposW)) mposW[fk(m[0])] = m; });
      R.repeats.forEach(function (r) {
        var o = reps[fk(r[0])];
        if (!o || (r[2].length && !o[2].length) || (!!r[2].length === !!o[2].length && lt(o[1], r[1]))) reps[fk(r[0])] = [r[0], r[1], r[2].slice(), r[3]];
      });
      R.bars.forEach(function (b) { if (!(fk(b[0]) in barsW)) barsW[fk(b[0])] = b; });
      END = fmax(END, R.end);
    });
    checks = parts[0].checks;
    if (!('0/1' in times)) times['0/1'] = [ZERO, 4, 4];
    var repeats = Object.keys(reps).map(function (k) { return reps[k]; }).sort(function (a, b) { return cmp(a[0], b[0]); });
    var barList = Object.keys(barsW).map(function (k) { return barsW[k]; }).sort(function (a, b) { return cmp(a[0], b[0]); }), stR = ZERO;
    barList.forEach(function (b) {   /* repeat signs written as bar lines */
      var s = b[1]; if (s.indexOf(':') < 0) return;
      if (s[0] === ':' && !repeats.some(function (r) { return eq(r[0], stR) && eq(r[1], b[0]); })) repeats.push([stR, b[0], [], 2]);
      if (s[s.length - 1] === ':') stR = b[0];
    });
    repeats.sort(function (a, b) { return cmp(a[0], b[0]); });
    var tsorted = Object.keys(times).map(function (k) { return times[k]; }).sort(function (a, b) { return cmp(a[0], b[0]); });
    if (!lt(ZERO, END)) throw LyErr('noMusic');
    var bars = [], t = ZERO, first = true, guard = 0, cont = {};
    while (lt(t, END) && guard++ < 20000) {
      var sig = tsorted.filter(function (x) { return le(x[0], t); }).pop(), L = Q(sig[1], sig[2]);
      if (first && partial && lt(ZERO, partial)) L = partial;
      first = false;
      /* a measure position set at x: the bar running at x ends there; from x the next bar line is -v later (v < 0) or L - v */
      var mx = Object.keys(mposW).map(function (k) { return mposW[k]; }).filter(function (m) { return le(t, m[0]) && lt(m[0], add(t, L)); }).sort(function (a, b) { return cmp(a[0], b[0]); })[0];
      if (mx && eq(mx[0], t)) { L = mx[1][0] < 0 ? Q(-mx[1][0], mx[1][1]) : sub(L, mx[1]); delete mposW[fk(t)]; if (!lt(ZERO, L)) L = Q(sig[1], sig[2]); cont[fk(t)] = 1; }
      else if (mx) L = sub(mx[0], t);
      var nxt = tsorted.filter(function (x) { return lt(t, x[0]) && lt(x[0], add(t, L)); }), e_ = nxt.length ? nxt[0][0] : (lt(add(t, L), END) ? add(t, L) : END);
      bars.push([t, e_, [sig[1], sig[2]]]); t = e_;
    }
    /* a repeat sign inside a bar: cut there, the second half an implicit bar with the same number */
    var starts0 = {}; bars.forEach(function (b) { starts0[fk(b[0])] = 1; });
    var cutSet = {};
    repeats.forEach(function (r) { [r[0], r[1]].concat([].concat.apply([], r[2])).forEach(function (x) { if (!starts0[fk(x)] && !eq(x, END)) cutSet[fk(x)] = x; }); });
    Object.keys(cutSet).map(function (k) { return cutSet[k]; }).sort(cmp).forEach(function (x) {
      for (var i = 0; i < bars.length; i++) if (lt(bars[i][0], x) && lt(x, bars[i][1])) { var b = bars[i]; bars.splice(i, 1, [b[0], x, b[2]], [x, b[1], b[2]]); cont[fk(x)] = 1; return; }
    });
    var num = (partial ? 0 : 1) - 1, BNUM = [];
    bars.forEach(function (b) { if (!cont[fk(b[0])]) num++; BNUM.push(num); });
    var startSet = {}; bars.forEach(function (b) { startSet[fk(b[0])] = 1; });
    var off = 0, firstOff = null; checks.forEach(function (c) { if (!startSet[fk(c)] && !eq(c, END)) { off++; if (!firstOff) firstOff = c; } });
    var nOff = 0, nFirst = null;
    (parts[0].barNums || []).forEach(function (bn) { var q = -1; for (var z = 0; z < bars.length; z++) if (le(bars[z][0], bn[0])) q = z; var want = q < 0 ? null : BNUM[q];   /* LilyPond compares with the bar running at that moment */ if (want !== bn[1]) { nOff++; if (nFirst === null) nFirst = bn[1]; } });
    if (nOff) warn('barNumbers', [nOff, nFirst]);
    if (off) { var fb = 0; for (var q = 0; q < bars.length; q++) if (le(bars[q][0], firstOff)) fb = BNUM[q]; warn('barChecks', [off, fb]); }
    function barOf(x) { for (var i = 0; i < bars.length; i++) if (le(bars[i][0], x) && lt(x, bars[i][1])) return i; return bars.length - 1; }

    /* each staff: chords, notes split over bar lines, ties, beams */
    var SHORT = { '8/1': 1, '16/1': 1, '32/1': 1, '64/1': 1, '128/1': 1 };
    var P = parts.map(function (R) {
      var ev = R.ev.slice().sort(function (a, b) { return a.voice - b.voice || cmp(a.t, b.t) || (a.grace ? 0 : 1) - (b.grace ? 0 : 1) || a.seq - b.seq; }), merged = [];
      ev.forEach(function (e) {
        var p = merged[merged.length - 1];
        if (p && e.kind === 'note' && p.kind === 'note' && !e.grace && !p.grace && p.voice === e.voice && eq(p.t, e.t) && eq(p.d, e.d)) {
          p.pitches = p.pitches.concat(e.pitches); p.accs = p.accs.concat(e.accs);
          ['arts', 'orn', 'tech', 'fing', 'strs', 'dirs', 'tuptags'].forEach(function (k) { p[k] = p[k].concat(e[k]); });
          p.ties = p.ties || e.ties; p.slStart += e.slStart; p.slStop += e.slStop; p.ferm = p.ferm || e.ferm; p.beam = p.beam || e.beam; return;
        }
        if (p && p.voice === e.voice && !e.grace && !p.grace && eq(p.t, e.t) && lt(ZERO, e.d)) e.voice += 4;
        merged.push(e);
      });
      ev = merged.sort(function (a, b) { return a.voice - b.voice || cmp(a.t, b.t) || (a.grace ? 0 : 1) - (b.grace ? 0 : 1) || a.seq - b.seq; });
      /* voices numbered 1, 2 … in order (a settings-only block before the music made the violin voice 2) */
      var vmap = {}, vn = 0; ev.forEach(function (e) { if (!(e.voice in vmap) && !e.grace) vmap[e.voice] = ++vn; });
      ev.forEach(function (e) { if (!(e.voice in vmap)) vmap[e.voice] = ++vn; e.voice = vmap[e.voice]; });
      var out = [];
      ev.forEach(function (e) {
        while (lt(ZERO, e.d) && !e.grace) {
          var bi = barOf(e.t);
          if (le(add(e.t, e.d), bars[bi][1])) break;
          var cut = sub(bars[bi][1], e.t), rest = sub(e.d, cut), sc = spell(cut);
          if (e.tup.length || !sc) break;
          var a = Object.assign({}, e, { d: cut, base: sc[0], dots: sc[1], slStop: 0, ferm: false, ties: e.kind === 'note', split: true });
          out.push(a);
          var sr = spell(rest) || [e.base, e.dots];
          e = Object.assign({}, e, { t: bars[bi][1], d: rest, base: sr[0], dots: sr[1], dirs: [], arts: [], slStart: 0, fing: [], strs: [], tiedfrom: true, tuptags: [] });
        }
        out.push(e);
      });
      ev = out;
      ev.forEach(function (e, i) {
        if (!(e.ties && e.kind === 'note')) return;
        var end = add(e.t, e.d), nx = null;
        for (var j = i + 1; j < ev.length; j++) { var x = ev[j]; if (x.voice === e.voice && !x.grace && le(end, x.t)) { nx = x; break; } }
        if (nx && eq(nx.t, end)) {
          var nk = {}; nx.pitches.forEach(function (p) { nk[pkey(p)] = 1; });
          e.tieTo = e.pitches.filter(function (p) { return nk[pkey(p)]; }).map(pkey);
          nx.tieFrom = (nx.tieFrom || []).concat(e.tieTo);
        }
      });
      var voices = {}; ev.forEach(function (e) { voices[e.voice] = 1; });
      Object.keys(voices).forEach(function (v) {
        var grp = [];
        ev.filter(function (e) { return e.voice === +v && !e.grace; }).forEach(function (e) {
          var b = e.beam;
          if (b === 'begin') grp = [e]; else if ((b === 'continue' || b === 'end') && grp.length) grp.push(e); else grp = [];
          if (b === 'end' && grp.length) {
            var ok = grp.length > 1 && grp.every(function (x) { return x.kind === 'note' && SHORT[fk(x.base)]; }), bs = {};
            grp.forEach(function (x) { bs[barOf(x.t)] = 1; });
            grp.forEach(function (x, n) { x.beamx = !ok || Object.keys(bs).length > 1 ? null : n === 0 ? 'begin' : n === grp.length - 1 ? 'end' : 'continue'; });
            grp = [];
          }
        });
      });
      return { R: R, ev: ev, voices: Object.keys(voices).map(Number).sort(function (a, b) { return a - b; }) };
    });

    /* divisions: one for the whole score */
    var DIV = 1;
    function take(x) { var den = Q(x[0] * 4, x[1])[1]; DIV = DIV * den / gcd(DIV, den); }
    P.forEach(function (p) { p.ev.forEach(function (e) { take(e.t); take(e.d); }); });
    bars.forEach(function (b) { take(b[0]); take(b[1]); });
    if (DIV > 1e7) throw LyErr('tooComplex');
    function dv(x) { return Math.round(x[0] * 4 * DIV / x[1]); }

    var repStart = {}, repEnd = {}, endingBars = [];
    repeats.forEach(function (r) { repStart[fk(r[0])] = 1; repEnd[fk(r[2].length ? r[2][0][1] : r[1])] = r; r[2].forEach(function (a, n) { endingBars.push([a[0], a[1], n + 1, n + 1 < r[2].length]); }); });
    var x = ['<?xml version="1.0" encoding="UTF-8"?>\n<score-partwise version="3.1">'];
    if (meta.title) x.push('<work><work-title>' + esc(meta.title) + '</work-title></work>');
    x.push('<identification>');
    if (meta.composer) x.push('<creator type="composer">' + esc(meta.composer) + '</creator>');
    if (meta.rights) x.push('<rights>' + esc(meta.rights) + '</rights>');
    x.push('<encoding><software>Violin Toolkit LilyPond import</software></encoding><miscellaneous><miscellaneous-field name="vtsolo">P1</miscellaneous-field><miscellaneous-field name="vtsource">' + esc(meta.source || '') + '</miscellaneous-field></miscellaneous></identification><part-list>');
    P.forEach(function (p, i) { x.push('<score-part id="P' + (i + 1) + '"><part-name>' + esc(p.R.name || 'Part ' + (i + 1)) + '</part-name></score-part>'); });
    x.push('</part-list>');
    var notes = 0;
    P.forEach(function (p, pi) {
      var R = p.R, ev = p.ev, keys = R.keys.slice().sort(function (a, b) { return cmp(a[0], b[0]); });
      function keyat(t) { var k = [ZERO, 0, 'major']; keys.forEach(function (kk) { if (le(kk[0], t)) k = kk; }); return k; }
      var clefs = R.clefs.slice().sort(function (a, b) { return cmp(a[0], b[0]); });
      function clefat(bi) { var c = 'treble', bend = bars[bi][1]; clefs.forEach(function (cc) { if (lt(cc[0], bend)) c = cc[1]; }); return c; }
      var prevSig = null, prevKey = null, tempoDone = false, byBar = bars.map(function () { return []; });
      ev.forEach(function (e) { byBar[barOf(e.t)].push(e); });
      x.push('<part id="P' + (pi + 1) + '">');
      bars.forEach(function (b, bi) {
        var b0 = b[0], b1 = b[1], sig = b[2];
        x.push('<measure number="' + BNUM[bi] + '"' + ((partial && bi === 0) || cont[fk(b0)] ? ' implicit="yes"' : '') + '>');
        var left = [];
        if (repStart[fk(b0)]) left.push('<bar-style>heavy-light</bar-style><repeat direction="forward"/>');
        endingBars.forEach(function (eb) { if (eq(eb[0], b0)) left.push('<ending number="' + eb[2] + '" type="start">' + eb[2] + '.</ending>'); });
        if (left.length) x.push('<barline location="left">' + left.join('') + '</barline>');
        var k = keyat(b0), kk = k[1] + ':' + k[2], ss = sig.join('/'), cl = clefat(bi), at = [];
        if (bi === 0) at.push('<divisions>' + DIV + '</divisions>');
        if (bi === 0 || kk !== prevKey) at.push('<key><fifths>' + k[1] + '</fifths><mode>' + esc(k[2]) + '</mode></key>');
        if (bi === 0 || ss !== prevSig) at.push('<time><beats>' + sig[0] + '</beats><beat-type>' + sig[1] + '</beat-type></time>');
        if (bi === 0 || cl !== clefat(bi - 1)) { var cs = CLEFS[cl] || CLEFS[String(cl).replace(/[_^]\d+$/, '')] || ['G', 2]; at.push('<clef><sign>' + cs[0] + '</sign><line>' + cs[1] + '</line></clef>'); }
        if (at.length) x.push('<attributes>' + at.join('') + '</attributes>');
        prevSig = ss; prevKey = kk;
        var km = keymap(k[1]), accst = {}, pos = b0, bev = byBar[bi], wrote = 0;
        p.voices.forEach(function (v, vi) {
          var vev = bev.filter(function (e) { return e.voice === v; });
          if (!vev.length) return;
          wrote++;
          if (vi && lt(b0, pos)) x.push('<backup><duration>' + dv(sub(pos, b0)) + '</duration></backup>');
          pos = b0;
          vev.forEach(function (e) {
            if (lt(pos, e.t)) { x.push('<forward><duration>' + dv(sub(e.t, pos)) + '</duration><voice>' + v + '</voice></forward>'); pos = e.t; }
            var seen = {};
            e.dirs.forEach(function (dd) {
              var key = dd[0] + JSON.stringify(dd[1]); if (seen[key]) return; seen[key] = 1;
              var kind = dd[0], val = dd[1], body = '', snd = '';
              if (kind === 'dyn') body = '<direction-type><dynamics><' + val + '/></dynamics></direction-type>';
              else if (kind === 'wedge') body = '<direction-type><wedge type="' + val + '"/></direction-type>';
              else if (kind === 'words') body = val ? '<direction-type><words>' + esc(val) + '</words></direction-type>' : '';
              else if (kind === 'tempo') {
                if (val[0]) body += '<direction-type><words>' + esc(val[0]) + '</words></direction-type>';
                if (val[1] && val[1][1]) {
                  var u = val[1][0], dots = (u.match(/\./g) || []).length, ub = Q(parseInt(u, 10) || 4), ty = TYPES[fk(ub)] || 'quarter';
                  body += '<direction-type><metronome><beat-unit>' + ty + '</beat-unit>' + new Array(dots + 1).join('<beat-unit-dot/>') + '<per-minute>' + val[1][1] + '</per-minute></metronome></direction-type>';
                  var qn = mul(length(ub, dots, Q(1)), Q(4)), qt = Math.round(val[1][1] * qn[0] / qn[1] * 100) / 100;
                  snd = '<sound tempo="' + qt + '"/>'; tempoDone = true;
                }
              }
              if (body) x.push('<direction placement="' + (kind === 'dyn' || kind === 'wedge' ? 'below' : 'above') + '">' + body + '<voice>' + v + '</voice>' + snd + '</direction>');
            });
            var ps = e.pitches.length ? e.pitches : [null];
            ps.forEach(function (pp, pj) {
              var n = ['<note>'];
              if (e.grace) n.push(e.grace === 'slash' ? '<grace slash="yes"/>' : '<grace/>');
              if (pj) n.push('<chord/>');
              if (!pp) n.push(e.full && eq(e.d, sub(b1, b0)) ? '<rest measure="yes"/>' : '<rest/>');
              else n.push('<pitch><step>' + STEPS[pp.s] + '</step>' + (pp.a ? '<alter>' + pp.a + '</alter>' : '') + '<octave>' + pp.o + '</octave></pitch>');
              if (!e.grace) n.push('<duration>' + dv(e.d) + '</duration>');
              var tf = pp && (e.tieFrom || []).indexOf(pkey(pp)) >= 0, tt = pp && (e.tieTo || []).indexOf(pkey(pp)) >= 0;
              if (tf) n.push('<tie type="stop"/>'); if (tt) n.push('<tie type="start"/>');
              n.push('<voice>' + v + '</voice>');
              if (!(e.full && eq(e.d, sub(b1, b0)))) { n.push('<type>' + (TYPES[fk(e.base)] || 'quarter') + '</type>'); for (var di = 0; di < e.dots; di++) n.push('<dot/>'); }
              if (pp) {
                var ak = STEPS[pp.s] + pp.o, cur = ak in accst ? accst[ak] : km[STEPS[pp.s]], forced = e.accs[pj] === '!' || e.accs[pj] === '?' ? e.accs[pj] : '';
                if ((cur !== pp.a || forced) && !tf && ALTS[pp.a]) n.push('<accidental' + (forced === '?' ? ' parentheses="yes"' : '') + '>' + ALTS[pp.a] + '</accidental>');
                accst[ak] = pp.a;
                if (!pj && !e.tiedfrom && !e.grace) notes++;
                else if (pj && !e.tiedfrom && !e.grace) notes++;
              }
              if (e.tup.length) { var an = 1, nn2 = 1; e.tup.forEach(function (tp) { an *= tp.n; nn2 *= tp.m; }); n.push('<time-modification><actual-notes>' + an + '</actual-notes><normal-notes>' + nn2 + '</normal-notes></time-modification>'); }
              if (e.beamx && !e.grace) n.push('<beam number="1">' + e.beamx + '</beam>');
              var no = [];
              if (tf) no.push('<tied type="stop"/>'); if (tt) no.push('<tied type="start"/>');
              if (pj === 0) {
                for (var s1 = 0; s1 < e.slStop; s1++) no.push('<slur type="stop" number="1"/>');
                for (var s2 = 0; s2 < e.slStart; s2++) no.push('<slur type="start" number="1"/>');
                e.tuptags.forEach(function (tg) { no.push('<tuplet type="' + tg[0] + '" number="' + (1 + tg[1] % 2) + '" bracket="yes"/>'); });
                if (e.orn.length || e.trem) {
                  var o = e.orn.map(function (y) { return '<' + y + '/>'; });
                  if (e.trem) { var flags = { '8/1': 1, '16/1': 2, '32/1': 3 }[fk(e.base)] || 0; o.push('<tremolo type="single">' + Math.max(1, Math.round(Math.log(e.trem) / Math.LN2) - 2 - flags) + '</tremolo>'); }
                  no.push('<ornaments>' + o.join('') + '</ornaments>');
                }
                if (e.tech.length || e.fing.length || e.strs.length) no.push('<technical>' + e.tech.map(function (y) { return '<' + y + '/>'; }).join('') + e.fing.map(function (f) { return '<fingering>' + esc(f) + '</fingering>'; }).join('') + e.strs.map(function (s) { return '<string>' + esc(s) + '</string>'; }).join('') + '</technical>');
                if (e.arts.length) no.push('<articulations>' + e.arts.map(function (y) { return '<' + y + '/>'; }).join('') + '</articulations>');
                if (e.ferm) no.push('<fermata type="upright"/>');
              }
              if (no.length) n.push('<notations>' + no.join('') + '</notations>');
              n.push('</note>'); x.push(n.join(''));
            });
            if (!e.grace) pos = add(e.t, e.d);
          });
          if (lt(pos, b1)) { x.push('<forward><duration>' + dv(sub(b1, pos)) + '</duration><voice>' + v + '</voice></forward>'); pos = b1; }   /* the bar runs to its bar line (it may end in a skip, s4) */
        });
        if (!wrote) x.push('<forward><duration>' + dv(sub(b1, b0)) + '</duration><voice>1</voice></forward>');   /* a bar of skips only */
        var right = [], st = barsW[fk(b1)] ? barsW[fk(b1)][1] : (eq(b1, END) ? '|.' : null), re = repEnd[fk(b1)];
        if (re) {
          right.push('<bar-style>light-heavy</bar-style>');
          endingBars.forEach(function (eb) { if (eq(eb[1], b1) && eb[3]) right.push('<ending number="' + eb[2] + '" type="stop"/>'); });
          right.push('<repeat direction="backward"' + (re[3] !== 2 && !re[2].length ? ' times="' + re[3] + '"' : '') + '/>');
        } else {
          endingBars.forEach(function (eb) { if (eq(eb[1], b1)) { if (!right.length) right.push('<bar-style>' + (eq(b1, END) ? 'light-heavy' : 'regular') + '</bar-style>'); right.push('<ending number="' + eb[2] + '" type="' + (eb[3] ? 'stop' : 'discontinue') + '"/>'); } });
          if (!right.length && st && { '||': 1, '|.': 1, '.|': 1, '..': 1 }[st]) right.push('<bar-style>' + { '||': 'light-light', '|.': 'light-heavy', '.|': 'heavy-light', '..': 'light-light' }[st] + '</bar-style>');
        }
        if (right.length) x.push('<barline location="right">' + right.join('') + '</barline>');
        x.push('</measure>');
      });
      x.push('</part>');
      if (pi === 0) p.notes = notes;
    });
    x.push('</score-partwise>');
    return { xml: x.join('\n'), bars: bars.length, notes: P[0].notes || 0 };
  }

  /* ---- the public part */
  function prepare(files, main, which) {   /* which 'midi': the scores LilyPond writes MIDI files for, in order (tests compare with those) */
    var L = load(files, main), st = structure(L.toks, L.scoreNames), skippedCtx = {}, scores = [];
    OWN = st.own; OLDREL = L.oldRel;
    var printed = st.scores.filter(function (sc) { return which === 'midi' ? sc.midi : !sc.midiOnly; });
    (printed.length || which === 'midi' ? printed : st.scores).forEach(function (sc, i) {
      var staves = stavesOf(L.toks, sc.music, sc.vars, skippedCtx).filter(function (s) { return s.toks.length; });
      if (!staves.length) return;
      var lbl = sc.head.piece || sc.head.title || sc.head.subtitle || sc.head.opus || '';
      scores.push({ label: lbl, head: sc.head, staves: staves, n: i + 1, vars: sc.vars });
    });
    return { L: L, st: st, scores: scores, skippedCtx: skippedCtx };
  }
  function pickDefault(scores) {
    for (var i = 0; i < scores.length; i++) for (var j = 0; j < scores[i].staves.length; j++) if (scores[i].staves[j].violin) return [i, j];
    return [0, 0];
  }
  function scan(files, main, which) {
    var pr = prepare(files, main, which), h = pr.st.head;
    return {
      scores: pr.scores.map(function (s, i) { return { label: s.label || '', n: i + 1, staves: s.staves.map(function (t) { return { name: t.name, violin: t.violin }; }) }; }),
      pick: pickDefault(pr.scores), missing: pr.L.missing, title: h.title || h.mutopiatitle || '', composer: h.composer || h.mutopiacomposer || '', badLang: pr.L.badLang
    };
  }
  function convert(files, main, si, ti, which) {
    var pr = prepare(files, main, which), notes = {}, skipped = [];
    if (!pr.scores.length) throw LyErr('noMusic');
    if (si === undefined || ti === undefined) { var d = pickDefault(pr.scores); si = d[0]; ti = d[1]; }
    var sc = pr.scores[si] || pr.scores[0], h = pr.st.head;
    var order = [sc.staves[ti] || sc.staves[0]].concat(sc.staves.filter(function (s, i) { return i !== ti; }));
    function note(kind, what) { var k = kind + ':' + (what || ''); notes[k] = (notes[k] || 0) + 1; }
    var parts = order.map(function (s) {
      var R = convertStaff(s.toks, sc.vars, pr.L.lang, note, s.tags);
      R.name = s.name; return R;
    });
    var title = sc.head.title || h.title || h.mutopiatitle || '', piece = sc.head.piece || sc.head.subtitle || '';
    if (piece && piece !== title) title = title ? title + ' – ' + piece : piece;
    var warns = {};
    var out = build(parts, { title: title, composer: sc.head.composer || h.composer || h.mutopiacomposer || '', rights: h.copyright || h.license || '', source: main }, function (k, n) { warns[k] = n; });
    if (!out.notes) throw LyErr('noNotes');
    /* what was left out, in plain words (Milestone 2 makes the wording; here: kinds and counts) */
    if (pr.L.missing.length) skipped.push(['missing', pr.L.missing.join(', ')]);
    if (pr.L.badLang) skipped.push(['lang', pr.L.badLang]);
    if (pr.L.scheme) skipped.push(['scheme', pr.L.scheme]);
    if (pr.L.m4) skipped.push(['m4', pr.L.m4]);   /* m4 template calls taken out (not said to the user: the pieces are offered instead) */
    var unk = [], ctx = {};
    Object.keys(notes).forEach(function (k) {
      var kind = k.split(':')[0], what = k.slice(kind.length + 1);
      if (kind === 'unknownCmd') unk.push(what);
      else if (kind === 'skipCtx') ctx[what] = 1;
      else if (kind === 'notANote' || kind === 'varNoBackslash') skipped.push(['notANote', what]);
      else if (kind === 'unclosed') skipped.push(['unclosed', '']);
    });
    Object.keys(pr.skippedCtx).forEach(function (w) { ctx[w] = 1; });
    if (unk.length) skipped.push(['unknown', unk.slice(0, 8).join(' ') + (unk.length > 8 ? ' …' : '')]);
    if (Object.keys(ctx).length) skipped.push(['contexts', Object.keys(ctx).join(', ')]);
    if (warns.barNumbers) skipped.push(['barNumbers', warns.barNumbers[0], warns.barNumbers[1]]);
    if (warns.barChecks) skipped.push(['barChecks', warns.barChecks[0], warns.barChecks[1]]);
    return { xml: out.xml, title: title, composer: sc.head.composer || h.composer || '', skipped: skipped, bars: out.bars, notes: out.notes, part: order[0].name, parts: order.map(function (s) { return s.name; }) };
  }
  function debugStaff(files, main, si, ti) {   /* tests: the chosen staff's raw result (bar checks, times) */
    var pr = prepare(files, main), st = pr.scores[si || 0].staves[ti || 0], notes = {};
    var R = convertStaff(st.toks, pr.scores[si || 0].vars, pr.L.lang, function (k, w) { notes[k + ':' + w] = (notes[k + ':' + w] || 0) + 1; }, st.tags);
    return { R: R, notes: notes, frac: { add: add, sub: sub, lt: lt, le: le, eq: eq, Q: Q } };
  }
  var api = { scan: scan, convert: convert, _tokenize: tokenize, _staff: debugStaff, _dropScheme: dropScheme };
  root.LY = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
