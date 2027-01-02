(function () {
  /* MIDI player (Trix, 2026-11-06): play a one-part violin MIDI file. The fingerboard below lights each note
     as it sounds (APP.board, from board.html: every note grey, the played one in its string colour with the
     string wobble and rings), and a one-line score scrolls past a playhead above it, like the video Trix
     sent. Demo tunes are built in (src/midi/*.mid); a file can be imported (kept for this visit only). */
  var $ = function (id) { return document.getElementById(id); };
  var DEMOS = /*DEMOS*/[];
  var top = $('mpTop'), bar = $('mpBar'), songSel = $('mpSong'), fileIn = $('mpFile'), msg = $('mpMsg');
  var playBtn = $('mpPlay'), seek = $('mpSeek'), timeEl = $('mpTime'), speedEl = $('mpSpeed'), bpmEl = $('mpBpm');
  var scoreEl = $('mpScore'), svg = $('mpSvg'), keySvg = $('mpKey'), headEl = $('mpHead'), subEl = $('ttl-midi-sub');
  var songs = [], song = null, pos = 0, speed = 1, playing = false, ni = 0, active = [], last = 0, raf = 0, shown = false;
  var loop = false, loopBtn = $('mpLoop');
  var paMute = false, paOn = false, paTake = null;   /* Play-along: a take without sound (nothing scheduled at all), the tool open, the take running */
  /* Metronome (Trix): clicks with the tune, on its own beats (time signature, tempo, speed), the first of each bar
     stronger; remembered */
  var lastTick = -1;   /* since the Mixer (Trix): no button; it clicks when its fader is above 0 */   /* Loop: start again from the top at the end (Trix), remembered */
  try { loop = localStorage.getItem('violin-midi-loop') === 'on'; } catch (e) {}
  /* Mixer (Trix): violin and accompaniment levels, 0-1, remembered */
  var mix = { v: 1, a: 0.8, m: 0 };   /* the metronome starts silent (Trix) */
  function lv(x, d) { return isFinite(x) ? Math.max(0, Math.min(1, +x)) : d; }
  try { var mj = JSON.parse(localStorage.getItem('violin-midi-mix') || 'null'); if (mj) mix = { v: lv(mj.v, 1), a: lv(mj.a, 0.8), m: lv(mj.m, 0) }; } catch (e) {}

  /* ---------- the accompaniment: every part but the solo, on a soft synth (triangle through a low-pass), scheduled
     a quarter of a second ahead on the audio clock; it follows play, pause, seek, speed and loop ---------- */
  var accBus = null, ai = 0, accLive = [];
  function accOut() {
    var a = APP.board.audio(); if (!a) return null;
    if (!accBus || accBus.context !== a.ctx) {
      accBus = a.ctx.createGain(); accBus.gain.value = mix.a;
      var lp = a.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600;
      accBus.connect(lp); lp.connect(a.out);
    }
    return accBus;
  }
  function accNote(n, from) {   /* from: song seconds where it starts sounding (a note already under way on resume) */
    if (paMute) return;
    var bus = accOut(); if (!bus) return;
    var c = bus.context, now = c.currentTime;
    var t0 = now + Math.max(0, (from - pos) / speed), t1 = now + Math.max(0.03, (n.e - pos) / speed);
    if (t1 <= t0 + 0.02) return;
    var o = c.createOscillator(), g = c.createGain(), pk = 0.44 * n.v,   /* at 100 % as loud as the violin at 100 % (Trix: far too quiet; was 0.16, ~9 dB under) */ a4 = (window.APP && APP.a4) || 442;
    o.type = 'triangle'; o.frequency.value = a4 * Math.pow(2, (n.m - 69) / 12);
    g.gain.setValueAtTime(0, t0);
    if (n.pz) {   /* pizzicato (Trix): plucked, dying away by itself */
      g.gain.linearRampToValueAtTime(pk * 1.2, t0 + 0.004);
      g.gain.setTargetAtTime(0, t0 + 0.006, 0.13);
      o.connect(g); g.connect(bus); o.start(t0); o.stop(Math.min(t1, t0 + 0.9) + 0.3);
    } else {
    g.gain.linearRampToValueAtTime(pk, t0 + 0.012);
    g.gain.setTargetAtTime(pk * 0.55, t0 + 0.012, 0.25);   /* a piano-ish fall after the attack */
    g.gain.setTargetAtTime(0, t1, 0.04);
    o.connect(g); g.connect(bus); o.start(t0); o.stop(t1 + 0.3);
    }
    var rec = { o: o, g: g }; accLive.push(rec);
    o.onended = function () { var i = accLive.indexOf(rec); if (i >= 0) accLive.splice(i, 1); try { g.disconnect(); } catch (e) {} };
  }
  function accStop() {
    accLive.forEach(function (r) {
      try { var t = r.g.context.currentTime; r.g.gain.cancelScheduledValues(t); r.g.gain.setTargetAtTime(0, t, 0.02); r.o.stop(t + 0.15); } catch (e) {}
    });
    accLive = [];
  }
  function accFrom(p) { var a = song ? song.acc : [], i = 0; while (i < a.length && a[i].t < p - 1e-6) i++; return i; }
  function accStart() {   /* resuming: the accompaniment notes already sounding at this point join in */
    accStop(); if (!song || !song.acc.length) return;
    song.acc.forEach(function (n) { if (n.t < pos - 1e-6 && n.e > pos + 0.05) accNote(n, pos); });
    ai = accFrom(pos);
  }
  function accAhead() {
    var a = song.acc;
    while (ai < a.length && a[ai].t <= pos + 0.25 * speed) { if (a[ai].e > pos) accNote(a[ai], a[ai].t); ai++; }
  }

  function fail(text) { var e = new Error(text); e.mine = true; return e; }

  /* ---------- reading MusicXML (Trix): .musicxml / .xml, and .mxl (zipped) ---------- */
  function looksXml(u8) {   /* text starting with '<' (after a byte-order mark or spaces) */
    var i = 0; if (u8[0] === 0xef && u8[1] === 0xbb && u8[2] === 0xbf) i = 3;
    while (i < u8.length && (u8[i] === 32 || u8[i] === 9 || u8[i] === 10 || u8[i] === 13)) i++;
    return u8[i] === 0x3c;
  }
  /* a compressed zip entry: the browser's own DecompressionStream('deflate-raw') when it has one; Android WebViews before
     Chrome 103 (the app runs from Android 7) have no 'deflate-raw', and every downloaded .mxl tune failed with "The
     downloaded score could not be read" (a RedNote user, Dec 2026), so they use inflateRaw below */
  function inflate(data, size) {
    if (typeof DecompressionStream !== 'undefined') {
      try {
        var ds = new DecompressionStream('deflate-raw');   /* throws a TypeError where the format is unknown */
        return new Response(new Blob([data]).stream().pipeThrough(ds)).arrayBuffer().catch(function () { return inflateRaw(data, size); });
      } catch (e) {}
    }
    return Promise.resolve().then(function () { return inflateRaw(data, size); });
  }
  /* raw DEFLATE (RFC 1951), after Mark Adler's puff.c: small and slow, but a score is a few hundred KB at most */
  var LBASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258],
    LEXT = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0],
    DBASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577],
    DEXT = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13],
    ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
  function inflateRaw(src, size) {
    var out = new Uint8Array(Math.max(size || 0, src.length * 3, 1024)), op = 0, pos = 0, bit = 0;
    function room(n) { if (op + n > out.length) { var o = new Uint8Array(Math.max(out.length * 2, op + n)); o.set(out); out = o; } }
    function bits(n) {
      var v = 0;
      for (var i = 0; i < n; i++) {
        if (pos >= src.length) throw new Error('inflate: truncated');
        v |= ((src[pos] >> bit) & 1) << i;
        if (++bit === 8) { bit = 0; pos++; }
      }
      return v;
    }
    function table(len, n) {
      var c = new Uint16Array(16), off = new Uint16Array(16), sym = new Uint16Array(n), i;
      for (i = 0; i < n; i++) c[len[i]]++;
      c[0] = 0;
      for (i = 1; i < 16; i++) off[i] = off[i - 1] + c[i - 1];
      for (i = 0; i < n; i++) if (len[i]) sym[off[len[i]]++] = i;
      return { c: c, s: sym };
    }
    function decode(h) {
      var code = 0, first = 0, index = 0;
      for (var l = 1; l < 16; l++) {
        code |= bits(1);
        var n = h.c[l];
        if (code - n < first) return h.s[index + (code - first)];
        index += n; first = (first + n) << 1; code <<= 1;
      }
      throw new Error('inflate: bad code');
    }
    var last, type, i, lc, dc;
    do {
      last = bits(1); type = bits(2);
      if (type === 0) {
        if (bit) { bit = 0; pos++; }
        var n = src[pos] | src[pos + 1] << 8; pos += 4;
        if (pos + n > src.length) throw new Error('inflate: truncated');
        room(n); out.set(src.subarray(pos, pos + n), op); op += n; pos += n;
        continue;
      }
      var len = new Uint8Array(320);
      if (type === 1) {
        for (i = 0; i < 288; i++) len[i] = i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8;
        lc = table(len, 288);
        for (i = 0; i < 30; i++) len[i] = 5;
        dc = table(len, 30);
      } else if (type === 2) {
        var nl = bits(5) + 257, nd = bits(5) + 1, nc = bits(4) + 4, cl = new Uint8Array(19);
        for (i = 0; i < nc; i++) cl[ORDER[i]] = bits(3);
        var ch = table(cl, 19);
        for (i = 0; i < nl + nd;) {
          var sy = decode(ch);
          if (sy < 16) { len[i++] = sy; continue; }
          var rep = 0, k;
          if (sy === 16) { if (!i) throw new Error('inflate: bad lengths'); rep = len[i - 1]; k = 3 + bits(2); }
          else if (sy === 17) k = 3 + bits(3);
          else k = 11 + bits(7);
          if (i + k > nl + nd) throw new Error('inflate: bad lengths');
          while (k--) len[i++] = rep;
        }
        lc = table(len.subarray(0, nl), nl);
        dc = table(len.subarray(nl, nl + nd), nd);
      } else throw new Error('inflate: bad block');
      for (;;) {
        var s = decode(lc);
        if (s < 256) { room(1); out[op++] = s; continue; }
        if (s === 256) break;
        s -= 257;
        if (s >= 29) throw new Error('inflate: bad length');
        var L = LBASE[s] + bits(LEXT[s]), d = decode(dc), D = DBASE[d] + bits(DEXT[d]);
        if (D > op) throw new Error('inflate: bad distance');
        room(L);
        for (var j = 0; j < L; j++, op++) out[op] = out[op - D];
      }
    } while (!last);
    return out.slice(0, op).buffer;
  }
  function isZip(u8) { return u8.length > 4 && u8[0] === 0x50 && u8[1] === 0x4b && u8[2] === 3 && u8[3] === 4; }
  /* the score inside a .mxl: META-INF/container.xml names it, else the first .musicxml / .xml; resolves to its bytes */
  function unzipScore(buf) {
    var z;
    try { z = zipList(buf); } catch (e) { return Promise.reject(fail('This MusicXML file could not be read.')); }
    var files = z.files, read = z.read, dec = new TextDecoder();
    var c = files['META-INF/container.xml'];
    return (c ? read('META-INF/container.xml').then(function (b) { return dec.decode(b); }) : Promise.resolve('')).then(function (cx) {
      var m = /full-path="([^"]+)"/.exec(cx), root = m && files[m[1]] ? m[1] : Object.keys(files).filter(function (k) { return !/^META-INF\//.test(k) && /\.(musicxml|xml)$/i.test(k); })[0];
      if (!root) throw fail('This file has no score in it.');
      return read(root);
    });
  }
  /* a zip's entries: { files: { name: info }, read(name) -> Promise of the bytes }. Stored or deflated entries only */
  function zipList(buf) {
    var u8 = new Uint8Array(buf), dv = new DataView(buf), files = {}, e = -1;
    for (var i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error('zip: no directory');
    var n = dv.getUint16(e + 10, true), p = dv.getUint32(e + 16, true), dec = new TextDecoder();
    for (var k = 0; k < n && p + 46 <= u8.length && dv.getUint32(p, true) === 0x02014b50; k++) {
      var nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
      files[dec.decode(u8.subarray(p + 46, p + 46 + nl))] = { method: dv.getUint16(p + 10, true), size: dv.getUint32(p + 20, true), full: dv.getUint32(p + 24, true), off: dv.getUint32(p + 42, true) };
      p += 46 + nl + xl + cl;
    }
    function read(name) {
      var f = files[name], at = f.off + 30 + dv.getUint16(f.off + 26, true) + dv.getUint16(f.off + 28, true), data = u8.subarray(at, at + f.size);
      if (f.method === 0) return Promise.resolve(data.slice().buffer);
      if (f.method !== 8) return Promise.reject(fail('This MusicXML file could not be read.'));
      return inflate(data, f.full);
    }
    return { files: files, read: read };
  }
  function kids(el, name) { var out = []; for (var c = el && el.firstElementChild; c; c = c.nextElementSibling) if (!name || c.nodeName === name) out.push(c); return out; }
  function kid(el, name) { for (var c = el && el.firstElementChild; c; c = c.nextElementSibling) if (c.nodeName === name) return c; return null; }
  function txt(el, name) { var k = kid(el, name); return k ? k.textContent.trim() : ''; }
  /* the order bars are played in: repeat barlines (times="n"), 1st / 2nd endings */
  function playOrder(ms) {
    var info = ms.map(function (m) {
      var r = { fwd: false, back: 0, endStart: null, endStop: false, fin: false };
      kids(m, 'barline').forEach(function (b) {
        var rp = kid(b, 'repeat'), en = kid(b, 'ending');
        if (rp && rp.getAttribute('direction') === 'forward') r.fwd = true;
        if (rp && rp.getAttribute('direction') === 'backward') r.back = +rp.getAttribute('times') || 2;
        if (en && en.getAttribute('type') === 'start') r.endStart = (en.getAttribute('number') || '1').split(/[^0-9]+/).filter(Boolean).map(Number);
        if (en && /stop|discontinue/.test(en.getAttribute('type'))) r.endStop = true;
        if (txt(b, 'bar-style') === 'light-heavy') r.fin = true;   /* a final bar: the next movement's repeats start after it */
      });
      return r;
    });
    var open = null; info.forEach(function (r) { if (r.endStart) open = r.endStart; r.end = open; if (r.endStop) open = null; });
    /* a backward repeat goes to the last forward repeat (else the bar after the last finished repeat); a repeat
       inside an ending is taken whenever that ending plays, so endings like 1, 3 / 2, 4 with a later repeat back to
       the same start work (MuseScore's Serenade Rondo); a plain one plays its times (default twice) */
    var out = [], i = 0, start = 0, pass = 1, done = {}, guard = 0;
    while (i < ms.length && guard++ < 100000) {
      var r = info[i];
      if (r.fwd && i !== start) { start = i; pass = 1; }
      if (r.end && r.end.indexOf(pass) < 0) { i++; continue; }   /* an ending for another time through */
      out.push(i);
      if (r.back) {
        if (r.end) { pass++; i = start; continue; }
        var c = done[i] || 1;
        if (c < r.back) { done[i] = c + 1; pass++; i = start; continue; }
        delete done[i]; start = i + 1; pass = 1;
      } else if (r.fin && !r.end) { start = i + 1; pass = 1; }
      i++;
    }
    out.info = info;   /* the written repeats and endings, for the Fingerings pages (Trix: print each bar once) */
    return out;
  }
  /* the sound follows the score's dynamics (Trix): each note's velocity from the part's last dynamic, hairpins and
     cresc. / dim. sliding to the next one (or one step), sf / sfz / fz an accent on its note, fp loud then soft.
     Velocities as MuseScore plays them (mf 80 ... ff 112); a part with no dynamics stays at mf. */
  var VEL = { pppp: 10, ppp: 16, pp: 33, p: 49, mp: 64, mf: 80, f: 96, ff: 112, fff: 126, ffff: 127 };
  function dynamics(notes, marks) {
    var base = [], accent = {}, ramps = [], dyn = marks.filter(function (m) { return m.kind === 'dyn'; }).sort(function (a, b) { return a.tick - b.tick; });
    dyn.forEach(function (m) {
      (m.glyphs || [m.text]).forEach(function (g, gi) {   /* "fz p": the accent, then the new level */
        var t = g.toLowerCase(), at = m.tick + (gi ? 1 : 0);
        if (VEL[t]) base.push({ tick: at, v: VEL[t] });
        else if (/^(sf|sfz|sffz|fz|rfz|rf|sfp|sfpp|fp)$/.test(t)) {
          accent[m.tick] = t === 'fp' ? 96 : 112;
          if (/p$/.test(t)) base.push({ tick: m.tick + 1, v: t === 'sfpp' ? 33 : 49 });   /* then soft */
        }
      });
    });
    function vAt(tick) { var v = 80; for (var i = 0; i < base.length && base[i].tick <= tick; i++) v = base[i].v; return v; }
    function nextDyn(tick) { for (var i = 0; i < base.length; i++) if (base[i].tick >= tick) return base[i]; return null; }
    var open = null;
    marks.slice().sort(function (a, b) { return a.tick - b.tick; }).forEach(function (m) {
      if (m.kind === 'wedge') {
        if (m.text === 'stop') { if (open) { var nx = nextDyn(m.tick), to = nx && nx.tick - m.tick < 480 * 4 ? nx.v : vAt(open.tick) + (open.up ? 16 : -16); ramps.push({ a: open.tick, b: Math.max(m.tick, open.tick + 1), to: to }); open = null; } }
        else open = { tick: m.tick, up: m.text === 'crescendo' };
      } else if (m.kind === 'words' && /^(cresc|dim|decresc)/i.test(m.text)) {
        var n2 = nextDyn(m.tick + 1); if (n2) ramps.push({ a: m.tick, b: n2.tick, to: n2.v });
      }
    });
    notes.forEach(function (n) {
      var v = vAt(n.t0);
      ramps.forEach(function (r) { if (n.t0 >= r.a && n.t0 < r.b) { var from = vAt(r.a); v = from + (r.to - from) * (n.t0 - r.a) / (r.b - r.a); } });
      if (accent[n.t0] !== undefined) v = Math.max(v, accent[n.t0]);
      if (n.art) { if (n.art.indexOf('strong-accent') >= 0) v += 24; else if (n.art.indexOf('accent') >= 0) v += 16; }   /* an accented note louder, as MuseScore plays it */
      n.v = Math.max(8, Math.min(127, Math.round(v)));
    });
  }
  /* tempo as played (Trix): a rit./rall./accel. eases to its tempo over the music up to the next tempo mark (two bars at
     most) instead of stepping there; a rit. with no tempo slows by a fifth and "a tempo" / "Tempo I" restores; a fermata
     holds its note (or rest) for up to two beats more. tp.shown keeps the tempo without the fermatas, for the ♩ readout */
  var RAMP_W = /^((poco a poco|molto|poco|un poco)\s+)?(rit|rall|allarg|calando|smorz|accel|string)/i, TEMPO_W = /^((poco a poco|molto|poco|un poco)\s+)?(rit|rall|allarg|calando|smorz|accel|string)|^(a tempo|tempo i|tempo primo)\b/i;
  /* a tempo word with no number (Trix: "Vivace" in a file without ♩ =): the usual metronome speed for it, as crotchets in x/4;
     the most specific term wins (Allegro moderato before Allegro); molto / assai a little faster, ma non troppo a little slower */
  var TEMPO_TERMS = [
    [/larghissimo/, 24], [/grave/, 40], [/larghetto/, 63], [/largo|langsam|lent\b|lento|slow/, 50],
    [/adagietto/, 74], [/adagio|ruhig/, 70],
    [/andante moderato/, 96], [/andantino/, 96], [/andante|walking/, 92],
    [/allegro moderato/, 116], [/allegretto/, 116], [/moderato|m[aä]ssig|mod[eé]r[eé]|moderately|tempo di minuetto|menuet/, 108],
    [/allegro vivace|allegrissimo|vivacissimo/, 172], [/allegro con brio/, 144], [/allegro|anim[eé]|fast|quick/, 132],
    [/prestissimo/, 208], [/presto/, 184], [/vivace|vivo|vif|vite|lebhaft|schnell|lively/, 160]
  ];
  function termBpm(w) {
    w = String(w || '').toLowerCase().replace(/[.,;:!()]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!w || TEMPO_W.test(w) || w.length > 40) return 0;   /* rit., a tempo…: handled as tempo changes; a long sentence is not a tempo mark */
    for (var i = 0; i < TEMPO_TERMS.length; i++) if (TEMPO_TERMS[i][0].test(w)) {
      var b = TEMPO_TERMS[i][1];
      if (/non troppo|non tanto|ma non|not too|nicht zu|pas trop/.test(w)) b *= 0.92; else if (/molto|assai/.test(w)) b *= 1.08;
      return b;
    }
    return 0;
  }
  function playedTempo(tempos, ferm, words, tpq, sig, bars) {
    function sort() { tempos.sort(function (a, b) { return a.tick - b.tick; }); }
    function usAt(t) { var u = 500000; tempos.forEach(function (tp) { if (tp.tick <= t) u = tp.us; }); return u; }
    var before = null;
    words.sort(function (a, b) { return a.tick - b.tick; }).forEach(function (w) {
      if (tempos.some(function (tp) { return tp.tick === w.tick; })) return;   /* a tempo of its own is there */
      var cur = usAt(w.tick);
      if (RAMP_W.test(w.text)) { if (before === null) before = cur; tempos.push({ tick: w.tick, us: /accel|string/i.test(w.text) ? cur / 1.2 : cur * 1.25, word: w.text }); }
      else if (before !== null) { tempos.push({ tick: w.tick, us: before }); before = null; }
      sort();
    });
    tempos.forEach(function (tp) { tp.us0 = tp.us; });
    function barT(tick) {   /* a bar in the metre in force there (Hermes F77: the Csárdás's 4/4 bars, not its opening 2/4) */
      var m = sig; (bars || []).forEach(function (b) { if (b.tick <= tick && b.ts) m = b.ts; });
      return (m ? m.num * 4 / m.den : 4) * tpq;
    }
    var add = [];
    tempos.forEach(function (tp, i) {
      if (!i || !tp.word || !RAMP_W.test(tp.word)) return;
      var from = 60e6 / tempos[i - 1].us0, to = 60e6 / tp.us0, end = Math.min(tempos[i + 1] ? tempos[i + 1].tick : Infinity, tp.tick + 2 * barT(tp.tick));
      if (Math.abs(from - to) < 0.5 || !(end > tp.tick)) return;
      var N = Math.max(1, Math.round((end - tp.tick) / (tpq / 2))), step = (end - tp.tick) / N;   /* a step each quaver */
      tp.us = 60e6 / (from + (to - from) / N);
      for (var k = 2; k <= N; k++) add.push({ tick: Math.round(tp.tick + (k - 1) * step), us: 60e6 / (from + (to - from) * k / N) });
    });
    add.forEach(function (a) { tempos.push(a); }); sort();
    tempos.forEach(function (tp) { tp.shown = tp.us; });
    var F = {};
    ferm.forEach(function (f) { if (f.t1 > f.t0 && !(F[f.t0] <= f.t1)) F[f.t0] = f.t1; });   /* notes on one beat: the shortest */
    Object.keys(F).map(Number).sort(function (a, b) { return a - b; }).forEach(function (a) {
      var b = F[a], f = 1 + Math.min(b - a, 2 * tpq) / (b - a), ua = usAt(a), ub = usAt(b), sa = ua, sb = ub;
      tempos.forEach(function (tp) { if (tp.tick <= a) sa = tp.shown; if (tp.tick <= b) sb = tp.shown; });
      tempos.forEach(function (tp) { if (tp.tick >= a && tp.tick < b) tp.us *= f; });
      if (!tempos.some(function (tp) { return tp.tick === a; })) tempos.push({ tick: a, us: ua * f, shown: sa });
      if (!tempos.some(function (tp) { return tp.tick === b; })) tempos.push({ tick: b, us: ub, shown: sb });
      sort();
    });
  }
  function readXml(text) {
    var doc = new DOMParser().parseFromString(text, 'application/xml'), root = doc.documentElement;
    if (!root || doc.getElementsByTagName('parsererror').length) throw fail('This MusicXML file could not be read.');
    if (root.nodeName === 'score-timewise') throw fail('This MusicXML file is in the timewise layout, which the player can’t read. Export it again as MusicXML from your notation app.');
    if (root.nodeName !== 'score-partwise') throw fail('This is not a MIDI or MusicXML file.');
    var TPQ = 480, STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }, meta = {};
    kids(kid(root, 'part-list'), 'score-part').forEach(function (sp, i) {
      var inst = sp.getElementsByTagName('instrument-name')[0], mi = sp.getElementsByTagName('midi-instrument')[0];
      meta[sp.getAttribute('id')] = { name: txt(sp, 'part-name'), inst: inst ? inst.textContent.trim() : '',
        prog: mi && txt(mi, 'midi-program') ? +txt(mi, 'midi-program') - 1 : undefined, ch: mi && txt(mi, 'midi-channel') ? (+txt(mi, 'midi-channel') - 1) % 16 : i % 16 };
    });
    var parts = kids(root, 'part');
    if (!parts.length) throw fail('This file has no notes.');
    /* the part chosen as the violin when a LilyPond file was imported (src/ly.js): <miscellaneous-field name="vtsolo"> */
    var soloId = null;
    Array.prototype.forEach.call(root.getElementsByTagName('miscellaneous-field'), function (f) { if (f.getAttribute('name') === 'vtsolo') soloId = f.textContent.trim(); });
    var modeKnown = false;   /* the score says major or minor (else the Fingerings pages name no key: Trix) */
    var order = playOrder(kids(parts[0], 'measure')), tempos = [], sig = null, sf = null, minor = false, tracks = [], seenTempo = {}, bars = [], ferm = [], tempoWords = [], tmarks = {}, textTempos = {};   /* tmarks: tick -> printed tempo change, for whichever part is the solo */   /* tick -> tempo entry; ferm: notes and rests under a fermata; tempoWords: rit./a tempo without a <sound> */
    parts.forEach(function (part, pi) {
      var info = meta[part.getAttribute('id')] || { name: '', inst: '', ch: pi % 16 }, ch = info.ch;
      var ms = kids(part, 'measure'), notes = [], deco = [], tie = {}, chordTrem = 0, at = 0, divStart = [], dvw = 1, pz = false, marks = [], graces = [], gFrom = -1, gShift = 0;   /* graces: waiting for their main note */   /* pz: pizz. until arco; marks: dynamics, hairpins, words */
      var ksw = [], kmw = [], kw0 = null, km0 = null;
      /* a grace's length by the tempo there (Trix, after the research: short graces stay about the same length in ms at any tempo,
         a little longer when slow): 60 ms at ♩ = 120 and faster, rising evenly with the beat's length to 120 ms at ♩ = 30 and slower;
         the callers also keep it to half the main note at most. Returns ticks */
      function graceCap(t) { var us = 500000; tempos.forEach(function (tp) { if (tp.tick <= t) us = tp.us; }); var ms = Math.max(60, Math.min(120, 60 + (us / 1000 - 500) / 25)); return TPQ * ms * 1000 / us; }
      var seenBar = {}, again = false;   /* a bar's second time through a repeat: its words are not added again (Trix: a second "Allegro" at the repeat) */
      function wordMark(t, text) {   /* words on one beat share one mark ("Minuet I" and its ♩ = 120) */
        if (again) return;
        var same = marks.filter(function (m) { return m.kind === 'words' && m.tick === t; })[0];
        if (same) { if (same.text.indexOf(text) < 0) same.text += '  ' + text; } else marks.push({ tick: t, kind: 'words', text: text });
      }   /* the key in force in each written bar (a repeat back over a key change goes back to its key) */
      ms.forEach(function (m, k) { divStart[k] = dvw; kids(m, 'attributes').forEach(function (a) { if (txt(a, 'divisions')) dvw = +txt(a, 'divisions'); var ky = kid(a, 'key'); if (ky && txt(ky, 'fifths') !== '') { kw0 = +txt(ky, 'fifths'); km0 = /^(major|minor)$/.test(txt(ky, 'mode')) ? txt(ky, 'mode') : null; } }); ksw[k] = kw0; kmw[k] = km0; });
      order.forEach(function (k) {
        again = !!seenBar[k]; seenBar[k] = true;
        var m = ms[k]; if (!m) return;
        var tmE = m.getElementsByTagName('time')[0];   /* a change of time signature (the Csárdás: 2/4, 4/4, 2/4) */
        if (pi === 0) bars.push({ tick: at, num: m.getAttribute('number') || String(k + 1), mi: k, wr: order.info[k], ts: tmE && txt(tmE, 'beats') ? { num: parseInt(txt(tmE, 'beats'), 10) || 4, den: +txt(tmE, 'beat-type') || 4 } : null, ks: ksw[k], km: kmw[k] });
        var dv = divStart[k] || 1, cur = 0, len = 0, last = 0;
        function tk(d) { return at + Math.round(d * TPQ / dv); }
        kids(m).forEach(function (el) {
          var nm = el.nodeName;
          if (nm === 'attributes') {
            if (txt(el, 'divisions')) dv = +txt(el, 'divisions');
            var key = kid(el, 'key'); if (key && sf === null && txt(key, 'fifths') !== '') { sf = +txt(key, 'fifths'); minor = txt(key, 'mode') === 'minor'; modeKnown = /^(major|minor)$/.test(txt(key, 'mode')); }
            var tm = kid(el, 'time'); if (tm && !sig && txt(tm, 'beats')) sig = { num: parseInt(txt(tm, 'beats'), 10) || 4, den: +txt(tm, 'beat-type') || 4 };
          } else if (nm === 'backup') cur -= +txt(el, 'duration') || 0;
          else if (nm === 'forward') { cur += +txt(el, 'duration') || 0; len = Math.max(len, cur); }
          else if (nm === 'direction' || nm === 'sound') {
            var snd = nm === 'sound' ? el : kid(el, 'sound'), bpm = snd && +snd.getAttribute('tempo');
            if (snd && snd.getAttribute('pizzicato')) pz = snd.getAttribute('pizzicato') === 'yes';
            var tw = [];   /* the words of a tempo change ("molto rall.", "a tempo"): printed with it (Trix) */
            if (nm === 'direction') kids(el, 'direction-type').forEach(function (dt) {   /* dynamics, hairpins and words, shown under the staff (Trix) */
              kids(dt).forEach(function (d) {
                if (d.nodeName === 'dynamics') {   /* the signs (p, fz…) and any words with them ("p dolce") kept apart (Hermes F105) */
                  var gl = [], ex = [];
                  kids(d).forEach(function (x) {
                    if (x.nodeName !== 'other-dynamics') { gl.push(x.nodeName); return; }
                    var w = x.textContent.trim(), dm = /^(sfz|sffz|sfp|sf|rfz|rf|fz|fp)?(pppp|ppp|pp|p|mp|mf|ffff|fff|ff|f)?$/.exec(w);   /* "fzp" typed as text: the signs it spells */
                    if (w && dm && dm[0]) { if (dm[1]) gl.push(dm[1]); if (dm[2]) gl.push(dm[2]); } else if (w) ex.push(w);
                  });
                  if (gl.length) marks.push({ tick: tk(cur), kind: 'dyn', text: gl.join(' '), glyphs: gl, word: ex.join(' ') });
                  else if (ex.length && !again) marks.push({ tick: tk(cur), kind: 'words', text: ex.join(' ') });
                }
                else if (d.nodeName === 'wedge' && /crescendo|diminuendo|stop/.test(d.getAttribute('type'))) marks.push({ tick: tk(cur), kind: 'wedge', text: d.getAttribute('type') });
                else if (d.nodeName === 'words' && /^(pizz\.?|pizzicato|arco)$/i.test(d.textContent.trim())) { if (!(snd && snd.getAttribute('pizzicato'))) pz = !/^arco$/i.test(d.textContent.trim()); }   /* pizz. / arco: drawn once, above the notes where the playing changes, and played so even without a <sound> (Trix) */
                else if (d.nodeName === 'words' && d.textContent.trim() && snd && snd.getAttribute('tempo')) tw.push(d.textContent.trim());
                else if (d.nodeName === 'words' && d.textContent.trim()) {
                  wordMark(tk(cur), d.textContent.trim());
                  if (TEMPO_W.test(d.textContent.trim())) tempoWords.push({ tick: tk(cur), text: d.textContent.trim() });
                }
              });
            });
            if (!(bpm > 0) && nm === 'direction') kids(el, 'direction-type').forEach(function (dt) {   /* no number to play at: a printed ♩ = or a tempo word gives one (Trix) */
              kids(dt).forEach(function (d) {
                var tt = tk(cur), q = 0;
                if (d.nodeName === 'metronome' && +txt(d, 'per-minute') > 0) {
                  var bu = { whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25 }[txt(d, 'beat-unit')] || 1;
                  q = +txt(d, 'per-minute') * bu * (kid(d, 'beat-unit-dot') ? 1.5 : 1);
                  if (q > 0) textTempos[tt] = { q: q, exact: true };
                } else if (d.nodeName === 'words' && (q = termBpm(d.textContent)) && !(textTempos[tt] && textTempos[tt].exact)) textTempos[tt] = { q: q };
              });
            });
            if (bpm > 0) {
              var t = tk(cur); if (seenTempo[t]) seenTempo[t].us = 60e6 / bpm; else tempos.push(seenTempo[t] = { tick: t, us: 60e6 / bpm });   /* two marks on one beat ("Allegro" and ♩ = 140): the later wins, as in MuseScore */
              if (tw.length) seenTempo[t].word = tw.join(' ');
              /* a change of tempo after the start is printed (Trix): its words, and the new ♩ unless it is a rit./rall./accel. */
              var was = null; tempos.forEach(function (tp) { if (tp.tick < t && (was === null || tp.tick >= was.tick)) was = tp; });
              var same = was && Math.round(60e6 / was.us) === Math.round(bpm);   /* a repeat back over the same tempo (and the same words, e.g. a first-bar "Allegro" inside a repeat): nothing new to print */
              if (t > 0 && !(same && (!tw.length || tw.join(' ') === (was.word || ''))) && !tmarks[t]) tmarks[t] = { w: tw.join(' '), bpm: RAMP_W.test(tw.join(' ')) || same ? null : Math.round(bpm) };
            }
          } else if (nm === 'note') {
            if (kid(el, 'cue')) return;   /* cue notes are not played */
            var gr = kid(el, 'grace');
            if (gr) {   /* a grace note (Trix): played and drawn small just before the note it decorates */
              var gp = kid(el, 'pitch');
              if (gp && !kid(el, 'chord')) graces.push({ m: (+txt(gp, 'octave') + 1) * 12 + (STEP[txt(gp, 'step')] || 0) + Math.round(+txt(gp, 'alter') || 0), slash: gr.getAttribute('slash') === 'yes', ty: txt(el, 'type'), sl: (kids(kid(el, 'notations'), 'slur').filter(function (x) { return x.getAttribute('type') === 'start'; })[0] || { getAttribute: function () { return null; } }).getAttribute('number'), steal: +gr.getAttribute('steal-time-previous') || (gr.getAttribute('slash') === 'yes' ? 50 : 0) });   /* a slashed grace too (Trix): quick, just before the beat */
              return;
            }
            var dur = +txt(el, 'duration') || 0, chord = !!kid(el, 'chord'), from = chord ? last : cur;
            if (!chord) { last = cur; cur += dur; len = Math.max(len, cur); }
            /* a breath mark (or caesura), on a note or a rest (MuseScore puts one after a rest on the rest): a mark at
               the end of it, drawn just before what follows (Trix) */
            if (!chord) kids(kid(kid(el, 'notations'), 'articulations')).forEach(function (a) { if (a.nodeName === 'breath-mark' || a.nodeName === 'caesura') marks.push({ tick: tk(from + dur), kind: 'breath', text: a.nodeName }); });
            var pt = kid(el, 'pitch');
            if (!pt) { if (!chord && kid(kid(el, 'notations'), 'fermata')) ferm.push({ t0: tk(from), t1: tk(from + dur) }); graces = []; return; }   /* a rest, or unpitched (graces before a rest are dropped) */
            var mm = (+txt(pt, 'octave') + 1) * 12 + (STEP[txt(pt, 'step')] || 0) + Math.round(+txt(pt, 'alter') || 0);
            var t0 = tk(from), t1 = tk(from + dur), ties = kids(el, 'tie').map(function (t) { return t.getAttribute('type'); });
            var gSl = !chord && graces.length ? graces[0].sl : null;   /* a slur from the graces to this note: drawn with the graces, not one of the note's own slurs */
            if (chord && t0 === gFrom) t0 += gShift;   /* the rest of a chord moves with its first note */
            else if (!chord && graces.length && graces.every(function (g) { return g.steal > 0; })) {
              /* graces marked steal-time-previous, and slashed ones (Trix: the Minuets' bar 8, a quick grace just before the beat): about a
                 32nd each (at most that share of the note before), ending on the beat; the note before gives up the time */
              var prev = null; for (var pq = notes.length - 1; pq >= 0; pq--) if (!notes[pq].grace) { prev = notes[pq]; break; }
              var cnt2 = graces.length, room = prev ? (t0 - prev.t0) * graces[0].steal / 100 : TPQ / 8, each2 = Math.max(1, Math.round(Math.min(room / cnt2, (t1 - t0) / (2 * cnt2), graceCap(t0)))), g0 = Math.max(0, t0 - cnt2 * each2);   /* nothing before the first beat (Hermes F80) */
              if (g0 + cnt2 * each2 > t0) t0 = g0 + cnt2 * each2;   /* the file's first note: the grace takes its time from it instead */
              if (prev && prev.t1 > g0) { if (!prev.wl) prev.wl = (prev.t1 - prev.t0) / TPQ; prev.t1 = Math.max(prev.t0 + 1, g0); }   /* drawn at its written value, played a little shorter */
              graces.forEach(function (g, gi) { notes.push({ m: g.m, t0: g0 + gi * each2, t1: g0 + (gi + 1) * each2, sb: Math.max(0, t0 - (cnt2 - gi)), gi: gi, gn: cnt2, gs: g.slash, gty: g.ty, gsl: !!graces[0].sl, ch: ch, v: 90, pz: pz, grace: 'acc' }); });
              gFrom = -1; gShift = 0; graces = [];
            }
            else if (!chord && graces.length) {
              /* graces not slashed (an appoggiatura, or a run): quick, about a 32nd each (Trix: a very quick grace), on the
                 beat, taking their time from the start of the note that follows */
              var main = t1 - t0, cnt = graces.length, each = Math.max(1, Math.round(Math.min(main / (2 * cnt), graceCap(t0))));   /* 60-120 ms by the tempo, at most half the main note (Trix) */
              graces.forEach(function (g, gi) { notes.push({ m: g.m, t0: t0 + gi * each, t1: t0 + (gi + 1) * each, sb: Math.max(0, t0 - (cnt - gi)), gi: gi, gn: cnt, gs: g.slash, gty: g.ty, gsl: !!graces[0].sl, ch: ch, v: 90, pz: pz, grace: g.slash || cnt > 1 ? 'acc' : 'app' }); });   /* sb: on the score just before the main note */
              gFrom = t0; gShift = cnt * each; t0 += gShift; graces = [];
            } else if (!chord) { gFrom = -1; gShift = 0; }
            var slurs = kids(kid(el, 'notations'), 'slur').map(function (sl) { return { t: sl.getAttribute('type'), n: sl.getAttribute('number') || '1' }; });
            if (gSl) slurs = slurs.filter(function (x) { return !(x.t === 'stop' && x.n === gSl); });
            if (ties.indexOf('stop') >= 0 && tie[mm]) {   /* tied on: one longer note; a slur ending here ends on it */
              tie[mm].t1 = t1; if (slurs.length) tie[mm].slur = (tie[mm].slur || []).concat(slurs);
              if (ties.indexOf('start') < 0) delete tie[mm]; return;
            }
            var bm = kids(el, 'beam').filter(function (b) { return (b.getAttribute('number') || '1') === '1'; })[0];
            var n = { m: mm, t0: t0, t1: t1, sb: tk(from), xb: bm ? bm.textContent.trim() : 'none', ch: ch, v: 90, pz: pz, vo: txt(el, 'voice') || '1', wsp: ['CDEFGAB'.indexOf(txt(pt, 'step')), Math.round(+txt(pt, 'alter') || 0), +txt(pt, 'octave')] }, tech   /* sb: where it is written (a grace note may delay its sound); xb: the score's beam */ = el.getElementsByTagName('technical')[0];
            if (tech) {   /* written fingering (0 = open), open-string mark, string number (1 = E) */
              /* the finger written plainly; one in brackets ("(3) 2": an alternative) only if it is the only one */
              var fe = kid(tech, 'fingering'), se = kid(tech, 'string'), ft = fe ? fe.textContent : '';
              var fm = /[0-4]/.exec(ft.replace(/[(（\[][^)）\]]*[)）\]]/g, ' ')) || /[0-4]/.exec(ft);
              if (fm) n.xfg = +fm[0];
              if (kid(tech, 'open-string')) n.xfg = 0;
              if (kid(tech, 'harmonic')) n.harm = true;   /* a harmonic: an o over the note, a pure tone (Trix) */
              if (se && /^[1-4]$/.test(se.textContent.trim())) n.xs = +se.textContent.trim();
            }
            /* articulations, bowings and fermata, drawn at the note (Trix) */
            var art = [], nots = kid(el, 'notations');
            kids(kid(nots, 'articulations')).forEach(function (a) { if (a.nodeName !== 'breath-mark' && a.nodeName !== 'caesura') art.push(a.nodeName); });   /* breaths are marks (above) */
            kids(tech).forEach(function (a) { if (/^(up-bow|down-bow|stopped)$/.test(a.nodeName)) art.push(a.nodeName); });
            if (kid(nots, 'fermata')) { art.push('fermata'); ferm.push(n); }   /* held when played (Trix); n.t1 grows with its ties */
            /* ornaments (Trix: tr was missing): trill, turns, mordents drawn above; a tremolo's slashes on the stem; an
               accidental written over the ornament beside it */
            kids(kid(nots, 'ornaments')).forEach(function (o) {
              var nm = o.nodeName;
              if (/^(trill-mark|turn|inverted-turn|delayed-turn|mordent|inverted-mordent)$/.test(nm)) art.push(nm + (/mordent$/.test(nm) && o.getAttribute('long') === 'yes' ? '-long' : ''));   /* a long mordent: one more zigzag */
              else if (nm === 'tremolo' && (o.getAttribute('type') || 'single') === 'single') n.trem = Math.max(1, Math.min(4, +o.textContent.trim() || 3));
              else if (nm === 'accidental-mark') n.oacc = o.textContent.trim();
            });
            /* a tuplet (Hermes F52): its ratio and its written value, so the score draws three quavers with a "3",
               not dotted semiquavers */
            var tmo = kid(el, 'time-modification');
            if (tmo) {
              var WV = { whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25, '32nd': 0.125, '64th': 0.0625 }[txt(el, 'type')];
              if (WV) { n.tup = +txt(tmo, 'actual-notes') || 3; n.tn = +txt(tmo, 'normal-notes') || 0; n.wl = WV * (kids(el, 'dot').length ? 1.5 : 1); }
            }
            if (!chord) chordTrem = n.trem || 0; else if (!n.trem && chordTrem) n.trem = chordTrem;   /* a chord's tremolo, often written on its first note only */
            if (art.length) n.art = art;
            if (slurs.length) n.slur = slurs;
            /* an artificial harmonic's stopped note and its touching (diamond) note: drawn, never played, lit or graded (Trix: the
               scan's diamonds); the note that sounds carries the harmonic */
            var hmk = tech && kid(tech, 'harmonic');
            if (hmk && chord && (kid(hmk, 'touching-pitch') || kid(hmk, 'base-pitch'))) { deco.push({ sb: n.sb, wsp: n.wsp, m: mm, touch: !!kid(hmk, 'touching-pitch') }); return; }   /* only a chord member is display-only (Hermes F126) */
            notes.push(n);
            if (ties.indexOf('start') >= 0) tie[mm] = n;
          }
        });
        if (!len && sig) len = sig.num * 4 / sig.den * dv;   /* an empty bar still takes its time */
        at = tk(len);
      });
      dynamics(notes, marks);
      if (notes.length) {
        var pr = {}, prs = {}; if (info.prog !== undefined) { pr[ch] = info.prog; prs[ch] = [info.prog]; }
        tracks.push({ notes: notes, chans: 1, name: info.name || info.inst, label: info.name + ' ' + info.inst, prog: pr, progs: prs, marks: marks, deco: deco, solo: part.getAttribute('id') === soloId });
      }
    });
    /* tempo words and ♩ = marks without a <sound tempo> of their own (Trix): a word's speed is for the felt beat, so x/2 is
       counted in minims, 6/8 9/8 12/8 in dotted crotchets and 3/8 in quavers (as crotchets: x1.2, x1.05, x0.5) */
    /* the metre in force at the word's tick (a later 6/8 or 3/8 counts its own beat; Hermes F131) */
    function feelAt(t) {
      var ts = sig || { num: 4, den: 4 }; bars.forEach(function (b) { if (b.tick <= t && b.ts) ts = b.ts; });
      return ts.den === 2 ? 1.2 : ts.den === 8 && ts.num % 3 === 0 && ts.num > 3 ? 1.05 : ts.den === 8 ? 0.5 : 1;
    }
    /* a word after a word-only tempo changes speed by the ratio of the two words (Vivace, then Adagio: 160 to 70);
       otherwise the table's speed */
    Object.keys(textTempos).map(Number).sort(function (a, b) { return a - b; }).forEach(function (t) {
      var tt = textTempos[t]; if (seenTempo[t]) { if (!tt.exact) seenTempo[t].term = tt.q; return; }
      var prev = null; tempos.forEach(function (tp) { if (tp.tick < t && (!prev || tp.tick >= prev.tick)) prev = tp; });
      /* a word only where the file has set no tempo of its own yet: an edition that sets one and then writes "Adagio" for a
         cadence may not mark the return (Bach BWV 1042 bar 121, the written-out da capo after it), so its words stay words */
      if (!tt.exact && tempos.some(function (tp) { return tp.tick <= t && !tp.fromText; })) return;
      var bp = Math.round(tt.exact ? tt.q : prev && prev.term ? 60e6 / prev.us * tt.q / prev.term : tt.q * feelAt(t));
      tempos.push(seenTempo[t] = { tick: t, us: 60e6 / bp, term: tt.exact ? 0 : tt.q, fromText: !tt.exact });
      if (t > 0 && !tmarks[t]) tmarks[t] = { w: '', bpm: bp };
    });
    tempos.sort(function (a, b) { return a.tick - b.tick; });
    playedTempo(tempos, ferm, tempoWords, TPQ, sig, bars);
    /* the composer (Trix: on the Fingerings pages): the credit printed on the score first, else the identification's
       creator; MuseScore's empty-template words ("Composer / arranger") are not a name */
    var composer = '', BLANK = /^(composer(\s*\/\s*arranger)?|arranger|subtitle|title)$/i;
    Array.prototype.forEach.call(doc.getElementsByTagName('credit'), function (c) {
      if (composer || !Array.prototype.some.call(c.getElementsByTagName('credit-type'), function (t) { return t.textContent.trim() === 'composer'; })) return;
      var w = Array.prototype.map.call(c.getElementsByTagName('credit-words'), function (x) { return x.textContent.trim(); }).join(' ').split(/\s*\n\s*/).filter(Boolean).join(', ');
      if (w && !BLANK.test(w)) composer = w;
    });
    if (!composer) Array.prototype.forEach.call(doc.getElementsByTagName('creator'), function (c) {
      var w = c.textContent.trim().split(/\s*\n\s*/).join(', ');
      if (!composer && c.getAttribute('type') === 'composer' && w && !BLANK.test(w)) composer = w;
    });
    return { tracks: tracks, tpq: TPQ, tempos: tempos, sig: sig, sf: sf, minor: minor, bars: bars, tmarks: tmarks, composer: composer, modeKnown: modeKnown };
  }

  /* ---------- reading a MIDI file ---------- */
  function parse(buf) {
    var u8 = new Uint8Array(buf), p = 0;
    function str(at, n) { var s = ''; for (var i = 0; i < n; i++) s += String.fromCharCode(u8[at + i]); return s; }
    function u32(at) { return ((u8[at] << 24) | (u8[at + 1] << 16) | (u8[at + 2] << 8) | u8[at + 3]) >>> 0; }
    function u16(at) { return (u8[at] << 8) | u8[at + 1]; }
    function vlq() { var v = 0, b; do { b = u8[p++]; v = (v * 128) + (b & 0x7f); } while ((b & 0x80) && p < u8.length); return v; }
    if (looksXml(u8)) { var x = readXml(new TextDecoder().decode(u8)), xs = assemble(x.tracks, x.tpq, x.tempos, x.sig, x.sf, x.minor, x.bars, x.tmarks); xs.composer = x.composer; xs.modeKnown = x.modeKnown; return xs; }   /* MusicXML (Trix): the same parts, notes and timing, plus written fingerings */
    if (u8.length < 14 || str(0, 4) !== 'MThd') throw fail('This is not a MIDI or MusicXML file.');
    var ntr = u16(10), tpq = u16(12);
    if (tpq & 0x8000) throw fail('This MIDI file keeps time in a way the player can’t read.');
    p = 8 + u32(4);
    var tempos = [], sig = null, sf = null, minor = false, tracks = [], midiComposer = '', modeKnown = false;   /* midiComposer: from a text event that says so (MIDI has no composer field) */
    for (var t = 0; t < ntr && p + 8 <= u8.length; t++) {
      var id = str(p, 4), end = Math.min(p + 8 + u32(p + 4), u8.length);
      p += 8;
      if (id !== 'MTrk') { p = end; continue; }
      var tick = 0, rs = 0, open = {}, notes = [], chans = {}, name = '', inst = '', prog = {}, progs = {}, cur = {};   /* cur: each channel's instrument now (45 = Pizzicato Strings) */
      while (p < end) {
        tick += vlq();
        var st = u8[p];
        if (st & 0x80) { p++; if (st < 0xf0) rs = st; } else st = rs;   /* running status: the last channel status carries on */
        if (st === 0xff) {
          var ty = u8[p++], l = vlq();
          if (ty === 0x51 && l >= 3) tempos.push({ tick: tick, us: (u8[p] << 16) | (u8[p + 1] << 8) | u8[p + 2] });
          else if (ty === 0x58 && l >= 2 && !sig) sig = { num: u8[p], den: Math.pow(2, u8[p + 1]) };
          else if (ty === 0x59 && l >= 1 && sf === null) { sf = (u8[p] << 24) >> 24; minor = l >= 2 && u8[p + 1] === 1; modeKnown = l >= 2 && u8[p + 1] <= 1; }
          else if ((ty === 0x01 || ty === 0x02) && !midiComposer) {   /* text / copyright: only a line naming the composer */
            var ct = ''; try { ct = new TextDecoder().decode(u8.subarray(p, p + Math.min(l, 120))); } catch (e) { ct = str(p, Math.min(l, 120)); }
            var cm = /^\s*(?:composer|composed by|music by|作曲(?:家|者)?)\s*[:：]?\s*(.+?)\s*$/i.exec(ct.replace(/[\u0000-\u001f\ufffd]/g, ' '));
            if (cm) midiComposer = cm[1];
          }
          else if ((ty === 0x03 && !name) || (ty === 0x04 && !inst)) {   /* track name, instrument name (UTF-8, e.g. 小提琴) */
            var txt = ''; try { txt = new TextDecoder().decode(u8.subarray(p, p + Math.min(l, 60))); } catch (e) { txt = str(p, Math.min(l, 60)); }
            txt = txt.replace(/[\u0000-\u001f\ufffd]/g, '').trim();
            if (ty === 0x03) name = txt; else inst = txt;
          }
          p += l;
        } else if (st === 0xf0 || st === 0xf7) {
          p += vlq();
        } else if (st >= 0x80) {
          var hi = st & 0xf0, ch = st & 15, a = u8[p++], b = (hi === 0xc0 || hi === 0xd0) ? 0 : u8[p++], k = ch + ':' + a;
          if (hi === 0xc0) { if (!(ch in prog)) prog[ch] = a; (progs[ch] = progs[ch] || []).push(a); cur[ch] = a; }   /* the channel's instrument (General MIDI program), and every one it switches to */
          if (hi === 0x90 && b > 0) (open[k] = open[k] || []).push([tick, b, cur[ch] === 45]);
          else if (hi === 0x80 || hi === 0x90) {
            if (open[k] && open[k].length) { var on = open[k].shift(); notes.push({ m: a, t0: on[0], t1: tick, ch: ch, v: on[1], pz: on[2] }); chans[ch] = 1; }
          }
        } else break;   /* a data byte with no status: the file is damaged, stop reading this track */
      }
      Object.keys(open).forEach(function (k) { open[k].forEach(function (on) { notes.push({ m: +k.split(':')[1], t0: on[0], t1: tick, ch: +k.split(':')[0], v: on[1], pz: on[2] }); }); });
      if (notes.length) tracks.push({ notes: notes, chans: Object.keys(chans).length || 1, name: name || inst, label: name + ' ' + inst, prog: prog, progs: progs });
      p = end;
    }
    var ms = assemble(tracks, tpq, tempos, sig, sf, minor); ms.composer = midiComposer; ms.modeKnown = modeKnown; return ms;
  }
  /* what both readers share: naming the parts, choosing the violin, the accompaniment */
  function assemble(tracks, tpq, tempos, sig, sf, minor, bars, tmarks) {   /* bars: MusicXML's bar numbers in play order [{tick, num}] */
    if (!tracks.length) throw fail('This file has no notes.');
    /* several parts (Trix): the violin is the first track named as one (track or instrument name: violin, violino,
       violín, 小提琴), else the first set to General MIDI's Violin (program 40), else the first track with notes;
       every other track is accompaniment. A one-track file with several channels splits by channel the same way
       (the Violin channel, else the first channel heard). Drums (channel 10) are left out: the accompaniment synth
       plays pitched notes only. */
    /* unnamed parts are called by their General MIDI instrument (Trix's Ode to Joy names none): the channel's
       first program anywhere in the file */
    /* the channel's instrument for naming: a bowed string it uses anywhere (Violin, Viola, Cello, Double bass: a part
       that also switches to tremolo or pizzicato strings), else its first program */
    var chanProg = {};
    tracks.forEach(function (tr) {
      var all = [].concat.apply([], Object.keys(tr.progs).map(function (c) { return tr.progs[c]; }));
      var bowed = all.filter(function (p) { return p >= 40 && p <= 43; });
      tr.bowed = bowed.length ? Math.min.apply(null, bowed) : undefined;   /* any channel of the part: MuseScore sets Viola on one channel and plays pizzicato on the next */
      Object.keys(tr.progs).forEach(function (c) { if (!(c in chanProg)) chanProg[c] = tr.progs[c][0]; });
    });
    function gmName(p) {
      return p === undefined ? '' : p < 8 ? 'Piano' : p < 16 ? 'Bells' : p < 24 ? 'Organ' : p < 32 ? 'Guitar' : p < 40 ? 'Bass' :
        ['Violin', 'Viola', 'Cello', 'Double bass', 'Strings', 'Strings', 'Harp', 'Timpani'][p - 40] ||
        (p < 56 ? 'Strings' : p < 64 ? 'Brass' : p < 72 ? ['Saxophone', 'Saxophone', 'Saxophone', 'Saxophone', 'Oboe', 'Cor anglais', 'Bassoon', 'Clarinet'][p - 64] :
        p < 80 ? ['Piccolo', 'Flute', 'Recorder', 'Pan flute', 'Flute', 'Flute', 'Whistle', 'Ocarina'][p - 72] : 'Synth');
    }
    tracks.forEach(function (tr) { if (!tr.name && tr.notes.length) { tr.name = gmName(tr.bowed !== undefined ? tr.bowed : chanProg[tr.notes[0].ch]); tr.gm = true; } });
    /* two unnamed parts on the same instrument read Violin 1, Violin 2 (the label used to choose the solo is unchanged) */
    var gmCount = {}, gmSeen = {};
    tracks.forEach(function (tr) { if (tr.gm && tr.name) gmCount[tr.name] = (gmCount[tr.name] || 0) + 1; });
    tracks.forEach(function (tr) { if (tr.gm && gmCount[tr.name] > 1) { gmSeen[tr.name] = (gmSeen[tr.name] || 0) + 1; tr.name += ' ' + gmSeen[tr.name]; } });
    var DRUM = 9, VIOLIN = /(^|[^a-z])vln([^a-z]|$)|violin|violín|violon(?!c)|geige|(^|[^t])viool|(^|[^t])fiol|skrzypce|скрипк|バイオリン|ヴァイオリン|바이올린|小提琴|[一二]提/i   /* Vln., violin, violino, violine, violín, violon (not violoncello), Geige, viool (not altviool), fiol / fiolin (not altfiol), skrzypce, скрипка, バイオリン, 바이올린, 小提琴, 一提 / 二提 (orchestra shorthand; not 中提琴 / 大提琴) */, GM_VIOLIN = 40, solo, acc = [];
    /* also left out: a part named as drums or percussion, and channels set to General MIDI's percussive and
       sound-effect instruments (112-127: woodblock, taiko, synth drum…), which a pitched synth can't play */
    /* whole words only in Latin script (a "Violin (kit)" part is not drums: Hermes F27); Chinese has no spaces */
    var NOISE = /(^|[^a-z])(drums?|drum ?kit|perc|percussion|kits?)([^a-z]|$)|鼓|打击/i, dropped = [];
    tracks = tracks.filter(function (tr) { if (NOISE.test(tr.label) && !VIOLIN.test(tr.label)) {   /* a part named as a violin is never drums */ dropped.push(tr.name || tr.label.trim() || 'Drums'); return false; } return true; })
      .map(function (tr) { tr.notes = tr.notes.filter(function (n) { return n.ch !== DRUM && !(tr.prog[n.ch] >= 112); }); return tr; })
      .filter(function (tr, i) { if (tr.notes.length) return true; dropped.push(tr.name || tr.label.trim() || 'Part ' + (i + 1)); return false; });   /* emptied by drums or sound effects: not always drums (Hermes F30) */
    if (!tracks.length) throw fail('This file has only drums or sound effects.');   /* it has notes, all of them drums (Hermes F28) */
    var soloName = '', accNames = [], soloMarks = null, soloDeco = null;
    function gmViolin(tr) { return Object.keys(tr.prog).some(function (c) { return tr.prog[c] === GM_VIOLIN && tr.notes.some(function (n) { return n.ch === +c; }); }); }
    if (tracks.length === 1 && tracks[0].chans > 1) {
      var pr = tracks[0].prog, vc = Object.keys(pr).filter(function (c) { return pr[c] === GM_VIOLIN; }).map(Number)
        .filter(function (c) { return tracks[0].notes.some(function (n) { return n.ch === c; }); });
      var first = vc.length ? vc[0] : tracks[0].notes.reduce(function (a, n) { return !a || n.t0 < a.t0 ? n : a; }, null).ch;
      solo = tracks[0].notes.filter(function (n) { return n.ch === first; });
      acc = tracks[0].notes.filter(function (n) { return n.ch !== first; });
      soloName = tracks[0].name;
      var seen = {}; acc.forEach(function (n) { seen[n.ch] = 1; }); accNames = Object.keys(seen).map(function (c) { return 'Channel ' + (+c + 1); });
    } else {
      var si = 0, byName = -1, byProg = -1;
      /* among violins, the first violin (Violin I, Violin 1, 1st violin, Violino primo, solo) wins (Trix) */
      var FIRST = /(^|[^a-z])(i|1|1st|first|primo|solo)([^a-z0-9]|$)|第一|一提/i, byFirst = -1;
      tracks.forEach(function (tr, i) {
        if (!VIOLIN.test(tr.label)) { if (byProg < 0 && gmViolin(tr)) byProg = i; return; }
        if (byName < 0) byName = i;
        if (byFirst < 0 && FIRST.test(tr.label.replace(VIOLIN, ' '))) byFirst = i;
        if (byProg < 0 && gmViolin(tr)) byProg = i;
      });
      if (byFirst >= 0) byName = byFirst;
      si = byName >= 0 ? byName : byProg >= 0 ? byProg : 0;
      tracks.forEach(function (tr, i) { if (tr.solo) si = i; });   /* the part the user picked on import (LilyPond) */
      solo = tracks[si].notes; soloName = tracks[si].name; soloMarks = tracks[si].marks || null; soloDeco = tracks[si].deco || null;
      tracks.forEach(function (tr, i) { var nm = tr.name || 'Part ' + (i + 1); if (i !== si && accNames.indexOf(nm) < 0) accNames.push(nm); });   /* a name once: a piano's two hands are two parts both called Piano (Trix's Winter) */
      tracks.forEach(function (tr, i) { if (i !== si) acc = acc.concat(tr.notes); });
    }
    /* a tremolo in the accompaniment sounds as the repeated notes it stands for (1 slash quavers, 2 semiquavers,
       3 demisemiquavers): the Serenade's inner parts, which its MIDI wrote out */
    acc = acc.reduce(function (out, n) {
      var step = n.trem ? tpq / Math.pow(2, n.trem) : 0;
      if (!step || n.t1 - n.t0 < step * 1.5) { out.push(n); return out; }
      for (var t = n.t0; t < n.t1 - step / 2; t += step) { var c = {}; for (var k in n) c[k] = n[k]; c.t0 = t; c.t1 = Math.min(n.t1, t + step); delete c.trem; out.push(c); }
      return out;
    }, []);
    var firstTick = acc.reduce(function (a, n) { return Math.min(a, n.t0); }, Infinity);
    var sg = build(solo, tpq, tempos, sig || { num: 4, den: 4 }, sf || 0, firstTick, minor);
    sg.deco = (soloDeco || []).map(function (d) { return { b: d.sb / tpq - sg.skipB, wsp: d.wsp, touch: d.touch }; }).filter(function (d) { return d.b > -1e-6; });
    /* the bar number at a beat, for the score's corner (Trix): MusicXML's own numbers (repeats show theirs again, a
       pickup is 0); a MIDI file's bars counted from its start */
    var barQ = sg.sig.num * 4 / sg.sig.den, bl = bars ? bars.map(function (b) { return { beat: b.tick / tpq - sg.skipB, num: b.num, mi: b.mi, wr: b.wr, ts: b.ts, ks: b.ks, km: b.km }; }) : null;
    soloMarks = (soloMarks || []).slice();
    Object.keys(tmarks || {}).forEach(function (t) {   /* the tempo changes, with the solo's own words on that beat */
      var same = soloMarks.filter(function (m) { return m.kind === 'words' && m.tick === +t; })[0];
      var tm = tmarks[t];
      if (tm.bpm) soloMarks.push({ tick: +t, kind: 'tempo', text: tm.w, bpm: tm.bpm });   /* above the staff, as the opening's (Trix) */
      else if (same) { if (same.text.indexOf(tm.w) < 0) soloMarks[soloMarks.indexOf(same)] = Object.assign({}, same, { text: same.text + '  ' + tm.w }); }
      else soloMarks.push({ tick: +t, kind: 'words', text: tm.w });
    });
    soloMarks.sort(function (a, b) { return a.tick - b.tick; });
    sg.marks = (soloMarks || []).map(function (m) { return { beat: m.tick / tpq - sg.skipB, kind: m.kind, text: m.text, bpm: m.bpm, word: m.word }; }).filter(function (m) { return m.beat > -1e-6; });
    /* the bars in playing order, for A–B (Trix): the score's numbers (a bar played twice is listed twice) or counted */
    var blist = [];
    /* to the end of the music, not just the solo's: a last bar where only the accompaniment plays is a bar too (Hermes F50) */
    var endBeat = acc.reduce(function (e, n) { return Math.max(e, n.t1 / tpq - sg.skipB); }, sg.beats);
    if (bl) bl.forEach(function (b) { if (b.beat > -1e-6 && b.beat < endBeat - 1e-6) blist.push({ beat: b.beat, num: b.num, mi: b.mi, wr: b.wr, ts: b.ts, ks: b.ks, km: b.km }); });
    else for (var bb = 0; bb < endBeat - 1e-6; bb += barQ) blist.push({ beat: bb, num: String(Math.floor((bb + sg.skipB) / barQ + 1e-6) + 1) });
    var seenBar = {}; blist.forEach(function (b) { b.time = seenBar[b.num] = (seenBar[b.num] || 0) + 1; });
    blist.forEach(function (b) { b.rep = seenBar[b.num] > 1; });
    sg.bars = blist;
    /* the key at a beat (the fingerboard's key notes follow a change of key: Hermes F75): fifths, and minor when
       the score says so (a key without a mode: as the opening, if it is the opening's) */
    sg.keyAt = function (b) {
      var k = { sf: sg.sf, minor: !!sg.minor };
      blist.forEach(function (q) { if (q.beat <= b + 1e-6 && q.ks !== null && q.ks !== undefined) k = { sf: q.ks, minor: q.km ? q.km === 'minor' : q.ks === sg.sf && !!sg.minor }; });
      return k;
    };
    /* a pickup (MusicXML's short first bar, Spring's quaver, the Gavotte's half bar): the score's bar grid starts
       that much before the first note, so its bar lines fall where the score's do (a MIDI file has none: 0) */
    sg.pick = bl && !sg.skipB && blist.length > 1 && blist[0].beat < 1e-6 && blist[1].beat < barQ - 1e-6 ? barQ - blist[1].beat : 0;
    sg.barAt = function (beat) {   /* the bar under a beat, in playing order (a repeated bar knows which time round it is) */
      var r = blist[0] || null;
      for (var i = 0; i < blist.length && blist[i].beat <= beat + 1e-6; i++) r = blist[i];
      return r;
    };
    sg.barNo = function (beat) {
      if (!bl) return String(Math.floor((Math.max(0, beat) + sg.skipB) / barQ + 1e-6) + 1);
      var n = bl.length ? bl[0].num : '1';
      for (var i = 0; i < bl.length && bl[i].beat <= beat + 1e-6; i++) n = bl[i].num;
      return n;
    };
    sg.minor = minor;
    sg.soloName = soloName || '';
    sg.accNames = accNames;
    sg.dropped = dropped;   /* said in the parts flash (Hermes F27) */
    /* the accompaniment in seconds from the first bar kept, by start time */
    sg.acc = acc.map(function (n) { var t = sg.sec(n.t0); return { m: n.m, t: t, e: Math.max(t + 0.03, sg.sec(Math.max(n.t1, n.t0 + 1))), v: (n.v || 90) / 127, pz: n.pz }; })
      .filter(function (n) { return n.e > 0; }).sort(function (a, b) { return a.t - b.t; });
    if (sg.acc.length) sg.end = Math.max(sg.end, sg.acc[sg.acc.length - 1].e, Math.max.apply(null, sg.acc.map(function (n) { return n.e; })));
    return sg;
  }

  /* ticks to seconds through the tempo changes, and back */
  function build(raw, tpq, tempos, sig, sf, firstTick, minor) {   /* firstTick: the accompaniment's first note, if any */
    tempos.sort(function (a, b) { return a.tick - b.tick; });
    if (!tempos.length || tempos[0].tick > 0) tempos.unshift({ tick: 0, us: 500000 });
    var segs = [], sec = 0;
    tempos.forEach(function (tp, i) {
      if (i) sec += (tp.tick - tempos[i - 1].tick) / tpq * tempos[i - 1].us / 1e6;
      segs.push({ tick: tp.tick, sec: sec, spt: tp.us / 1e6 / tpq });
    });
    function toSec(tick) { var s = segs[0]; for (var i = 1; i < segs.length && segs[i].tick <= tick; i++) s = segs[i]; return s.sec + (tick - s.tick) * s.spt; }
    raw.sort(function (a, b) { return a.t0 - b.t0 || a.m - b.m; });
    var low = 0, high = 0;
    var notes = raw.map(function (n) {
      if (n.m < 55) low++; else if (!APP.board.where(n.m)) high++;
      var t = toSec(n.t0), e = toSec(Math.max(n.t1, n.t0 + 1));
      /* a short break before the next note, like a bow change (Trix: notes sounded too long and ran together) */
      var sb = n.sb !== undefined ? n.sb : n.t0;
      return { m: n.m, t: t, e: n.grace ? e : e - Math.min(0.05, (e - t) * 0.15), b: sb / tpq, own: (n.t1 - sb) / tpq, xb: n.xb, gi: n.gi, gn: n.gn, gs: n.gs, gty: n.gty, gsl: n.gsl, xfg: n.xfg, xs: n.xs, harm: n.harm, pz: n.pz, art: n.art, trem: n.trem, tup: n.tup, tn: n.tn, wl: n.wl, oacc: n.oacc, wsp: n.wsp, vo: n.vo, slur: n.slur, vel: n.v || 80, grace: n.grace };
    }).filter(function (n) { return n.m >= 55; });   /* below the G string: left out */
    if (!notes.length) throw fail('Every note in this file is below the violin’s G string.');
    /* whole empty bars before the first note are skipped (Trix): the song starts in the bar of its first note */
    var barQ = sig.num * 4 / sig.den, firstB = Math.min(notes[0].b, isFinite(firstTick) ? firstTick / tpq : Infinity);
    var skipB = Math.max(0, Math.floor(firstB / barQ + 1e-6) * barQ), skipT = toSec(skipB * tpq);   /* with an accompaniment: bars where every part is silent */
    if (skipB > 0) notes.forEach(function (n) { n.b -= skipB; n.t -= skipT; n.e -= skipT; });
    /* how long each note looks on the score: until the next note starts (a short breath between notes is
       not a rest), else its own length; rounded to note values a beginner part uses */
    var VALS = [4, 3, 2, 1.5, 1, 0.75, 0.5, 0.375, 0.25, 0.125];   /* down to demisemiquavers (Trix: Winter's 32nds were drawn as 16ths) */
    notes.forEach(function (n, i) {
      var j = i + 1; while (j < notes.length && notes[j].b <= n.b + 1e-6) j++;
      var gap = j < notes.length ? notes[j].b - n.b : Infinity, len;
      var own = n.wl && !n.tup ? n.wl : n.own;   /* a note a grace took time from: its written length (no rest drawn after it) */
      if (n.wsp) len = gap <= own + 1e-3 ? gap : own;   /* MusicXML: its written lengths and rests, as printed (a tango's quaver rests) */
      else if (gap <= n.own + 0.5) len = gap;   /* MIDI: runs on to the next note: a short breath is not a rest */
      else {   /* a rest follows: a short (staccato) note is written to the end of its beat (Trix: show the rests) */
        var unit = sig.den >= 8 ? 0.5 : 1, endB = n.b + n.own;
        len = n.own < unit ? Math.min(gap, Math.ceil(endB / unit - 1e-6) * unit - n.b) : n.own;
      }
      n.len = VALS.reduce(function (best, v) { return Math.abs(v - len) < Math.abs(best - len) ? v : best; }, 4);
      /* a crotchet or longer as written, to a semiquaver (Trix: The Swan's dotted semibreves and notes held over a bar
         line): the score splits it at bar lines and into tied note values */
      n.full = len >= 1 - 1e-6 && isFinite(len) ? Math.max(1, Math.round(len * 4) / 4) : n.len;
    });
    /* the string each note is played on: the highest that has it within the octave; notes sounding together (double
       stops) go on different strings, high note on the higher string, where the board can show it */
    for (var i = 0; i < notes.length; ) {
      var j = i; while (j < notes.length && Math.abs(notes[j].b - notes[i].b) < 1e-6) j++;
      var maxSi = 3, unit = notes.slice(i, j).sort(function (a, b) { return b.m - a.m; });
      /* a double stop or chord is bowed on neighbouring strings, never across a skipped one (Trix: Caprice 24's octaves
         lit the D and E strings): of the runs of neighbouring strings that hold every note (high note on the higher
         string), the one with the lowest hand position */
      var runOf = function (un) {
        var run = -1, runH = Infinity;
        if (un.length > 1 && un.length <= 4) for (var top = 3; top >= un.length - 1; top--) {
          var h = 0;
          for (var u = 0; u < un.length && h < Infinity; u++) { var k = un[u].m - OPEN[top - u]; h = k < 0 || k > 19 ? Infinity : Math.max(h, k); }
          if (h < runH) { runH = h; run = top; }
        }
        return run;
      };
      /* how far the hand must open: the stopped notes' span on their strings (a tenth, 9, is the most a hand holds) */
      var spanOf = function (un, run) { var ks = un.map(function (n, u) { return n.m - OPEN[run - u]; }).filter(function (k) { return k > 0; }); return ks.length ? Math.max.apply(null, ks) - Math.min.apply(null, ks) : 0; };
      var run = runOf(unit), twins = null;
      /* two voices on one pitch inside a chord (Hermes F147: Gavotte en Rondeau's C#5 in both voices pushed the A onto the G
         string, a stretch no hand makes): one note, both voices on its string, when that makes the chord playable. Not a
         two-note unison: that is two strings on purpose */
      if (run >= 0 && unit.length >= 3 && spanOf(unit, run) > 9) {
        var one = unit.filter(function (n, u) { return !unit.slice(0, u).some(function (o) { return o.m === n.m; }); });
        var r1 = one.length < unit.length ? runOf(one) : -1;
        if (r1 >= 0 && spanOf(one, r1) <= 9) { run = r1; twins = one; }
      }
      if (twins) { twins.forEach(function (n, u) { n.si = run - u; }); unit.forEach(function (n) { if (twins.indexOf(n) < 0) n.si = twins.filter(function (o) { return o.m === n.m; })[0].si; }); }
      else if (run >= 0) unit.forEach(function (n, u) { n.si = run - u; });
      else unit.forEach(function (n, u) {
        /* a single note, or a chord no run of strings can hold: within the octave first (lowest position); a double
           stop's lower note goes up the next string down */
        var si = u === 0 ? strFor(n.m, 3, 12) : strFor(n.m, maxSi, 19);
        if (si < 0) si = strFor(n.m, 3, 19);
        n.si = si; if (si >= 0) maxSi = si - 1;
      });
      fingers(unit);
      i = j;
    }
    /* string, position and finger for single notes (Trix, 2026-11-08): the cheapest way through each phrase,
       as teachers finger and as fingering programs do it. Every possible (string, position, finger) gets a small
       cost, every move from one note to the next another (shifts, string crossings), and the path with the
       least total wins (Viterbi). Chords keep the choice above; fingerings written in the score are fixed. */
    fgBeginner = isBeginner(notes, sig, sf, minor);
    planFingers(notes, tpq);
    /* fingerings and string numbers written in the score (MusicXML) win over the automatic choice (Trix) */
    notes.forEach(function (n) {
      n.asi = n.si; n.afg = n.fg;   /* the automatic choice, kept for checking it against written fingerings */
      var s0 = -1;
      if (n.xs) { s0 = 4 - n.xs; if (n.m < OPEN[s0] || n.m > OPEN[s0] + 19) s0 = -1; }   /* string 1 = E ... 4 = G */
      else if (n.xfg !== undefined && n.afg === n.xfg && n.asi >= 0) s0 = -2;   /* the planner already met the written finger: keep its string, which goes with its hand (Hermes F124) */
      else if (n.xfg !== undefined) s0 = strForFinger(n.m, n.xfg);
      if (s0 >= 0) n.si = s0;
      else if (n.harm && s0 === -1) { s0 = [3, 2, 1, 0].filter(function (q) { return n.m - OPEN[q] === 12; })[0]; if (s0 === undefined) s0 = -1; }   /* a harmonic with nothing written: the octave harmonic, half way along the string */
      if (s0 >= 0) n.si = s0;
      if (n.xfg !== undefined) n.fg = n.xfg;
      else if (s0 >= 0) fingers([n]);
    });
    var vs = notes.map(function (n) { return n.vel; }).sort(function (a, b) { return a - b; }), velMid = vs[Math.floor(vs.length / 2)] || 80;
    var lastN = notes[notes.length - 1];
    return {
      velMid: velMid,
      notes: notes, sig: sig, sf: Math.max(-7, Math.min(7, sf)),
      bpm: Math.round(60e6 / (function (tp) { return tp.shown || tp.us; })(tempos.filter(function (tp) { return tp.tick <= skipB * tpq; }).pop() || tempos[0])),   /* crotchets a minute, where the song starts */
      bpmAt: function (b) {   /* the tempo at a beat, as marked (a rit. as it eases, a fermata not counted): the ♩ readout, the count-in */
        var t = (b + skipB) * tpq, tp = tempos[0];
        for (var i = 1; i < tempos.length && tempos[i].tick <= t + 1e-6; i++) tp = tempos[i];
        return 60e6 / (tp.shown || tp.us);
      },
      end: Math.max.apply(null, notes.map(function (n) { return n.e; })), beats: lastN.b + lastN.len,
      toBeat: function (s) {   /* seconds to beats, for scrolling the score (both counted from the first bar kept) */
        s += skipT;
        var g = segs[0]; for (var i = 1; i < segs.length && segs[i].sec <= s; i++) g = segs[i];
        return (g.tick + (s - g.sec) / g.spt) / tpq - skipB;
      },
      low: low, high: high, skipB: skipB,
      beatSec: function (b) { return toSec((b + skipB) * tpq) - skipT; },   /* beats (from the first bar kept) to seconds: A–B */
      sec: function (tick) { return toSec(tick) - skipT; }   /* ticks to seconds from the first bar kept (the accompaniment) */
    };
  }

  /* ---------- the score: one line that scrolls past the playhead ---------- */
  var S = 9, Y0 = 46, xAt = null;          /* staff space, top line, beats to x (set by drawScore) */
  var BOT = Y0 + 4 * S;                    /* bottom line, E4 */
  var LET = 'CDEFGAB', SHARP_K = [3, 0, 4, 1, 5, 2, 6], FLAT_K = [6, 2, 5, 1, 4, 0, 3];   /* F C G D A E B / B E A D G C F as letter numbers */
  var SHARP_P = [10, 7, 11, 8, 5, 9, 6], FLAT_P = [6, 9, 5, 8, 4, 7, 3];                 /* where they sit on the treble staff */
  var SP_S = [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [3, 0], [3, 1], [4, 0], [4, 1], [5, 0], [5, 1], [6, 0]];
  var SP_F = [[0, 0], [1, -1], [1, 0], [2, -1], [2, 0], [3, 0], [4, -1], [4, 0], [5, -1], [5, 0], [6, -1], [6, 0]];
  var STR = [[76, '--e'], [69, '--a'], [62, '--d'], [55, '--g']];
  var OPEN = [55, 62, 69, 76], HUE = ['--g', '--d', '--a', '--e'];   /* by string, G = 0 */
  function strFor(m, maxSi, lim) { for (var si = Math.min(3, maxSi); si >= 0; si--) if (m >= OPEN[si] && m <= OPEN[si] + lim) return si; return -1; }
  /* fingering for notes played together, in one hand position that reaches them all: 1st, 3rd, 5th or 7th
     (1st finger at 1, 5, 8, 12 semitones up; each finger about a tone further; 1st position only to the 4th
     finger at 7). 0 = open string. */
  var POS = [[1, 6], [5, 7], [8, 7], [12, 7]];
  /* the string a written finger implies: the one where that finger reaches the note in the lowest position
     (each finger about a tone above the last); 0 = the open string */
  /* the violin note's loudness from its velocity, around the part's usual level (so the mixer level holds) */
  function lvlOf(n) { return song && song.velMid ? Math.max(0.3, Math.min(1.8, Math.pow((n.vel || song.velMid) / song.velMid, 1.2))) : 1; }
  function toneOf(n) { return n.harm ? 'pure' : n.pz ? 'pizz' : ''; }
  /* a written trill (tr) as sound (Trix): the upper note is the next letter up, as the key at that beat has it, changed by an
     accidental written on the tr (D natural in F minor trills to E flat; Hermes F128); it alternates every 1/12 s of real time
     (about a 32nd at 160), or a 32nd at slow tempos if slower */
  var NAT = [0, 2, 4, 5, 7, 9, 11], OACC = { sharp: 1, flat: -1, natural: 0, 'double-sharp': 2, 'flat-flat': -2 };
  function trillOf(n) {
    if (!(n.art || []).some(function (a) { return a === 'trill-mark'; })) return null;
    var k = song.keyAt ? song.keyAt(n.b) : { sf: song.sf || 0 }, u;
    if (n.wsp && n.wsp[0] >= 0) {
      var s = n.wsp[0], s2 = (s + 1) % 7, keyAlt = 0;
      for (var j = 0; j < Math.abs(k.sf); j++) if ((k.sf > 0 ? [3, 0, 4, 1, 5, 2, 6] : [6, 2, 5, 1, 4, 0, 3])[j] === s2) keyAlt = k.sf > 0 ? 1 : -1;
      var alt = OACC[n.oacc] !== undefined ? OACC[n.oacc] : keyAlt;
      var iv = (NAT[s2] + (s === 6 ? 12 : 0) + alt) - (NAT[s] + n.wsp[1]);   /* the written interval, so a transposed part keeps it */
      if (iv === 3) iv = 2;   /* a flat in a sharp key (Borodin Nocturne bars 51, 53: E flat against the key's F sharp): the bar has the natural, not an augmented second (Hermes F132) */
      u = n.m + iv;
    } else {   /* MIDI: no written letter; the semitone above if both are in the key, else a whole tone */
      var tonic = ((7 * k.sf) % 12 + 12) % 12, inKey = function (m) { return NAT.indexOf(((m - tonic) % 12 + 12) % 12) >= 0; };
      u = inKey(n.m + 1) && inKey(n.m) ? n.m + 1 : n.m + 2;
    }
    var dur = (n.e - n.t) / speed, beatSec = song.beatSec ? (song.beatSec(n.b + 1) - song.beatSec(n.b)) / speed : 0.5;
    if (u <= n.m || dur < 0.15) return null;
    return { up: u - n.m, dur: dur, step: Math.max(1 / 12, beatSec > 0 ? beatSec / 8 : 0) };
  }
  function strForFinger(m, f) {
    if (f === 0) return OPEN.indexOf(m);
    var best = -1, bestBase = 99;
    for (var si = 0; si < 4; si++) {
      var k = m - OPEN[si], base = k - 2 * (f - 1);
      if (k < 1 || k > 19 || base < 0 || base > 13) continue;
      if (base < bestBase) { bestBase = base; best = si; }
    }
    return best;
  }
  var POS_AT = [0, 2, 4, 6];   /* each POS window as a POS_S position: 1st, 3rd, 5th, 7th */
  /* one hand for notes played together: its position (POS_S index, the chord's `hand`) and the finger for each stopped note
     (k semitones above its open string), so the position shown always goes with the fingers (Hermes F146) */
  function handFrame(unit) {
    var ns = unit.filter(function (n) { return n.si >= 0 && n.m > OPEN[n.si]; }).map(function (n) { return n.m - OPEN[n.si]; });
    for (var i = 0; i < POS.length; i++) if (ns.every(function (n) { return n >= POS[i][0] && n <= POS[i][0] + POS[i][1]; })) return { z: POS_AT[i], f: (function (p0) {
      return function (k) { var d = k - p0; return d <= 1 ? 1 : d <= 3 ? 2 : d <= 5 ? 3 : 4; };
    })(POS[i][0]) };
    /* none of those reaches them (octaves and tenths across two strings): the 1st finger on the lowest note, the rest a
       semitone or a tone apart (an octave is 1 and 4), in the position whose 1st finger is there (or a semitone low) */
    var a = Math.min.apply(null, ns), z = POS_S.indexOf(a);
    if (z < 0) z = POS_S.indexOf(a + 1);
    if (z < 0) z = POS_S.length - 1;
    /* past a tenth no hand holds the chord (Hermes F147: Caprice 24's B4 + E6, an 11th): it is played broken, so a note
       more than a tenth above the lowest gets the finger of its own position, not a 4th finger stretched further */
    return { z: z, f: function (k) {
      if (k - a <= 9) return Math.min(4, 1 + Math.round((k - a) * 3 / 5));
      for (var i = 0; i < POS.length; i++) if (k >= POS[i][0] && k <= POS[i][0] + POS[i][1]) { var d = k - POS[i][0]; return d <= 1 ? 1 : d <= 3 ? 2 : d <= 5 ? 3 : 4; }
      return 4;
    } };
  }
  function fingers(unit) {
    var h = handFrame(unit);
    unit.forEach(function (n) {
      if (n.si < 0) { n.fg = null; return; }
      var k = n.m - OPEN[n.si];
      n.fg = k === 0 ? 0 : h.f(k);
    });
  }
  /* positions by the 1st finger's usual note, in semitones above the open string (A string: 1st B, 2nd C♯,
     3rd D, 4th E, 5th F♯, 6th G, 7th A, 8th B, 9th C) */
  var POS_S = [2, 4, 5, 7, 9, 10, 12, 14, 15];
  function boardHand(n) { return n.half ? 9 : n.hand; }   /* the board's hand: 9 = half position (board.html HAND_S[9] = 1) */
  var FG_COST = {
    four: 0.6,        /* the 4th finger: the weakest */
    half: 1.0,        /* half position: only for a written finger no other position meets */
    high4: 1.6,       /* a 4th finger a semitone higher than usual (high 4, a stretch) */
    ext: 3.5,         /* the 4th finger stretched a tone further */
    pos: [0, 1.5, 0.6, 0.9, 1.2, 1.4, 1.6, 1.8, 2],   /* per note, by position: 1st free, 3rd before 2nd (Trix's rule) */
    lowHigh: 6,       /* G or D string above 3rd position */
    openLong: 0.3,    /* an open string on a long note (no vibrato): small; teachers write 0 on long beginner notes */
    cross: 1, skip: 2.5,          /* string crossing; per extra string skipped */
    slurCross: 0.6,               /* extra for a crossing inside a slur */
    shift: 2.2, shiftStep: 0.5,   /* a shift, plus per position moved */
    slide: 2.5,                   /* one finger for a semitone on one string, on fast notes, under a held note: a slide (Summer's C#-D, 2026-12-26) */
    overHeld: 12,                 /* crossing over a string a held note sounds on (from one side of it to the other) */
    shiftHard: 2,                 /* x: on fast notes or inside a slur */
    shiftEasy: 0.3,               /* x: after or on an open string, after a rest or a long note */
    drone: 2                      /* an open-string note that comes back every other note (a drone, bariolage: Bagpipes) */
  };
  /* a beginner piece (Trix: "don't prioritise the 4th finger for vibrato"): then an open string on a long or last note
     costs nothing extra; every other cost is as in any piece (Trix, 2026-11-13: not "open before 4th"). What counts as a beginner piece (Trix, 2026-11-13), from string
     grading guides (ASTA / Shar, Alfred-Belwin series guidelines, MTB): two hard limits, 1st position only (G3–B5) and
     no double stops (one chord, a final one, allowed); then each criterion gets a level, 1 beginner, 2 early, 3 harder:
       key: G D A C and their relative minors 1 (A is easy on the violin: open A and E), F B♭ E 2, more 3;
       notes outside the key: <= 5 % 1, <= 10 % 2, more 3 (Shar: "few accidentals");
       time: 2/4 3/4 4/4 2/2 1, 6/8 3/8 6/4 9/8 12/8 2, others 3;
       speed: the fastest notes at the written tempo (5th percentile of the onset gaps): <= 5 a second 1, <= 8 2, more 3
         (speed rather than note values: Suzuki's Twinkle variations and Perpetual Motion use slow 16ths);
       rhythm: triplets or dotted quaver + semiquaver 2, quintuplets / anything faster than a semiquaver 3;
       slurs: the longest <= 4 notes 1 (Shar: "short 2–4 note slurs"), <= 8 2, more 3;
       ornaments: any grace note, trill, turn or mordent 2.
     Beginner = no level 3 and at most two criteria at level 2. */
  var fgBeginner = false;
  function isBeginner(notes, sig, sf, minor) {
    window.VT_BEGINNER_LEVELS = 'hard limit';   /* replaced below when the hard limits pass (Hermes F56: never the last tune's) */
    var ns = notes.filter(function (n) { return !n.grace; });
    if (!ns.length) return false;
    if (ns.some(function (n) { return n.m < 55 || n.m > 83; })) return false;
    var on = [], chords = 0;
    /* a held chord (a minim or longer) closes a section, as in the keyboard minuets (Hermes F57): it is not a double-stop passage */
    var held = 0;
    for (var i = 0; i < ns.length; ) { var j = i; while (j < ns.length && Math.abs(ns[j].b - ns[i].b) < 1e-6) j++; if (j - i > 1) { if ((ns[i].own || 0) >= 2 - 1e-6) held++; else chords++; } on.push(ns[i]); i = j; }
    /* held chords allowed only as section endings: at most one per 8 bars of music (Hermes F61) */
    var barsN = Math.max(1, (ns[ns.length - 1].b + (ns[ns.length - 1].own || 0) - ns[0].b) / (sig.num * 4 / sig.den));
    if (chords > 1 || held > Math.max(1, Math.floor(barsN / 8))) return false;
    var lv = [];
    lv.push(sf >= 0 && sf <= 3 ? 1 : (sf === -1 || sf === -2 || sf === 4) ? 2 : 3);
    var root = ((sf * 7) % 12 + 12) % 12, dia = [0, 2, 4, 5, 7, 9, 11].map(function (x) { return (x + root) % 12; });
    if (minor) dia.push((root + 9 + 9) % 12, (root + 9 + 11) % 12);   /* the raised 6th and 7th of the minor key */
    var out = ns.filter(function (n) { return dia.indexOf(n.m % 12) < 0; }).length / ns.length;
    lv.push(out <= 0.05 ? 1 : out <= 0.10 ? 2 : 3);
    var ts = sig.num + '/' + sig.den;
    lv.push(/^(2\/4|3\/4|4\/4|2\/2)$/.test(ts) ? 1 : /^(6\/8|3\/8|6\/4|9\/8|12\/8)$/.test(ts) ? 2 : 3);
    var gs = [], gb = [];
    for (var k = 1; k < on.length; k++) { var dt = on[k].t - on[k - 1].t, db = on[k].b - on[k - 1].b; if (dt > 1e-3) gs.push(dt); if (db > 1e-6) gb.push(db); }
    gs.sort(function (a, b) { return a - b; });
    var fast = gs.length ? gs[Math.floor(gs.length * 0.05)] : 1, nps = 1 / fast;
    lv.push(nps <= 5 ? 1 : nps <= 8 ? 2 : 3);
    var r = 1;   /* gaps in crotchets (b is in crotchets) */
    gb.forEach(function (g) {
      var q = g;
      if (q < 0.25 - 1e-3) r = 3;
      else { var t12 = q * 12; if (Math.abs(t12 - Math.round(t12)) < 1e-3 && Math.round(t12) % 3 !== 0) r = Math.max(r, 2); }
      if (Math.abs(q - 0.75) < 1e-3) r = Math.max(r, 2);
    });
    lv.push(r);
    var longest = 0, run = 0, depth = 0;
    ns.forEach(function (n) {
      (n.slur || []).forEach(function (x) { if (x.t === 'start') depth++; });
      if (depth > 0) run++;
      (n.slur || []).forEach(function (x) { if (x.t === 'stop' && depth > 0 && !--depth) { longest = Math.max(longest, run); run = 0; } });
    });
    lv.push(longest <= 4 ? 1 : longest <= 8 ? 2 : 3);
    var orn = notes.some(function (n) { return n.grace || (n.art || []).some(function (a) { return /trill|turn|mordent/.test(a); }); });
    lv.push(orn ? 2 : 1);
    var twos = lv.filter(function (x) { return x === 2; }).length;
    window.VT_BEGINNER_LEVELS = lv;   /* for checking: key, outside, time, speed, rhythm, slurs, ornaments */
    return lv.indexOf(3) < 0 && twos <= 2;
  }
  /* the fingered ways to play pitch m: [{si, p (position index), fg, c (cost)}], plus the open string */
  function waysFor(n) {
    var out = [];
    for (var si = 0; si < 4; si++) {
      var k = n.m - OPEN[si];
      if (k < 0 || k > 22) continue;
      var blind = window.VT_FG_BLIND;   /* test: ignore what is written, to compare the plan with it */
      if (n.xs && !blind && 4 - n.xs !== si) continue;   /* a written string number */
      if (k === 0) { if (blind || n.xfg === undefined || n.xfg === 0) out.push({ si: si, p: -1, fg: 0, c: 0 }); continue; }
      for (var p = 0; p < POS_S.length; p++) {
        var d = k - POS_S[p];
        if (d < -1 || d > 7) continue;
        var fg = d <= 0 ? 1 : d <= 2 ? 2 : d <= 4 ? 3 : 4;
        if (!blind && n.xfg !== undefined && (n.xfg !== fg || (fg === 1 && d < 0))) continue;   /* a written finger; a written 1 only where that finger stops the note (Hermes F123) */
        var c = FG_COST.pos[p] + (fg === 4 ? FG_COST.four : 0) + (d === 6 ? FG_COST.high4 : 0) + (d === 7 ? FG_COST.ext : 0);
        if (si <= 1 && p > 2) c += FG_COST.lowHigh;
        out.push({ si: si, p: p, fg: fg, c: c });
      }
    }
    if (!out.length && n.xfg > 0 && !window.VT_FG_BLIND) for (si = 0; si < 4; si++) {   /* half position (1st finger a semitone above the open string): a written 2 on A3 (Trix) */
      if (n.xs && 4 - n.xs !== si) continue;
      var kh = n.m - OPEN[si], dh = kh - 1, fh = dh <= 0 ? 1 : dh <= 2 ? 2 : dh <= 4 ? 3 : 4;
      if (kh < 1 || dh > 7 || fh !== n.xfg || (fh === 1 && dh < 0)) continue;
      out.push({ si: si, p: 0, half: true, fg: fh, c: FG_COST.pos[0] + FG_COST.half + (fh === 4 ? FG_COST.four : 0) });
    }
    if (!out.length && n.xfg !== undefined && !window.VT_FG_BLIND) return waysFor(Object.assign({}, n, { xfg: undefined }));   /* a written finger no position meets: plan the note freely, the mark is still drawn (Hermes F125) */
    return out;
  }
  function planFingers(notes, tpq) {
    /* onsets as units; only single notes are planned, a chord is a fixed point (its top note's string/position) */
    var units = [];
    for (var u0 = 0; u0 < notes.length; ) { var u1 = u0; while (u1 < notes.length && Math.abs(notes[u1].b - notes[u0].b) < 1e-6) u1++; units.push(notes.slice(u0, u1)); u0 = u1; }
    var slurDepth = 0, inSlur = [];   /* inSlur[q]: units q and q+1 are joined by a slur */
    units.forEach(function (un, q) {
      un.forEach(function (n) { (n.slur || []).forEach(function (sl) { slurDepth += sl.t === 'start' ? 1 : sl.t === 'stop' ? -1 : 0; }); });
      slurDepth = Math.max(0, slurDepth); inSlur[q] = slurDepth > 0;
    });
    var NP = POS_S.length;
    function held(q) {   /* notes of another voice (MusicXML) written to sound on past unit q's start: their strings */
      var n0 = units[q][0], out = [];
      if (!n0.vo) return out;
      for (var z = q - 1; z >= 0 && z >= q - 64; z--) units[z].forEach(function (h) { if (h.vo && h.vo !== n0.vo && h.si >= 0 && !h.grace && h.b + h.own > n0.b + 1e-3 && out.indexOf(h.si) < 0) out.push(h.si); });
      return out;
    }
    var heldC = []; function heldAt(q) { return heldC[q] || (heldC[q] = held(q)); }
    /* states per unit: {si, p, fg, c, n}; an open string keeps the hand where it is (one state per position) */
    var states = units.map(function (un, q) {
      var top = un.reduce(function (a, b) { return b.m > a.m ? b : a; });
      if (un.length > 1 || top.harm) {   /* chord or harmonic: as chosen already */
        /* the position fingers() numbered the chord's fingers in (Hermes F146: a separate reach loop here gave 1st position
           to chords fingered in 3rd, 82 of Caprice 24's 258) */
        var stopped = un.some(function (n) { return n.si >= 0 && n.m > OPEN[n.si]; });
        return [{ si: top.si, p: !stopped || top.harm ? -1 : handFrame(un).z, fg: top.fg, c: 0, fixed: true }];
      }
      var w = waysFor(top);
      /* a string a held note is still sounding on is not free (Trix, 2026-12-26: Summer bars 51-52, the open D held
         under the quavers, which were fingered on the D string): the moving notes go on another string */
      var busy = heldAt(q);
      if (busy.length) {   /* and a string next to it: the two are bowed together, a double stop */
        var wf = w.filter(function (s) { return busy.indexOf(s.si) < 0 && busy.every(function (h) { return Math.abs(h - s.si) === 1; }); });
        if (wf.length) w = wf;
      }
      if (!w.length) return [{ si: top.si, p: -1, fg: top.fg, c: 0, fixed: true }];   /* out of reach: as before */
      var next = units[q + 1], dur = top.e - top.t, last = !next;
      var res = [];
      w.forEach(function (s) {
        if (s.fg === 0) {
          var oc = fgBeginner ? 0 : (dur >= 0.8 ? FG_COST.openLong : 0) + (last ? FG_COST.openLong : 0);
          /* a drone: the same open-string note two notes before or after, with another open string between */
          var sm = function (z) { var u = units[z]; return u && u.length === 1 ? u[0].m : -1; };
          var otherOpen = function (z) { var m = sm(z); return m !== top.m && OPEN.indexOf(m) >= 0; };
          if ((sm(q - 2) === top.m && otherOpen(q - 1)) || (sm(q + 2) === top.m && otherOpen(q + 1))) oc -= FG_COST.drone;
          for (var hp = 0; hp < NP; hp++) res.push({ si: s.si, p: hp, open: true, fg: 0, c: oc + (hp ? 0.05 * hp : 0) });
        } else res.push(s);
      });
      return res;
    });
    /* transition cost between unit q (state a) and q+1 (state b) */
    function move(q, a, b) {
      var c = 0, A = units[q][0], B = units[q + 1][0];
      if (a.si >= 0 && b.si >= 0 && a.si !== b.si) {
        var ds = Math.abs(a.si - b.si);
        c += FG_COST.cross + (ds - 1) * FG_COST.skip + (inSlur[q] ? FG_COST.slurCross : 0);
      }
      if (a.si >= 0 && b.si >= 0) heldAt(q + 1).forEach(function (h) { if ((a.si - h) * (b.si - h) < 0) c += FG_COST.overHeld; });
      if (a.fg > 0 && a.fg === b.fg && a.si === b.si && Math.abs(A.m - B.m) === 1 && B.t - A.t < 0.3 && heldAt(q + 1).length) c += FG_COST.slide;   /* only under a held note for now: elsewhere it would refinger 37 tunes (asked Trix) */
      var pa = a.p, pb = b.p;
      if (pa >= 0 && pb >= 0 && pa !== pb) {
        var gap = B.t - A.e, ioi = B.t - A.t, sh = FG_COST.shift + FG_COST.shiftStep * Math.abs(pa - pb);
        if (a.open || b.open || gap > 0.15 || A.e - A.t >= 0.6) sh *= FG_COST.shiftEasy;
        else if (ioi < 0.25 || inSlur[q]) sh *= FG_COST.shiftHard;
        c += sh;
      }
      return c;
    }
    /* Viterbi */
    var cost = states[0].map(function (s) { return s.c; }), back = [null];
    for (var q = 1; q < units.length; q++) {
      var cur = states[q], prev = states[q - 1], nc = [], bk = [];
      cur.forEach(function (b, j) {
        var best = Infinity, bi = 0;
        prev.forEach(function (a, i) { var v = cost[i] + move(q - 1, a, b); if (v < best) { best = v; bi = i; } });
        nc[j] = best + b.c; bk[j] = bi;
      });
      cost = nc; back.push(bk);
    }
    var j = 0; for (var i = 1; i < cost.length; i++) if (cost[i] < cost[j]) j = i;
    for (q = units.length - 1; q >= 0; q--) {
      var st = states[q][j];
      if (!st.fixed) { var n = units[q][0]; n.si = st.si; n.fg = st.fg; }
      units[q].forEach(function (u) { u.hand = st.p; u.half = !!st.half; });   /* the hand position (0 = 1st ... 8 = 9th; -1 unknown): position marks on the score */
      if (q > 0) j = back[q][j];
    }
  }
  function restSvg(r, x) {
    var v = r.whole ? 4 : r.v, base = v === 3 ? 2 : v === 1.5 ? 1 : v === 0.75 ? 0.5 : v, dot = base !== v, out;
    if (r.whole || base === 4) out = '<rect x="' + (x - 5.5) + '" y="' + (Y0 + S) + '" width="11" height="' + (S / 2) + '"/>';   /* hangs from the 4th line */
    else if (base === 2) out = '<rect x="' + (x - 5.5) + '" y="' + (Y0 + 2 * S - S / 2) + '" width="11" height="' + (S / 2) + '"/>';   /* sits on the middle line */
    else if (base === 1) {   /* the printed crotchet rest (Trix): thin top, thick wedge, lower stroke, hook; in staff spaces */
      /* traced from Trix's reference picture: body (thin top flaring into the wedge, lower stroke) + hook */
      out = ['M-0.36 0.58 L-0.27 0.52 L0.02 0.95 L0.34 1.44 L-0.04 2.02 L0.50 2.78 L0.38 2.86 L-0.20 2.30 L-0.46 1.92 L-0.10 1.02 Z',
        'M0.50 2.76 C0.20 2.40 -0.30 2.35 -0.47 2.62 C-0.60 2.95 -0.30 3.18 0.03 3.38 C-0.10 3.15 -0.12 2.88 0.06 2.74 C0.22 2.64 0.40 2.68 0.50 2.76 Z'
      ].map(function (d) { return '<path d="' + d.replace(/(-?[\d.]+) (-?[\d.]+)/g, function (m, u, v) { return (x + u * S).toFixed(2) + ' ' + (Y0 + v * S).toFixed(2); }) + '"/>'; }).join('');
    }
    else {   /* quaver: one flag; semiquaver: two */
      var n = base <= 0.25 ? 2 : 1, top = Y0 + 1.5 * S, foot = Y0 + (n === 2 ? 4 : 3.2) * S;
      out = '<path class="f" d="M' + (x + 3.5) + ' ' + top + 'L' + (x - 0.5) + ' ' + foot + '"/>';
      for (var k = 0; k < n; k++) {
        var yy = top + k * S, xx = x + 3.5 - k * 1.6;
        out += '<circle cx="' + (xx - 5) + '" cy="' + (yy + 1) + '" r="2.3"/><path class="f" d="M' + (xx - 6) + ' ' + (yy + 2.2) + 'Q' + (xx - 2) + ' ' + (yy + 3.2) + ' ' + xx + ' ' + yy + '"/>';
      }
    }
    if (dot) out += '<circle cx="' + (x + 8) + '" cy="' + (Y0 + 1.5 * S) + '" r="1.6"/>';
    return out;
  }
  function yOf(step) { return BOT - (step - 2) * S / 2; }   /* step: letters above C4 (E4 = 2, on the bottom line) */
  /* the string and finger the fingerboard uses for a pitch: the highest string that has it within the octave;
     first position (1st finger a semitone or tone up, 2nd at 3-4, 3rd at 5-6, 4th at 7), third position above that */
  function fingerOf(nt) {   /* 0 open, 1-4; first position up to the 4th finger (n 7), third position above */
    return nt.fg;   /* worked out per chord in build() */
  }
  /* how many numerals are printed (Trix, 2026-11-13): Full (every stopped note, as before), Medium (none that tell the
     reader nothing new), Minimum (the Suzuki book 1 look: only where a player cannot infer it). A filter on what is
     drawn: the planner's choices do not change, and a fingering written in the score prints at every level. One
     setting for the player's strip, the Fingerings pages and the PDF (they share this renderer). */
  /* the names levels (Trix, 2026-12-12): Full, plus each note's name in a row under the staff, as pitch names (D) or
     solfège (Re), with or without the octave number (D4: the 4 small and lowered). Pitch + octave is the default. On the
     pages only: the player's strip draws them as Full */
  var FG_LEVELS = ['pitch-oct', 'sol-oct', 'pitch', 'sol', 'full', 'medium', 'minimum'], FG_LEVEL = 'pitch-oct', fgForce = null, NM_H = 22;   /* NM_H: the names row's height */   /* fgForce: beats whose first note must show (each page's first note) */
  try { var lv0 = localStorage.getItem('violin-fg-level'); lv0 = { names: 'pitch', octave: 'pitch-oct' }[lv0] || lv0; if (FG_LEVELS.indexOf(lv0) >= 0) FG_LEVEL = lv0; } catch (e) {}   /* names / octave: the test builds' ids */
  function fgMark(sg) {   /* sets n._fs (shown) on every note for the current level */
    var key = FG_LEVEL + '|' + (fgForce ? fgForce.join(',') : '');
    if (sg._fgKey === key) return;
    sg._fgKey = key;
    var ns = sg.notes, beatQ = 4 / sg.sig.den, prev = null, shown = null, first = true;
    ns.forEach(function (n) { n._fs = true; });
    if (FG_LEVEL === 'full' || nmOn()) return;
    var forced = {}; (fgForce || []).forEach(function (b) { forced[b.toFixed(3)] = 1; });
    function barOf(n) { var bo = sg.barAt ? sg.barAt(n.b + 1e-6) : null; return bo ? bo.beat : Math.floor(n.b / (sg.sig.num * beatQ)); }
    var units = [];   /* onsets in time order: a chord counts as its top note */
    for (var i = 0; i < ns.length; ) {
      var j = i; while (j < ns.length && Math.abs(ns[j].b - ns[i].b) < 1e-6) j++;
      var un = ns.slice(i, j).filter(function (n) { return !n.grace; });
      if (un.length) units.push(un);
      ns.slice(i, j).forEach(function (n) { if (n.grace) n._fs = n.xfg !== undefined; });
      i = j;
    }
    units.forEach(function (un, ui) {
      var n = un.reduce(function (a, b) { return b.m > a.m ? b : a; }), next = units[ui + 1] ? units[ui + 1][0] : null;
      var fg = n.fg, k = n.si >= 0 ? n.m - OPEN[n.si] : 0, d = n.hand >= 0 && fg > 0 ? k - (n.half ? 1 : POS_S[n.hand]) : 0;
      var ext = fg === 4 || d >= 6, bar = barOf(n);
      var posCh = prev && fg > 0 && prev.fg > 0 && n.hand !== undefined && prev.hand !== undefined && n.hand !== prev.hand;
      var strCh = prev && n.si !== prev.si;
      var keep = n.xfg !== undefined || n.harm || ext || posCh || forced[n.b.toFixed(3)];
      var show;
      if (FG_LEVEL === 'medium') {
        var openAlt = fg === 0 && n.si > 0;   /* an open D, A or E: a stopped note of that pitch exists on the lower string */
        keep = keep || openAlt || strCh || !prev;
        if (!keep && shown && bar !== shown.bar && fg !== shown.fg) keep = true;   /* the first new finger after a bar line */
        if (keep) show = true;
        else if (shown && shown.si === n.si && shown.bar === bar && shown.fg === fg && Math.abs(n.m - shown.m) <= 2) show = false;   /* repeats the last numeral shown */
        else if (prev && prev._fs && prev.si === n.si && barOf(prev) === bar) show = false;   /* never two in a row on one string in a bar */
        else show = true;
      } else {
        var rest = prev ? n.b - (prev.b + (prev.own || prev.len || 0)) : Infinity;
        var phrase = first || rest >= beatQ - 1e-6;
        /* a deliberate open string: away from 1st position, or reached from the string below (the run lay there) */
        var deliberate = fg === 0 && n.si > 0 && ((prev && prev.hand > 0) || (prev && prev.si === n.si - 1 && next && next.si === n.si - 1));
        /* a finger that goes against the run: up the string with a lower finger, or down with a higher one */
        var against = prev && fg > 0 && prev.fg > 0 && prev.si === n.si && prev.hand === n.hand && ((n.m > prev.m && fg < prev.fg) || (n.m < prev.m && fg > prev.fg));
        show = !!(keep || phrase || deliberate || against);
      }
      /* the same pitch again on the same string and finger says nothing new (Trix): hidden at Medium and Minimum, over
         every other rule except a written fingering and a page's first note */
      if (prev && n.m === prev.m && n.si === prev.si && fg === prev.fg && un.length === 1 && n.xfg === undefined && !forced[n.b.toFixed(3)]) show = false;
      un.forEach(function (x) { x._fs = show || x.xfg !== undefined; });
      if (show) shown = { si: n.si, fg: fg, bar: bar, m: n.m };
      prev = n; first = false;
    });
  }
  function nmOn() { return /^(pitch|sol)/.test(FG_LEVEL); }
  var NM_LN = 12;   /* a chord's names: one line each */
  function nmChord(sg) {   /* the most notes struck together (not grace notes), kept on the piece */
    if (!sg) return 1;
    if (sg._nmC === undefined) { var c = {}, mx = 1; sg.notes.forEach(function (n) { if (n.grace) return; var key = n.b.toFixed(4); c[key] = (c[key] || 0) + 1; if (c[key] > mx) mx = c[key]; }); sg._nmC = mx; }
    return sg._nmC;
  }
  function nmH(sg) { return nmOn() ? NM_H + (nmChord(sg || song) - 1) * NM_LN : 0; }
  function fgRedraw() { if (song) { var y = window.scrollY, sl = fgPages ? fgPages.scrollLeft : 0; drawScore(); scroll(); fgDirty = true; if (fgShown) fgRender(); window.scrollTo(0, y); if (fgPages) fgPages.scrollLeft = sl; } }
  APP.fgLevel = function (lv) {   /* the Fingerings control: re-draws the strip and the pages, keeps the scroll */
    if (lv === undefined) return FG_LEVEL;
    if (FG_LEVELS.indexOf(lv) < 0 || lv === FG_LEVEL) return FG_LEVEL;
    FG_LEVEL = lv; try { localStorage.setItem('violin-fg-level', lv); } catch (e) {}
    SYS_H = BOT + 46 + nmH();
    if (APP.fgLvUi) APP.fgLvUi();
    fgRedraw();
    return FG_LEVEL;
  };
  /* Settings' letters / solfège (and the language) changed: the names row follows */
  var NM_SOL = ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si'], NM_ACC = { '-2': '\ud834\udd2b', '-1': '\u266d', '0': '', '1': '\u266f', '2': '\ud834\udd2a' };
  function nmText(L, acc, oct) { return (FG_LEVEL.indexOf('sol') === 0 ? NM_SOL[L] : 'CDEFGAB'[L]) + (NM_ACC[String(acc)] || '') + (/-oct$/.test(FG_LEVEL) ? '<tspan class="mp-nm-o" dy="3">' + oct + '</tspan>' : ''); }
  function hueOf(nt) { return nt.si >= 0 ? 'var(' + HUE[nt.si] + ')' : 'var(--accent)'; }
  var CLEF = '<g transform="translate(2 ' + (Y0 - 36) + ') scale(0.9)"><path fill="currentColor" transform="translate(-5.000 80.125) scale(0.0750 -0.0750)" d="M434 2Q464 -103 464 -170Q464 -223 427.0 -257.0Q390 -291 337 -291Q287 -291 250.0 -261.5Q213 -232 213 -190Q213 -160 233.5 -133.5Q254 -107 283.5 -107.0Q313 -107 331.5 -128.5Q350 -150 350 -178Q350 -240 280 -240Q298 -268 338 -268Q353 -268 368.5 -263.5Q384 -259 401.0 -248.0Q418 -237 428.5 -213.5Q439 -190 439 -157Q439 -136 411 -6Q389 -12 356 -12Q259 -12 189.5 60.0Q120 132 120 232Q120 267 131.5 303.0Q143 339 157.5 366.5Q172 394 200.5 428.5Q229 463 248.5 483.5Q268 504 303 539Q280 621 280 689Q280 779 313.0 839.5Q346 900 379 900Q389 900 401.5 887.0Q414 874 426.0 851.0Q438 828 446.5 790.5Q455 753 455 710Q455 551 342 447L368 329Q384 332 397 332Q458 332 500.0 282.5Q542 233 542 162Q542 44 434 2ZM426 746Q426 801 394 801Q358 801 333.0 748.0Q308 695 308 630Q308 588 321 557Q359 580 392.5 639.5Q426 699 426 746ZM498 128Q498 183 466.0 216.0Q434 249 383 249L428 23Q498 52 498 128ZM407 17 361 247Q334 241 311.5 214.0Q289 187 289 158Q289 143 295.0 128.5Q301 114 309.5 104.0Q318 94 327.0 86.0Q336 78 342.0 74.5Q348 71 348 71L340 66Q307 75 277.5 106.0Q248 137 248 184Q248 231 277.5 270.5Q307 310 343 323L325 430Q168 299 168 177Q168 104 223.0 55.0Q278 6 348 6Q365 6 407 17Z"/></g>';
  var ACC = { '1': '#', '-1': 'b', '0': 'n' };   /* drawn by APP.accSvg */
  var barNoEl = $('mpBarNo');
  var noteEls = [], X0 = 0, W = 0, chunks = [], shownFrom = -1;

  /* position marks (Trix): an italic Roman numeral over the first note where the hand moves to another position
     for at least about 2 beats, with a dashed line to the last note it holds; nothing while the tune stays in 1st.
     Open strings keep the hand where it is (the planner carries it). A score that writes its own position words
     ("III", "3rd pos.") is followed instead, and the planner's marks are not drawn. */
  var ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];   /* to read the score's own words */
  var ROMAN_U = ['\u2160', '\u2161', '\u2162', '\u2163', '\u2164', '\u2165', '\u2166', '\u2167', '\u2168', '\u2169'];   /* drawn: the single Roman numeral characters (Trix: U+2162 for III) */
  var ROMAN_W = [0.45, 0.75, 1.0, 1.0, 0.75, 1.0, 1.25, 1.5, 1.0, 0.75];   /* their width in em, for where the dashes start */
  function posWord(t) {   /* the position a words direction names, or 0 */
    t = String(t).trim();
    var u = ROMAN_U.indexOf(t.replace(/\s*pos(?:ition)?\.?$/i, '').replace(/^pos(?:ition)?\.?\s*/i, ''));
    if (u >= 0) return u + 1;
    var m = /^(?:pos(?:ition)?\.?\s*)?(I{1,3}|IV|VI{0,3}|IX|X)(?:\s*pos(?:ition)?\.?)?$/.exec(t);
    if (m) return ROMAN.indexOf(m[1]) + 1;
    m = /^([1-9])(?:st|nd|rd|th)\.?\s*pos(?:ition|\.)?$/i.exec(t);
    return m ? +m[1] : 0;
  }
  function posMarks(sg, inf, xAt, bars, passages, paged) {   /* paged: the Fingerings pages, where a numeral may rise above the system */
    var out = [], CHW = 1200, ns = sg.notes;
    function mark(x, y, h) { out.push([x, '<text class="mp-pos" x="' + (x - 4) + '" y="' + y + '">' + ROMAN_U[h] + '</text>']); }
    function dash(x0, x1, y) {   /* in pieces no longer than a score section, so each shows with its section */
      /* in pieces that end at bar lines and score sections: each shows with its section, and a page system ends its own */
      var cuts = bars.map(function (q) { return q.x; });
      for (var a = x0; a < x1; ) {
        var b = Math.min(x1, (Math.floor(a / CHW) + 1) * CHW);
        for (var c = 0; c < cuts.length; c++) if (cuts[c] > a + 0.5 && cuts[c] < b) { b = cuts[c]; break; }
        out.push([a, '<path class="mp-posd" d="M' + a + ' ' + y + 'H' + b + '"/>']); a = b;
      }
    }
    function topOver(k0, k1) { var t = Y0 - 7; for (var k = k0; k <= k1; k++) if (inf[k] && inf[k].top !== undefined) t = Math.min(t, inf[k].top); return Math.max(14, t); }
    var own = (sg.marks || []).filter(function (m) { return m.kind === 'words' && posWord(m.text); });
    if (own.length) {   /* the score's own marks, over the note at that beat */
      own.forEach(function (m) {
        var k = 0; while (k < ns.length - 1 && ns[k].b < m.beat - 1e-6) k++;
        mark(inf[k] ? inf[k].hx : xAt(m.beat), topOver(k, k), posWord(m.text) - 1);
      });
      return out;
    }
    /* runs of notes in one hand position (an unknown position keeps the one before) */
    var runs = [], h = 0;
    ns.forEach(function (n, k) {
      if (n.hand >= 0) h = n.hand;
      var r = runs[runs.length - 1], end = n.b + (n.own || n.len || 0);
      if (r && r.h === h) { r.k1 = k; r.b1 = Math.max(r.b1, end); }
      else runs.push({ h: h, k0: k, k1: k, b0: n.b, b1: end });
    });
    var shown = 0, open = null;
    function close(kEnd) {
      if (!open) return;
      /* the numeral clears its own note; the line runs at the same height through the passage, broken around any
         note whose fingering or bowing reaches up to it (the strip has no more room above: Winter's high runs) */
      /* where the numeral goes: over the passage's first note if there is room above it; else over the first of the
         next few notes (within 2 beats) that has room; else in the gap just before the passage. Never pressed down
         onto a note, its fingering or a grace note (Trix: the Ⅲ sat on a grace note and a 3) */
      var kAt = -1, raw = function (k) { var t = Y0 - 7; (inf[k].members || [k]).forEach(function (j) { if (inf[j].top !== undefined) t = Math.min(t, inf[j].top); }); return t; };
      var gw = 18 * ROMAN_W[open.h];
      function roomAt(k) {   /* the numeral's baseline over note k: clear of every note it spans, not only k (tight spacing) */
        var t = raw(k), x = inf[k].hx;
        for (var j = Math.max(0, k - 6); j < ns.length && j <= k + 8; j++) if (j !== k && inf[j] && inf[j].members !== undefined && inf[j].hx > x - 14 && inf[j].hx < x + gw + 6) t = Math.min(t, raw(j));
        return t;
      }
      /* spots to try: over each of the passage's first notes (within 2 beats), then the gap just before it (clear of
         its grace notes). The first with room (a baseline at 14 or lower) wins; if none has, the one with the most
         room, raised as far as needed (the page has space above the system; the player's strip may clip its top) */
      var cands = [];
      for (var kk = open.k0; kk <= kEnd && ns[kk].b < ns[open.k0].b + 2 + 1e-6; kk++) {
        if (!inf[kk] || ns[kk].grace || inf[kk].members === undefined) continue;   /* chord heads only; graces are not anchors */
        cands.push([inf[kk].hx, roomAt(kk)]);
      }
      var left = inf[open.k0].hx;
      for (var g = open.k0 - 1; g >= 0 && ns[g].grace; g--) left = Math.min(left, inf[g].hx);
      var gx = left - 12 - gw + 4, groom = Y0 - 7;
      for (var j2 = Math.max(0, open.k0 - 8); j2 <= Math.min(ns.length - 1, open.k0 + 4); j2++) if (inf[j2] && inf[j2].hx > gx - 10 && inf[j2].hx < gx + gw + 6) groom = Math.min(groom, raw(j2));
      var pick = cands.filter(function (c) { return c[1] >= 14; })[0];
      /* the pages: up over one of the passage's first notes, above everything there (the addendum's rule: up, not
         sideways), at most 22 units over the staff; where even that is taken the numeral is left out rather than
         printed over a fingering (Hermes F36) */
      if (!pick && paged) { pick = cands.filter(function (c) { return c[1] >= -22; })[0]; if (!pick) { open = null; return; } }
      if (!pick) { cands.push([gx + 4, groom]); pick = cands.reduce(function (m, c) { return c[1] > m[1] ? c : m; }); pick = [pick[0], Math.max(-4, pick[1])]; }   /* the player's strip has no room above it: the best spot it has */
      var x0 = pick[0], y = Math.min(pick[1], Y0 - 7);
      var x1 = inf[kEnd].hx + 6, ly = y - 5, a = x0 + 2 + gw;
      mark(x0, y, open.h);
      passages.push({ h: open.h, x0: x0, x1: x1, y: y });
      if (open.h > 0) {   /* "I" (back to 1st) needs no line */
        /* a run of notes whose fingering reaches the line's height (high notes, their numbers pinned at the top
           of the strip): the line pauses over the whole run, not just round each note, and picks up again at the
           next clear note (Trix: dashes between the 4s read as crossing them) */
        var gap = false;
        for (var k = open.k0 + 1; k <= kEnd; k++) {
          var f = inf[k]; if (!f || f.top === undefined || ns[k].grace) continue;
          if (ly <= f.top + 2) { if (gap) { a = f.hx - 14; gap = false; } continue; }   /* clear of the line */
          if (!gap && f.hx - 14 > a + 6) dash(a, f.hx - 14, ly);   /* clear of a wide mark over the note (a long mordent) */
          gap = true; a = f.hx + 14;
        }
        if (!gap && x1 > a + 6) dash(a, x1, ly);
      }
      open = null;
    }
    var cl = [];   /* the passages that would get a numeral */
    runs.forEach(function (r) {
      if (r.b1 - r.b0 < 2 - 1e-6 || r.h === shown) { if (cl.length && r.h === cl[cl.length - 1].h) cl[cl.length - 1].kEnd = r.k1; return; }   /* short excursions are not marked */
      cl.push({ h: r.h, k0: r.k0, kEnd: r.k1 }); shown = r.h;
    });
    /* density (Hermes F36): a passage of fewer than 6 notes is a position the planner does not settle in; several of
       them in a row (Winter's tremolo chords, a new hand every chord) get one numeral, for the position held longest
       there, and the rest are left out */
    function onsets(c) { var m = 0, last = null; for (var k = c.k0; k <= c.kEnd; k++) if (!ns[k].grace && ns[k].b !== last) { m++; last = ns[k].b; } return m; }
    function held(c) { return ns[c.kEnd].b + (ns[c.kEnd].own || ns[c.kEnd].len || 0) - ns[c.k0].b; }
    var kept = [], before = 0;
    for (var ci = 0; ci < cl.length; ) {
      var grp = [cl[ci]];
      while (onsets(grp[grp.length - 1]) < 6 && ci + grp.length < cl.length && onsets(cl[ci + grp.length]) < 6 && cl[ci + grp.length].k0 - grp[grp.length - 1].kEnd <= 4) grp.push(cl[ci + grp.length]);
      if (grp.length === 1) kept.push(grp[0]);
      else {
        var tot = {}, best = null;
        grp.forEach(function (c) { tot[c.h] = (tot[c.h] || 0) + held(c); });
        grp.forEach(function (c) { if (best === null || tot[c.h] > tot[best.h] + 1e-6) best = c; });
        kept.push(best);
      }
      ci += grp.length;
    }
    kept.forEach(function (c) { if (c.h === before) return; before = c.h; open = c; close(c.kEnd); });   /* no numeral repeating the one before */
    return out;
  }
  /* the score drawing, shared by the player's scrolling strip and the Fingerings pages (one renderer, two
     layouts): every shape as [x, svg markup] on one long line, plus where each bar starts. opts.gain(beat) widens
     the spacing after a beat (the pages justify each system with it) */
  function scoreItems(sg, opts) {
    fgMark(sg);
    opts = opts || {};
    var X0, W, xAt, bars = [];
    var sharps = sg.sf >= 0, sp = sharps ? SP_S : SP_F, n = Math.abs(sg.sf), i;
    function keyAccOf(f) { var a = {}, sh = f >= 0; for (var j = 0; j < Math.abs(f); j++) a[(sh ? SHARP_K : FLAT_K)[j]] = sh ? 1 : -1; return a; }
    /* key changes (Trix): the key of each bar as the score writes it; the new signature is drawn after the bar line
       where it changes, with naturals for the signs it drops, and the accidentals follow it from there */
    var kChg = [], nMax = n;
    (function () {
      var cur = sg.sf;
      (sg.bars || []).forEach(function (b) {
        if (b.ks === null || b.ks === undefined) return;
        if (b.ks !== cur && b.beat > 1e-6) kChg.push({ beat: b.beat, sf: b.ks, prev: cur });
        cur = b.ks; nMax = Math.max(nMax, Math.abs(b.ks));
      });
    })();
    function sfAt(b) { var f = sg.sf; for (var j = 0; j < kChg.length && kChg[j].beat <= b + 1e-6; j++) f = kChg[j].sf; return f; }
    /* a key signature at x as printed: each sign on its own line or space, about a space apart (Trix). As modern
       editions do, the new key alone (Trix: no naturals before the sharps); naturals only for a change to no sharps
       or flats, where nothing else would show it. Returns [markup, width] */
    function keySig(f, prev, x) {
      var g = '', k = 0, sh = f >= 0, ps = prev >= 0, keep = keyAccOf(f), j;
      if (!f) for (j = 0; j < Math.min(7, Math.abs(prev)); j++) if (keep[(ps ? SHARP_K : FLAT_K)[j]] !== (ps ? 1 : -1)) g += APP.accSvg('n', x + 2 + 10.5 * k++, yOf((ps ? SHARP_P : FLAT_P)[j]), S);
      if (k && f) k += 0.4;
      for (j = 0; j < Math.min(7, Math.abs(f)); j++) g += APP.accSvg(sh ? '#' : 'b', x + 2 + 10.5 * k++, yOf((sh ? SHARP_P : FLAT_P)[j]), S);
      return ['<g class="acc key">' + g + '</g>', k * 10.5];
    }
    var out = [], x = 40;
    out.push(keySig(sg.sf, sg.sf, x)[0]);
    n = nMax;   /* the clef area is as wide as the widest key in the piece, so a later key fits in it */
    /* time signature: each number two spaces tall (top line to middle, middle to bottom), sized from the
       measured ink of the device's serif digits, and placed by its width */
    var tsz = 2 * S / APP.digitRatio(APP.TS_FONT), tw = Math.max(String(sg.sig.num).length, String(sg.sig.den).length) * tsz * 0.5;
    x += (n ? n * 10.5 - 1 : 6) + tw / 2 + 4;
    var head = out.length + 1;   /* key signature + the time signature */
    out.push('<text class="ts" style="font-size:' + tsz.toFixed(2) + 'px" x="' + x + '" y="' + (Y0 + 2 * S) + '">' + sg.sig.num + '</text><text class="ts" style="font-size:' + tsz.toFixed(2) + 'px" x="' + x + '" y="' + (Y0 + 4 * S) + '">' + sg.sig.den + '</text>');
    X0 = x + tw / 2 + 22;
    var barBeats = sg.sig.num * 4 / sg.sig.den, pk = sg.pick || 0;   /* pk: the pickup, beats before bar 1 is full */
    /* a piece whose time signature changes (the Csárdás): its bar lines are the file's own measures, and the new
       signature is printed where it changes; otherwise one bar length throughout, as before */
    var VB = null, VL = [], tsAt = {};
    (function () {
      var cur = sg.sig, change = false;
      (sg.bars || []).forEach(function (b, i) {
        if (b.ts && i > 0 && (b.ts.num !== cur.num || b.ts.den !== cur.den)) { change = true; tsAt[i] = b.ts; }
        if (b.ts) cur = b.ts;
        VL.push(cur.num * 4 / cur.den);
      });
      if (change) VB = sg.bars.map(function (b) { return b.beat; });
    })();
    function bIdx(b) {
      if (!VB) return Math.floor((b + pk) / barBeats + 1e-6);
      var n = 0; while (n + 1 < VB.length && VB[n + 1] <= b + 1e-6) n++;
      var last = VB.length - 1;
      return n < last ? n : last + Math.max(0, Math.floor((b - VB[last]) / VL[last] + 1e-6));
    }
    function bStart(n) {
      if (!VB) return n * barBeats - pk;
      var last = VB.length - 1;
      return n <= last ? (n >= 0 ? VB[n] : VB[0] + n * VL[0]) : VB[last] + (n - last) * VL[last];
    }
    /* spacing by note length, as printed music does (a semiquaver ~41 px, a crotchet 56, a semibreve 86), with
       room at each bar line; xAt() maps beats to x for placing and scrolling */
    var ons = [], items = [];   /* what scrolls: [x, svg markup], drawn in sections */
    /* long notes (Trix): longer than a semibreve, not one note value, or held over a bar line -> tied pieces, each a
       note value inside its bar; the first carries the fingering and marks, the rest are drawn as tied heads */
    var PV = [4, 3, 2, 1.5, 1, 0.75, 0.5, 0.375, 0.25, 0.125], conts = [];
    sg.notes.forEach(function (n) {
      n.pcs = null; n.dl = n.len;
      if (n.grace || !(n.full > 0) || n.full < 1) return;
      var b = n.b, L = n.full, pcs = [];
      while (L > 1e-6 && pcs.length < 24) {
        var unitB = barBeats === 6 || (barBeats === 4 && sg.sig.den === 8) ? barBeats / 2 : barBeats;   /* 6/4 and 12/8: halves of the bar (two dotted minims, not a semibreve and a minim) */
        var barEnd = VB ? bStart(bIdx(b) + 1) : Math.floor((b + pk) / unitB + 1e-6) * unitB - pk + unitB, seg = Math.min(L, barEnd - b);
        while (seg > 1e-6) { var v = PV.filter(function (x) { return x <= seg + 1e-6; })[0] || 0.125; pcs.push({ b: b, len: v }); b += v; seg -= v; L -= v; }
      }
      if (pcs.length > 1) { n.pcs = pcs; n.dl = pcs[0].len; pcs.slice(1).forEach(function (pc) { conts.push(pc.b); }); }
    });
    var gRoom = {};   /* grace notes: drawn small just before their note, in room made for them, outside the beat spacing */
    sg.notes.forEach(function (n) {
      if (n.grace) { var mb = (n.b + (n.gn - n.gi) / 480).toFixed(3); gRoom[mb] = Math.max(gRoom[mb] || 0, n.gn); return; }
      if (!ons.length || n.b > ons[ons.length - 1] + 1e-6) ons.push(n.b);
    });
    /* rests (Trix: shown as printed, and given room like notes so the sheet does not rush through a silence):
       from the end of each note (or the start of its bar, before the first note) to the next onset, split at
       bar lines into whole-bar, half, quarter, quaver and semiquaver rests (dotted in x/8), each on its grid */
    var rests = [], comp = sg.sig.den >= 8 && sg.sig.num % 3 === 0;
    function restRun(a, z) {
      while (z - a >= 0.25 - 1e-6) {
        var bs = bStart(bIdx(a)), bE = VB ? bStart(bIdx(a) + 1) : bs + barBeats, be = Math.min(z, bE);
        if (Math.abs(a - bs) < 1e-6 && Math.abs(be - bE) < 1e-6) { rests.push({ b: a, v: bE - bs, whole: true }); a = be; continue; }
        var vs = comp ? [3, 1.5, 1, 0.5, 0.25] : [2, 1, 0.5, 0.25], v = 0.25;
        for (var q = 0; q < vs.length; q++) { var w = vs[q], off = a - bs; if (a + w <= be + 1e-6 && Math.abs(off / w - Math.round(off / w)) < 1e-6) { v = w; break; } }
        if (a + v > be + 1e-6) break;
        rests.push({ b: a, v: v }); a += v;
      }
    }
    if (sg.notes.length) restRun(0, sg.notes[0].b);   /* from the first bar kept: bars where only the accompaniment plays are whole-bar rests */
    ons.forEach(function (b, i) {
      if (i + 1 >= ons.length) return;
      var end = b; sg.notes.forEach(function (n) { if (Math.abs(n.b - b) < 1e-6) end = Math.max(end, n.b + (n.pcs ? n.full : n.len)); });
      restRun(Math.round(end * 4) / 4, ons[i + 1]);
    });
    /* bars after the solo's last note where only the accompaniment plays: whole-bar rests to the end (Hermes F71) */
    var tailBars = (sg.bars || []).filter(function (x) { return x.beat >= sg.beats - 1e-6; }), END = sg.beats;
    if (tailBars.length && ons.length) {
      END = VB ? bStart(bIdx(tailBars[tailBars.length - 1].beat) + 1) : tailBars[tailBars.length - 1].beat + barBeats;
      var lastEnd = ons[ons.length - 1]; sg.notes.forEach(function (n) { if (Math.abs(n.b - ons[ons.length - 1]) < 1e-6) lastEnd = Math.max(lastEnd, n.b + (n.pcs ? n.full : n.len)); });
      restRun(Math.round(lastEnd * 4) / 4, END);
    }
    var evs = ons.concat(conts); rests.forEach(function (r) { evs.push(r.b); });
    evs.sort(function (a, b) { return a - b; });
    evs = evs.filter(function (b, i) { return !i || b > evs[i - 1] + 1e-6; });
    /* an empty bar before the first note: the count-in scrolls through it, so the first note reaches the
       playhead as the music starts (Trix) */
    var leadW = Math.max(120, barBeats * 40), pts = [[-barBeats, X0]], cx = X0 + leadW, lastBar = 0;
    items.push([cx - 6, '<path class="bl" d="M' + (cx - 6) + ' ' + Y0 + 'V' + BOT + '"/>']);
    bars.push({ beat: 0, x: cx - 6 });
    cx += 12;
    var rp0 = opts.paged && sg.barAt ? sg.barAt(1e-3) : null; if (rp0 && rp0.wr && rp0.wr.fwd) { cx += 14; bars[0].fx = 14; }   /* a forward repeat at the start (Hermes F67) */
    evs.forEach(function (b, i) {
      var bn = bIdx(b);
      if (bn > lastBar) {
        /* a repeat sign takes ~14 units of ink beside its barline: room for it on the pages, so a note does not sit in
           it (Hermes F67); the scrolling strip draws no repeat signs and keeps its spacing */
        var bS = bStart(bn), rpB = opts.paged && sg.barAt ? sg.barAt(bS - 1e-3) : null, rpF = opts.paged && sg.barAt ? sg.barAt(bS + 1e-3) : null;
        if (rpB && rpB.wr && rpB.wr.back) { cx += 14; bars[bars.length - 1].fx = (bars[bars.length - 1].fx || 0) + 14; }
        items.push([cx - 6, '<path class="bl" d="M' + (cx - 6) + ' ' + Y0 + 'V' + BOT + '"/>']); bars.push({ beat: bS, x: cx - 6 }); cx += 12; lastBar = bn; var cxFx = cx;
        var rpFw = rpF && rpF.wr && rpF.wr.fwd; if (rpFw) cx += 14;   /* a start-repeat sign first, then any new key or time (Trix: the 2/4 sat in the repeat dots) */
        var kc = kChg.filter(function (c) { return Math.abs(c.beat - bS) < 1e-3; })[0];
        if (kc) {   /* a new key: a double bar line, then the signature */
          var ksg = keySig(kc.sf, kc.prev, cx - 4);
          items.push([cx - 6, '<g class="kchg">' + (rpFw ? '' : '<path class="bl" d="M' + (cx - 14) + ' ' + Y0 + 'V' + BOT + '"/>') + ksg[0] + '</g>']);
          cx += ksg[1] + 6;
        }
        if (tsAt[bn]) {   /* the new time signature after the bar line */
          var nts = tsAt[bn], ntw = Math.max(String(nts.num).length, String(nts.den).length) * tsz * 0.5;
          items.push([cx, '<text class="ts" style="font-size:' + tsz.toFixed(2) + 'px" x="' + (cx + ntw / 2) + '" y="' + (Y0 + 2 * S) + '">' + nts.num + '</text><text class="ts" style="font-size:' + tsz.toFixed(2) + 'px" x="' + (cx + ntw / 2) + '" y="' + (Y0 + 4 * S) + '">' + nts.den + '</text>']);
          cx += ntw + 12;
        }
        bars[bars.length - 1].fx = cx - cxFx;   /* room that does not stretch or squeeze with the notes: a repeat sign, a new key or time (the pages' line fitting) */
      }
      if (gRoom[b.toFixed(3)]) cx += 12 * gRoom[b.toFixed(3)];
      pts.push([b, cx]);
      cx += (26 + 30 * Math.sqrt(Math.max(0.125, (i + 1 < evs.length ? evs[i + 1] : END) - b))) * (opts.gain ? opts.gain(b) : 1);
    });
    pts.push([END, cx]);
    xAt = function (b) {
      if (b <= pts[0][0]) return pts[0][1] - (pts[0][0] - b) * 50;   /* pts[0] is the start of the empty bar */
      for (var i = 1; i < pts.length; i++) if (b <= pts[i][0]) { var a = pts[i - 1], c = pts[i]; return a[1] + (c[1] - a[1]) * (b - a[0]) / ((c[0] - a[0]) || 1); }
      return cx + (b - END) * 50;
    };
    W = cx + 30;
    rests.forEach(function (r) {
      var x = r.whole ? (xAt(r.b) + xAt(r.b + r.v)) / 2 - 8 : xAt(r.b);   /* a whole-bar rest in the middle of its bar */
      items.push([x, '<g class="mp-rest" data-rb="' + r.b + '" data-rv="' + (r.whole ? 4 : r.v) + '">' + restSvg(r, x) + '</g>']);   /* tapped on the pages: its card (Trix) */
    });
    var endX = cx - 8;
    items.push([endX - 4, '<path class="bl" d="M' + (endX - 4) + ' ' + Y0 + 'V' + BOT + '"/><path class="bl end" d="M' + endX + ' ' + Y0 + 'V' + BOT + '"/>']);
    bars.push({ beat: END, x: endX - 4, end: true });
    if (opts.barsOnly) return { X0: X0, bars: bars, nMax: nMax };   /* the pages' first pass: where the bars fall is all it needs */
    /* first pass: where each note sits; accidentals hold to the end of the bar */
    var lowInk = [], barNo = -1, inBar = {}, keyAcc = {}, inf = sg.notes.map(function (nt) {
      var bn = bIdx(nt.grace ? nt.b + (nt.gn - nt.gi) / 480 : nt.b);   /* a grace note belongs to its main note's bar (Trix: the A#5 grace before bar 6 lost its sharp) */
      if (bn !== barNo) { barNo = bn; inBar = {}; keyAcc = keyAccOf(sfAt(bStart(bn))); }
      var spl = sp[nt.m % 12], L = spl[0], acc = spl[1], oct = Math.floor(nt.m / 12) - 1;
      /* MusicXML: the note as written (Trix: the Habanera's F# after its change to D major was drawn as Gb) */
      if (nt.wsp && nt.wsp[0] >= 0 && Math.abs(nt.wsp[1]) <= 1) { L = nt.wsp[0]; acc = nt.wsp[1]; oct = nt.wsp[2]; }
      var step = L + 7 * (oct - 4), id = L + '/' + oct, have = id in inBar ? inBar[id] : (keyAcc[L] || 0), sign = null;
      if (acc !== have) { sign = ACC[String(acc)]; inBar[id] = acc; }
      return { nt: nt, L: L, acc: acc, oct: oct, step: step, y: yOf(step), hx: nt.grace ? xAt(nt.b + (nt.gn - nt.gi) / 480) - 12 * (nt.gn - nt.gi) - 2 : xAt(nt.b), len: nt.wl || nt.dl || nt.len, sign: sign, up: step < 6, beam: -1 };
    });
    /* beams: quavers and semiquavers that follow on one another within a beat (a dotted crotchet in 6/8, 9/8,
       12/8) share a beam, all stems one way: up when the group sits below the middle line */
    /* chords: notes starting together share one stem and beam (Winter's double stops) */
    var heads = [];
    inf.forEach(function (f, k) {
      var p = inf[k - 1];
      if (p && Math.abs(p.nt.b - f.nt.b) < 1e-6) { f.head = p.head; inf[p.head].members.push(k); }
      else { f.head = k; f.members = [k]; heads.push(k); }
    });
    heads.forEach(function (k) {
      var f = inf[k], ys = f.members.map(function (j) { return inf[j].y; }), sts = f.members.map(function (j) { return inf[j].step; });
      if (!f.nt.grace) (sg.deco || []).forEach(function (d) { if (Math.abs(d.b - f.nt.b) < 1e-6) { var ds = d.wsp[0] + 7 * (d.wsp[2] - 4); sts.push(ds); ys.push(yOf(ds)); } });   /* an artificial harmonic's stopped note and diamond: the stem and beam clear them too (Trix) */
      f.yTop = Math.min.apply(null, ys); f.yBot = Math.max.apply(null, ys);
      f.len = Math.min.apply(null, f.members.map(function (j) { return inf[j].len; }));
      f.mean = sts.reduce(function (t, v) { return t + v; }, 0) / sts.length;
      f.up = f.mean < 6;
      var last = -99;   /* chord fingerings beside the notes, top down, at least 11 px apart */
      f.members.slice().sort(function (a, b) { return inf[a].y - inf[b].y; }).forEach(function (j) { last = Math.max(inf[j].y + 4, last + 11); inf[j].fy = last; });
    });
    var unit = sg.sig.den === 8 && sg.sig.num % 3 === 0 ? 1.5 : 1, groups = [], cur = null;
    /* MusicXML: its own beams (Trix: Winter's 8 quavers under one). A file with no <beam> at all (every LilyPond import,
       many files from the web) is beamed by the beat like MIDI: before, each quaver had its own flag (a RedNote user, Wohlfahrt) */
    var xmlBeams = sg.notes.some(function (n) { return n.xb !== undefined && n.xb !== 'none'; });
    heads.forEach(function (k, hi) {
      if (xmlBeams) {
        var bt = inf[k].members.map(function (j) { return inf[j].nt.xb; }).filter(function (v) { return v && v !== 'none'; })[0];
        if (inf[k].nt.grace) return;
        if (inf[k].len >= 1 - 1e-6) bt = 'none';   /* a crotchet or longer never takes a beam (a crotchet in a triplet) */
        if (bt === 'begin') { cur = [k]; groups.push(cur); }
        else if ((bt === 'continue' || bt === 'end') && cur) { cur.push(k); if (bt === 'end') cur = null; }
        else if (bt === 'continue') { cur = [k]; groups.push(cur); }   /* the group's first note was tied over and is drawn as a tied head: the rest still beam (Trix: BWV 1043) */
        else cur = null;
        return;
      }
      var f = inf[k], prev = hi ? inf[heads[hi - 1]] : null, ok = f.len < 1 && !f.nt.grace;
      var joins = ok && cur && prev && !prev.nt.grace && Math.floor(f.nt.b / unit + 1e-6) === Math.floor(prev.nt.b / unit + 1e-6) && Math.abs(prev.nt.b + prev.len - f.nt.b) < 0.02 && f.nt.b > prev.nt.b + 1e-6;
      if (joins) cur.push(k); else { cur = ok ? [k] : null; if (cur) groups.push(cur); }
    });
    /* 4/4 with no beams written: two beats of plain quavers in the same half bar are one group of four, as engravers
       and LilyPond beam them (Trix, a RedNote user's Wohlfahrt: pairs looked wrong); semiquavers stay by the beat */
    if (!xmlBeams && sg.sig.num === 4 && sg.sig.den === 4) (function () {
      var bs = sg.bars || [];
      function barStart(b) {   /* [start, length] of the bar a beat is in */
        for (var i = bs.length - 1; i >= 0; i--) if (bs[i].beat <= b + 1e-6) return [bs[i].beat, bs[i + 1] ? bs[i + 1].beat - bs[i].beat : 4];
        var pk = sg.pick || 0; if (b < pk - 1e-6) return [pk - 4, 4];
        return [pk + Math.floor((b - pk) / 4 + 1e-6) * 4, 4];
      }
      function quavers(g) { return g.length === 2 && g.every(function (k) { return Math.abs(inf[k].len - 0.5) < 0.02 && !inf[k].nt.grace; }); }
      for (var i = 0; i + 1 < groups.length; i++) {
        var a = groups[i], c = groups[i + 1], b0 = inf[a[0]].nt.b, br = barStart(b0), rel = b0 - br[0];
        if (Math.abs(br[1] - 4) > 1e-6 || !quavers(a) || !quavers(c)) continue;
        if (Math.abs(rel) > 0.02 && Math.abs(rel - 2) > 0.02) continue;
        if (Math.abs(inf[c[0]].nt.b - b0 - 1) > 0.02 || Math.abs(inf[a[1]].nt.b + inf[a[1]].len - inf[c[0]].nt.b) > 0.02) continue;
        groups.splice(i, 2, a.concat(c));
      }
    })();
    /* notes under one slur, not beamed, share a stem direction (Trix: a slurred A-B had one stem up, one down):
       up when they sit below the middle line on average; beamed groups set their own below */
    (function () {
      var open = {}, spans = [];
      heads.forEach(function (k) {
        var f = inf[k]; if (f.nt.grace) return;
        f.members.forEach(function (j) {
          (inf[j].nt.slur || []).forEach(function (sl) {
            if (sl.t === 'start') open[sl.n] = k;
            else if (sl.t === 'stop' && open[sl.n] !== undefined) { spans.push([open[sl.n], k]); delete open[sl.n]; }
          });
        });
      });
      /* a slur over beamed notes (Hermes F35): slurs within a fifth (over a wider leap engravers let the stems change)
         link their notes and the whole beam groups they touch; each chain of linked notes takes one direction from
         its mean, when the chain stays within an octave (Humoresque: a slur inside each dotted pair and one from
         its semiquaver into the next pair) */
      var gOf = {}, par = {};
      groups.forEach(function (gr, gi) { if (gr.length > 1) gr.forEach(function (k) { gOf[k] = gi; }); });
      function root(k) { while (par[k] !== k) k = par[k]; return k; }
      function join(a, b) { if (par[a] === undefined) par[a] = a; if (par[b] === undefined) par[b] = b; a = root(a); b = root(b); if (a !== b) par[b] = a; }
      spans.forEach(function (sp) {
        var ks = heads.filter(function (k) { return k >= sp[0] && k <= sp[1] && !inf[k].nt.grace; });
        if (ks.length < 2) return;
        var up = ks.reduce(function (t, k) { return t + inf[k].mean; }, 0) / ks.length < 6;
        ks.forEach(function (k) { inf[k].up = up; });
        var steps = []; ks.forEach(function (k) { inf[k].members.forEach(function (j) { steps.push(inf[j].step); }); });
        if (Math.max.apply(null, steps) - Math.min.apply(null, steps) > 4 || !ks.some(function (k) { return gOf[k] !== undefined; })) return;
        ks.forEach(function (k) { join(ks[0], k); if (gOf[k] !== undefined) groups[gOf[k]].forEach(function (j) { join(ks[0], j); }); });
      });
      var chains = {};
      Object.keys(par).forEach(function (k) { k = +k; var r = root(k); (chains[r] = chains[r] || []).push(k); });
      Object.keys(chains).forEach(function (r) {
        var ks = chains[r], steps = [];
        ks.forEach(function (k) { inf[k].members.forEach(function (j) { steps.push(inf[j].step); }); });
        if (Math.max.apply(null, steps) - Math.min.apply(null, steps) > 7) return;   /* a chain wider than an octave: each part its own way */
        var up = ks.reduce(function (t, k) { return t + inf[k].mean; }, 0) / ks.length < 6;
        ks.forEach(function (k) { inf[k].up = up; if (gOf[k] !== undefined) groups[gOf[k]].slurUp = up; });
      });
    })();
    var beams = [];
    groups.forEach(function (gr, gi) {
      if (gr.length < 2) return;
      var mean = gr.reduce(function (t, k) { return t + inf[k].mean; }, 0) / gr.length, up = gr.slurUp !== undefined ? gr.slurUp : mean < 6, d = up ? -1 : 1;
      var tipY = function (f) { return up ? f.yTop : f.yBot; };   /* the stem runs past the chord's far note */
      var f0 = inf[gr[0]], f1 = inf[gr[gr.length - 1]];
      var x0 = f0.hx + (up ? 4.9 : -4.9), x1 = f1.hx + (up ? 4.9 : -4.9);
      var slope = x1 > x0 ? Math.max(-0.2, Math.min(0.2, (tipY(f1) - tipY(f0)) / (x1 - x0) * 0.5)) : 0;
      var line = function (x) { return base + slope * (x - x0); }, base = tipY(f0) + d * 3.4 * S;
      /* every stem at least 2.8 spaces long */
      gr.forEach(function (k) { var f = inf[k], x = f.hx + (up ? 4.9 : -4.9), need = tipY(f) + d * 2.8 * S; if (up ? line(x) > need : line(x) < need) base += need - line(x); });
      gr.forEach(function (k) { inf[k].up = up; inf[k].beam = gi; inf[k].tip = line(inf[k].hx + (up ? 4.9 : -4.9)); });
      function bar(xa, xb, off) {   /* a beam 4 px thick, off = how far in from the stem tips */
        var ya = line(xa) - d * off, yb = line(xb) - d * off;
        return '<path class="beam" d="M' + xa + ' ' + ya + 'L' + xb + ' ' + yb + 'L' + xb + ' ' + (yb - d * 4) + 'L' + xa + ' ' + (ya - d * 4) + 'Z"/>';
      }
      var sx = function (k) { return inf[k].hx + (up ? 4.9 : -4.9); }, b = [bar(sx(gr[0]) - (up ? 0.65 : -0.65), sx(gr[gr.length - 1]) + (up ? 0.65 : -0.65), 0)];
      /* second beam between neighbouring semiquavers, a third between demisemiquavers; a short stub for one on its own */
      [[0.25, 7], [0.125, 14]].forEach(function (lv) {
        gr.forEach(function (k, i) {
          if (inf[k].len > lv[0] + 1e-6) return;
          var nx = gr[i + 1], pv = gr[i - 1];
          if (nx !== undefined && inf[nx].len <= lv[0] + 1e-6) b.push(bar(sx(k), sx(nx), lv[1]));
          else if (!(pv !== undefined && inf[pv].len <= lv[0] + 1e-6)) b.push(nx !== undefined ? bar(sx(k), sx(k) + 9, lv[1]) : bar(sx(k) - 9, sx(k), lv[1]));
        });
      });
      beams.push([x0, '<g class="mp-beams">' + b.join('') + '</g>']);
    });
    /* second pass: draw (a chord's stem, flags and beam belong to its first note) */
    var slurOpen = {}, slurItems = [], slurArcs = [], nmXs = {}, lowBoxes = [];   /* nmXs: the names row's notes; lowBoxes: [x0, x1, baseline] of what is written under the staff */   /* slurArcs: [x0, x1, highest y] of slurs above the notes, for the free space over them */
    inf.forEach(function (f, k) {
      var hd = inf[f.head], isHead = f.head === k, chord = hd.members.length > 1;
      var nt = f.nt, y = f.y, hx = f.hx, step = f.step, len = f.len, up = hd.up, g = [];
      if (nt.grace) {   /* small, stem up, one flag; an acciaccatura's slash through it (Trix) */
        if (f.sign) g.push('<g class="acc" transform="translate(' + hx + ' ' + y + ') scale(.7) translate(' + (-hx) + ' ' + (-y) + ')">' + APP.accSvg(f.sign, hx - 12, y, S) + '</g>');
        for (var gl = 0; gl >= step; gl -= 2) g.push('<path class="ledger" d="M' + (hx - 6) + ' ' + yOf(gl) + 'h12"/>');
        for (gl = 12; gl <= step; gl += 2) g.push('<path class="ledger" d="M' + (hx - 6) + ' ' + yOf(gl) + 'h12"/>');
        var gsx = hx + 2.9, gtop = y - 2.2 * S;
        /* two or more graces together: one beam over them (quaver 1, semiquaver 2, demisemiquaver 3), slashed only if written so (Trix: La Campanella's beamed pairs) */
        var grp = [], gk0 = k - (nt.gi || 0);
        if (nt.gn > 1) for (var gj = 0; gj < nt.gn; gj++) { var gf = inf[gk0 + gj]; if (gf && gf.nt.grace && gf.nt.gi === gj) grp.push(gf); }
        var gBeam = grp.length === nt.gn && nt.gn > 1;
        if (gBeam) gtop = Math.min.apply(null, grp.map(function (gf) { return gf.y; })) - 2.2 * S;
        g.push('<ellipse class="head" cx="' + hx + '" cy="' + y + '" rx="3.3" ry="2.3" transform="rotate(-20 ' + hx + ' ' + y + ')"/>');
        g.push('<path class="stem" d="M' + gsx + ' ' + (y - 1) + 'V' + gtop + '"/>');
        if (!gBeam) g.push('<path class="flag" d="M' + gsx + ' ' + gtop + 'c.6 3 4.6 4.2 3.5 8.8c.6-3.5-1.8-5.3-3.5-5.9z"/>');
        else if (nt.gi === nt.gn - 1) { var nb = nt.gty === '32nd' ? 3 : nt.gty === '16th' ? 2 : 1, bx0 = grp[0].hx + 2.9; for (var bq = 0; bq < nb; bq++) g.push('<path class="beam" d="M' + bx0 + ' ' + (gtop + bq * 3) + 'H' + gsx + 'v1.8H' + bx0 + 'z"/>'); }
        if (nt.gi === nt.gn - 1) {   /* the grace slur, in every piece (Trix): under the heads, from the first grace into its note */
          var mk = k + 1; while (inf[mk] && inf[mk].nt.grace) mk++;
          var mf = inf[mk], g0f = inf[k - nt.gi] && inf[k - nt.gi].nt.grace ? inf[k - nt.gi] : f;
          if (mf) { var ax = g0f.hx - 1, ay = g0f.y + 4, bx = mf.hx - 4, by = mf.y + 5.5, cy = Math.max(ay, by) + 6;
            g.push('<path class="slur" d="M' + ax + ' ' + ay + 'Q' + ((ax + bx) / 2) + ' ' + (cy + 3) + ' ' + bx + ' ' + by + '"/>'); }
        }
        if (gBeam ? nt.gs && nt.gi === 0 : nt.grace === 'acc') g.push('<path class="stem" d="M' + (hx - 1.5) + ' ' + (y - 0.6 * S) + 'L' + (hx + 7) + ' ' + (y - 1.8 * S) + '"/>');
        inf[k].top = gtop - 4;   /* a grace note's stem and flag take the space over it (Trix: Ⅲ on a grace note) */
        items.push([hx, '<g class="mp-n mp-grace" data-k="' + k + '" style="--hue:' + hueOf(nt) + '">' + g.join('') + '</g>']);
        return;
      }
      if (f.sign) g.push('<g class="acc">' + APP.accSvg(f.sign, hx - 14, y, S) + '</g>');
      for (var l = 0; l >= step; l -= 2) g.push('<path class="ledger" d="M' + (hx - 9) + ' ' + yOf(l) + 'h18"/>');
      for (l = 12; l <= step; l += 2) g.push('<path class="ledger" d="M' + (hx - 9) + ' ' + yOf(l) + 'h18"/>');
      var hollow = len >= 2, stem = len < 4, dotted = len === 3 || len === 1.5 || len === 0.75 || len === 0.375;
      var flags = hd.beam >= 0 ? 0 : hd.len <= 0.125 ? 3 : hd.len <= 0.25 ? 2 : hd.len < 1 ? 1 : 0;
      g.push('<ellipse class="' + (hollow ? 'head hollow' : 'head') + '" cx="' + hx + '" cy="' + y + '" rx="5.4" ry="3.9" transform="rotate(-20 ' + hx + ' ' + y + ')"/>');
      var dys = [], accYs = f.sign ? [[y, 0]] : [];
      if (isHead) (sg.deco || []).forEach(function (d) {   /* an artificial harmonic's stopped note (black) and touching note (a hollow diamond) under it */
        if (Math.abs(d.b - nt.b) > 1e-6) return;
        var dstep = d.wsp[0] + 7 * (d.wsp[2] - 4), dy = yOf(dstep), ka = keyAccOf(sfAt(bStart(bIdx(nt.b))))[d.wsp[0]] || 0;
        for (var dl = 0; dl >= dstep; dl -= 2) g.push('<path class="ledger" d="M' + (hx - 9) + ' ' + yOf(dl) + 'h18"/>');
        for (dl = 12; dl <= dstep; dl += 2) g.push('<path class="ledger" d="M' + (hx - 9) + ' ' + yOf(dl) + 'h18"/>');
        if (d.wsp[1] !== ka) {   /* staggered left of any accidental of the same chord within a sixth (Trix: three sharps in one column) */
          var col = 0; while (accYs.some(function (a2) { return a2[1] === col && Math.abs(a2[0] - dy) < 2.6 * S; })) col++;   /* the nearest free column */
          g.push('<g class="acc">' + APP.accSvg(ACC[String(d.wsp[1])], hx - 14 - 8 * col, dy, S) + '</g>'); accYs.push([dy, col]);
        }
        g.push(d.touch ? '<path class="head hollow" d="M' + (hx - 5) + ' ' + dy + 'L' + hx + ' ' + (dy - 4) + 'L' + (hx + 5) + ' ' + dy + 'L' + hx + ' ' + (dy + 4) + 'Z"/>'
          : '<ellipse class="head" cx="' + hx + '" cy="' + dy + '" rx="5.4" ry="3.9" transform="rotate(-20 ' + hx + ' ' + dy + ')"/>');
        dys.push(dy);
      });
      if (stem && isHead) {
        var sx = up ? hx + 4.9 : hx - 4.9, sy = hd.beam >= 0 ? hd.tip : up ? hd.yTop - 3.4 * S : hd.yBot + 3.4 * S, sy0 = up ? hd.yBot : hd.yTop;
        if (dys.length) sy0 = up ? Math.max(sy0, Math.max.apply(null, dys)) : Math.min(sy0, Math.min.apply(null, dys));   /* the stem through the harmonic's notes */
        g.push('<path class="stem" d="M' + sx + ' ' + (sy0 + (up ? -1 : 1)) + 'V' + sy + '"/>');
        if (nt.trem) for (var tq = 0; tq < nt.trem; tq++) {   /* tremolo: slashes across the stem, between head and tip */
          var ty0 = sy0 + (sy - sy0) * 0.55 + (up ? 1 : -1) * tq * 4.5;
          g.push('<path class="trem" d="M' + (sx - 4) + ' ' + (ty0 + 1.6) + 'L' + (sx + 4) + ' ' + (ty0 - 1.6) + '"/>');
        }
        for (var q = 0; q < flags; q++) {
          var fy = sy + (up ? 1 : -1) * q * 7, d = up ? 1 : -1;
          g.push('<path class="flag" d="M' + sx + ' ' + fy + 'c1 ' + (5 * d) + ' 8 ' + (7 * d) + ' 6 ' + (15 * d) + 'c1 ' + (-6 * d) + ' -3 ' + (-9 * d) + ' -6 ' + (-10 * d) + 'z"/>');
        }
      }
      /* articulations (MusicXML, Trix): staccato, tenuto, accents at the head away from the stem; bowings, +, fermata
         above everything */
      var arts = isHead ? (nt.art || []) : [], above = !(stem && up), ay = (above ? (chord ? hd.yTop : y) - 10 : (chord ? hd.yBot : y) + 10), nearN = 0;
      arts.forEach(function (a) {
        var d = null, yy = ay;
        if (a === 'staccato' || a === 'spiccato') d = '<circle class="artd" cx="' + hx + '" cy="' + yy + '" r="1.7"/>';
        else if (a === 'staccatissimo') d = '<path class="artd" d="M' + (hx - 2.2) + ' ' + (yy - 3) + 'H' + (hx + 2.2) + 'L' + hx + ' ' + (yy + 3) + 'Z"/>';
        else if (a === 'tenuto') d = '<path class="art" d="M' + (hx - 5) + ' ' + yy + 'h10"/>';
        else if (a === 'accent') d = '<path class="art" d="M' + (hx - 5) + ' ' + (yy - 3.2) + 'L' + (hx + 5) + ' ' + yy + 'L' + (hx - 5) + ' ' + (yy + 3.2) + '"/>';
        else if (a === 'strong-accent') d = '<path class="art" d="M' + (hx - 4) + ' ' + (yy + 3) + 'L' + hx + ' ' + (yy - 4) + 'L' + (hx + 4) + ' ' + (yy + 3) + '"/>';
        if (d) { g.push(d); ay += above ? -7 : 7; nearN++; }
      });
      /* fingering, in the string colour, on the side of the note away from the stem (Trix); past any articulation */
      var fg = fingerOf(nt), topY = Math.min(y - 9, Y0 - 5);
      if (fg !== null && !nt._fs && nt.xfg === undefined) fg = null;   /* the chosen density (FG_LEVEL) */
      if (above && nearN) topY = Math.min(topY, ay - 1);
      /* a note so high that its fingering above would climb into the position numeral's row (or out of the system):
         the fingering goes below the staff instead (Hermes F66) */
      var fgBelow = !opts.paged && fg !== null && !chord && !(stem && up) && topY < 16;   /* the pages have room above: the numeral rises instead */
      if (fg !== null) {
        if (chord) g.push('<text class="fing side" x="' + (hx + (up ? -15 : 9)) + '" y="' + f.fy + '">' + fg + '</text>');   /* beside each note of a chord, spaced apart */
        else { var fgy = Math.max(opts.paged ? -16 : 10, (stem && up) || fgBelow ? Math.max(y + 17, BOT + 13, nearN && !above ? ay + 9 : 0) : topY); g.push('<text class="fing" x="' + hx + '" y="' + fgy + '">' + fg + '</text>'); if (fgy > BOT) lowInk.push([hx, fgy]); }
      }
      /* the note's name under the staff (the Names level): a chord's top note, in its string's colour */
      if (nmOn() && opts.paged && isHead && !nt.grace) {
        var nmAll = hd.members.slice().sort(function (a, b) { return inf[a].y - inf[b].y || inf[b].nt.m - inf[a].nt.m; });   /* a chord: every note, the top one first, as on the staff (Trix) */
        nmXs[k] = hx;
        nmAll.forEach(function (j, i) { var nf = inf[j]; g.push('<text class="mp-nm" x="' + hx + '" y="@NM' + k + '_' + i + '@" style="fill:' + hueOf(nf.nt) + '">' + nmText(nf.L, nf.acc, nf.oct) + '</text>'); });
      }
      var upY = Math.min(stem && up ? (hd.beam >= 0 ? hd.tip : hd.yTop - 3.4 * S) : topY - (fg !== null && !chord && !fgBelow ? 12 : 0), Y0) - 7;
      arts.forEach(function (a) {   /* above the note and its fingering */
        var by = Math.max(opts.paged ? -34 : 8, upY), d = null;   /* the pages have room above a system (Trix: tr sat on the fingering of Winter's high notes) */
        if (a === 'down-bow') d = '<path class="art bow" d="M' + (hx - 5) + ' ' + (by + 4) + 'V' + (by - 3) + 'H' + (hx + 5) + 'V' + (by + 4) + '"/>';
        else if (a === 'up-bow') d = '<path class="art" d="M' + (hx - 4) + ' ' + (by - 4) + 'L' + hx + ' ' + (by + 4) + 'L' + (hx + 4) + ' ' + (by - 4) + '"/>';
        else if (a === 'stopped') d = '<path class="art" d="M' + (hx - 4) + ' ' + by + 'h8M' + hx + ' ' + (by - 4) + 'v8"/>';
        else if (a === 'trill-mark') {
          d = '<text class="mp-tr" x="' + hx + '" y="' + (by + 4) + '">tr</text>';
          var oa = { sharp: '#', flat: 'b', natural: 'n' }[nt.oacc];
          if (oa) d += '<g class="acc" transform="translate(' + (hx + 12) + ' ' + (by - 3) + ') scale(.6) translate(' + (-(hx + 12)) + ' ' + (-(by - 3)) + ')">' + APP.accSvg(oa, hx + 12, by - 3, S) + '</g>';
        }
        else if (/mordent/.test(a)) {   /* as the Symbols page draws it: a bold sharp zigzag (two peaks, three when long); the lower mordent has a thin line through */
          var pk = /-long$/.test(a) ? 3 : 2, mw = pk * 8, mx = hx - mw / 2, zz = 'M' + mx + ' ' + (by + 2);
          for (var zi = 0; zi < pk; zi++) zz += 'l4 -6l4 6';
          d = '<path class="orn-z" d="' + zz + '"/>' + (/^mordent/.test(a) ? '<path class="orn-l" d="M' + hx + ' ' + (by - 8) + 'V' + (by + 6) + '"/>' : '');
        }
        else if (/turn$/.test(a)) {   /* the Symbols page's turn, scaled to the score; the inverted turn has a line through */
          var tsx = hx - 8, tsy = by - 1, T = function (x, y) { return (tsx + x * 0.8).toFixed(1) + ' ' + (tsy + y * 0.8).toFixed(1); };
          d = '<path class="orn-t" d="M' + T(6, -1.5) + 'C' + T(4, -5) + ' ' + T(0.5, -1) + ' ' + T(3.5, 2) + 'C' + T(6.5, 4.5) + ' ' + T(13.5, -4.5) + ' ' + T(16.5, -2) + 'C' + T(19.5, 1) + ' ' + T(16, 5) + ' ' + T(14, 1.5) + '"/>' + (a === 'inverted-turn' ? '<path class="orn-l" d="M' + hx + ' ' + (by - 7) + 'V' + (by + 6) + '"/>' : '');
        }
        else if (a === 'fermata') d = '<path class="art" d="M' + (hx - 7) + ' ' + (by + 3) + 'A7 6 0 0 1 ' + (hx + 7) + ' ' + (by + 3) + '"/><circle class="artd" cx="' + hx + '" cy="' + (by + 1.5) + '" r="1.5"/>';
        if (d) { g.push(d); upY -= /mordent|turn/.test(a) ? 16 : 10; }   /* a mordent's line and a turn reach higher */
      });
      inf[k].top = upY + 4;   /* the lowest baseline a mark above this note can use: over its stem, fingering and bowings */
      /* slurs: an arc from the note it starts on to the one it ends on, on the heads' side away from the stems */
      (isHead ? nt.slur || [] : []).forEach(function (sl) {
        if (sl.t === 'start') slurOpen[sl.n] = { x: hx, top: chord ? hd.yTop : y, bot: chord ? hd.yBot : y, above: !up };
        else if (sl.t === 'stop' && slurOpen[sl.n]) {
          var o = slurOpen[sl.n]; delete slurOpen[sl.n];
          var x0 = o.x + 3, x1 = hx - 3, ab = o.above;
          if (x1 - x0 < 6) return;
          var y0 = ab ? o.top - 8 : o.bot + 8, y1 = ab ? (chord ? hd.yTop : y) - 8 : (chord ? hd.yBot : y) + 8;
          var cy = (ab ? Math.min(y0, y1) : Math.max(y0, y1)) + Math.min(14, 4 + (x1 - x0) / 10) * (ab ? -1 : 1);
          slurItems.push([o.x, '<path class="slur" d="M' + x0 + ' ' + y0 + 'C' + (x0 + (x1 - x0) * 0.25) + ' ' + cy + ' ' + (x0 + (x1 - x0) * 0.75) + ' ' + cy + ' ' + x1 + ' ' + y1 + '"/>']);
          if (ab) slurArcs.push([o.x, hx, Math.min(y0, y1) + 0.75 * (cy - Math.min(y0, y1))]);   /* the curve's highest point (both control points at cy) */
        }
      });
      if (nt.harm) {   /* a harmonic: a small o over the note, above the fingering, or over an up stem's tip (Trix) */
        var oy = stem && up ? (hd.beam >= 0 ? hd.tip : hd.yTop - 3.4 * S) - 7 : Math.min(y - 9, Y0 - 5) - (fg !== null && !chord ? 12 : 0);
        g.push('<circle class="harm" cx="' + hx + '" cy="' + Math.max(5, oy) + '" r="2.7"/>');
        inf[k].top = Math.min(inf[k].top, Math.max(5, oy) - 4);
      }
      var pzPrev = k > 0 && !!inf[k - 1].nt.pz;
      if (isHead && !!nt.pz !== pzPrev && (nt.pz || k > 0)) {   /* pizz. / arco where the playing changes (Trix): just over the note's fingering and bowings, never cut off at the strip's top */
        var wy = Math.max(15, inf[k].top - 1);
        g.push('<text class="mp-word" x="' + (hx - 6) + '" y="' + wy + '">' + (nt.pz ? 'pizz.' : 'arco') + '</text>');
        inf[k].top = Math.min(inf[k].top, wy - 13);   /* a position numeral goes above it */
      }
      if (dotted) g.push('<circle class="dot" cx="' + (hx + 9) + '" cy="' + (step % 2 === 0 ? y - S / 2 : y) + '" r="1.7"/>');
      items.push([hx, '<g class="mp-n" data-k="' + k + '" data-len="' + len + '" style="--hue:' + hueOf(nt) + '">' + g.join('') + '</g>']);
      /* the rest of a long note: tied heads at their beats (no fingering or marks), each tie on the side away from the stem */
      if (nt.pcs) {
        var px = hx;
        nt.pcs.slice(1).forEach(function (pc) {
          var cx2 = xAt(pc.b), cg = [], pl = pc.len, cStem = pl < 4, cUp = chord ? up : step < 6;
          for (var l2 = 0; l2 >= step; l2 -= 2) cg.push('<path class="ledger" d="M' + (cx2 - 9) + ' ' + yOf(l2) + 'h18"/>');
          for (l2 = 12; l2 <= step; l2 += 2) cg.push('<path class="ledger" d="M' + (cx2 - 9) + ' ' + yOf(l2) + 'h18"/>');
          cg.push('<ellipse class="' + (pl >= 2 ? 'head hollow' : 'head') + '" cx="' + cx2 + '" cy="' + y + '" rx="5.4" ry="3.9" transform="rotate(-20 ' + cx2 + ' ' + y + ')"/>');
          if (cStem) {
            var csx = cUp ? cx2 + 4.9 : cx2 - 4.9, csy = cUp ? y - 3.4 * S : y + 3.4 * S;
            cg.push('<path class="stem" d="M' + csx + ' ' + (y + (cUp ? -1 : 1)) + 'V' + csy + '"/>');
            var cf = pl <= 0.125 ? 3 : pl <= 0.25 ? 2 : pl < 1 ? 1 : 0, cd = cUp ? 1 : -1;
            for (var cq = 0; cq < cf; cq++) { var cfy = csy + cd * cq * 7; cg.push('<path class="flag" d="M' + csx + ' ' + cfy + 'c1 ' + (5 * cd) + ' 8 ' + (7 * cd) + ' 6 ' + (15 * cd) + 'c1 ' + (-6 * cd) + ' -3 ' + (-9 * cd) + ' -6 ' + (-10 * cd) + 'z"/>'); }
          }
          if (pl === 3 || pl === 1.5 || pl === 0.75 || pl === 0.375) cg.push('<circle class="dot" cx="' + (cx2 + 9) + '" cy="' + (step % 2 === 0 ? y - S / 2 : y) + '" r="1.7"/>');
          var tUp = cStem ? !cUp : !up, ty = y + (tUp ? -6 : 6), tb = tUp ? -5 : 5;   /* the tie on the side away from the stem */
          var tx0 = px + 7, tx1 = cx2 - 7;
          cg.push('<path class="slur tie" d="M' + tx0 + ' ' + ty + 'C' + (tx0 + (tx1 - tx0) * 0.3) + ' ' + (ty + tb) + ' ' + (tx0 + (tx1 - tx0) * 0.7) + ' ' + (ty + tb) + ' ' + tx1 + ' ' + ty + '"/>');
          items.push([cx2, '<g class="mp-n mp-cont" data-c="' + k + '" style="--hue:' + hueOf(nt) + '">' + cg.join('') + '</g>']);
          px = cx2;
        });
      }
    });
    /* a slur arching above the notes takes the space over every note under it (Trix: Ⅲ and its dashes ran into slurs) */
    slurArcs.forEach(function (a) { inf.forEach(function (f) { if (f.hx >= a[0] - 2 && f.hx <= a[1] + 2) f.top = Math.min(f.top === undefined ? Y0 - 7 : f.top, a[2] - 4); }); });
    /* tuplets (Hermes F52): a run of tuplet notes is complete when its written values add up to its count times the
       shortest of them (three quavers; crotchet + quaver; five semiquavers); a "3" (or "5") on its beam side, with a
       bracket when the run is not one beamed group */
    (function () {
      var run = null, runs = [];
      heads.forEach(function (k) {
        var f = inf[k];
        if (f.nt.grace) return;
        if (!f.nt.tup) { run = null; return; }
        if (!run || run.n !== f.nt.tup) { run = { n: f.nt.tup, ks: [], w: 0, min: 9 }; runs.push(run); }
        run.ks.push(k); run.w += f.len; run.min = Math.min(run.min, f.len);
        if (run.w >= run.n * run.min - 1e-6) run = null;
      });
      runs.forEach(function (r) {
        /* on the beam (stem) side, as printed music has it (Trix): above the beam when the stems go up, below it when
           they go down; a fingering is on the other side of the note then */
        var k0 = r.ks[0], k1 = r.ks[r.ks.length - 1], x0 = inf[k0].hx - 4, x1 = inf[k1].hx + 4, up = inf[k0].up;
        var end = function (k) { var h = inf[k]; return h.beam >= 0 ? h.tip : up ? h.yTop - 3.4 * S : h.yBot + 3.4 * S; };
        var y = up ? Math.min.apply(null, r.ks.map(end)) - 5 : Math.max.apply(null, r.ks.map(end)) + 13;
        var beamed = r.ks.every(function (k) { return inf[k].beam >= 0 && inf[k].beam === inf[k0].beam; }) && r.ks.length > 1, xm = (x0 + x1) / 2, g = '';
        if (!beamed) {
          var by = up ? y - 4 : y - 4, hk = up ? 5 : -5;
          g += '<path class="tup-br" d="M' + x0 + ' ' + (by + hk) + 'V' + by + 'H' + (xm - 6) + 'M' + (xm + 6) + ' ' + by + 'H' + x1 + 'V' + (by + hk) + '"/>';
        }
        g += '<text class="tup-n" x="' + xm + '" y="' + y + '">' + r.n + '</text>';
        items.push([x0, '<g class="mp-tup">' + g + '</g>']);
        if (up) r.ks.forEach(function (k) { inf[k].members.forEach(function (j) { inf[j].top = Math.min(inf[j].top === undefined ? Y0 - 7 : inf[j].top, y - 11); }); });
      });
    })();
    var passages = [];
    items = items.concat(beams, slurItems, posMarks(sg, inf, xAt, bars, passages, !!opts.paged));
    /* dynamics, hairpins and words under the staff (MusicXML, Trix) */
    var DY = BOT + 41, wedge = null, lastDynX = -99, lastDynEnd = -99, lastTempo = null;
    function wordY(x, text) {   /* the words row, lowered under a fingering that reaches it (Trix: "molto rall." on a 1) */
      var w = text.length * 6.2, yy = DY - 1;
      lowInk.forEach(function (f) { if (f[0] > x - 8 && f[0] < x + w + 4) yy = Math.max(yy, f[1] + 14); });
      return yy;
    }   /* below any fingering under the notes */
    [].concat(sg.marks || []).sort(function (a, b) { return a.beat - b.beat || (a.kind === 'dyn' ? -1 : b.kind === 'dyn' ? 1 : 0); }).forEach(function (m) {   /* a sign before a word on the same beat, so the word goes after it (Hermes F108) */
      var x = xAt(m.beat);
      if (m.kind === 'breath') {   /* a comma above the top line just before the next note; a caesura: two slanted strokes on it */
        var bx = x - 13, byy = Y0 - 10;
        items.push([bx, m.text === 'caesura'
          ? '<path class="art breath" d="M' + (bx - 4) + ' ' + (Y0 + 4) + 'l5 -12M' + (bx + 1) + ' ' + (Y0 + 4) + 'l5 -12"/>'
          : '<circle class="artd" cx="' + bx + '" cy="' + byy + '" r="2.6"/><path class="art breath" d="M' + (bx + 2.3) + ' ' + (byy + 0.4) + 'q0.4 3.8 -3.4 6.4"/>']);
        return;
      }
      if (m.kind === 'tempo') {   /* a new tempo above the staff, like the opening's (Trix): over its notes' fingerings, bowings and position numerals */
        var tw = (m.text ? m.text.length * 9 + 4 : 0) + 81, ty = Y0 - 24, tx = x - 4;   /* tw: the ink's width, measured: 9 a letter + ♩ = N */
        inf.forEach(function (f) { if (f.hx > x - 10 && f.hx < x + tw && f.top !== undefined) ty = Math.min(ty, f.top - 6); });
        passages.forEach(function (p) { if (p.x0 < x + tw && p.x1 > x - 10) ty = Math.min(ty, p.y - 22); });
        ty = Math.max(opts.paged ? -22 : 6, ty);
        if (lastTempo && tx < lastTempo.end + 10) { tx = lastTempo.end + 10; ty = Math.min(ty, lastTempo.y); }   /* two changes close together: the second after the first, on its line */
        lastTempo = { end: tx + tw, y: ty };
        items.push([x, '<text class="mp-tempo" data-w="' + tw + '" x="' + tx + '" y="' + ty + '">' + (m.text ? '<tspan class="tw">' + m.text.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</tspan> ' : '') + tempoLbl(m.bpm) + '</text>']);
        return;
      }
      if (m.kind === 'dyn') {
        items.push([x, '<text class="mp-dyn" x="' + (x - 4) + '" y="' + DY + '">' + m.text + '</text>']); lastDynX = x;
        lastDynEnd = x - 4 + m.text.length * 8 + (m.word ? 6 + m.word.length * 6.2 : 0);   /* where the sign (and its own word) end */
        lowBoxes.push([x - 4, lastDynEnd, DY]);
        if (m.word) items.push([x, '<text class="mp-word" x="' + (x - 4 + m.text.length * 8 + 6) + '" y="' + DY + '">' + m.word.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</text>']);   /* "p dolce": the word after the sign (Hermes F105) */
      }
      else if (m.kind === 'words' && posWord(m.text)) return;   /* drawn as a position mark (posMarks) */
      else if (m.kind === 'words') { var wx = Math.abs(x - lastDynX) < 1 ? lastDynEnd + 8 : x - 4, wy = wordY(wx, m.text); lowBoxes.push([wx, wx + m.text.length * 6.2, wy]); items.push([x, '<text class="mp-word" x="' + wx + '" y="' + wy + '">' + m.text.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</text>']); }
      else if (m.text === 'stop') {
        if (!wedge) return;
        var x0 = wedge.x + (Math.abs(wedge.x - lastDynX) < 1 ? 18 : 0), x1 = Math.max(x0 + 16, x - 4), yc = DY - 5, op = wedge.cresc;
        lowBoxes.push([x0, x1, yc + 2]);
        items.push([x0, '<path class="art" d="M' + (op ? x1 : x0) + ' ' + (yc - 4.5) + 'L' + (op ? x0 : x1) + ' ' + yc + 'L' + (op ? x1 : x0) + ' ' + (yc + 4.5) + '"/>']);
        wedge = null;
      } else wedge = { x: x, cresc: m.text === 'crescendo' };
    });
    /* the names row (Names levels): under the staff, lowered under a word, dynamic or hairpin in its way (Trix) */
    if (Object.keys(nmXs).length) {
      var nmY = function (k) { var hx = nmXs[k], yy = BOT + 52; lowBoxes.forEach(function (bx) { if (bx[0] < hx + 13 && bx[1] > hx - 13) yy = Math.max(yy, bx[2] + 15); }); return yy; };
      items.forEach(function (it) { if (it[1].indexOf('@NM') >= 0) it[1] = it[1].replace(/@NM(\d+)_(\d+)@/g, function (m0, k, i) { return nmY(+k) + i * NM_LN; }); });
    }
    /* the clef area at a beat (a later system on the pages, the strip as it scrolls): the key then, and the time */
    function headAt(b, ts) {
      var h = [keySig(sfAt(b), sfAt(b), 40)[0]];
      if (ts) { var t = sg.sig; (sg.bars || []).forEach(function (q) { if (q.ts && q.beat <= b + 1e-6) t = q.ts; }); h.push(out[head - 1].replace(/>\d+</, '>' + t.num + '<').replace(/(<\/text><text[^>]*>)\d+</, '$1' + t.den + '<')); }
      return h;
    }
    return { items: items, head: out.slice(0, head), headAt: headAt, sfAt: sfAt, nMax: nMax, X0: X0, W: W, xAt: xAt, bars: bars, passages: passages,
      tops: inf.map(function (f) { return [f.hx, f.top === undefined ? Y0 - 7 : f.top]; }) };   /* the free space over each note (the pages' tempo mark) */
  }
  function drawScore() {
    var r = scoreItems(song), items = r.items, i;
    X0 = r.X0; W = r.W; xAt = r.xAt;
    /* the score in sections ~1200 px wide, each its own svg, only those near the playhead shown: one svg as
       wide as a long piece (Winter: 47 000 px, 9 800 shapes) was redrawn on every frame and stalled phones */
    var CH = 1200, H = BOT + 46, nC = Math.ceil(W / CH), parts = [];
    for (i = 0; i < nC; i++) parts.push([]);
    items.forEach(function (it) { parts[Math.max(0, Math.min(nC - 1, Math.floor(it[0] / CH)))].push(it[1]); });
    svg.style.width = W + 'px'; svg.style.height = H + 'px';
    svg.innerHTML = parts.map(function (p, c) {
      var lines = '';
      for (var j = 0; j < 5; j++) lines += '<path class="sl" d="M' + (c ? c * CH : -2000) + ' ' + (Y0 + j * S) + 'H' + Math.min(W, (c + 1) * CH) + '"/>';   /* the first section's lines run left, under the clef */
      return '<svg class="mp-chunk" xmlns="http://www.w3.org/2000/svg" overflow="visible" style="left:' + c * CH + 'px" width="' + CH + '" height="' + H + '" viewBox="' + c * CH + ' 0 ' + CH + ' ' + H + '">' + lines + p.join('') + '</svg>';
    }).join('');
    chunks = Array.prototype.slice.call(svg.children);
    shownFrom = -1;
    /* the clef, key and time signature stay at the left while the notes scroll under them */
    var kw = X0 - 12, kl = '';
    for (i = 0; i < 5; i++) kl += '<path class="sl" d="M0 ' + (Y0 + i * S) + 'H' + kw + '"/>';
    keySvg.setAttribute('width', kw + 14); keySvg.setAttribute('height', H);
    keySvg.setAttribute('viewBox', '0 0 ' + (kw + 14) + ' ' + H);
    keySvg.innerHTML = kl + CLEF + r.head.join('');
    headKl = kl; headAt = r.headAt; headNow = r.head.join('');
    if (typeof placeAB === 'function') setTimeout(placeAB, 0);
    noteEls = [];
    Array.prototype.forEach.call(svg.querySelectorAll('.mp-n[data-k]'), function (el) { noteEls[+el.getAttribute('data-k')] = el; });
    /* a long note's tied heads light up and grey out with it (Trix: Ave Maria's tied note stayed black) */
    contObs.forEach(function (o) { o.disconnect(); }); contObs = [];
    var conts = {};
    Array.prototype.forEach.call(svg.querySelectorAll('.mp-cont[data-c]'), function (el) { (conts[el.getAttribute('data-c')] = conts[el.getAttribute('data-c')] || []).push(el); });
    Object.keys(conts).forEach(function (k) {
      var el = noteEls[+k]; if (!el || !window.MutationObserver) return;
      var o = new MutationObserver(function () { conts[k].forEach(function (c) { c.setAttribute('class', el.getAttribute('class') + ' mp-cont'); }); });
      o.observe(el, { attributes: true, attributeFilter: ['class'] }); contObs.push(o);
    });
  }
  var contObs = [], headKl = '', headAt = null, headNow = '';
  /* the strip's clef area follows a change of key or time as it scrolls past (Trix) */
  function headFollow(beat) {
    if (!headAt) return;
    var h = headAt(Math.max(0, beat), true).join('');
    if (h !== headNow) { headNow = h; keySvg.innerHTML = headKl + CLEF + h; }
  }
  /* the playhead sits a third of the way across; the score slides under it */
  function scroll() {
    if (!song) return;
    if (fgShown) fgHead();
    if (trPv && APP.trHead) APP.trHead();   /* the Transpose preview's play line */
    var bar = song.sig.num * 4 / song.sig.den;
    var beat = paBrowse != null && paCanBrowse() ? paBrowse : counting ? countBeat : pos < 0.01 && !playing ? -bar : song.toBeat(pos);   /* at the very start: the empty count-in bar; Play-along's result: where the strip was dragged to */
    var z = full ? (fsShort ? 0.8 : 1.4) : 1;   /* full screen: the score larger, easier to read (Trix); a phone on its side: smaller, for room; positions below are in score units */
    keySvg.style.transform = z !== 1 ? 'scale(' + z + ')' : '';
    var bo = song.barAt ? song.barAt(counting ? countBase : Math.max(beat, 0)) : null, bn = bo ? cornerBar(bo) : '';   /* counting in: the bar it leads into */   /* the bar under the playhead (Trix) */
    if (bn !== barNoEl.textContent) barNoEl.textContent = bn;
    headFollow(counting ? countBase : beat);
    var bt = tempoLbl(curBpm() * speed); if (bpmEl.textContent !== bt) bpmEl.textContent = bt;
    if (song.keyAt && boardKey !== null) {   /* a new key under the playhead: the fingerboard's key notes change with it */
      var kn = song.keyAt(Math.max(0, counting ? countBase : beat));
      if (kn.sf + (kn.minor ? 'm' : '') !== boardKey) { boardBeat = Math.max(0, counting ? countBase : beat); boardKey = kn.sf + (kn.minor ? 'm' : ''); APP.board.rekey(keySet(), kn.sf < 0); }   /* not fit(): that resets the board and silenced the notes sounding (Trix) */
    }
    var w = scoreEl.clientWidth / z, x = xAt(beat), hx = full ? X0 + 50 : Math.max(w * 0.36, X0 + 50);   /* full screen: the playhead at the left, just after the clef and key (Trix) */
    headEl.style.left = hx * z + 'px';
    /* half a beat early, so a note glows while it passes through the playhead rather than after it */
    var tx = Math.round(hx - x + 22);   /* may move right of the start: at rest the playhead sits at the empty bar, before the first note */
    svg.style.transform = (z !== 1 ? 'scale(' + z + ') ' : '') + 'translateX(' + tx + 'px)';
    /* show only the sections in view (and one either side) */
    var c0 = Math.max(0, Math.floor(-tx / 1200) - 1), c1 = Math.max(0, Math.floor((w - tx) / 1200) + 1);
    if (c0 + ':' + c1 !== shownFrom) {   /* both edges: the right one moves first as the score scrolls in */
      shownFrom = c0 + ':' + c1;
      chunks.forEach(function (el, c) { el.style.display = c >= c0 && c <= c1 ? '' : 'none'; });
    }

    if (pvOn) pvDraw();
    wfDraw();
  }

  /* ---------- playing ---------- */
  function fmt(s) { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }
  function ui() {
    var end = song ? song.end : 0;
    timeEl.textContent = fmt(pos / speed) + ' / ' + fmt(end / speed);
    if (!seekDrag) seek.value = end ? Math.round(pos / end * 1000) : 0;   /* not while a finger or the mouse holds it (Trix: after a drag it kept focus and stopped moving) */
    speedEl.textContent = Math.round(speed * 100) + '%';
    bpmEl.textContent = song ? tempoLbl(curBpm() * speed) : '';
    I18N.put(playBtn, playing || counting ? 'vt.common.pause.button.aria' : 'vt.common.play.button.aria', null, 'aria');
    playBtn.classList.toggle('on', playing || counting);
    var mpTab = document.querySelector('.tab[data-view="midi"]');
    if (mpTab) { mpTab.classList.toggle('live', playing || counting); mpTab.classList.toggle('blink', playing || counting); I18N.put(mpTab, playing || counting ? 'vt.common.midiplayerplaying.button.aria' : 'vt.common.midiplayer.button.aria', null, 'aria'); }
    var fpb = $('fgPlay'); if (fpb) { fpb.classList.toggle('on', playing || counting); I18N.put(fpb, playing || counting ? 'vt.common.pause.button.aria' : 'vt.common.play.button.aria', null, 'aria'); I18N.put(fpb, playing || counting ? 'vt.common.pause.button.title' : 'vt.common.play.button.title', null, 'title'); }
    scoreEl.classList.toggle('playing', playing || counting);   /* tap-a-note only while paused */
    loopBtn.setAttribute('aria-pressed', loop ? 'true' : 'false');
    if (APP.fgxSync) APP.fgxSync();
    $('mpSlower').disabled = speed <= 0.5 + 1e-9;
    $('mpFaster').disabled = speed >= 1.5 - 1e-9;
    if (APP.trUi) APP.trUi();
  }
  function allOff() {
    active.forEach(function (k) { APP.board.off('n' + k); });
    active = [];
    noteEls.forEach(function (el) { el.classList.remove('on'); });
  }
  function seekTo(p) {
    allOff(); accStop();
    pos = Math.max(0, Math.min(p, song ? song.end : 0));
    ni = 0;
    if (song) while (ni < song.notes.length && song.notes[ni].t < pos - 1e-6) ni++;
    ai = accFrom(pos);
    noteEls.forEach(function (el, k) { el.classList.toggle('done', k < ni); });
    /* the metronome clicks from the next beat on (on the first one when starting from the top) */
    lastTick = !song || pos < 0.01 ? -1 : Math.floor(song.toBeat(pos) / pulse().q + 1e-6);
    if (!playing && !counting) showAt();   /* moving the slider while paused shows what sounds there */
    scroll(); ui();
  }
  function frame(now) {
    if (!playing) return;
    pos += (now - last) / 1000 * speed;
    var pu = pulse(), k = Math.floor(song.toBeat(pos) / pu.q + 1e-6);   /* the beat is tracked even at 0, so raising the fader clicks from the next beat */
    if (k > lastTick) { lastTick = k; if (pos < song.end && mix.m > 0 && !paMute) APP.board.click(k % pu.n === 0, mix.m); }
    last = now;
    if (song.acc.length) accAhead();
    var ns = song.notes;
    active = active.filter(function (k) {   /* notes ending first, so a repeated note sounds twice */
      if (ns[k].e > pos) return true;
      APP.board.off('n' + k); noteEls[k].classList.remove('on'); noteEls[k].classList.add('done');
      return false;
    });
    while (ni < ns.length && ns[ni].t <= pos) {
      /* a note that already ended between two frames (very fast notes, a slow phone) is skipped, not left lit */
      if (ns[ni].e <= pos) { noteEls[ni].classList.add('done'); ni++; continue; }
      /* a note under a quarter of a second just lights up: no string wobble, rings or glow (Trix: fast pieces lagged) */
      var quick = (ns[ni].e - ns[ni].t) / speed < 0.25;
      APP.board.hand(boardHand(ns[ni]));   /* before on(): a new position centres the board first */
      APP.board.on(ns[ni].m, 'n' + ni, !quick && !paMute, ns[ni].si, ns[ni].b, paMute, toneOf(ns[ni]), lvlOf(ns[ni]), paMute ? null : trillOf(ns[ni]));   /* a take without sound: lit, not sounded */   /* a harmonic sounds pure, pizzicato plucked */   /* its string, and its chord (both notes of a double stop stay lit) */
      noteEls[ni].classList.add('on');
      noteEls[ni].classList.toggle('quick', quick);
      active.push(ni); ni++;
    }
    /* the board keeps one note per string; drop the ones it replaced */
    active = active.filter(function (k) { if (APP.board.has('n' + k)) return true; noteEls[k].classList.remove('on'); noteEls[k].classList.add('done'); return false; });
    scroll(); ui();
    var rr = abRange();
    if (rr && pos >= rr.eT - 0.005) { seekTo(rr.aT); playing = false; countIn(go, rr.aB); return; }   /* A–B: round again from A, after the count-in (Trix) */
    if (paTake && (pos >= song.end + 1 || pos >= 600)) { paStop(); return; }   /* a take ends with the piece (a second after its last note), or at 10 minutes */
    if (pos >= song.end && !active.length && !paTake) {
      if (!loop) { pause(); seekTo(song.end); return; }
      seekTo(0); playing = false; countIn(go); return;   /* round again, after the count-in */
    }
    raf = requestAnimationFrame(frame);
  }
  /* count-in (Trix): one bar of the time signature counted down (3 2 1 in 3/4, 4 3 2 1 in 4/4) with a click
     on each beat, at the tune's tempo and the chosen speed; when starting from the beginning, and before each
     round of Loop; resuming after a pause plays straight on */
  /* the tempo where the music is now, as marked (Trix: the readout follows a change of tempo) */
  function curBpm() { return song.bpmAt ? song.bpmAt(Math.max(0, counting ? countBase : song.toBeat(pos))) : song.bpm; }
  var counting = false, countT = 0, countEl = $('mpCount'), countBeat = 0, countBase = 0;
  /* the beat the metronome and count-in use: in 6/8, 9/8, 12/8 the dotted crotchet (two, three or four a bar; Trix), else the
     time signature's own unit, as Play-along grades */
  function pulse() { var sg = song.sig, c = sg.den === 8 && sg.num % 3 === 0 && sg.num > 3; return { q: c ? 1.5 : 4 / sg.den, n: c ? sg.num / 3 : sg.num }; }
  /* the printed tempo in the unit the app counts (Hermes F112): in compound time the dotted crotchet, "♩. = 76" */
  function tempoLbl(b, sig) { var sg = sig || (song && song.sig) || { num: 4, den: 4 }; return sg.den === 8 && sg.num % 3 === 0 && sg.num > 3 ? '♩. = ' + Math.round(b / 1.5) : '♩ = ' + Math.round(b); }
  function countIn(then, base) {   /* base: the beat it leads into (A–B: bar A), else the start */
    base = base || 0; countBase = base;
    var pu = pulse(), n = pu.n, k = n, step = 60 / (song.bpmAt ? song.bpmAt(base) : song.bpm) * pu.q / speed * 1000;   /* at the tempo of where it leads (Trix: A–B in a slower passage) */
    var bar = n * pu.q, t0 = performance.now();
    counting = true; countBeat = base - bar; countBar = bar; countSecs = n * step / 1000; ui();
    partsGoneBy(Math.min(3000, (n - 1) * step - 80));   /* gone just before the count says "1" (Trix) */
    (function slide() {   /* the score moves through the empty bar in time with the count */
      if (!counting) return;
      countBeat = base - bar * Math.max(0, 1 - (performance.now() - t0) / (n * step));
      scroll();
      requestAnimationFrame(slide);
    })();
    (function beat() {
      if (!counting) return;
      if (k === 0) { counting = false; countEl.hidden = true; then(); return; }
      if (!paMute) APP.board.click(k === n);
      countEl.textContent = k; countEl.hidden = false;
      fgFlash('count', k);   /* the count on the Fingerings page too (Trix) */
      countEl.classList.remove('beat'); void countEl.offsetWidth; countEl.classList.add('beat');
      k--; countT = setTimeout(beat, step);
    })();
  }
  function stopCount() { counting = false; clearTimeout(countT); countEl.hidden = true; }
  /* paused: the notes sounding at this point stay lit, silent and still (Trix) */
  function showAt(force) {
    allOff();
    if (!song || (pos < 0.01 && !force)) return;   /* at the top nothing has sounded yet (unless its first note was tapped) */
    var ns = song.notes, show = [], k, lastB = null;
    for (k = Math.max(0, ni - 64); k < ns.length && ns[k].t <= pos + 1e-6; k++) if (ns[k].e > pos) show.push(k);
    /* in the short break between two notes: the one just played */
    if (!show.length) for (k = Math.min(ni, ns.length) - 1; k >= 0 && (lastB === null || ns[k].b === lastB); k--) { lastB = ns[k].b; show.push(k); }
    if (show.length) APP.board.hand(boardHand(ns[show[0]]));
    show.forEach(function (k) {
      APP.board.on(ns[k].m, 'n' + k, false, ns[k].si, ns[k].b, true);
      noteEls[k].classList.add('on'); noteEls[k].classList.add('quick');
      active.push(k);
    });
  }
  function go() {
    /* resuming: the notes held over the pause sound again */
    var held = active.slice();
    allOff();
    held.forEach(function (k) {
      var nt = song.notes[k];
      APP.board.on(nt.m, 'n' + k, (nt.e - nt.t) / speed >= 0.25, nt.si, nt.b, false, toneOf(nt), lvlOf(nt));
      noteEls[k].classList.add('on'); active.push(k);
    });
    playing = true; last = performance.now();
    accStart();
    raf = requestAnimationFrame(frame);
    ui();
  }
  function play() {
    if (!song || playing || counting) return;
    if (!APP.board.prime()) return;   /* the sound engine starts inside the tap (iPhone) */
    partsEl.classList.add('edge');   /* the parts note never covers the count-in (Hermes F29): it moves to the score's top edge */
    var r = abRange();
    if (r) {   /* A–B: from bar A (outside the passage: back to A), counting in at A */
      if (pos < r.aT - 0.01 || pos >= r.eT - 0.01) seekTo(r.aT);
      if (Math.abs(pos - r.aT) < 0.01) countIn(go, r.aB); else { partsGoneBy(0); go(); }
      return;
    }
    if (pos >= song.end - 0.01) seekTo(0);
    if (pos < 0.01) countIn(go); else { partsGoneBy(0); go(); }   /* the count-in only at the beginning, not on resume (Trix) */
  }
  function pause() {
    stopCount();
    playing = false;
    accStop();
    cancelAnimationFrame(raf);
    showAt();
    ui();
    if (fgShown) fgHead();   /* the whole pages back (fgCrop) */
  }

  /* ---------- tunes ---------- */
  /* notes about a tune in small grey text; an import that failed as a red alert (Trix: make errors obvious) */
  function say(text, err) {   /* text: a string, or a list shown as separate sentences (each translated on its own) */
    var list = Array.isArray(text) ? text : text ? [text] : [];
    msg.textContent = '';
    list.forEach(function (t, i) { if (i) msg.appendChild(document.createTextNode(' ')); var sp = document.createElement('span'); sp.textContent = t; if (t === SAVED) sp.className = 'mp-saved'; msg.appendChild(sp); });
    msg.hidden = !list.length;
    msg.classList.toggle('only-saved', list.length > 0 && list.every(function (t) { return t === SAVED; }));   /* a phone on its side: not shown, it took the board's room (Trix) */
    msg.classList.toggle('err', !!err);
    msg.setAttribute('role', err ? 'alert' : 'status');
  }
  function sayMore(list) {   /* sentences added after what the tune already says (LilyPond import: what was left out) */
    list.forEach(function (t) { if (msg.childNodes.length) msg.appendChild(document.createTextNode(' ')); var sp = document.createElement('span'); sp.textContent = t; msg.appendChild(sp); });
    if (list.length) { msg.hidden = false; msg.classList.remove('only-saved'); }
  }
  /* which part is the violin and which play along (Trix): a flash over the score that fades, taking no room;
     also said once to screen readers (the score itself is hidden from them) */
  var partsEl = $('mpParts'), partsSr = $('mpPartsSr'), partsT = 0;
  function flashParts() {
    clearTimeout(partsT); partsEl.classList.remove('show'); partsEl.hidden = true; partsSr.textContent = '';
    if (!song || ['midi', 'fingering', 'playalong'].indexOf(document.body.getAttribute('data-view')) < 0) return;   /* only on the music tools (2026-12-05: it floated over the Strings page at start-up) */
    /* a solo tune too: "Violin: …" alone (Trix: Caprice 24 showed nothing) */
    /* over the MIDI player's score when it is on screen; otherwise (Fingerings, Play-along pages) floating over the page (Trix) */
    var host = $('mpScore'), onScore = !!host.getClientRects().length;
    if (onScore && partsEl.parentNode !== host) host.appendChild(partsEl);
    if (!onScore && partsEl.parentNode !== document.body) document.body.appendChild(partsEl);
    partsEl.classList.toggle('float', !onScore); partsEl.classList.toggle('edge', onScore && (playing || counting));
    var zh = window.I18N && I18N.lang === 'zh', lv = zh ? '小提琴' : 'Violin', la = zh ? '伴奏' : 'Accompaniment';   /* the score is translate="no" */
    var v = song.soloName || (zh ? '第 1 声部' : 'Part 1'), a = song.accNames.join(zh ? '、' : ', ');
    var ld = zh ? '已略去' : 'Left out', d = song.dropped.join(zh ? '、' : ', ');
    $('mpPartsLV').textContent = lv; $('mpPartsLA').textContent = la; $('mpPartsLD').textContent = ld;
    $('mpPartsV').textContent = v; $('mpPartsA').textContent = a; $('mpPartsD').textContent = d;
    $('mpPartsA').parentNode.hidden = !a; $('mpPartsD').parentNode.hidden = !d;
    partsEl.hidden = false; void partsEl.offsetWidth; partsEl.classList.add('show');
    partsSr.textContent = lv + (zh ? '：' : ': ') + v + (zh ? '。' : '. ') + (a ? la + (zh ? '：' : ': ') + a + (zh ? '。' : '. ') : '') + (d ? ld + (zh ? '：' : ': ') + d + (zh ? '。' : '.') : '');
    partsT = setTimeout(partsOff, 3200);   /* Trix: 3 s (it was 2.5, then 4) */
  }
  function partsOff() { clearTimeout(partsT); partsEl.hidden = true; partsEl.classList.remove('show', 'out'); partsEl.style.opacity = ''; }
  /* a count-in (the MIDI player starts a tune as soon as it is chosen; Fingerings and Play-along count in too): the note is gone
     by the count's "1" at the latest, so before the first note (Trix); it fades out over a quarter second ending then */
  function partsGoneBy(ms) {
    if (partsEl.hidden) return;   /* every tool: the MIDI player, Fingerings and Play-along count in the same way (Trix) */
    clearTimeout(partsT); var fade = Math.max(0, Math.min(250, ms));
    partsT = setTimeout(function () {
      partsEl.style.opacity = getComputedStyle(partsEl).opacity; partsEl.classList.add('out'); void partsEl.offsetWidth; partsEl.style.opacity = '0';
      partsT = setTimeout(partsOff, fade);
    }, Math.max(0, ms - fade));
  }
  /* the full version (src/shop.js, Trix 2027-01-03): in the store apps a locked built-in asks for the unlock and the
     last open song stays; once unlocked, the asked-for song opens */
  function shopLocked(s) { return !!(s && s.demo && window.VTShop && VTShop.locked(s.demo.f)); }
  var lastOpen = 0;
  document.addEventListener('vtshop', function () { options(); });
  function load(i) {
    if (shopLocked(songs[i])) {
      var want = songs[i];
      VTShop.ask(want.title, function () { var k = songs.indexOf(want); if (k >= 0) { songSel.value = String(k); load(k); } });
      autoPlay = -1;
      i = shopLocked(songs[lastOpen]) || !songs[lastOpen] ? 0 : lastOpen;
      songSel.value = String(i);
      if (songs[i] && songs[i].song === song && song) { if (fgSel) fgSel.value = songSel.value; if (APP.trSync) APP.trSync(); return; }   /* still showing it: the lists go back to it, nothing reloads */
    }
    lastOpen = i;
    pause();
    trPv = null;   /* a tune chosen: the Transpose preview no longer stands in for it */
    if (APP.paForget) APP.paForget();   /* another tune: the last tune's Play-along result goes (Trix) */
    song = songs[i].song; boardBeat = 0;
    if (song && !song.composer && songs[i].demo && songs[i].demo.c) song.composer = songs[i].demo.c;   /* a built-in MIDI names no composer: the list does */
    delBtn.hidden = !songs[i].kept;   /* the bin only for an imported file */
    /* the tune and its composer under the heading (Trix); the title is translated, the name never */
    subEl.textContent = '';
    var tSp = document.createElement('span'); tSp.textContent = songs[i].title; subEl.appendChild(tSp);
    if (song && song.composer) { var cSp = document.createElement('span'); cSp.setAttribute('translate', 'no'); cSp.className = 'sub-comp'; cSp.textContent = ' · ' + song.composer; subEl.appendChild(cSp); }
    if (!song) {   /* a built-in tune not downloaded yet (Android app): an empty score until it arrives */
      svg.innerHTML = ''; keySvg.innerHTML = ''; noteEls = []; chunks = [];
      seekTo(0); flashParts(); mixUi();
      var s = songs[i];
      if (s.failed) { autoPlay = -1; s.failed = false; say(s.err || 'This tune downloads the first time you play it. Connect to the internet and choose it again.', true); }
      else { say(s.have ? 'Opening the score…' : 'Downloading the score…'); fetchDemo(i); }   /* a long score (Serenade) takes a few seconds on a phone */   /* choosing it again tries again; a built-in one is being read (a moment) */
      if (shown) fit();
      if (APP.fgSync) APP.fgSync();
      return;
    }
    drawScore();
    ab = null; abUi(); setABOpen(false);
    seekTo(0);
    var warn = [];
    if (song.low) warn.push(song.low + (song.low > 1 ? ' notes are' : ' note is') + ' below the violin’s G string and left out.');
    flashParts();
    if (songs[i].note) { warn.push(songs[i].note); songs[i].note = null; }   /* saved for offline, or no room: said once, after the download */
    say(warn);
    mixUi();
    APP.board.toTop();   /* a new tune opens at the open strings, whatever the last one scrolled to (Hermes F14) */
    if (shown) fit();
    if (APP.fgSync) APP.fgSync();   /* the Fingerings pages follow the current tune */
    settle();   /* and once more when it has settled (an iPhone left the board short) */
    if (autoPlay === i) { autoPlay = -1; if (shown && !paOn) setTimeout(function () {
      if (+songSel.value !== i || playing || counting) return;
      APP.board.prime();
      setTimeout(function () {   /* start only with sound: choosing from the list isn't a tap on iPhone, so the sound may still be asleep (Trix) */
        if (+songSel.value !== i || playing || counting) return;
        if (APP.board.live()) play(); else say(['Tap ▶ to play.']);
      }, 250);
    }, 60); }
  }
  function addSong(title, buf, kept) {   /* kept: an imported file, with its id in the saved list */
    var sg = parse(buf);
    songs.push({ title: title, song: sg, kept: kept || null, raw: buf });   /* raw: the score's bytes, for Transpose */
    options();
    return songs.length - 1;
  }
  function options() {
    var v = songSel.value;
    songSel.textContent = '';
    var tag = window.I18N && I18N.lang === 'zh' ? ' [已导入]' : ' [imported]';   /* imported files marked in the list (Trix) */
    /* imported files first, newest at the top, then the built-ins (Trix); values stay indexes into songs */
    var order = songs.map(function (s, i) { return i; });
    order = order.filter(function (i) { return !songs[i].demo; }).reverse().concat(order.filter(function (i) { return songs[i].demo; }));
    order.forEach(function (i) {
      var s = songs[i], o = document.createElement('option');
      o.value = i; o.textContent = s.kept ? s.title + tag : s.title;
      if (s.kept) o.setAttribute('translate', 'no');   /* a file name stays as it is in 中文; the tag is set here */
      else if (shopLocked(s)) { o.textContent = '🔒 ' + (window.I18N && I18N.title ? I18N.title(s.title) : s.title); o.setAttribute('translate', 'no'); }   /* the full version (src/shop.js): title translated here */
      songSel.appendChild(o);
    });
    if (v !== '') songSel.value = v;
    if (APP.fgSync) APP.fgSync();   /* the Fingerings list is the same list */
  }
  document.addEventListener('i18n', options);   /* language switched: relabel [imported] */
  function fromB64(b64) { var bin = atob(b64), u8 = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return u8.buffer; }
  function toB64(buf) { var u8 = new Uint8Array(buf), s = ''; for (var i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return btoa(s); }
  /* built-in tunes: in the Android app (Trix) they are not packed in; each is a placeholder ({ title, f, h }) that
     is downloaded from the website the first time it is chosen, then kept on the phone (violin-midi-demo:<file>) */
  var DEMO_URL = 'https://trix69.github.io/violin-toolkit/src/midi/', DEMO_KEY = 'violin-midi-demo:';
  /* a tune may be MIDI or MusicXML (.mxl, unzipped in the background: Trix's built-ins since 1.38); built in (b64),
     kept on the phone (violin-midi-demo:<file>, the phone apps) or downloaded the first time it is chosen */
  function scoreBytes(buf) { return isZip(new Uint8Array(buf)) ? unzipScore(buf) : Promise.resolve(buf); }
  /* a content update's tune list (src/content.js, Trix 2026-12-12): added, removed or changed pieces without a new app
     version. A piece built into this app with the same fingerprint keeps its bytes; any other is downloaded when chosen */
  if (window.VTContent && VTContent.tunes) DEMOS = VTContent.tunes.map(function (t) {
    var b = DEMOS.filter(function (d) { return d.f === t.f; })[0], d = { title: t.title, c: t.c, s: t.s || '', f: t.f, h: t.h };
    if (b && b.h === t.h && b.b64) d.b64 = b.b64;
    return d;
  });
  DEMOS.forEach(function (d) {
    var s = { title: d.title, song: null, kept: null, demo: d, have: d.b64 || null };
    if (!s.have) {
      try {
        var c = JSON.parse(localStorage.getItem(DEMO_KEY + d.f) || 'null');
        var was = { 'ode.mid': 'ode.mxl', 'mountain_king.mid': 'mountain_king.mxl' }[d.f];   /* saved under its old name (up to 1.56, Hermes F143): moved, not downloaded again */
        if (!c && was) { var c0 = JSON.parse(localStorage.getItem(DEMO_KEY + was) || 'null'); localStorage.removeItem(DEMO_KEY + was); if (c0 && c0.h === d.h) { c = c0; localStorage.setItem(DEMO_KEY + d.f, JSON.stringify(c0)); } }
        if (c && c.h === d.h) { s.have = c.b64; s.saved = true; }   /* kept, and this build's version: it opens with no network */
        else if (c) localStorage.removeItem(DEMO_KEY + d.f);   /* kept from an older build: dropped, downloaded again when chosen */
      } catch (e) {}
    }
    songs.push(s);   /* read when first chosen (Serenade's score is 3.7 MB: not on every launch) */
  });
  if (window.VTShop) VTShop.count = DEMOS.length;
  options();
  function prepDemo(s) {   /* its bytes are here: read it */
    s.fetching = true;
    var again = false;
    scoreBytes(fromB64(s.have)).then(function (b) { s.song = parse(b); s.raw = b; })
      .catch(function (e) {
        if (s.saved && !s.retried) {   /* a kept copy that no longer reads: forget it and download it again, once */
          again = true; s.retried = true; s.saved = false; s.have = null;
          try { localStorage.removeItem(DEMO_KEY + s.demo.f); } catch (e2) {}
          return;
        }
        s.err = e && e.mine ? e.message : 'This score could not be read.'; console.error('MIDI player: built-in tune', s.demo.f, e);
      })
      .then(function () { s.fetching = false; var k = songs.indexOf(s); if (again) { if (+songSel.value === k) load(k); return; } if (+songSel.value === k) { s.failed = !s.song; load(k); } });
  }
  /* the phone apps keep tunes downloaded by an older version of the app and check them against the website's
     fingerprints; the web page is always this build, so a kept copy with this build's fingerprint just opens */
  var APP_BUILD = location.hostname === 'appassets.androidplatform.net' || !!window.VTiOSApp || !!window.VTPlay;
  var OFFLINE = 'This tune needs the internet once. Choose it again when you are online.';
  var SAVED = 'Saved on this device. It opens offline from now on.';
  var NOROOM = 'This tune plays now but could not be saved for offline use.', noRoomSaid = false;
  /* a tune saved on the phone is checked against the website's fingerprints first (Trix): when the website's piece has
     changed, it does not play until the app is updated. Offline (or no list yet) the saved copy plays. One fetch per visit */
  var fpList = null;
  function siteHashes() {
    if (window.VTOffline) return Promise.resolve(null);   /* the iPhone app is offline (every tune is inside it; iOS/prepare_web.sh) */
    /* at most 6 s (Hermes F74): a request that neither answers nor fails counts as offline, so the saved tune plays; the
       next visit asks again */
    if (!fpList) fpList = Promise.race([
      fetch(DEMO_URL + 'hashes.json', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }),
      new Promise(function (ok) { setTimeout(function () { ok('timeout'); }, 6000); })
    ]).then(function (m) { if (m === 'timeout') { fpList = null; return null; } return m; }, function () { fpList = null; return null; });
    return fpList;
  }
  var STALE = 'This tune has been updated. Update the app to play it.';
  function fetchDemo(i) {
    var s = songs[i], d = s.demo;
    if (s.fetching) return;
    if (s.have && s.saved && APP_BUILD && !s.checked) {
      s.fetching = true;
      siteHashes().then(function (m) {
        s.fetching = false;
        if (m && m[d.f] && m[d.f] !== d.h) { s.err = STALE; s.failed = true; if (+songSel.value === songs.indexOf(s)) load(songs.indexOf(s)); return; }
        if (m) s.checked = true;   /* checked once per visit; without the list (offline) it is asked again next time */
        prepDemo(s);
      });
      return;
    }
    if (s.have) { prepDemo(s); return; }
    if (window.VTOffline) { s.err = OFFLINE; s.failed = true; if (+songSel.value === i) load(i); return; }   /* offline app: never downloads (all tunes are inside) */
    if (navigator.onLine === false) { s.err = OFFLINE; s.failed = true; if (+songSel.value === i) load(i); return; }   /* no request that can only fail */
    s.fetching = true;
    fetch(DEMO_URL + encodeURIComponent(d.f), { cache: 'no-cache' }).catch(function (e) {
      var x = new Error(navigator.onLine === false ? 'offline' : 'network'); x.cause = e; throw x;
    }).then(function (r) {
      if (r.status === 404 || r.status === 410) throw new Error('stale');   /* gone from the website: only an updated app has it (Hermes F73) */
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.arrayBuffer();
    }).then(function (buf) {
      /* Hermes F42: keep a download only if its bytes are the build's (h = first 10 hex of their SHA-1). While the
         site still serves an older file, nothing is kept or shown, and the next choice tries again. Without
         crypto.subtle (no secure context) the check is skipped, as before. */
      var sub = window.crypto && crypto.subtle;
      return (sub ? sub.digest('SHA-1', buf).then(function (dg) {
        var hex = Array.prototype.map.call(new Uint8Array(dg), function (x) { return (x < 16 ? '0' : '') + x.toString(16); }).join('');
        if (hex.slice(0, d.h.length) !== d.h) throw new Error('stale');
      }) : Promise.resolve()).then(function () { return buf; });
    }).then(function (buf) {
      return scoreBytes(buf).catch(function (e) { var x = new Error('unreadable'); x.cause = e; throw x; }).then(function (b) {
        var song = parse(b);   /* throws a message of its own (e.mine) when the score can't be used */
        s.raw = b;
        var b64 = toB64(buf);
        try { localStorage.setItem(DEMO_KEY + d.f, JSON.stringify({ h: d.h, b64: b64 })); s.saved = true; s.note = SAVED; }
        catch (e) { s.have = b64; if (!noRoomSaid) { noRoomSaid = true; s.note = NOROOM; } }   /* no room: it plays this visit, from memory */
        s.song = song;
      });
    }).catch(function (e) {
      /* the website has a newer version of this tune than this app knows (Trix: one version of each piece only):
         ask for the app update rather than offering an old copy */
      var m = e && e.message;
      s.err = m === 'stale' ? STALE : m === 'offline' ? OFFLINE : m === 'network' ? 'The download failed: no internet, or no answer from the website. Check the connection and choose the tune again.'
        : /^HTTP \d+$/.test(m || '') ? 'The download failed: the website returned an error. Choose the tune again to retry.'
        : e && e.mine ? e.message : 'The downloaded score could not be read. Choose the tune again to retry.';
      console.error('MIDI tune download', d.f, e);
    }).then(function () {
      s.fetching = false;
      var k = songs.indexOf(s);
      if (+songSel.value === k) { s.failed = !s.song; load(k); }   /* still the chosen tune: show it, or say it failed */
    });
  }
  /* imported files are kept on this device until deleted with the bin button (Trix): violin-midi-files,
     a list of { id, name, b64 }; MIDI files are small (a few KB), well inside the storage limit */
  var KEEP = 'violin-midi-files', kept = [];
  try { kept = JSON.parse(localStorage.getItem(KEEP) || '[]'); if (!Array.isArray(kept)) kept = []; } catch (e) { kept = []; }
  /* MusicXML is kept gzip-compressed (z: 'gz'; a 3.6 MB score is ~0.2 MB), so it fits in the browser's storage */
  function zip(buf, back) { return new Response(new Blob([buf]).stream().pipeThrough(back ? new DecompressionStream('gzip') : new CompressionStream('gzip'))).arrayBuffer(); }
  kept = kept.filter(function (f) {
    if (f.z === 'gz') { if (typeof DecompressionStream === 'undefined') return true; zip(fromB64(f.b64), true).then(function (b) { addSong(f.name, b, f.id); }).catch(function (e) { console.error('MIDI player: kept file', e); }); return true; }
    try { addSong(f.name, fromB64(f.b64), f.id); return true; } catch (e) { return false; }
  });
  function saveKept() { try { localStorage.setItem(KEEP, JSON.stringify(kept)); return true; } catch (e) { return false; } }
  var delBtn = $('mpDel');
  /* delete an imported file, after asking (Trix): the player's bin and the Fingerings bin both come here */
  var ask = $('delAsk'), askGo = $('delAskGo'), askCancel = $('delAskCancel'), askBack = null;
  function closeAsk() { ask.hidden = true; window.removeEventListener('keydown', onAskKey, true); try { askBack.focus(); } catch (e) {} }
  function onAskKey(e) {
    if (e.key === 'Escape') { e.stopPropagation(); closeAsk(); }
    else if (e.key === 'Tab') { e.stopPropagation(); e.preventDefault(); (document.activeElement === askGo ? askCancel : askGo).focus(); }
  }
  askCancel.addEventListener('click', closeAsk);
  ask.addEventListener('click', function (e) { if (e.target === ask) closeAsk(); });
  askGo.addEventListener('click', function () {
    var i = +songSel.value, s = songs[i];
    closeAsk();
    if (!s || !s.kept) return;
    kept = kept.filter(function (f) { return f.id !== s.kept; });
    saveKept();
    songs.splice(i, 1);
    options();
    songSel.value = 0; load(0);
    try { askBack.focus(); } catch (e) {}
  });
  /* Replace or Cancel, when an import has the name of a kept file (Trix). Resolves true = replace. Escape, the backdrop
     and Cancel leave everything as it was */
  function askReplace(fname) {
    return new Promise(function (done) {
      var box = $('repAsk'), go = $('repAskGo'), keep = $('repAskCancel'), back = document.activeElement, zh = window.I18N && I18N.lang === 'zh';
      $('repAskMsg').textContent = zh ? '已经导入过“' + fname + '”。替换后，之前那份会从这台设备上删除，无法恢复。' : '“' + fname + '” is already imported. Replacing removes the earlier copy from this device. This can’t be undone.';
      function end(yes) {
        box.hidden = true; window.removeEventListener('keydown', key, true);
        go.removeEventListener('click', onGo); keep.removeEventListener('click', onKeep); box.removeEventListener('click', onBack);
        try { back.focus(); } catch (e) {}
        done(yes);
      }
      function onGo() { end(true); } function onKeep() { end(false); } function onBack(e) { if (e.target === box) end(false); }
      function key(e) {
        if (e.key === 'Escape') { e.stopPropagation(); end(false); }
        else if (e.key === 'Tab') { e.stopPropagation(); e.preventDefault(); (document.activeElement === go ? keep : go).focus(); }
      }
      go.addEventListener('click', onGo); keep.addEventListener('click', onKeep); box.addEventListener('click', onBack);
      box.hidden = false; window.addEventListener('keydown', key, true); keep.focus();
    });
  }
  APP.askDelete = function (back) {
    var s = songs[+songSel.value];
    if (!s || !s.kept) return;
    var rec = kept.filter(function (f) { return f.id === s.kept; })[0], zh = window.I18N && I18N.lang === 'zh', nm = (rec && rec.fn) || s.title;
    $('delAskMsg').textContent = zh ? '“' + nm + '”将从这台设备上删除，MIDI 播放器和指法谱中都不再有它。删除后无法恢复。' : '“' + nm + '” will be removed from this device, from both the MIDI player and Fingerings. This can’t be undone.';
    askBack = back; ask.hidden = false; window.addEventListener('keydown', onAskKey, true); askCancel.focus();
  };
  delBtn.addEventListener('click', function () { APP.askDelete(songSel); });
  /* a piece chosen from the player's list plays straight away, after the count-in (Trix); the sound engine is woken
     inside the tap (iPhone), the playing waits until the score is in (a built-in still downloading on the phone apps) */
  var autoPlay = -1;
  songSel.addEventListener('change', function () { fgNote = ''; autoPlay = +songSel.value; APP.board.prime(); load(+songSel.value); });
  ['touchend', 'pointerup', 'mousedown', 'keydown'].forEach(function (ev) {   /* the tap that opens the list wakes the sound: the choice itself isn't a tap on iPhone, so a tune it started played silently until the next tap (Trix) */
    songSel.addEventListener(ev, function () { APP.board.prime(); }, { passive: true });
  });
  /* Trix (iPhone): a board left short, cut after two rows, after choosing Winter; not reproduced. Measure the board
     again once the list's picker has closed and the tune has settled, and when the visible area changes (sizes only) */
  var settleT = [];
  function settle() {
    settleT.forEach(clearTimeout); settleT = [];
    [250, 800].forEach(function (ms) { settleT.push(setTimeout(function () { if (shown && !full && song) { APP.board.relayout(); scroll(); placeFull(); } }, ms)); });
  }
  songSel.addEventListener('blur', settle);
  songSel.addEventListener('change', settle);
  if (window.visualViewport) visualViewport.addEventListener('resize', function () { if (shown && !full) settle(); });
  /* only MIDI and MusicXML files (Trix). iPhone / iPad Safari greys out types iOS does not know (.mxl), so there the
     picker shows every file and a wrong one is turned away here; the iPhone app has its own picker with just these */
  var OK_EXT = /\.(mid|midi|musicxml|xml|mxl|ly|ily|lyi|ly\.in|zip)$/i, LY_EXT = /\.(ly|ily|lyi|ly\.in)$/i;
  if (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) fileIn.removeAttribute('accept');
  $('mpImport').addEventListener('click', function () {
    if (window.VTiOSApp && window.webkit && webkit.messageHandlers && webkit.messageHandlers.vt) { webkit.messageHandlers.vt.postMessage({ pick: true }); return; }
    fileIn.value = ''; fileIn.click();
  });
  /* the iPhone app hands the chosen file over as base64 */
  window.VTImport = function (fname, b64) {
    try { var bin = atob(b64), u = new Uint8Array(bin.length); for (var k = 0; k < bin.length; k++) u[k] = bin.charCodeAt(k); importBytes(fname, u.buffer); }
    catch (e) { console.error('MIDI import: app', e); say('This file could not be read.', true); }
  };
  fileIn.addEventListener('change', function () {
    var f = fileIn.files && fileIn.files[0];
    if (!f) return;
    var rd = new FileReader();
    rd.onload = function () { importBytes(f.name, rd.result); };
    rd.onerror = function () { console.error('MIDI import: read', rd.error); say('This file could not be read.', true); };   /* the reason, for the console (Hermes F16) */
    rd.readAsArrayBuffer(f);
  });
  /* LilyPond (2026-12-22): a .ly file, or a zip of them (Mutopia's -lys.zip), is turned into MusicXML here on the
     device by src/ly.js (no upload, no library); a zip with no .ly in it is read as a MusicXML .mxl. Several parts:
     the user picks the violin (default: the one named or played as a violin). What could not be read is said */
  function lyImport(fname, raw) {
    var u8 = new Uint8Array(raw), zipped = isZip(u8);
    var got = zipped ? (function () {
      var z; try { z = zipList(raw); } catch (e) { return Promise.reject(fail(I18N.t('vt.midi.lyerr.read.error'))); }
      var names = Object.keys(z.files).filter(function (k) { return /\.(ly|ily|lyi|ly\.in)$/i.test(k) && !/(^|\/)(__MACOSX|\.)/.test(k); });
      if (!names.length) return null;   /* no LilyPond inside: a MusicXML zip */
      var files = {};
      return Promise.all(names.map(function (k) { return z.read(k).then(function (b) { files[k] = new TextDecoder().decode(b); }); })).then(function () { return files; });
    })() : Promise.resolve((function () { var f = {}; f[fname] = new TextDecoder().decode(u8); return f; })());
    if (got === null) return false;
    got.then(function (files) {
      var mains = lyMains(files), opts = [], missing = [], title = '';
      mains.forEach(function (m) {
        var sc;
        try { sc = LY.scan(files, m); } catch (e) { console.error('LilyPond import: scan', m, e); return; }
        sc.missing.forEach(function (x) { if (missing.indexOf(x) < 0) missing.push(x); });
        if (!title) title = sc.title;
        sc.scores.forEach(function (s, si) { s.staves.forEach(function (t, ti) { opts.push({ main: m, si: si, ti: ti, file: m, score: s.label, n: s.n, nScores: sc.scores.length, nStaves: s.staves.length, name: t.name, violin: t.violin }); }); });
      });
      if (!opts.length) {
        if (missing.length) throw fail(I18N.t('vt.midi.lyerr.missing.error', { f: missing.join(', ') }));
        throw fail(I18N.t('vt.midi.lyerr.nomusic.error'));
      }
      var def = 0; for (var i = 0; i < opts.length; i++) if (opts[i].violin) { def = i; break; }
      return (opts.length > 1 ? askPart(opts, def, mains.length > 1) : Promise.resolve(opts[0])).then(function (o) {
        if (!o) return;
        var r;
        try { r = LY.convert(files, o.main, o.si, o.ti); }
        catch (e) {
          if (e.lyKey === 'noMusic' || e.lyKey === 'noNotes') throw fail(missing.length ? I18N.t('vt.midi.lyerr.missing.error', { f: missing.join(', ') }) : I18N.t('vt.midi.lyerr.nomusic.error'));
          console.error('LilyPond import: convert', e); throw fail(I18N.t('vt.midi.lyerr.read.error'));
        }
        var base = (zipped ? o.main.split('/').pop() : fname).replace(/\.(ly|ily|lyi|ly\.in)$/i, '');
        var shown = r.title || base;   /* the piece's own title (with the movement's name when it has several) */
        importBytes(zipped ? fname : base + '.ly', new TextEncoder().encode(r.xml).buffer, { name: shown, after: lySkipped(r.skipped) });
      });
    }).catch(function (e) { if (!e.mine) console.error('LilyPond import', e); say(e.mine ? e.message : I18N.t('vt.midi.lyerr.read.error'), true); });
    return true;
  }
  /* the files that are pieces, not parts of one: those no other file includes, with music in them */
  function lyMains(files) {
    var names = Object.keys(files), inc = {};
    function base(p) { return p.split('/').pop().toLowerCase(); }
    names.forEach(function (n) { String(files[n]).replace(/\\include\s*"([^"]+)"/g, function (a, x) { inc[base(x)] = 1; return a; }); });
    var top = names.filter(function (n) { return !inc[base(n)] && !/\.(ily|lyi)$/i.test(n); });
    var withScore = top.filter(function (n) { return /\\(score|book)\b/.test(files[n]); });
    var out = withScore.length ? withScore : top.length ? top : names;
    /* the full score first (it brings the accompaniment), then violin parts, then the rest, each alphabetically */
    function rank(n) { var b = base(n); return /score|partitur|full/.test(b) ? 0 : /vi?o?l|vn|violin|geige/.test(b) ? 1 : 2; }
    return out.sort(function (a, b) { return rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0); });
  }
  /* what the conversion left out, in plain words: one line, said under the tune */
  function lySkipped(list) {
    var zh = window.I18N && I18N.lang === 'zh', items = [];
    list.forEach(function (x) {
      var k = x[0], v = x[1];
      if (k === 'missing') items.push(I18N.t('vt.midi.lyskip.missing.text', { f: v }));
      else if (k === 'unknown') items.push(I18N.t('vt.midi.lyskip.unknown.text', { c: v }));
      else if (k === 'contexts') items.push(I18N.t('vt.midi.lyskip.contexts.text', { c: v }));
      else if (k === 'notANote') { if (!items.notes) { items.notes = []; items.push(null); items.ni = items.length - 1; } items.notes.push(v); }
      else if (k === 'lang') items.push(I18N.t('vt.midi.lyskip.lang.text', { l: v }));
      else if (k === 'unclosed') items.push(I18N.t('vt.midi.lyskip.unclosed.text'));
    });
    if (items.notes) items[items.ni] = I18N.t('vt.midi.lyskip.notanote.text', { w: items.notes.slice(0, 6).join(' ') + (items.notes.length > 6 ? ' …' : '') });
    var out = [];
    if (items.length) out.push(I18N.t('vt.midi.lyskip.intro.text') + ' ' + items.join(zh ? '；' : '; ') + (zh ? '。' : '.'));
    list.forEach(function (x) {
      if (x[0] === 'barChecks') out.push(I18N.t('vt.midi.lyskip.barchecks.text', { n: x[1], b: x[2] }));
      if (x[0] === 'barNumbers') out.push(I18N.t('vt.midi.lyskip.barnumbers.text', { b: x[2] }));
    });
    return out;
  }
  /* which staff is the violin: a list grouped by file and piece; Escape, the backdrop and Cancel import nothing */
  function askPart(opts, def, byFile) {
    return new Promise(function (done) {
      var box = $('lyAsk'), list = $('lyAskList'), go = $('lyAskGo'), keep = $('lyAskCancel'), back = document.activeElement, last = '';
      list.textContent = '';
      opts.forEach(function (o, i) {
        var g = (byFile ? o.file.split('/').pop() : '') + (o.nScores > 1 ? (byFile ? ' · ' : '') + (o.score || I18N.t('vt.midi.lypick.piece.text', { n: o.n })) : '');
        var one = g && o.nStaves === 1;   /* a piece with one staff (60 studies in one file): one line, the piece's name */
        if (one) g = '';
        if (g && g !== last) { var h = document.createElement('div'); h.className = 'ly-group'; h.textContent = g; list.appendChild(h); }
        last = g;
        var lab = document.createElement('label'), inp = document.createElement('input'), sp = document.createElement('span');
        lab.className = 'ly-opt'; inp.type = 'radio'; inp.name = 'lyPart'; inp.value = i; inp.checked = i === def;
        sp.textContent = one ? (byFile ? o.file.split('/').pop() + ' · ' : '') + (o.score || I18N.t('vt.midi.lypick.piece.text', { n: o.n })) : o.name; lab.appendChild(inp); lab.appendChild(sp); list.appendChild(lab);
      });
      function chosen() { var c = list.querySelector('input:checked'); return c ? opts[+c.value] : null; }
      function end(o) {
        box.hidden = true; window.removeEventListener('keydown', key, true);
        go.removeEventListener('click', onGo); keep.removeEventListener('click', onKeep); box.removeEventListener('click', onBack);
        try { back.focus(); } catch (e) {}
        done(o);
      }
      function onGo() { end(chosen()); } function onKeep() { end(null); } function onBack(e) { if (e.target === box) end(null); }
      function key(e) {
        if (e.key === 'Escape') { e.stopPropagation(); end(null); }
        else if (e.key === 'Tab') {   /* kept inside the window: the chosen option, Cancel, Import */
          var ring = [list.querySelector('input:checked') || list.querySelector('input'), keep, go], at = ring.indexOf(document.activeElement);
          e.stopPropagation(); e.preventDefault(); ring[(at + (e.shiftKey ? ring.length - 1 : 1) + ring.length) % ring.length].focus();
        }
      }
      go.addEventListener('click', onGo); keep.addEventListener('click', onKeep); box.addEventListener('click', onBack);
      box.hidden = false; window.addEventListener('keydown', key, true);
      var sel = list.querySelector('input:checked'); if (sel) { sel.focus(); if (sel.scrollIntoView) sel.scrollIntoView({ block: 'nearest' }); }
    });
  }
  function importBytes(fname, raw, ly) {   /* ly: from lyImport ({ name, after: sentences to add under the tune }) */
      if (!OK_EXT.test(fname)) { say(I18N.t('vt.midi.choosefile.error'), true); return; }
      if (!ly && (LY_EXT.test(fname) || /\.zip$/i.test(fname)) && lyImport(fname, raw)) return;
      if (!ly && /\.zip$/i.test(fname) && !isZip(new Uint8Array(raw))) { say(I18N.t('vt.midi.lyerr.read.error'), true); return; }
      var name = ly ? ly.name : fname.replace(/\.(mid|midi|smf|musicxml|xml|mxl|zip)$/i, ''), id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      /* a file with the name of a kept import: replacing cannot be undone, so it is asked first (Trix, UX-PRINCIPLES):
         Replace or Cancel; Cancel leaves everything as it was */
      var old = kept.filter(function (k) { return k.fn ? k.fn === fname : k.name === name; }).map(function (k) { return k.id; });
      if (old.length) { askReplace(fname).then(function (yes) { if (yes) readIt(); }); return; }
      readIt();
      function readIt() {
      /* a .mxl is a zip: its score first (MusicXML, Trix) */
      (isZip(new Uint8Array(raw)) ? unzipScore(raw) : Promise.resolve(raw)).then(function (buf) {
        var i;
        try { i = addSong(name, buf, id); }   /* reading the file: only a failure here means it could not be read */
        catch (e) { if (!e.mine) console.error('MIDI import', e); say(e.mine ? e.message : 'This file could not be read.', true); return; }
        var prevI = +songSel.value;
        /* showing it: Trix saw "could not be read" for a file that then played fine after choosing another tune and
           back, so a slip here gets one more try, the same as choosing it again, and is logged for a fix. The list
           moves to the new tune only once it is shown; if both tries fail it goes back to the tune still on screen,
           so choosing the new one is a real change (Hermes F18) */
        try { load(i); songSel.value = i; if (ly && ly.after.length) sayMore(ly.after); }
        catch (e) {
          console.error('MIDI import: first load', e);
          try { load(i); songSel.value = i; }
          catch (e2) {
            console.error('MIDI import: second load', e2);
            songSel.value = prevI; try { load(prevI); } catch (e3) {}
            say('The tune was added, but it could not be shown. Choose it again from the list.', true); return;
          }
        }
        /* keeping it for next time; a failure here only means not kept (Hermes F17). MusicXML is kept compressed */
        var xml = looksXml(new Uint8Array(buf)) && typeof CompressionStream !== 'undefined';
        var before = kept.slice();   /* restored if saving fails, so a failed re-import never loses the earlier copy (Hermes F54) */
        (xml ? zip(buf).then(function (z) { return { b64: toB64(z), z: 'gz' }; }) : Promise.resolve({ b64: toB64(buf) })).then(function (rec) {
          /* the same file imported again replaces its old copy (Trix): one entry in the list, and a copy kept before
             1.44 (no fn, so the Fingerings footer named it without its extension) is renewed */
          keepIt(rec, old);   /* old: the copies the user agreed to replace (asked before reading) */
        }).catch(function (e) {
          console.error('MIDI import: keep', e);
          kept = before; saveKept();   /* the earlier copy, if any, stays (Hermes F54) */
          say('This file plays now, but there is no room to keep it for next time.', true);
        });
        function keepIt(rec, old) {
          kept = kept.filter(function (k) { return old.indexOf(k.id) < 0; });
          kept.push({ id: id, name: name, fn: fname, b64: rec.b64, z: rec.z });   /* fn: the file's own name, for the Fingerings footer */
          if (!saveKept()) throw new Error('no room');
          try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {}); } catch (e) {}   /* the browser keeps imports instead of clearing them when space runs short (Trix 1.57) */
          if (old.length) {
            songs = songs.filter(function (s) { return !s.kept || old.indexOf(s.kept) < 0; });
            var now = songs.map(function (s) { return s.kept; }).indexOf(id);
            options(); if (now >= 0) songSel.value = now;
            if (window.APP && APP.fgSync) APP.fgSync();
            /* said, not silent (Hermes F53): a different file with the same name also replaces the copy */
            say(window.I18N && I18N.lang === 'zh' ? '已替换之前导入的“' + fname + '”。' : 'Replaced the earlier copy of “' + fname + '”.');
          }
        }
      }).catch(function (e) { if (!e.mine) console.error('MIDI import: unzip', e); say(e.mine ? e.message : 'This file could not be read.', true); });
      }
  }

  /* the mixer: a small panel above the controls with Violin and Accompaniment sliders */
  var mixBtn = $('mpMix'), mixPop = $('mpMixPop'), volV = $('mpVolV'), volA = $('mpVolA'), volM = $('mpVolM');
  function mixUi() {
    var none = !song || !song.acc.length;
    /* a one-part tune (Trix): the accompaniment fader sits at 0 and is disabled; the violin's still works. The saved
       level is kept for tunes that have an accompaniment. */
    volV.value = Math.round(mix.v * 100); volA.value = none ? 0 : Math.round(mix.a * 100);
    volA.disabled = none; $('mpMixNone').hidden = !none;
    volM.value = Math.round(mix.m * 100);
    $('mpVolVOut').textContent = volV.value + '%'; $('mpVolAOut').textContent = volA.value + '%'; $('mpVolMOut').textContent = volM.value + '%';
    APP.board.soloVolume(mix.v);
    if (accBus) accBus.gain.setTargetAtTime(mix.a, accBus.context.currentTime, 0.03);
  }
  function setMixOpen(open) {
    mixPop.hidden = !open; mixBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (APP.fgxSync) APP.fgxSync();
    if (open) volV.focus();
  }
  /* vibrato on the player's long notes (Trix): off by default; a note gets it once it has sounded ~0.3 s */
  var vibBtn2 = $('mpVib'), pvib = false;
  try { pvib = localStorage.getItem('violin-midi-vib') === 'on'; } catch (e) {}
  function vibUi() { vibBtn2.setAttribute('aria-checked', pvib ? 'true' : 'false'); I18N.put($('mpVibTxt'), pvib ? 'vt.common.on.text' : 'vt.common.off.text'); if (APP.board.playerVib) APP.board.playerVib(pvib); }
  vibBtn2.addEventListener('click', function () { pvib = !pvib; try { localStorage.setItem('violin-midi-vib', pvib ? 'on' : 'off'); } catch (e) {} vibUi(); });
  vibUi();
  function saveMix() { try { localStorage.setItem('violin-midi-mix', JSON.stringify(mix)); } catch (e) {} }
  mixBtn.addEventListener('click', function (e) { e.stopPropagation(); setMixOpen(mixPop.hidden); });
  volV.addEventListener('input', function () { mix.v = volV.value / 100; mixUi(); saveMix(); });
  volA.addEventListener('input', function () { mix.a = volA.value / 100; mixUi(); saveMix(); });
  volM.addEventListener('input', function () { mix.m = volM.value / 100; mixUi(); saveMix(); });
  document.addEventListener('pointerdown', function (e) { if (!mixPop.hidden && !mixPop.contains(e.target) && !mixBtn.contains(e.target) && !(e.target.closest && e.target.closest('.fgx-mix'))) setMixOpen(false); }, true);
  mixPop.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.stopPropagation(); setMixOpen(false); owner(mixBtn, mixPop).focus(); } });
  /* A–B (Trix): repeat a passage, from bar A to the end of bar B, counting in each time round. Off until it is set
     in its panel; bars picked from lists (a scrolling wheel on phones); A empty = the beginning, B empty = the end;
     B at least one bar after A */
  var ab = null, abBtn = $('mpAB'), abPop = $('mpABPop'), selA = $('mpA'), selB = $('mpB');
  function abRange() {
    if (!ab || !song || !song.bars) return null;
    var bars = song.bars, aB = ab.a >= 0 && bars[ab.a] ? bars[ab.a].beat : 0, nx = ab.b >= 0 ? bars[ab.b + 1] : null;
    return { aB: aB, aT: song.beatSec(aB), eB: nx ? nx.beat : song.beats, eT: nx ? song.beatSec(nx.beat) : song.end };
  }
  /* the corner: the bar number, and from the second time round a repeated bar which time it is (Trix: "1 (2nd time)") */
  function cornerBar(b) {
    if (!b.rep || b.time < 2) return b.num;
    return window.I18N && I18N.lang === 'zh' ? b.num + '（第 ' + b.time + ' 遍）' : b.num + ' (' + b.time + (['', 'st', 'nd', 'rd'][b.time] || 'th') + ' time)';
  }
  document.addEventListener('i18n', function () { if (song && typeof scroll === 'function') scroll(); });
  function barLabel(b) {
    var zh = window.I18N && I18N.lang === 'zh';
    if (!b.rep) return b.num;
    return zh ? b.num + '（第 ' + b.time + ' 遍）' : b.num + ' (' + b.time + (['', 'st', 'nd', 'rd'][b.time] || 'th') + ' time)';
  }
  function fillAB() {
    var zh = window.I18N && I18N.lang === 'zh', bars = song ? song.bars : [];
    [selA, selB].forEach(function (sel, w) {
      sel.textContent = '';
      var o = document.createElement('option'); o.value = '-1'; o.textContent = w ? (zh ? '结尾' : 'End') : (zh ? '开头' : 'Beginning'); sel.appendChild(o);
      bars.forEach(function (b, i) { var q = document.createElement('option'); q.value = i; q.textContent = barLabel(b); sel.appendChild(q); });
    });
  }
  function limitB() {   /* B at least one bar after A */
    var a = +selA.value, last = song.bars.length - 1;
    Array.prototype.forEach.call(selB.options, function (o) { var v = +o.value; o.disabled = v >= 0 && v < a + 1; });
    if (+selB.value >= 0 && +selB.value < a + 1) selB.value = a + 1 <= last ? String(a + 1) : '-1';
  }
  function abUi() {
    abBtn.setAttribute('aria-pressed', ab ? 'true' : 'false');
    $('mpABOff').hidden = !ab;
    if (APP.fgxSync) APP.fgxSync();
    placeAB();
  }
  function placeAB() {   /* A and B marked on the score */
    Array.prototype.forEach.call(svg.querySelectorAll('.mp-abm'), function (el) { el.remove(); });
    var r = abRange();
    if (!r || !xAt) return;
    [[r.aB, 'A'], [r.eB, 'B']].forEach(function (m) {
      var d = document.createElement('div'); d.className = 'mp-abm'; d.style.left = (xAt(m[0]) - 14) + 'px'; d.textContent = m[1]; svg.appendChild(d);
    });
  }
  function setABOpen(open) {
    if (open && !song) return;
    abPop.hidden = !open; abBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (APP.fgxSync) APP.fgxSync();
    if (!open) return;
    setMixOpen(false);
    fillAB();
    selA.value = ab ? String(ab.a) : (song.bars.length ? '0' : '-1');   /* first and last bar (Trix) */
    selB.value = ab ? String(ab.b) : String(song.bars.length - 1);
    limitB();
    selA.focus();
  }
  abBtn.addEventListener('click', function (e) { e.stopPropagation(); setABOpen(abPop.hidden); });
  selA.addEventListener('change', limitB);
  $('mpABCancel').addEventListener('click', function () { setABOpen(false); owner(abBtn, abPop).focus(); });   /* nothing set: stays as it was (off) */
  /* a change of A–B pauses and moves to bar A (or the start when off); Play then counts in (Trix) */
  $('mpABOff').addEventListener('click', function () { ab = null; abUi(); setABOpen(false); pause(); seekTo(0); owner(abBtn, abPop).focus(); fgFlash('text', 'A–B off'); });
  $('mpABSet').addEventListener('click', function () {
    ab = { a: +selA.value, b: +selB.value };
    abUi(); setABOpen(false); owner(abBtn, abPop).focus();
    pause(); seekTo(abRange().aT);
    fgFlash('text', 'A–B on');
  });
  document.addEventListener('pointerdown', function (e) { if (!abPop.hidden && !abPop.contains(e.target) && !abBtn.contains(e.target) && !(e.target.closest && e.target.closest('.fgx-ab'))) setABOpen(false); }, true);
  abPop.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.stopPropagation(); setABOpen(false); owner(abBtn, abPop).focus(); } });
  /* the button a panel belongs to: the player's own, or the Fingerings floating one when it was opened there (Hermes F47) */
  function owner(btn, pop) { return pop.parentNode && pop.parentNode.classList.contains('fg-fitbar') ? document.querySelector(pop === abPop ? '.fgx-ab' : '.fgx-mix') || btn : btn; }
  document.addEventListener('i18n', function () { if (!abPop.hidden) { var a = selA.value, b = selB.value; fillAB(); selA.value = a; selB.value = b; limitB(); } });
  playBtn.addEventListener('click', function () { if (playing || counting) pause(); else play(); });
  $('mpStart').addEventListener('click', function () {
    var was = playing || counting, r = abRange();
    if (was) pause();
    seekTo(r ? r.aT : 0);   /* A–B on: back to bar A */
    if (was) play();   /* playing: start again with the count-in (Trix) */
  });
  loopBtn.addEventListener('click', function () {
    loop = !loop;
    try { localStorage.setItem('violin-midi-loop', loop ? 'on' : 'off'); } catch (e) {}
    ui();
    fgFlash('text', loop ? 'Loop on' : 'Loop off');
  });
  /* d: +-0.05 = the buttons and - / + keys, to the next multiple of 5 % (83 -> 85 or 80); +-0.01 = the arrow keys, 1 % (Trix) */
  var flashT = 0;
  function fgFlash(what, n) {   /* Fingerings only (Trix): 'play' / 'pause' icon, 'speed' = the new tempo and percentage, 'count' = the count-in's n */
    var el = $('fgFlash'); if (!el || !song || !(fgShown || (what === 'zoom' && paOn))) return;   /* the zoom % in Play-along's pages too */
    if (what === 'zoom') what = 'text';
    clearTimeout(flashT);
    el.classList.toggle('txt', what === 'speed' || what === 'text');
    el.classList.toggle('cnt', what === 'count');
    if (what === 'text') { el.textContent = n; el.hidden = true; void el.offsetWidth; el.hidden = false; flashT = setTimeout(function () { el.hidden = true; }, 1000); return; }   /* Loop / A–B on or off (Trix) */
    if (what === 'count') { el.textContent = n; el.hidden = true; void el.offsetWidth; el.hidden = false; flashT = setTimeout(function () { el.hidden = true; }, 1000); return; }
    el.innerHTML = what === 'play' ? '<svg viewBox="0 0 24 24"><path d="M8 5.5v13L19 12z"/></svg>' : what === 'pause' ? '<svg viewBox="0 0 24 24"><path d="M8 5.5v13M16 5.5v13"/></svg>'
      : tempoLbl(curBpm() * speed) + ' · ' + Math.round(speed * 100) + '%';
    el.hidden = true; void el.offsetWidth; el.hidden = false;   /* restart the fade */
    flashT = setTimeout(function () { el.hidden = true; }, 1000);
  }
  function setSpeed(d) {
    var pc = Math.round(speed * 100), st = Math.round(Math.abs(d) * 100), dir = d > 0 ? 1 : -1;
    pc = dir > 0 ? (Math.floor(pc / st) + 1) * st : (Math.ceil(pc / st) - 1) * st;
    speed = Math.max(0.5, Math.min(1.5, pc / 100)); ui(); fgFlash('speed'); if (playing) { accStop(); accStart(); } }   /* notes under way take the new speed (Hermes R20.2) */   /* 5 % steps (Trix) */
  $('mpSlower').addEventListener('click', function () { setSpeed(-0.05); });
  /* keyboard (Trix): Space plays / pauses, - and + (or =, and the number pad's) change the speed 5 %; only while
     the player shows, not while typing or with a window open; Space never also presses the focused button */
  var spaceKey = false;
  function keyOk(e) {
    if (!(shown || fgShown || paOn) || e.ctrlKey || e.metaKey || e.altKey) return false;
    if (paOn && (paTake || e.key === ' ' || e.code === 'Space')) return false;   /* Play-along: the speed keys outside a take (Trix); a take drives the player, and Space has no button there */   /* Fingerings plays the same player (Trix) */
    var t = e.target, tag = t && t.tagName;
    if (tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return false;
    if (tag === 'INPUT' && !/^(range|button|checkbox)$/i.test(t.type)) return false;
    var open = Array.prototype.some.call(document.querySelectorAll('[role="dialog"], [role="menu"], .sheet, #coach'), function (d) { return !d.hidden && d.getClientRects().length > 0; });   /* fixed windows have no offsetParent */
    return !open;
  }
  document.addEventListener('keydown', function (e) {
    if (!keyOk(e)) return;
    if (e.key === ' ' || e.code === 'Space') {
      e.preventDefault(); e.stopPropagation();
      if (!e.repeat) {
        spaceKey = true;
        if (fgShown && !shown) bg = true;   /* started on the Fingerings page: it stops when leaving both tools */
        if (playing || counting) pause(); else play();
        fgFlash(playing || counting ? 'play' : 'pause');
      }
    } else if (e.key === '-' || e.key === '_' || e.code === 'NumpadSubtract') { e.preventDefault(); setSpeed(-0.05); }
    else if (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd') { e.preventDefault(); setSpeed(0.05); }
    else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !(e.target && e.target.type === 'range') && !(window.APP && APP.onTV && APP.onTV())) {   /* a TV remote's ← → move between buttons (Trix, 2026-12-15) */
      e.preventDefault(); setSpeed(e.key === 'ArrowLeft' ? -0.01 : 0.01); }   /* 1 % steps (Trix); a slider with focus keeps its arrows */
  }, true);
  document.addEventListener('keyup', function (e) {   /* a focused button would click on Space's keyup */
    if (spaceKey && (e.key === ' ' || e.code === 'Space')) { spaceKey = false; e.preventDefault(); e.stopPropagation(); }
  }, true);
  $('mpFaster').addEventListener('click', function () { setSpeed(0.05); });
  seek.addEventListener('input', function () { if (song) seekTo(seek.value / 1000 * song.end); });
  var seekDrag = false;
  seek.addEventListener('pointerdown', function () { seekDrag = true; });
  ['pointerup', 'pointercancel', 'blur'].forEach(function (ev) { (ev === 'blur' ? seek : window).addEventListener(ev, function () { seekDrag = false; }, true); });
  /* paused (or not started): tap a note on the score to jump there and see its fingering on the board; Play
     carries on from that note (Trix). The nearest note to the tap, within 28 px sideways. */
  scoreEl.addEventListener('click', function (e) {
    if (!song || playing || counting) return;
    var best = -1, bd = 28;
    noteEls.forEach(function (el, k) {
      if (!el) return;
      var r = lrect(el); if (!r.width) return;   /* in a hidden section */
      var d = Math.abs(r.left + r.width / 2 - (fsRot ? e.clientY : e.clientX)); if (d < bd) { bd = d; best = k; }   /* the page drawn turned: across is down the screen */
    });
    if (best < 0) return;
    var t = song.notes[best].t;
    if (t < 0.01) { seekTo(0); showAt(true); }   /* the first note: stay at the top (the count-in still comes), but show it */
    else seekTo(t + 0.001);   /* just inside the note, so it shows lit and resumes sounding */
  });
  document.addEventListener('visibilitychange', function () { if (document.hidden && (playing || counting)) pause(); });
  window.addEventListener('resize', scroll);
  if (APP.busy) APP.busy.push(function () { return playing || counting; });   /* playing along counts as practice time */

  /* the board fits below the app bar, the score and the controls */
  function topH() {
    var a = document.querySelector('.appbar'), h = (a ? a.offsetHeight + 10 : 0) + top.offsetHeight + 20 + Math.max(0, bar.offsetHeight - 64);
    if (paOn && paView !== 'pages') { var v = document.getElementById('view-playalong'); if (v) h += v.offsetHeight + 12; }   /* Play-along's own bar above, the pill below: the board fits the window as in the player (Trix) */
    return h;
  }   /* + the board's own margin and padding */
  function reach() {   /* semitones above the open string, on the string the board plays each note on */
    /* the board ends at the highest finger the tune uses (Trix: Twinkle only needs the 3rd finger, so the 3rd
       finger sits near the bottom edge and the rows spread out): in 1st position the 1st finger is 1-2 semitones
       up, the 2nd 3-4, the 3rd 5-6, the 4th 7; above that, the tune's highest note. At least the 2nd finger. */
    var top = 0;
    if (song) song.notes.forEach(function (n) { if (n.si >= 0) top = Math.max(top, n.m - OPEN[n.si]); });
    return top <= 4 ? 4 : top <= 6 ? 6 : top;
  }
  /* the tune's key from its key signature: a minor key has the notes of its relative major (natural minor), as on
     the fingerboard; those notes show pale in their string colour (Trix) */
  var boardBeat = 0, boardKey = null;   /* the key the fingerboard shows: the one at the playhead */
  function keyNow() { return song && song.keyAt ? song.keyAt(boardBeat) : { sf: song ? song.sf : 0, minor: !!(song && song.minor) }; }
  function keySet() {
    if (!song) return null;
    var kn = keyNow(), root = ((kn.sf * 7) % 12 + 12) % 12, set = {};
    [0, 2, 4, 5, 7, 9, 11].forEach(function (i) { set[(root + i) % 12] = true; });
    set.tonic = kn.minor ? (root + 9) % 12 : root;   /* the key note, ringed as on the fingerboard */
    set.minor = kn.minor;   /* so Just intonation tunes to the tune's key, not the fingerboard's */
    /* colour key notes as high up the strings as the tune plays (Trix) */
    set.top = 7;   /* at least 1st position's 4th finger on every string; higher if the tune goes higher, the same on all four (Trix) */
    song.notes.forEach(function (n) { if (n.si >= 0) set.top = Math.max(set.top, n.m - OPEN[n.si]); });
    return set;
  }
  function fit() { var kn = keyNow(); boardKey = kn.sf + (kn.minor ? 'm' : ''); APP.board.player(true, topH, reach(), keySet(), kn.sf < 0, full ? fsBox : null); scroll(); placeFull(); pvPlace(); }
  /* the Full screen button sits in the fingerboard's bottom-right corner (Trix): next to the board (not inside it,
     which scrolls and, in full screen, is turned), placed from the board's box */
  var stageEl = document.querySelector('#view-board .stage');
  stageEl.parentNode.insertBefore($('mpFull'), stageEl.nextSibling);
  function placeFull() {
    var b = $('mpFull'), st = b.style;
    if (full) { var x = fsBox(); st.left = (x.L + x.W - 46) + 'px'; st.top = (x.T + x.H - 46) + 'px'; return; }
    st.left = (stageEl.offsetLeft + stageEl.offsetWidth - 46) + 'px'; st.top = (stageEl.offsetTop + stageEl.offsetHeight - 46) + 'px';
  }
  window.addEventListener('resize', function () { if (shown) setTimeout(placeFull, 0); });
  /* full screen (Trix): the score takes the whole width and the fingerboard turns a quarter turn anticlockwise to
     fill the room between the score and the controls, every note in view (no scrolling). The browser's own full
     screen too where there is one (not on iPhone, where the page alone rearranges). */
  var full = false, fsShort = false, fsRot = false, fullBtn = $('mpFull'), shellEl = document.getElementById('shell') || document.body;
  /* a phone (Trix): full screen is sideways. Android turns the screen (Chrome: an orientation lock; the Android app:
     its VTApp bridge); where nothing can turn it (iPhone) the page itself is drawn a quarter turn clockwise while
     the phone is upright, to be read with the phone on its side. Leaving full screen goes back upright. */
  function phone() { return Math.min(screen.width || 0, screen.height || 0) < 600 && !(window.APP && APP.onTV && APP.onTV()); }   /* a 1080p TV is 540 px high, but no phone: it stays as it is (Trix, 2026-12-15) */
  /* a box in the shell's own (unturned) coordinates: what fixed elements inside the turned shell are placed by */
  function lrect(el) {
    var r = el.getBoundingClientRect();
    if (!fsRot) return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    var vw = innerWidth;
    return { left: r.top, right: r.bottom, top: vw - r.right, bottom: vw - r.left, width: r.height, height: r.width };
  }
  /* where an element sits in the page's own frame, from offsets (not the screen): the same whether or not the page
     is drawn turned (an iPhone put the board beside the score, not under it, with screen boxes) */
  function lpos(el) {
    var x = 0, y = 0, e = el;
    while (e && e !== shellEl) { x += e.offsetLeft; y += e.offsetTop; e = e.offsetParent; }
    if (e !== shellEl) { x -= window.pageXOffset || 0; y -= window.pageYOffset || 0; }   /* not turned: the page's own frame is the screen */
    else if (fsRot) { x += shellEl.clientLeft; y += shellEl.clientTop; }
    return { left: x, top: y };
  }
  function fsBox() {
    var sp = lpos(scoreEl), sw = scoreEl.offsetWidth, sh = scoreEl.offsetHeight;
    var pageW = fsRot ? innerHeight : (document.documentElement.clientWidth || innerWidth), pageH = fsRot ? innerWidth : innerHeight;
    var L = sp.left, T = sp.top + sh + 10;   /* the score's own left and right edges (Trix: the right sides lined up) */
    return { L: L, T: T, W: Math.max(160, Math.min(sw, pageW - L)), H: Math.max(60, pageH - bar.offsetHeight - 10 - T) };
  }
  function fsEl() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
  /* the phone apps (Android: window.VTApp; iPhone: webkit.messageHandlers.vt): true if there was one to ask */
  function appCall(name, val) {
    var done = false;
    try { if (window.VTApp && VTApp[name]) { VTApp[name](val); done = true; } } catch (e) {}
    try { if (window.webkit && webkit.messageHandlers && webkit.messageHandlers.vt) { var m = {}; m[name] = val; webkit.messageHandlers.vt.postMessage(m); done = true; } } catch (e) {}
    return done;
  }
  var sideLocked = false;   /* the screen is held sideways by us: turning the phone cannot leave, so the button stays */
  function lockSide(on) {
    if (!on) sideLocked = false;
    if (appCall('landscape', !!on) && on) sideLocked = true;   /* the Android / iPhone app turns the screen itself */
    try {
      var so = screen.orientation;
      if (!so) return;
      if (on && so.lock) { var p = so.lock('landscape'); if (p && p.then) p.then(function () { if (full) { sideLocked = true; fsCheck(); } }, function () {}); }
      else if (!on && so.unlock) so.unlock();
    } catch (e) {}
    fsCheck();
  }
  /* Exit with a phone still on its side (Trix): the page goes back to its upright layout, drawn turned to match the
     phone (the browser cannot turn the screen), so it reads once the phone is upright; turned sideways again, full
     screen again. upRot: the quarter turn the page is drawn at (-90 or 90), 0 when not */
  var upRot = 0;
  APP.vh = function () { return upRot ? innerWidth : innerHeight; };
  function setUp(a) {
    upRot = a;
    var st = shellEl.style;
    shellEl.classList.toggle('mp-up-rot', !!a); document.documentElement.classList.toggle('mp-fs-on', !!a || full);
    if (a) {
      st.width = innerHeight + 'px'; st.height = innerWidth + 'px';
      st.transform = a < 0 ? 'translateY(' + innerHeight + 'px) rotate(-90deg)' : 'translateX(' + innerWidth + 'px) rotate(90deg)';
    } else st.width = st.height = st.transform = '';
    if (shown) { fit(); setTimeout(fit, 0); }
  }
  function sideTurn() {   /* the quarter turn that keeps the page upright on a phone on its side: turned counter-clockwise (90), its top is on the left */
    var o = window.orientation; if (o === undefined && screen.orientation) o = screen.orientation.angle === 270 ? -90 : screen.orientation.angle;
    return o === -90 ? 90 : -90;
  }
  /* sideways is the fingerboard's alone (Trix, 2026-12-26: "only allow ... rotating during the fingerboard view. Other view like 3D or
     waterfall do not allow locked rotate"; "same as play along"): the player's view, the waterfall and Play-along's Pages stay upright. The
     phone apps hold them upright themselves (rotate false); a browser cannot, so the page is drawn turned against the phone, as after
     full screen is left sideways. Back on the fingerboard while sideways: full screen, as turning the phone there does */
  function turnOk() { return paOn ? paView === 'live' : !pvOn && !wfOn; }
  var upHold = false;
  function holdUpright() {
    if (!phone() || !(shown || paOn)) return;
    if (innerWidth <= innerHeight) { upHold = false; return; }
    if (turnOk()) { if (upHold) { upHold = false; setUp(0); if (shown && !full) setFull(true, true); } return; }
    if (full) setFull(false);
    if (!upRot) setUp(sideTurn()); upHold = true;
  }
  var fsAuto = false;   /* entered by turning the phone: no lock, so turning it upright again can leave */
  /* fit now and again while the screen settles: a phone turning, or the browser going full screen, reports its new
     size late (Trix: turned into full screen on an iPhone, the board did not fill the width) */
  var refitT = [];
  function refitSoon() {
    refitT.forEach(clearTimeout); refitT = [];
    fit(); requestAnimationFrame(function () { if (shown) { APP.board.relayout(); scroll(); placeFull(); } });
    [120, 300, 600, 1000, 1600].forEach(function (ms) { refitT.push(setTimeout(function () { if (shown) { fsCheck(); APP.board.relayout(); scroll(); placeFull(); } }, ms)); });   /* sizes only: a full redraw each time flashed the key notes (Trix) */
  }
  function setFull(on, auto) {
    if (on === full) return;
    full = on; fsAuto = !!(on && auto);
    shellEl.classList.toggle('mp-fs', on); document.documentElement.classList.toggle('mp-fs-on', on);
    fullBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    I18N.put(fullBtn, on ? 'vt.midi.exitfullscreen.button.aria' : 'vt.midi.fullscreen.button.aria', null, 'aria'); I18N.put(fullBtn, on ? 'vt.midi.exitfullscreen.button.title' : 'vt.midi.fullscreen.button.title', null, 'title');
    var de = document.documentElement;
    try {
      if (on && !fsEl()) {
        var r = auto ? null : (de.requestFullscreen || de.webkitRequestFullscreen || function () {}).call(de);   /* the browser's own full screen needs a tap */
        if (auto) {} else if (phone()) { if (r && r.then) r.then(function () { if (full) lockSide(true); }, function () { if (full) lockSide(true); }); else lockSide(true); }   /* Chrome locks only once full screen */
      } else if (!on) {
        if (phone()) lockSide(false);
        if (fsEl()) { var x = (document.exitFullscreen || document.webkitExitFullscreen).call(document); if (x && x.catch) x.catch(function () {}); }
      }
    } catch (e) {}
    window.scrollTo(0, 0);
    if (!on && phone() && innerWidth > innerHeight) setUp(sideTurn());   /* phone turned counter-clockwise (90): its top is on the left */
    if (on && upRot) setUp(0);
    fsCheck();
    scroll();
    if (shown) refitSoon();
    if (paOn) paFullSwap();   /* Play-along: the pill steps aside, Exit stays on the board (Hermes F94) */
  }
  function fsCheck() {
    if (upRot && (innerWidth <= innerHeight || full)) setUp(0);   /* turned upright (or full screen again): the real upright page */
    var rot = full && phone() && innerWidth < innerHeight;   /* still upright: draw the page turned */
    if (rot !== fsRot) { fsRot = rot; shellEl.classList.toggle('mp-fs-rot', rot); }
    if (rot) { shellEl.style.setProperty('--rw', innerHeight + 'px'); shellEl.style.setProperty('--rh', innerWidth + 'px'); }
    var sh = full && (rot ? innerWidth : innerHeight) < 560;   /* a phone on its side: the compact layout */
    if (sh !== fsShort) { fsShort = sh; shellEl.classList.toggle('mp-fs-short', sh); }
    scroll();
  }
  /* a phone in the player (Trix): turned sideways, full screen by itself; turned upright, back out */
  var wasSide = innerWidth > innerHeight;
  function turned() {
    var side = innerWidth > innerHeight;
    if (side === wasSide) return;
    wasSide = side;
    if (!shown || !phone()) return;
    if (side && !full && turnOk()) setFull(true, true);   /* not from the player's view: turning sideways is the fingerboard's (Trix) */
    else if (!side && full) setFull(false);
  }
  fsCheck();
  function onResize() { turned(); fsCheck(); holdUpright(); if (full && shown) refitSoon(); }
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', function () { setTimeout(onResize, 250); });
  if (window.visualViewport) visualViewport.addEventListener('resize', function () { if (full && shown) refitSoon(); });
  fullBtn.addEventListener('click', function () { setFull(!full); });
  ['fullscreenchange', 'webkitfullscreenchange'].forEach(function (ev) {
    document.addEventListener(ev, function () { if (!fsEl() && full) setFull(false); else if (shown) setTimeout(fit, 50); });   /* left with Esc or Back */
  });
  APP.midiFullExit = function () { if (!full) return false; setFull(false); return true; };   /* the Android app's Back key (APP.back) */
  APP.midiSong = function () { return song; };   /* for tests: the tune on screen */
  APP.midiPlaying = function () { return !!(playing || counting); };   /* a tune is playing or counting in (the Fingerings tour waits: Trix) */
  /* ---------- Fingerings (指法谱, Trix): the violin part with the app's fingerings, on A4 pages and as a PDF.
     Same tune list, reader, planner and drawing as the player (scoreItems): the long line is cut at bar lines
     into systems, each system justified by widening its note spacing (a second drawing pass, so nothing is
     stretched), systems stacked on pages. The preview is the PDF: printing shows these same pages. */
  var fgSel = $('fgSong'), fgPages = $('fgPages'), fgMsg = $('fgMsg'), fgPdf = $('fgPdf'), fgShown = false, fgDirty = true, fgHtml = '', fgNote = '';
  /* the pages' note size (Trix 1.57, a reader's request for weaker eyes): Small is the size the pages always had; Medium and
     Large draw the score bigger on the same A4 page, so fewer bars fit a line and there are more pages (the PDF too) */
  var PG_SIZES = { small: 0.62, medium: 0.78, large: 0.95 }, PG_SIZE = 'medium', PG_DRAWN = 'medium';   /* auto (the default, Trix): Small, or bigger for a piece shorter than a page; PG_DRAWN: the size drawn */
  try { var sz0 = localStorage.getItem('violin-fg-size'); if (PG_SIZES[sz0]) PG_SIZE = sz0;   /* 'auto' (a test build before 1.57, removed by Trix): Medium */ } catch (e) {}
  var PG_W = 794, PG_H = 1123, PG_M = 57, PG_K = PG_SIZES[PG_SIZE], SYS_H = BOT + 46 + nmH(), FG_IND = 60;   /* FG_IND: the first system's indent, in score units (~10 mm) */   /* A4 at 96 px per inch, 15 mm margins; score at 64 % (a 5.8 mm staff) */
  var fgBusyEl = null, fgSzPend = false;
  function fgBusy(on) {   /* 'Updating the note size…' over the pages while they are laid out again */
    if (!fgBusyEl) { fgBusyEl = document.createElement('div'); fgBusyEl.className = 'fg-busy'; fgBusyEl.setAttribute('role', 'status'); fgBusyEl.hidden = true; document.body.appendChild(fgBusyEl); }
    if (on) fgBusyEl.innerHTML = '<i aria-hidden="true"></i>' + (window.I18N && I18N.lang === 'zh' ? '正在调整音符大小…' : 'Updating the note size…');
    fgBusyEl.hidden = !on;
  }
  APP.fgSize = function (sz) {   /* Small / Medium / Large: re-lays the pages, keeps the place */
    if (sz === 'drawn') return song && fgShown ? PG_DRAWN : PG_SIZE;
    if (sz === undefined || !PG_SIZES[sz] || sz === PG_SIZE) return PG_SIZE;
    PG_SIZE = sz; PG_K = PG_SIZES[sz]; try { localStorage.setItem('violin-fg-size', sz); } catch (e) {}
    if (APP.fgLvUi) APP.fgLvUi();
    fgDirty = true;
    if (song && fgShown) {
      /* laying the pages out again takes a moment on a phone (Trix): a notice shows first, the work starts once it is drawn */
      fgBusy(true);
      if (fgSzPend) return PG_SIZE;   /* taps in quick succession: one re-draw, at the size reached */
      fgSzPend = true;
      requestAnimationFrame(function () { setTimeout(function () {
        fgSzPend = false;
        var h0 = fgPages.scrollHeight, f = h0 ? -fgPages.getBoundingClientRect().top / h0 : 0;   /* how far down the pages the window is, kept as a share */
        try { fgRender(); if (APP.paRedraw) APP.paRedraw(); } finally { fgBusy(false); }
        if (h0 && f > 0) window.scrollTo(0, fgPages.getBoundingClientRect().top + window.scrollY + f * fgPages.scrollHeight);
      }, 30); });
    }
    return PG_SIZE;
  };
  function fgOptions() { if (!fgSel) return; fgSel.innerHTML = songSel.innerHTML; fgSel.value = songSel.value; }
  /* the fingerings-shown drop-downs (Trix): in the Fingerings page's floating controls and in the MIDI player's bar
     next to A–B; Settings has the same choice. All of them set APP.fgLevel and follow it */
  (function () {
    var GLYPH = { 'pitch-oct': 'A<sub class="oc">4</sub>', 'sol-oct': 'La<sub class="oc">4</sub>', pitch: 'A', sol: 'La', full: '123', medium: '1·3', minimum: '1' }, uis = [];
    function setup(btnId, menuId, glyphId) {
      var btn = $(btnId), menu = $(menuId); if (!btn || !menu) return;
      var all = Array.prototype.slice.call(menu.querySelectorAll('button'));
      function shown() { return all.filter(function (b) { return b.offsetParent !== null; }); }   /* the size items show only over pages */
      var items = all;
      function ui() {
        var lv = APP.fgLevel(); if (!menu.querySelector('[data-lv="' + lv + '"]')) lv = 'full';   /* the player's menu has no Names levels: its strip shows them as Full */
        var sz = APP.fgSize(), zh = window.I18N && I18N.lang === 'zh';
        all.forEach(function (b) { b.setAttribute('aria-checked', (b.dataset.lv ? b.dataset.lv === lv : b.dataset.sz === sz) ? 'true' : 'false'); });
        var lab;
        $(glyphId).innerHTML = GLYPH[lv];
        lab = (zh ? '显示的指法：' : 'Fingerings shown: ') + (zh ? { 'pitch-oct': '全部＋音名＋八度', 'sol-oct': '全部＋唱名＋八度', pitch: '全部＋音名', sol: '全部＋唱名', full: '全部', medium: '中等', minimum: '最少' } : { 'pitch-oct': 'Full + pitch + octave', 'sol-oct': 'Full + solfège + octave', pitch: 'Full + pitch', sol: 'Full + solfège', full: 'Full', medium: 'Medium', minimum: 'Minimum' })[lv];
        btn.setAttribute('aria-label', lab); btn.title = lab;
      }
      function open(on, focusIt) {
        menu.hidden = !on; btn.setAttribute('aria-expanded', on ? 'true' : 'false');
        if (on && focusIt) { var v = shown(); (v.filter(function (b) { return b.getAttribute('aria-checked') === 'true'; })[0] || v[0]).focus(); }
      }
      btn.addEventListener('click', function (e) { e.stopPropagation(); open(menu.hidden, true); });
      items.forEach(function (b, i) {
        b.addEventListener('click', function (e) { e.stopPropagation(); if (b.dataset.sz) APP.fgSize(b.dataset.sz); else APP.fgLevel(b.dataset.lv); open(false); btn.focus(); });
        b.addEventListener('keydown', function (e) {
          var d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
          if (d) { e.preventDefault(); e.stopPropagation(); var v = shown(), k = v.indexOf(b); v[(k + d + v.length) % v.length].focus(); }
          else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); open(false); btn.focus(); }
          else if (e.key === ' ' || e.key === 'Enter') e.stopPropagation();   /* not the player's Space = play */
        });
      });
      document.addEventListener('pointerdown', function (e) { if (!menu.hidden && !menu.contains(e.target) && !btn.contains(e.target)) open(false); }, true);
      uis.push(ui); ui();
    }
    APP.fgLvUi = function () { uis.forEach(function (f) { f(); }); };
    setup('fgLvBtn', 'fgLvMenu', 'fgLvGlyph');
    setup('mpLvBtn', 'mpLvMenu', 'mpLvGlyph');
    /* the note-size button (Trix 1.57): no menu; each press goes Small -> Medium -> Large -> Small. The note drawn on it
       is small, medium or large; its label names the size */
    ['fgSzBtn', 'paSzBtn'].forEach(function (id) {
      var btn = $(id); if (!btn) return;
      function ui() {
        var sz = APP.fgSize(), zh = window.I18N && I18N.lang === 'zh';
        btn.dataset.sz = sz;
        var lab = (zh ? '音符大小：' : 'Note size: ') + (zh ? { small: '小', medium: '中', large: '大' } : { small: 'Small', medium: 'Medium', large: 'Large' })[sz];
        btn.setAttribute('aria-label', lab); btn.title = lab;
      }
      btn.addEventListener('click', function (e) { e.stopPropagation(); APP.fgSize({ small: 'medium', medium: 'large', large: 'small' }[APP.fgSize()]); });
      uis.push(ui); ui();
    });
    document.addEventListener('i18n', function () { APP.fgLvUi(); });
  })();
  function fgSync() { if (APP.trSync) APP.trSync(); fgOptions(); var cur = songs[+songSel.value]; $('fgDel').hidden = !(cur && cur.kept); fgDirty = true; if (APP.fgReset) APP.fgReset(); if (fgShown) fgRender(); }
  var fgT = 0;
  APP.fgSync = function () { clearTimeout(fgT); fgT = setTimeout(fgSync, 0); };   /* after the caller has set the list's value (an import selects its tune after loading it) */
  /* the exported PDF's name (Trix): the tune as the list shows it (never an import's file name), a hyphen and the part
     ("卡农 - 小提琴", "Canon - Violin"); characters a file system refuses become spaces, at most 80 characters */
  function fgFileName() {
    var i = +songSel.value, s = songs[i], o = songSel.options[songSel.selectedIndex], zh = window.I18N && I18N.lang === 'zh';
    var base = ((s ? (s.kept ? s.title : (o ? o.textContent : s.title)) : '') || '').trim() || (zh ? '小提琴分谱' : 'Violin part');
    var clean = function (t) { return t.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80).trim(); };
    return clean(base + ' - ' + (zh ? '小提琴' : 'Violin')) || (zh ? '小提琴分谱' : 'Violin part');
  }
  APP.fgFileName = fgFileName;   /* tests */
  function esc(t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }
  function fgLayout(sg) {
    SYS_H = BOT + 46 + nmH(sg);   /* room for the names row: a line per note of the piece's biggest chord */
    /* the first system has clef, key and time; later ones only clef and key (Trix: no 4/4 on every line), so
       their music starts further left and they hold more */
    var r1 = scoreItems(sg, { barsOnly: true, paged: true }), hw = r1.X0 - 12, hwK = 52 + r1.nMax * 10.5, line = (PG_W - 2 * PG_M) / PG_K - 4, bars = r1.bars, sys = [], a = 0;
    function avail(i) { return i === 0 ? line - hw - FG_IND : line - hwK; }   /* the first system is indented too (首行缩进, Trix) */
    /* line breaks chosen together (as engraving programs do), not line by line: the set of breaks whose lines need
       the least stretching or squeezing, so a short bar is not stranded alone before a very wide one (Trix:
       Winter's bars 11 and 16). A line's cost grows with how far its spacing is from natural; squeezing below 55 %
       is allowed only for a single bar wider than a line; the last line may stay short; each line costs a little,
       so fewer lines (and pages) win a tie */
    /* the bars printed (Trix: as the score writes them): each written bar once, at its first time through; the
       repeats are shown with repeat signs and ending brackets instead of the music twice. A MIDI file (no written
       bars) prints everything, as before */
    var K = [], seenMi = {}, lastKey = null;
    for (var k0 = 0; k0 < bars.length - 1; k0++) {
      var bo0 = sg.barAt ? sg.barAt(bars[k0].beat + 1e-3) : null, key = bo0 && bo0.mi !== undefined ? 'm' + bo0.mi : 'b' + k0;
      if (!seenMi[key]) { seenMi[key] = 1; K.push(k0); lastKey = key; }
      else if (K.length && K[K.length - 1] === k0 - 1 && key === lastKey) K.push(k0);   /* a second grid step inside the same printed bar (Hermes F63: it split the line there) */
    }
    var PW = [0], FX = [0]; K.forEach(function (k, i) { PW[i + 1] = PW[i] + bars[k + 1].x - bars[k].x; FX[i + 1] = FX[i] + (bars[k].fx || 0); });
    function bw(i) { return bars[K[i] + 1].x - bars[K[i]].x; }
    var B = K.length, best = [0], from = [];
    function lineCost(a, b) {
      var w = PW[b] - PW[a], fixed = 12 * (b - a) + 4 + FX[b] - FX[a], g = (avail(a === 0 ? 0 : 1) - fixed) / Math.max(1, w - fixed);
      /* several bars squeezed below 75 %: fingerings crowd (Trix: Winter bar 14); but a short bar (under a third of
         the line) may join one dense bar down to 62 %, rather than sit alone on a line (Trix: Winter bar 16) */
      var shortPair = b === a + 2 && Math.min(bw(a), bw(a + 1)) < avail(a === 0 ? 0 : 1) / 3;
      if (g < (shortPair ? 0.62 : 0.75) && b > a + 1) return Infinity;
      if (g < 0.55) return b === a + 1 ? 1e6 : Infinity;
      if (b === B && g >= 1) return 0;
      if (g > 2.5) return 400 + (g - 2.5) * 100;
      return (g - 1) * (g - 1) * (g < 1 ? 300 : 100);   /* squeezing costs three times stretching: crowded fingerings read worse than air */
    }
    for (var e = 1; e <= B; e++) {
      best[e] = Infinity;
      for (var st = e - 1; st >= 0; st--) {
        var c = lineCost(st, e);
        if (c === Infinity) break;   /* more bars only make it tighter */
        if (best[st] + c + 8 < best[e]) { best[e] = best[st] + c + 8; from[e] = st; }
      }
    }
    for (var e2 = B; e2 > 0; e2 = from[e2]) sys.unshift([from[e2], e2]);
    var gains = sys.map(function (q, i) {
      var w = PW[q[1]] - PW[q[0]], fixed = 12 * (q[1] - q[0]) + 4 + FX[q[1]] - FX[q[0]];
      if (i === sys.length - 1 && w < avail(i) * 0.75) return 1;   /* a short last system stays at its natural width */
      /* justified: widened to fill the line, or tightened (to 55 %) when one dense bar is wider than the line on its
         own (Trix: Winter's semiquaver bars ran off the page); a line that would need more than 2.5 x keeps its
         natural width rather than spreading a few notes across the page */
      var g = (avail(i) - fixed) / Math.max(1, w - fixed);
      return g > 2.5 ? 1 : Math.max(0.55, g);
    });
    var gb = []; sys.forEach(function (q, si) { for (var i = q[0]; i < q[1]; i++) gb.push([bars[K[i]].beat, bars[K[i] + 1].beat, gains[si]]); });
    var r = scoreItems(sg, { paged: true, gain: function (b) { for (var i = 0; i < gb.length; i++) if (b >= gb[i][0] - 1e-6 && b < gb[i][1] - 1e-6) return gb[i][2]; return 1; } });
    /* each system as pieces of the line: runs of bars that follow each other in the music */
    sys = sys.map(function (q) {
      var P = [];
      for (var i = q[0]; i < q[1]; i++) {
        if (P.length && P[P.length - 1][1] === K[i]) P[P.length - 1][1] = K[i] + 1;
        else P.push([K[i], K[i] + 1]);
      }
      return P;
    });
    r.sys = sys; r.hw = hw; r.hwK = hwK; r.items.sort(function (p, q) { return p[0] - q[0]; });
    return r;
  }
  /* a repeat sign at x: dir 1 forward (thick, thin, dots to the right), -1 backward (dots, thin, thick) */
  function repSign(x, dir) {
    var th = dir > 0 ? x : x - 3.5, tn = dir > 0 ? x + 6.5 : x - 6.5, dx = dir > 0 ? x + 11 : x - 11;
    return '<rect class="fg-rpt" x="' + th.toFixed(1) + '" y="' + Y0 + '" width="3.5" height="' + (4 * S) + '"/>' +
      '<path class="bl" d="M' + tn.toFixed(1) + ' ' + Y0 + 'V' + (Y0 + 4 * S) + '"/>' +
      '<circle class="fg-rpt" cx="' + dx.toFixed(1) + '" cy="' + (Y0 + 1.5 * S) + '" r="1.9"/><circle class="fg-rpt" cx="' + dx.toFixed(1) + '" cy="' + (Y0 + 2.5 * S) + '" r="1.9"/>';
  }
  function fgSystem(sg, r, si, firstOnPage, id, ceil) {   /* ceil: the highest numeral baseline allowed (under a page header) */
    var P = r.sys[si], q = [P[0][0], P[P.length - 1][1]], xa = r.bars[q[0]].x, xb = r.bars[q[1]].x, hw = si === 0 ? r.hw : r.hwK, out = [], lines = '';
    var wide = hw + P.reduce(function (t, p) { return t + r.bars[p[1]].x - r.bars[p[0]].x; }, 0);
    for (var j = 0; j < 5; j++) lines += '<path class="sl" d="M0 ' + (Y0 + j * S) + 'H' + wide + '"/>';
    var bo = sg.barAt ? sg.barAt(r.bars[q[0]].beat + 1e-3) : null;
    out.push(lines, CLEF, (si === 0 ? r.head : r.headAt(r.bars[q[0]].beat + 1e-3, false)).join(''));   /* the time signature on the first system only; a later one: its first bar's key (a change there is shown here, as printed music does, not again after the bar line) */
    if (si === 0) {   /* the tempo over the middle of the first bar (Trix), above anything there: fingerings, bowings, a position numeral */
      var bEnd = r.bars[q[0] + 1] ? r.bars[q[0] + 1].x : xb, ty = Y0 - 24;
      r.tops.forEach(function (t) { if (t[0] > xa && t[0] < bEnd) ty = Math.min(ty, t[1] - 6); });
      r.passages.forEach(function (p) { if (p.x0 > xa - 30 && p.x0 < bEnd) ty = Math.min(ty, p.y - 22); });
      /* over the first note of the first bar, starting at it (Trix); a bar with no notes: over its middle */
      var firstX = null; r.tops.forEach(function (t) { if (t[0] > xa && t[0] < bEnd && (firstX === null || t[0] < firstX)) firstX = t[0]; });
      var tx0 = firstX === null ? hw + (bEnd - xa) / 2 : hw + (firstX - xa) - 6;
      out.push('<text class="fg-tempo' + (firstX === null ? '' : ' at-note') + '" x="' + tx0.toFixed(1) + '" y="' + Math.max(-22, ty) + '">' + tempoLbl(sg.bpm, sg.sig) + '</text>');
    }
    else if (bo) out.push('<text class="fg-bn" x="2" y="' + (Y0 - 24) + '">' + esc(bo.num) + '</text>');
    /* a position held over a page turn: its numeral again at the top of the new page (Trix) */
    if (firstOnPage && si > 0) r.passages.forEach(function (p) {
      if (!(p.h > 0 && p.x0 < xa - 1 && p.x1 > xa + 14)) return;
      /* over the page's first notes: above their fingerings and bowings (Hermes F36: the Ⅲ sat on a 4) */
      var yy = p.y; r.tops.forEach(function (t) { if (t[0] > xa - 4 && t[0] < xa + 18 * ROMAN_W[p.h] + 12) yy = Math.min(yy, t[1] - 2); });
      if (yy >= -22 && !(yy < ceil)) out.push('<text class="mp-pos" x="' + (hw + 4) + '" y="' + yy + '">' + ROMAN_U[p.h] + '</text>');
    });
    var off = 0;
    P.forEach(function (pc, pn) {
      var pa = r.bars[pc[0]].x, pb = r.bars[pc[1]].x, tx = hw + off - pa, last = pn === P.length - 1, body = [];
      for (var lo = 0, hi = r.items.length; lo < hi; ) { var mid = (lo + hi) >> 1; if (r.items[mid][0] <= pa + 0.5) lo = mid + 1; else hi = mid; }
      for (var k = lo; k < r.items.length && r.items[k][0] <= pb + 0.5; k++) {
        var it = r.items[k][1];
        if (si > 0 && pn === 0 && r.items[k][0] - pa < 30 && it.indexOf('class="kchg"') > 0) continue;   /* the new key is in this line's head */
        if (last && it.indexOf('class="mp-tempo"') > 0) {   /* a tempo mark near the line's end ends at its edge instead of running off it */
          var tw0 = +/data-w="([\d.]+)"/.exec(it)[1], tx0 = +/ x="(-?[\d.]+)"/.exec(it)[1];
          if (tx0 + tw0 > pb + 4) it = it.replace(/ x="-?[\d.]+"/, ' x="' + (pb + 4 - tw0).toFixed(1) + '"');
        }
        if (ceil !== undefined && it.indexOf('mp-pos') > 0) {   /* a numeral (or its line) that would print through the page header is left out (Hermes F36) */
          var yv = /y="(-?[\d.]+)"/.exec(it) || /d="M-?[\d.]+ (-?[\d.]+)/.exec(it);
          if (yv && +yv[1] + (it.indexOf('mp-posd') > 0 ? 5 : 0) < ceil) continue;
        }
        body.push(it);
      }
      out.push('<clipPath id="' + id + '_' + pn + '"><rect x="' + (hw + off - (pn ? 0 : 2)) + '" y="-40" width="' + (pb - pa + (last ? 8 : 1) + (pn ? 0 : 2)) + '" height="' + (SYS_H + 52) + '"/></clipPath>');   /* room above for a raised numeral */
      out.push('<g clip-path="url(#' + id + '_' + pn + ')"><g transform="translate(' + tx.toFixed(2) + ' 0)">' + body.join('') + '</g></g>');
      /* repeat signs and ending brackets, from the score's barlines (Trix) */
      var ends = [];
      for (var bk = pc[0]; bk < pc[1]; bk++) {
        var bo2 = sg.barAt ? sg.barAt(r.bars[bk].beat + 1e-3) : null, rp = bo2 && bo2.wr;
        if (!rp) continue;
        var X1 = r.bars[bk].x + tx, X2 = r.bars[bk + 1].x + tx;
        if (bk === pc[0] && pn === 0 && si > 0 && bk === q[0]) X1 = hw;   /* at the start of a line: just after the clef and key */
        if (rp.fwd) out.push(repSign(X1 + 1, 1));
        if (rp.back) out.push(repSign(X2, -1));
        if (rp.end) ends.push({ bk: bk, X1: X1, X2: X2, rp: rp });
      }
      /* ending brackets: one per run of bars of the same ending on this piece of the line (Hermes F63) */
      for (var ei = 0; ei < ends.length; ) {
        var ej = ei; while (ej + 1 < ends.length && ends[ej + 1].bk === ends[ej].bk + 1 && !ends[ej + 1].rp.endStart && String(ends[ej + 1].rp.end) === String(ends[ei].rp.end)) ej++;
        var A = ends[ei], Z = ends[ej], EY = Y0 - 34, d = A.rp.endStart ? 'M' + (A.X1 + 3) + ' ' + (EY + 12) + 'V' + EY : 'M' + A.X1 + ' ' + EY;
        /* open only when the next printed bar carries the same ending (a line break); otherwise it closes on its own
           barline, a 2nd ending included (Hermes F65) */
        var nb = r.bars[Z.bk + 1]; if (nb && nb.end) nb = null;   /* the end-of-song sentinel: no bar follows (Hermes F68) */
        var nbo = nb && sg.barAt ? sg.barAt(nb.beat + 1e-3) : null;
        var goesOn = Z.bk + 1 >= pc[1] && nbo && nbo.wr && nbo.wr.end && !nbo.wr.endStart && String(nbo.wr.end) === String(A.rp.end);
        d += 'H' + (goesOn ? Z.X2 - 3 : Z.X2); if (!goesOn) d += 'V' + (EY + 12);
        out.push('<path class="fg-end" d="' + d + '"/>');
        if (A.rp.endStart) out.push('<text class="fg-endn" x="' + (A.X1 + 7) + '" y="' + (EY + 11) + '">' + A.rp.endStart.join(', ') + '.</text>');
        ei = ej + 1;
      }
      off += pb - pa;
    });
    return out.join('');
  }
  /* the QR on page 1 (Trix): the app's address, drawn from src/qr.py at build time as vector squares */
  var QR = /*QR*/null;
  /* a content update's pieces carry their own QR (the code printed on paper for each piece never changes) */
  if (QR && QR.tunes && window.VTContent && VTContent.tunes) VTContent.tunes.forEach(function (t) { if (t.q) QR.tunes[t.f] = t.q; });
  /* the QR on page 1 (Trix): a built-in piece's own (its Fingerings page, the piece chosen); an imported one, the app's */
  function fgQrCode() { var s0 = songs[+songSel.value], f = s0 && s0.demo && s0.demo.f; return QR && QR.tunes && f && QR.tunes[f] ? QR.tunes[f].c : null; }
  function fgQrPath() { var c = fgQrCode(), s0 = songs[+songSel.value]; return c ? QR.tunes[s0.demo.f].d : QR.d; }
  APP.fgQrCode = fgQrCode;   /* tests */
  /* a piece's QR opens #t=xx: that piece, chosen in the list (built-ins only; the start screen is skipped by the page) */
  function tuneFromHash() {
    var m = (location.hash || '').match(/(?:^|[#,&;])t=([a-z0-9]{2})(?=$|[,&;])/i);
    if (!m || !QR || !QR.tunes) return;
    var c = m[1].toLowerCase(), f = null;
    Object.keys(QR.tunes).forEach(function (k) { if (QR.tunes[k].c === c) f = k; });
    if (!f) {   /* a piece added after this version (Trix: the QR opened the app but not the tune): say so, not nothing */
      if (APP.show) APP.show('fingering');
      fgNote = 'This piece is in a newer version of the app. Update the app to open it.'; fgDirty = true; if (APP.fgSync) APP.fgSync();
      return;
    }
    fgNote = '';   /* a code this version has clears an earlier notice (Hermes F110) */
    for (var i = 0; f && i < songs.length; i++) if (songs[i].demo && songs[i].demo.f === f) {
      if (+songSel.value !== i) { songSel.value = String(i); load(i); }
      else { fgDirty = true; if (APP.fgSync) APP.fgSync(); }   /* the same piece, shown again without the notice */
      if (fgSel) fgOptions();
      if (APP.show) APP.show('fingering');
      return;
    }
  }
  window.addEventListener('hashchange', function () { tuneFromHash(); });
  var KEY_MAJ = ['C♭', 'G♭', 'D♭', 'A♭', 'E♭', 'B♭', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F♯', 'C♯'];
  var KEY_MIN = ['A♭', 'E♭', 'B♭', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F♯', 'C♯', 'G♯', 'D♯', 'A♯'];   /* capitals before 'minor' (Winter: 'F minor') */
  /* a piece whose key changes is not named by one key (Trix) */
  function keyChanges(sg) { return (sg.bars || []).some(function (b) { return b.ks !== null && b.ks !== undefined && (b.ks !== sg.sf || (b.km && (b.km === 'minor') !== !!sg.minor)); }); }
  function fgKey(sg, zh) {
    var i = Math.max(-7, Math.min(7, sg.sf)) + 7, k = sg.minor ? KEY_MIN[i] : KEY_MAJ[i];
    return zh ? k + (sg.minor ? ' 小调' : ' 大调') : k + (sg.minor ? ' minor' : ' major');
  }
  /* the pages of a piece (Fingerings, and the Transpose preview without the QR): { html, r, pages, pageShift } */
  function fgBuild(sg, title, src, withQr) {
    /* page 1 opens with the title block (title, part, key and tempo; the QR on the right); later pages with a
       running header; no footer on any page, no watermark (Trix) */
    var MM = PG_W / 210, QS = 12 * MM, QZ = 2 * MM, QT = 14, TOP1 = PG_M + QT + QZ + QS + QZ + 14, TOPN = PG_M + 22;   /* QR 12 mm, 'Violin Toolkit' above it (Trix) */
    /* Auto (Trix 1.57, the default): Small, but a piece shorter than a page is drawn at the largest size that still keeps
       it on one page. Small / Medium / Large chosen: exactly that. PG_K stays at the size drawn (the play line and taps use it) */
    PG_K = PG_SIZES[PG_SIZE] || PG_SIZES.small; PG_DRAWN = PG_SIZES[PG_SIZE] ? PG_SIZE : 'small';
    var r = fgLayout(sg), zh = window.I18N && I18N.lang === 'zh';
    function nPages(rr) {   /* the pages the systems take at PG_K, as laid out below */
      var n = 1, yy = TOP1, h = SYS_H * PG_K + 9;
      rr.sys.forEach(function (q, i) { if (i && yy + h > PG_H - PG_M) { n++; yy = TOPN; } yy += h; });
      return n;
    }
    /* Small / Medium / Large are starting sizes (Trix): the score is drawn as big as it can be, up to 20 % above the
       size chosen, without taking another page, so a page is filled as far as it can be (one-page pieces too). The biggest scale that keeps the page count, found by halving (line breaks move with
       the scale, so each try is laid out), kept on the piece for the size and fingering level (worked out once). */
    var akey = PG_SIZE + '|' + FG_LEVEL, base = PG_K;
    if (sg._autoK && sg._autoK[akey]) { if (sg._autoK[akey] !== base) { PG_K = sg._autoK[akey]; r = fgLayout(sg); } }
    else {
      var n0 = nPages(r);
      {
        var lo = base, hi = base * 1.2, best = null;   /* at most 20 % above the size chosen (Trix) */
        PG_K = hi; var rh = fgLayout(sg);
        if (nPages(rh) <= n0) { best = rh; lo = hi; }
        else for (var it = 0; it < 7; it++) {
          PG_K = (lo + hi) / 2; var rm = fgLayout(sg);
          if (nPages(rm) <= n0) { lo = PG_K; best = rm; } else hi = PG_K;
        }
        PG_K = lo; if (best) r = best;
      }
      (sg._autoK = sg._autoK || {})[akey] = PG_K;
    }
    PG_DRAWN = PG_K >= PG_SIZES.large ? 'large' : PG_K >= PG_SIZES.medium ? 'medium' : 'small';
    if (APP.fgLvUi) APP.fgLvUi();
    var pages = [], cur = null, y = 0, sysH = SYS_H * PG_K + 9, bottom = PG_H - PG_M;   /* room between systems for a raised position numeral and its line */
    r.sys.forEach(function (q, si) {
      if (!cur || y + sysH > bottom) { cur = []; pages.push(cur); y = pages.length === 1 ? TOP1 : TOPN; }
      cur.push([si, y, cur.length === 0]); y += sysH;
    });
    /* Minimum: the first note of each page carries its finger (Trix); the layout itself does not change */
    if (FG_LEVEL === 'minimum') {
      fgForce = pages.map(function (pg) { var P = r.sys[pg[0][0]], b0 = r.bars[P[0][0]].beat, n = sg.notes.filter(function (x) { return !x.grace && x.b >= b0 - 1e-6; })[0]; return n ? n.b : null; }).filter(function (b) { return b !== null; });
      r = fgLayout(sg); fgForce = null;
    }
    var part = zh ? '小提琴' : 'Violin';
    var pageShift = [];
    var html = pages.map(function (pg, pi) {
      var o = ['<svg class="fg-page" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + PG_W + ' ' + PG_H + '" width="' + PG_W + '" height="' + PG_H + '"><rect class="fg-paper" width="' + PG_W + '" height="' + PG_H + '"/>'];
      if (pi === 0) {
        /* centred (Trix); a title that would reach the QR's white square is set a little smaller, 8 units clear of it (Hermes F81) */
        var tSize = 22, tMax = 2 * (PG_W - PG_M - 2 * QZ - QS - 8 - PG_W / 2);
        try { var tcv = fgRender.cv || (fgRender.cv = document.createElement('canvas').getContext('2d')); tcv.font = '700 22px "Times New Roman", "Noto Serif", "Songti SC", serif'; var tw = tcv.measureText(title).width; if (tw > tMax) tSize = Math.max(14, +(22 * tMax / tw).toFixed(2)); } catch (e) {}
        o.push('<text class="fg-title" x="' + PG_W / 2 + '" y="' + (PG_M + 22) + '"' + (tSize < 22 ? ' style="font-size:' + tSize + 'px"' : '') + '>' + esc(title) + '</text>');
        /* line 2 the composer (when the score names one), line 3 instrument and key (Trix) */
        if (sg.composer) o.push('<text class="fg-sub" x="' + PG_W / 2 + '" y="' + (PG_M + 44) + '">' + esc(sg.composer) + '</text>');
        o.push('<text class="fg-sub" x="' + PG_W / 2 + '" y="' + (PG_M + (sg.composer ? 63 : 44)) + '">' + esc(sg.modeKnown && !keyChanges(sg) ? part + ' · ' + fgKey(sg, zh) : part) + '</text>');
        if (QR && withQr) {   /* 16 mm with a 2 mm quiet zone, inside the margins, over no staff */
          var qx = PG_W - PG_M - QZ - QS, qy = PG_M + QT + QZ, u = QS / QR.n;
          o.push('<text class="fg-cap" x="' + (PG_W - PG_M) + '" y="' + (PG_M + 9) + '">' + (zh ? '小提琴工具箱' : 'Violin Toolkit') + '</text>');   /* right-aligned: wider than the QR, kept out of the margin */
          o.push('<rect class="fg-paper" x="' + (qx - QZ).toFixed(2) + '" y="' + (PG_M + QT) + '" width="' + (QS + 2 * QZ).toFixed(2) + '" height="' + (QS + 2 * QZ).toFixed(2) + '"/>');
          o.push('<path class="fg-qr" transform="translate(' + qx.toFixed(2) + ' ' + qy.toFixed(2) + ') scale(' + u.toFixed(4) + ')" d="' + fgQrPath() + '"/>');
          if (QR.icon) {   /* the app icon in the middle (Trix): 7 modules on a white square 9 modules across; level Q corrects the cover */
            var im = 7 * u, ib = 9 * u, cx = qx + QS / 2, cy = qy + QS / 2;
            o.push('<rect class="fg-paper" x="' + (cx - ib / 2).toFixed(2) + '" y="' + (cy - ib / 2).toFixed(2) + '" width="' + ib.toFixed(2) + '" height="' + ib.toFixed(2) + '"/>');
            o.push('<svg x="' + (cx - im / 2).toFixed(2) + '" y="' + (cy - im / 2).toFixed(2) + '" width="' + im.toFixed(2) + '" height="' + im.toFixed(2) + '" viewBox="0 0 512 512">' + QR.icon + '</svg>');
          }
        }
      } else {
        o.push('<text class="fg-run" x="' + PG_M + '" y="' + (PG_M + 8) + '">' + esc(title) + '</text>');   /* the piece at top left, the app at top right (Trix) */
        o.push('<text class="fg-run fg-pg-n" x="' + (PG_W - PG_M) + '" y="' + (PG_M + 8) + '">' + (zh ? '小提琴工具箱' : 'Violin Toolkit') + '</text>');
      }
      /* the edition this part comes from, bottom left of every page (Trix; the CC licences ask for credit) */
      var srcs = [].concat(src || []);   /* the source, and for a transposed copy the transposition (Trix 2026-12-20) */
      srcs.forEach(function (ln, li) { o.push('<text class="fg-run" x="' + PG_M + '" y="' + (PG_H - PG_M + 22 + 15 * li) + '">' + esc(li ? ln : (zh ? '来源：' : 'Source: ') + ln) + '</text>'); });
      /* our part of the page, on every page and for imported files too (Trix): the fingerings are ours, released CC0 */
      o.push('<text class="fg-run" x="' + PG_M + '" y="' + (PG_H - PG_M + 22 + 15 * srcs.length) + '">' + (zh ? '指法：小提琴工具箱，2026（CC0）' : 'Fingerings by Violin Toolkit, 2026 (CC0)') + '</text>');
      /* page N of M at the bottom right of every page (Trix), in the margin below the music */
      o.push('<text class="fg-run fg-pg-n" x="' + (PG_W - PG_M) + '" y="' + (PG_H - PG_M + 22) + '">' + (zh ? '第 ' + (pi + 1) + ' 页，共 ' + pages.length + ' 页' : 'Page ' + (pi + 1) + ' of ' + pages.length) + '</text>');
      /* a raised numeral on a later page's first system must clear the running header (Hermes F36): the page's music
         moves down into the room left at the bottom; whatever still would not clear is left out */
      var shift = 0, ceil = pi > 0 ? -3 : undefined;   /* Hermes F41: the ceiling holds even when no counted passage is above it. Kept on the
         baseline, not the ink top: testing the ink top dropped 5 numerals (no room to move those pages down) to clear a
         0.57 px layout-box overlap with no ink touching */
      if (pi > 0) {
        var P0 = r.sys[pg[0][0]], xa0 = r.bars[P0[0][0]].x, xb0 = r.bars[P0[P0.length - 1][1]].x, minY = Infinity, CL = -3;   /* CL: a numeral's top at the header's descenders */
        r.passages.forEach(function (p) { if ((p.x0 > xa0 - 1 && p.x0 <= xb0 + 0.5) || (p.h > 0 && p.x0 < xa0 - 1 && p.x1 > xa0 + 14)) minY = Math.min(minY, p.y); });
        if (minY < CL) {
          shift = Math.max(0, Math.min((CL - minY) * PG_K, bottom - (pg[pg.length - 1][1] + sysH)));
          ceil = CL - shift / PG_K;
        }
      }
      pageShift[pi] = shift;
      pg.forEach(function (e, ei) { o.push('<g transform="translate(' + (PG_M + (e[0] === 0 ? FG_IND * PG_K : 0)).toFixed(2) + ' ' + (e[1] + shift).toFixed(1) + ') scale(' + PG_K + ')">' + fgSystem(sg, r, e[0], e[2], 'fgc' + pi + '_' + e[0], ei === 0 ? ceil : undefined) + '</g>'); });
      o.push('</svg>');
      return o.join('');
    }).join('');
    return { html: html, r: r, pages: pages, pageShift: pageShift, k: PG_K };
  }
  function fgRender() {
    if (!fgPages) return;
    fgDirty = false;
    if (!song) { fgPages.innerHTML = ''; fgPdf.disabled = true; fgMsg.hidden = false; fgMsg.textContent = msg.hidden ? 'Opening the score…' : msg.textContent; return; }
    fgMsg.hidden = !fgNote; fgMsg.textContent = fgNote; fgMsg.classList.toggle('err', !!fgNote); fgPdf.disabled = false;   /* fgNote: a QR's piece this version lacks */
    var zh = window.I18N && I18N.lang === 'zh';
    var o0 = songSel.options[songSel.selectedIndex], s0 = songs[+songSel.value];
    var title = s0 ? (s0.kept ? s0.title : (o0 ? o0.textContent : s0.title)) : '';
    var src = s0 && s0.demo && s0.demo.s ? s0.demo.s : '';
    if (s0 && s0.kept) {   /* an imported piece: its source is the user's own file, named in the footer (Trix) */
      var rec = kept.filter(function (f) { return f.id === s0.kept; })[0];
      var fnm = (rec && rec.fn) || s0.title;
      if (fnm.length > 60) {   /* clear of 'Page N of M': shortened before the extension, which stays (Trix) */
        var ext = (/\.[A-Za-z0-9]{1,8}$/.exec(fnm) || [''])[0];
        fnm = fnm.slice(0, 59 - ext.length) + '…' + ext;
      }
      src = fnm + (zh ? '（导入的文件）' : ' (imported file)');
      if (rec && rec.tr) src = [rec.tr.src || (zh ? '小提琴工具箱' : 'Violin Toolkit'), trRemark(rec.tr, zh)];   /* a transposed copy: its original's source, then what was done */
    }
    var B = fgBuild(song, title, src, true), r = B.r, pages = B.pages, pageShift = B.pageShift, html = B.html;
    fgHtml = html; fgPages.innerHTML = html; fgCropped = false; fgPages.classList.remove('fg-cropped');
    /* the play line (Trix): where each system sits on its page, to follow the music; added after fgHtml, so never in the PDF */
    fgR = r; fgMap = [];
    var svgs = fgPages.querySelectorAll('svg.fg-page');
    pages.forEach(function (pg, pi) {
      var hl = document.createElementNS('http://www.w3.org/2000/svg', 'line'); hl.setAttribute('class', 'fg-head'); hl.style.display = 'none';
      svgs[pi].appendChild(hl);
      pg.forEach(function (e) {
        var si = e[0], P = r.sys[si], hw = si === 0 ? r.hw : r.hwK, off = 0;
        P.forEach(function (pc) {   /* one entry per piece of the line: its beats and where they sit */
          fgMap.push({ pi: pi, si: si, b0: r.bars[pc[0]].beat, b1: r.bars[pc[1]].beat, ox: PG_M + (si === 0 ? FG_IND * PG_K : 0), oy: e[1] + pageShift[pi], tx: hw + off - r.bars[pc[0]].x, line: hl, svg: svgs[pi] });
          off += r.bars[pc[1]].x - r.bars[pc[0]].x;
        });
      });
    });
    fgSys = -1; fgHead(true);
  }
  /* ---------- Transpose (移调, Trix 2026-12-20; after MuseScore's Transpose dialog) ----------
     Its own tool: the tune list (the same list as the player), the original key, then To key (Closest / Up / Down) or
     By interval (Up / Down), Transpose key signatures, Single sharps and flats only. The preview is the Fingerings pages
     of the transposed score; Save keeps it as an imported tune. The score file itself is transposed (MusicXML: every
     <pitch> and <key>; MIDI: the note numbers and the key signature), so everything else reads it as any import.
     Written fingerings, string numbers, open-string and natural-harmonic marks are taken out: they belong to the old
     key; the fingerings are worked out again for the new one (Trix: ignore the original fingerings) */
  var TR_NAT = [0, 2, 4, 5, 7, 9, 11];
  /* MuseScore's interval list, the ones a violinist would choose: [letter steps, semitones] */
  var TR_INT = [[0, 1, 'vt.transpose.int.a1.text'], [1, 1, 'vt.transpose.int.m2.text'], [1, 2, 'vt.transpose.int.maj2.text'], [2, 3, 'vt.transpose.int.m3.text'],
    [2, 4, 'vt.transpose.int.maj3.text'], [3, 5, 'vt.transpose.int.p4.text'], [3, 6, 'vt.transpose.int.a4.text'], [4, 6, 'vt.transpose.int.d5.text'],
    [4, 7, 'vt.transpose.int.p5.text'], [5, 8, 'vt.transpose.int.m6.text'], [5, 9, 'vt.transpose.int.maj6.text'], [6, 10, 'vt.transpose.int.m7.text'],
    [6, 11, 'vt.transpose.int.maj7.text'], [7, 12, 'vt.transpose.int.p8.text']];
  /* the fifths an interval moves a key signature by (C up a major 2nd = D: +2) */
  function trFifths(st, se) {
    var best = null;
    for (var d = -20; d <= 20; d++) if ((((4 * d - st) % 7) + 7) % 7 === 0 && (((7 * d - se) % 12) + 12) % 12 === 0 && (best === null || Math.abs(d) < Math.abs(best))) best = d;
    return best === null ? 0 : best;
  }
  /* the interval from a key to another d fifths away, in the direction asked (closest: at most a tritone up) */
  function trByFifths(d, dir) {
    var st = 4 * d, se = 7 * d, k = Math.floor(st / 7); st -= 7 * k; se -= 12 * k;   /* st 0..6 */
    if (st === 0 && se === 0) return { st: 0, se: 0 };
    if (se <= 0) { st += 7; se += 12; }   /* up */
    if (dir === 'down' || (dir === 'closest' && se > 6)) { st -= 7; se -= 12; }
    return { st: st, se: se };
  }
  /* the options -> { st, se, d: fifths for the key signatures } */
  function trPlan(o) {
    var iv;
    if (o.mode === 'key') iv = trByFifths(o.to - o.from, o.dir);
    else { var t = TR_INT[o.int] || TR_INT[1]; iv = o.dir === 'down' ? { st: -t[0], se: -t[1] } : { st: t[0], se: t[1] }; }
    iv.d = o.mode === 'key' ? o.to - o.from : trFifths(((iv.st % 7) + 7) % 7, ((iv.se % 12) + 12) % 12);
    return iv;
  }
  /* one written note moved: letter 0-6 (C-B), alteration, octave */
  function trNote(l, a, o, iv, single) {
    var D = o * 7 + l + iv.st, nl = ((D % 7) + 7) % 7, no = Math.floor(D / 7);
    var m = (o + 1) * 12 + TR_NAT[l] + a + iv.se, na = m - ((no + 1) * 12 + TR_NAT[nl]);
    if (single || na > 2 || na < -2) {   /* a double sharp or flat written as its plain neighbour */
      while (na > 1) { if (nl === 6) { nl = 0; no++; } else nl++; na = m - ((no + 1) * 12 + TR_NAT[nl]); }
      while (na < -1) { if (nl === 0) { nl = 6; no--; } else nl--; na = m - ((no + 1) * 12 + TR_NAT[nl]); }
    }
    return [nl, na, no];
  }
  function trXml(text, iv, keys, single) {
    var doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw fail('This MusicXML file could not be read.');
    function all(n) { return Array.prototype.slice.call(doc.getElementsByTagName(n)); }
    function one(el, n) { for (var c = el.firstElementChild; c; c = c.nextElementSibling) if (c.nodeName === n) return c; return null; }
    all('pitch').forEach(function (p) {
      var se = one(p, 'step'), ae = one(p, 'alter'), oe = one(p, 'octave');
      if (!se || !oe) return;
      var l = 'CDEFGAB'.indexOf(se.textContent.trim()); if (l < 0) return;
      var r = trNote(l, Math.round(+(ae ? ae.textContent : 0) || 0), +oe.textContent, iv, single);
      se.textContent = 'CDEFGAB'[r[0]]; oe.textContent = String(r[2]);
      if (r[1]) { if (!ae) { ae = doc.createElement('alter'); p.insertBefore(ae, oe); } ae.textContent = String(r[1]); }
      else if (ae) p.removeChild(ae);
    });
    all('accidental').forEach(function (e) { e.parentNode.removeChild(e); });   /* the old key's; the score works out its own */
    if (keys && iv.d) all('key').forEach(function (k) {
      var f = one(k, 'fifths'); if (!f) return;
      var nf = +f.textContent + iv.d; if (nf > 7) nf -= 12; else if (nf < -7) nf += 12;   /* past 7 sharps or flats: the same key spelled the other way (Hermes F148) */
      f.textContent = String(nf);
      var c = one(k, 'cancel'); if (c) k.removeChild(c);
    });
    if (!keys) all('key').forEach(function (k) { var c = one(k, 'cancel'); if (c) k.removeChild(c); });
    /* the old key's fingering marks */
    ['fingering', 'string', 'open-string', 'fret', 'thumb-position'].forEach(function (n) { all(n).forEach(function (e) { e.parentNode.removeChild(e); }); });
    all('harmonic').forEach(function (h) { if (!h.firstElementChild || one(h, 'natural')) h.parentNode.removeChild(h); });   /* a natural harmonic is somewhere else in the new key */
    return new XMLSerializer().serializeToString(doc);
  }
  function trMidi(buf, iv, keys) {
    var u = new Uint8Array(buf.slice(0)), p = 8 + (((u[4] << 24) | (u[5] << 16) | (u[6] << 8) | u[7]) >>> 0);
    function vlq() { var v = 0, b; do { b = u[p++]; v = v * 128 + (b & 0x7f); } while ((b & 0x80) && p < u.length); return v; }
    while (p + 8 <= u.length) {
      var id = String.fromCharCode(u[p], u[p + 1], u[p + 2], u[p + 3]), len = ((u[p + 4] << 24) | (u[p + 5] << 16) | (u[p + 6] << 8) | u[p + 7]) >>> 0, end = p + 8 + len, run = 0;
      p += 8;
      if (id === 'MTrk') while (p < end) {
        vlq();
        var st = u[p];
        if (st === 0xff) { var ty = u[p + 1]; p += 2; var l = vlq(); if (ty === 0x59 && l >= 1 && keys) u[p] = (Math.max(-7, Math.min(7, ((u[p] << 24) >> 24) + iv.d)) + 256) & 255; p += l; run = 0; continue; }
        if (st === 0xf0 || st === 0xf7) { p++; p += vlq(); run = 0; continue; }
        if (st & 0x80) { run = st; p++; }
        var hi = run & 0xf0;
        if ((hi === 0x80 || hi === 0x90 || hi === 0xa0) && (run & 15) !== 9) { var n = u[p] + iv.se; while (n > 127) n -= 12; while (n < 0) n += 12; u[p] = n; }
        p += hi === 0xc0 || hi === 0xd0 ? 1 : 2;
      }
      p = end;
    }
    return u.buffer;
  }
  /* the transposed score: { buf, xml } */
  function trBytes(raw, o) {
    var iv = trPlan(o), u8 = new Uint8Array(raw);
    if (looksXml(u8)) return { buf: new TextEncoder().encode(trXml(new TextDecoder().decode(u8), iv, o.keys, o.single)).buffer, xml: true, iv: iv };
    return { buf: trMidi(raw, iv, o.keys), xml: false, iv: iv };
  }
  /* the keys a piece goes through, in written order: [{ f, minor, num }] (one entry when it stays in one key). A bar's
     key comes from the score (MusicXML); its mode as the Fingerings pages read it (no mode written: the opening's,
     when it is the opening's signature) */
  function trKeys(sg) {
    var out = [], seen = {};
    (sg.bars || []).filter(function (b) { if (b.mi === undefined) return true; if (seen[b.mi]) return false; seen[b.mi] = 1; return true; })
      .sort(function (a, b) { return a.mi === undefined || b.mi === undefined ? 0 : a.mi - b.mi; })
      .forEach(function (b) {
        if (b.ks === null || b.ks === undefined) return;
        var l = out[out.length - 1], mn = b.km ? b.km === 'minor' : b.ks === sg.sf && !!sg.minor;
        /* no mode written: three fewer sharps after a major key is its parallel minor, three more after a minor key its
           parallel major (Der Lindenbaum: E major, E minor, E major; not G major) */
        if (!b.km && l && b.ks === l.f) mn = l.minor;   /* each bar carries the key in force: no new mode, the same key */
        else if (!b.km && l && b.ks !== l.f) { if (!l.minor && b.ks === l.f - 3) mn = true; else if (l.minor && b.ks === l.f + 3) mn = false; }
        var k = { f: b.ks, minor: mn, num: b.num };
        if (!l || l.f !== k.f || l.minor !== k.minor) out.push(k);
      });
    if (!out.length || out[0].f !== (sg.sf || 0)) out.unshift({ f: sg.sf || 0, minor: !!sg.minor, num: null });
    return out;
  }
  function trKeyName(f, minor, zh) { return fgKey({ sf: Math.max(-7, Math.min(7, f)), minor: minor }, zh); }
  function trIntName(iv) {
    var a = Math.abs(iv.st), b = Math.abs(iv.se), t = TR_INT.filter(function (x) { return x[0] === a && x[1] === b; })[0];
    return t ? I18N.t(t[2]) : I18N.t('vt.transpose.semitones.text', { n: b });
  }
  /* the remark on a transposed copy's pages: from which key to which, and by what */
  function trRemark(tr, zh) {
    var up = tr.se > 0 || (tr.se === 0 && tr.st > 0), parts = [];
    if (tr.km) parts.push(trKeyName(tr.from, tr.minor, zh) + ' → ' + trKeyName(tr.to, tr.minor, zh));
    if (tr.se || tr.st) {
      var i = trIntName({ st: tr.st, se: tr.se });
      if (!zh) i = (/^[aeiou]/i.test(i) ? 'an ' : 'a ') + i.toLowerCase();
      parts.push(up ? I18N.t('vt.transpose.remarkup.text', { i: i }) : I18N.t('vt.transpose.remarkdown.text', { i: i }));
    }
    return I18N.t('vt.transpose.remark.text') + (parts.length ? (zh ? '：' : ': ') + parts.join(zh ? '，' : ', ') : '');
  }
  APP.trTest = { plan: trPlan, note: trNote, bytes: trBytes, xml: trXml, state: function () { return { live: !!trPv, sf: song ? song.sf : null, pos: pos, playing: playing || counting }; } };   /* tests */
  /* the Transpose preview played (Trix): while the Transpose page shows a preview, the player's song is the transposed
     one, so its play, speed and loop work on it; the tune chosen comes back on leaving, on a new preview or a new tune */
  var trPv = null;   /* { orig: the chosen tune's song, sg: the preview's } */
  function trEnter(sg) {
    if (trPv && trPv.sg === sg) return;
    var orig = trPv ? trPv.orig : song;
    pause(); trPv = { orig: orig, sg: sg };
    song = sg; boardBeat = 0; ab = null; abUi(); setABOpen(false);
    drawScore(); seekTo(0); mixUi();
  }
  function trLeave() {
    if (!trPv) return;
    pause(); song = trPv.orig; trPv = null; boardBeat = 0;
    if (song) { drawScore(); seekTo(0); mixUi(); } else ui();
    fgDirty = true;
  }
  (function () {
    var trSel = $('trSong'); if (!trSel) return;
    var trPages = $('trPages'), trMsg = $('trMsg'), trOrig = $('trOrig'), trKey = $('trKey'), trKeyDir = $('trKeyDir'), trInt = $('trInt'), trIntDir = $('trIntDir');
    var trSingle = $('trSingle'), trSave = $('trSave'), trWarn = $('trWarn'), shownTr = false, last = null, timer = 0, forSong = null, note = '';   /* note: 'Saved as …', kept over the rebuild the save itself causes */
    function mode() { var r = document.querySelector('input[name="trMode"]:checked'); return r ? r.value : 'key'; }
    function chosen() { return trPv ? trPv.orig : song; }   /* the tune chosen, not the preview standing in for it */
    function opts() {
      var song = chosen();
      return { mode: mode(), from: song ? song.sf || 0 : 0, to: +trKey.value, dir: mode() === 'key' ? trKeyDir.value : trIntDir.value, int: +trInt.value, keys: true, single: trSingle.checked };   /* key signatures always move (Trix) */
    }
    /* which piece a tune is a version of (Trix: no duplicate copies). trFam(s): { id, title, f: the first original's key,
       net: semitones away from it, or null when that can't be known }. An original's id: 'b:' + file for a built-in,
       'k:' + its saved id for an import (two imports with one title stay apart), 't:' + title when only the title is
       known. Each new copy keeps oid / ot / ok / net in its tr; copies saved before have none, so their names are
       followed back (the key suffix taken off, in English or Chinese) and their tr.se added up */
    function trRec(s) { return s && s.kept ? kept.filter(function (k) { return k.id === s.kept; })[0] || null : null; }
    function trIsCopy(s) { var r = trRec(s); return !!(r && r.tr); }
    function trId(s) { return s.demo ? 'b:' + s.demo.f : s.kept ? 'k:' + s.kept : 't:' + s.title; }
    function trShown(s) {   /* its name in the song list now (a built-in in the current language) */
      if (s.kept) return s.title;
      var o = songSel.querySelector('option[value="' + songs.indexOf(s) + '"]');
      return o ? o.textContent : s.title;
    }
    var trSuffix = null;
    function trBase(name) {   /* "X (E major)" / "X（E 大调）" -> "X"; null when the name has no key suffix */
      if (!trSuffix) { trSuffix = {}; for (var f = -7; f <= 7; f++) [false, true].forEach(function (mn) { [false, true].forEach(function (zh) { trSuffix[trKeyName(f, mn, zh)] = 1; }); }); }
      var m = /^(.*?)\s*[(（]([^()（）]*)[)）]$/.exec(name || '');
      return m && trSuffix[m[2].split(/\s*[,，]\s*/)[0]] ? m[1] : null;   /* "(A major, an octave lower)" too */
    }
    function trNamed(t) { return songs.filter(function (x) { return x.title === t || trShown(x) === t; })[0] || null; }
    function trFam(s, depth) {
      var rec = trRec(s);
      if (!rec || !rec.tr) return { id: trId(s), title: trShown(s), f: s === songs[+songSel.value] && song ? song.sf || 0 : undefined, net: 0 };
      var tr = rec.tr;
      if (tr.oid) return { id: tr.oid, title: tr.ot, f: tr.ok, net: typeof tr.net === 'number' ? tr.net : null };
      if (typeof tr.of === 'string' && typeof tr.net === 'number') {   /* kept by the VR app's own version of this (tr.of = title, tr.root = key) */
        var h = trNamed(tr.of); return { id: h && !trIsCopy(h) ? trId(h) : 't:' + tr.of, title: tr.of, f: tr.root, net: tr.net };
      }
      var t = trBase(rec.name), P = t === null ? null : trNamed(t);
      if (t === null) return { id: null, title: rec.name, f: undefined, net: null };
      if (P && (depth || 0) < 12) {
        if (!trIsCopy(P)) return { id: trId(P), title: trShown(P), f: tr.from, net: tr.se };
        var F = trFam(P, (depth || 0) + 1);
        return { id: F.id, title: F.title, f: F.f, net: F.net === null ? null : F.net + tr.se };
      }
      /* the one it was made from is gone: the original (its key is this copy's from), or a copy between (unknown) */
      for (var n = 0, u = t; n < 12; n++) {
        var b = trBase(u); if (b === null) break; u = b;
      }
      if (u === t) return { id: 't:' + t, title: t, f: tr.from, net: tr.se };
      var O = trNamed(u);
      return { id: O && !trIsCopy(O) ? trId(O) : 't:' + u, title: u, f: undefined, net: null };
    }
    function trHere(id) {   /* the original, when it is still in the song list */
      return id ? songs.filter(function (x) { return !trIsCopy(x) && trId(x) === id; })[0] || null : null;
    }
    /* the copy already in the list that this one would be again: same piece, key and pitch (an octave away is another) */
    function trSame(s0, F, se, to) {
      if (!F.id || F.net === null) return null;
      return songs.filter(function (x) {
        if (x === s0) return false; var r = trRec(x); if (!r || !r.tr) return false;
        if ((r.tr.km === false ? r.tr.from : r.tr.to) !== to) return false;
        var G = trFam(x); return G.id === F.id && G.net !== null && G.net === F.net + se;
      })[0] || null;
    }
    function trHome() {   /* the first original's key, when the chosen tune is a copy and its original is still in the list */
      var s0 = songs[+songSel.value]; if (!s0 || !trIsCopy(s0)) return null;
      var F = trFam(s0), h = trHere(F.id);
      return h && F.f !== undefined ? { f: F.f, title: trShown(h) } : null;
    }
    function fillKeys() {
      var song = chosen(), home = trHome();
      var zh = I18N.lang === 'zh', v = trKey.value, mn = !!(song && song.minor);
      trKey.textContent = '';
      var f0 = song ? Math.max(-7, Math.min(7, song.sf || 0)) : 0;
      /* every key but the original itself (Trix); its enharmonic twin (G♭ / F♯) stays, a real change of spelling */
      /* a piece that changes key: no target that would put any of its keys past 7 sharps or flats (Hermes F148) */
      var kss = [f0]; if (song && song.bars) song.bars.forEach(function (b) { if (b.ks !== null && b.ks !== undefined && kss.indexOf(b.ks) < 0) kss.push(b.ks); });
      var fits = function (f) { return !(home && f === home.f) && kss.every(function (k) { return Math.abs(k + f - f0) <= 7; }); };
      for (var f = -7; f <= 7; f++) { if (f === f0 || !fits(f)) continue; var o = document.createElement('option'); o.value = f; o.textContent = trKeyName(f, mn, zh); trKey.appendChild(o); }
      /* first shown: a whole tone up (G -> A), or down when that key has more than 7 sharps */
      trKey.value = v !== '' && forSong === song && +v !== f0 && fits(+v) ? v : [f0 + 2, f0 - 2].filter(function (f) { return f >= -7 && f <= 7 && fits(f); }).map(String)[0] || (trKey.options[0] ? trKey.options[0].value : '');
      var iv = trInt.value; trInt.textContent = '';
      TR_INT.forEach(function (t, i) { var o = document.createElement('option'); o.value = i; o.textContent = I18N.t(t[2]); trInt.appendChild(o); });
      trInt.value = iv !== '' ? iv : '2';
    }
    function ui() {
      var k = mode() === 'key';
      trKey.disabled = trKeyDir.disabled = !k; trInt.disabled = trIntDir.disabled = k;
    }
    function say2(t, err) { trMsg.hidden = !t; trMsg.textContent = t || ''; trMsg.classList.toggle('err', !!err); }
    function build() {
      timer = 0;
      trLeave();   /* the old preview stops; song is the chosen tune again */
      var s0 = songs[+songSel.value];
      last = null; trSave.disabled = true; trWarn.hidden = true;
      APP.trUi();
      if (!song || !s0) { trPages.innerHTML = ''; trOrig.textContent = '–'; say2(msg.hidden ? I18N.t('vt.transpose.opening.text') : msg.textContent); return; }
      if (!s0.raw) { trPages.innerHTML = ''; say2(I18N.t('vt.transpose.cantread.text'), true); return; }
      var zh = I18N.lang === 'zh', o = opts();
      /* a piece that changes key: every key it goes through, with the bar each one starts (Trix) */
      var ks = trKeys(song);
      if (ks.length > 1) I18N.put($('trOrigL'), 'vt.transpose.originalkeys.text'); else I18N.put($('trOrigL'), 'vt.transpose.original.text');
      trOrig.textContent = '';
      if (ks.length > 1) ks.forEach(function (k, i) {   /* each key whole on its line; the lines break at the arrows */
        var sp = document.createElement('span'); sp.className = 'tr-k';
        sp.textContent = (i ? '→ ' : '') + trKeyName(k.f, k.minor, zh) + (i && k.num ? I18N.t('vt.transpose.atbar.text', { n: k.num }) : '');
        trOrig.appendChild(sp); if (i < ks.length - 1) trOrig.appendChild(document.createTextNode(' '));
      });
      else trOrig.textContent = trKeyName(song.sf || 0, song.minor, zh) + (song.modeKnown ? '' : I18N.t('vt.transpose.keysig.text'));
      var t, sg;
      try { t = trBytes(s0.raw, o); sg = parse(t.buf); }
      catch (e) { console.error('Transpose', e); trPages.innerHTML = ''; say2(I18N.t('vt.transpose.cantread.text'), true); return; }
      var to = o.keys ? (song.sf || 0) + t.iv.d : (song.sf || 0);
      var tr = { from: song.sf || 0, to: to, minor: !!song.minor, km: !!o.keys, st: t.iv.st, se: t.iv.se, src: '' };
      var otitle = s0.kept ? s0.title : (songSel.options[songSel.selectedIndex] || {}).textContent || s0.title;

      if (s0.kept) { var rec = kept.filter(function (f) { return f.id === s0.kept; })[0]; tr.src = rec && rec.tr ? rec.tr.src : (rec && rec.fn) || s0.title; }
      else tr.src = s0.demo && s0.demo.s || '';
      /* no duplicates (Trix): not the first original's key while it is in the list (choose it instead), and not a version
         already there. The preview and Play still work; only Save is off */
      var F = trFam(s0), H = trHere(F.id), back = !!H && F.f !== undefined && to === F.f, dup = back ? null : trSame(s0, F, t.iv.se, to);
      tr.oid = F.id || undefined; tr.ot = H ? trShown(H) : F.title; tr.ok = F.f; tr.net = F.net === null ? undefined : F.net + t.iv.se;
      /* the name: the key, and how many octaves from the closest version of it (from the first original when that is known):
         two versions in one key an octave apart get two names, so saving one never replaces the other (Trix) */
      var kname = trKeyName(to, tr.minor, zh), net = F.net === null ? t.iv.se : F.net + t.iv.se, near = ((net % 12) + 12) % 12, oct;
      if (near > 6) near -= 12; oct = (net - near) / 12;
      if (oct) kname = I18N.t(Math.abs(oct) === 1 ? (oct < 0 ? 'vt.transpose.octdown.text' : 'vt.transpose.octup.text') : (oct < 0 ? 'vt.transpose.octsdown.text' : 'vt.transpose.octsup.text'), { k: kname, n: Math.abs(oct) });
      var name = t.iv.se === 0 && t.iv.st === 0 ? otitle : otitle + (zh ? '（' + kname + '）' : ' (' + kname + ')');
      say2(note);
      var warn = [];
      if (sg.low) warn.push(I18N.t('vt.transpose.low.text', { n: sg.low }));
      var hiN = sg.notes.filter(function (n) { return n.m > 100; }).length;   /* above E7 */
      if (hiN) warn.push(I18N.t('vt.transpose.high.text', { n: hiN }));
      if (back) warn.unshift(I18N.t('vt.transpose.isoriginal.text', { t: trShown(H) }));
      else if (dup && !note) warn.unshift(I18N.t('vt.transpose.duplicate.text', { t: trShown(dup) }));   /* not for the copy just saved: "Saved as …" */
      trWarn.hidden = !warn.length; trWarn.textContent = warn.join(' ');
      var K = PG_K, D = PG_DRAWN, H = SYS_H, B;
      try { B = fgBuild(sg, name, [tr.src || (zh ? '小提琴工具箱' : 'Violin Toolkit'), trRemark(tr, zh)].filter(Boolean), false); }
      finally { PG_K = K; PG_DRAWN = D; SYS_H = H; if (APP.fgLvUi) APP.fgLvUi(); }
      trPages.innerHTML = B.html;
      trMapIt(B);
      if (shownTr) trEnter(sg);
      last = { t: t, tr: tr, name: name, xml: t.xml, sg: sg };
      APP.trUi();   /* Play on, now there is a preview */
      trSave.disabled = back || !!dup || t.iv.se === 0 && t.iv.st === 0 && !!o.keys;
    }
    function later() { forSong = chosen(); ui(); if (!shownTr) return; clearTimeout(timer); timer = setTimeout(build, 30); }
    APP.trSync = function () {
      trSel.innerHTML = songSel.innerHTML; trSel.value = songSel.value;
      if (forSong !== chosen()) { trKey.value = ''; fillKeys(); }
      later();
    };
    trSel.addEventListener('change', function () { note = ''; songSel.value = trSel.value; fgNote = ''; load(+songSel.value); });
    [trKey, trKeyDir, trInt, trIntDir, trSingle].forEach(function (e) { e.addEventListener('change', function () { note = ''; later(); }); });
    Array.prototype.forEach.call(document.querySelectorAll('input[name="trMode"]'), function (r) { r.addEventListener('change', function () { note = ''; later(); }); });
    /* picking in a list chooses its way too (as MuseScore's dialog does) */
    [[trKey, 'key'], [trKeyDir, 'key'], [trInt, 'int'], [trIntDir, 'int']].forEach(function (p) {
      p[0].addEventListener('change', function () { var r = document.querySelector('input[name="trMode"][value="' + p[1] + '"]'); if (r && !r.checked) { r.checked = true; later(); } });
    });
    document.addEventListener('i18n', function () { if (forSong) { fillKeys(); later(); } });
    trSave.addEventListener('click', function () {
      if (!last) return;
      var L = last, id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6), fn = L.name + (L.xml ? '.musicxml' : '.mid');
      var old = kept.filter(function (k) { return k.fn === fn; }).map(function (k) { return k.id; });
      (old.length ? askReplace(fn) : Promise.resolve(true)).then(function (yes) {
        if (!yes) return;
        var buf = L.t.buf, i;
        try { i = addSong(L.name, buf, id); } catch (e) { console.error('Transpose: add', e); say2(I18N.t('vt.transpose.cantread.text'), true); return; }
        var before = kept.slice();
        (L.xml && typeof CompressionStream !== 'undefined' ? zip(buf).then(function (z) { return { b64: toB64(z), z: 'gz' }; }) : Promise.resolve({ b64: toB64(buf) })).then(function (rec) {
          kept = kept.filter(function (k) { return old.indexOf(k.id) < 0; });
          kept.push({ id: id, name: L.name, fn: fn, b64: rec.b64, z: rec.z, tr: L.tr });
          if (!saveKept()) throw new Error('no room');
          try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {}); } catch (e) {}
          var curS = songs[+songSel.value];
          if (old.length) songs = songs.filter(function (s) { return !s.kept || old.indexOf(s.kept) < 0; });
          options(); if (songs.indexOf(curS) >= 0) { songSel.value = songs.indexOf(curS); APP.fgSync(); }
          note = I18N.t('vt.transpose.saved.text', { t: L.name }); say2(note);
          trSave.disabled = true;
        }).catch(function (e) {
          console.error('Transpose: keep', e);
          kept = before; saveKept(); var curS = songs[+songSel.value]; songs = songs.filter(function (s) { return s.kept !== id; }); options(); if (songs.indexOf(curS) >= 0) { songSel.value = songs.indexOf(curS); APP.fgSync(); }
          say2(I18N.t('vt.transpose.noroom.text'), true);
        });
      });
    });
    /* the player bar (Trix): back to the start, slower, play / pause, faster, loop; each presses the MIDI player's own
       button, on the preview */
    var trPlay = $('trPlay'), trTime = $('trTime');
    [['trStart', 'mpStart'], ['trSlower', 'mpSlower'], ['trFaster', 'mpFaster'], ['trLoop', 'mpLoop']].forEach(function (x) {
      $(x[0]).addEventListener('click', function () { var b = $(x[1]); if (b && !b.disabled) b.click(); });
    });
    trPlay.addEventListener('click', function () {
      if (!trPv) { if (!last || !shownTr) return; trEnter(last.sg); }
      if (playing || counting) pause(); else play();   /* inside the tap, so the sound may start (iPhone) */
    });
    APP.trUi = function () {
      var on = playing || counting, live = !!trPv;
      trPlay.classList.toggle('on', on && live); trPlay.disabled = !last;
      I18N.put(trPlay, on && live ? 'vt.common.pause.button.aria' : 'vt.common.play.button.aria', null, 'aria');
      I18N.put(trPlay, on && live ? 'vt.common.pause.button.title' : 'vt.common.play.button.title', null, 'title');
      $('trSlower').disabled = $('mpSlower').disabled; $('trFaster').disabled = $('mpFaster').disabled; $('trStart').disabled = !live;
      $('trLoop').setAttribute('aria-pressed', $('mpLoop').getAttribute('aria-pressed') || 'false');
      trTime.textContent = live ? timeEl.textContent + ' · ' + speedEl.textContent : speedEl.textContent;
    };
    /* the play line over the preview pages, as on Fingerings: where each system sits, and the line moved each frame;
       a new line of music brought on screen when it is not */
    var trMap = [], trR = null, trK = 1, trSys = -1;
    function trMapIt(B) {
      trMap = []; trR = B.r; trK = B.k; trSys = -1;
      var svgs = trPages.querySelectorAll('svg.fg-page');
      B.pages.forEach(function (pg, pi) {
        var hl = document.createElementNS('http://www.w3.org/2000/svg', 'line'); hl.setAttribute('class', 'fg-head'); hl.style.display = 'none';
        svgs[pi].appendChild(hl);
        pg.forEach(function (e) {
          var si = e[0], P = B.r.sys[si], hw = si === 0 ? B.r.hw : B.r.hwK, off = 0;
          P.forEach(function (pc) {
            trMap.push({ si: si, b0: B.r.bars[pc[0]].beat, b1: B.r.bars[pc[1]].beat, ox: PG_M + (si === 0 ? FG_IND * trK : 0), oy: e[1] + B.pageShift[pi], tx: hw + off - B.r.bars[pc[0]].x, line: hl });
            off += B.r.bars[pc[1]].x - B.r.bars[pc[0]].x;
          });
        });
      });
    }
    APP.trHead = function () {
      if (!trMap.length || !trR || !shownTr) return;
      trMap.forEach(function (m) { m.line.style.display = 'none'; });
      if (!(playing || counting || pos > 0.01)) { trSys = -1; return; }
      var beat = writtenBeat(counting ? Math.max(countBeat, 0) : song.toBeat(pos)), m = trMap[0];
      for (var i = 0; i < trMap.length; i++) { if (trMap[i].b0 <= beat + 1e-6) m = trMap[i]; else break; }
      var x = m.ox + (trR.xAt(Math.min(beat, m.b1)) + m.tx) * trK, y0 = m.oy + (Y0 - 22) * trK, y1 = m.oy + (Y0 + 4 * S + 22) * trK;
      var L = m.line; L.setAttribute('x1', x.toFixed(1)); L.setAttribute('x2', x.toFixed(1)); L.setAttribute('y1', y0.toFixed(1)); L.setAttribute('y2', y1.toFixed(1)); L.style.display = '';
      if (m.si !== trSys) {   /* a new line of music: on screen, under the player bar */
        trSys = m.si;
        var rc = L.getBoundingClientRect(), bar = $('trBar').getBoundingClientRect(), top = Math.max(8, bar.bottom + 8);
        if (rc.top < top || rc.bottom > window.innerHeight - 16) {
          var rm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
          window.scrollBy({ top: rc.top - top - 30, behavior: rm ? 'auto' : 'smooth' });
        }
      }
    };
    APP.views.transpose = {
      show: function () { shownTr = true; APP.trSync(); },
      hide: function () { shownTr = false; trLeave(); }
    };
    ui();
  })();
  /* a beat in play order -> the same place in the printed bars (a repeat's second time: its first time on the page) */
  function writtenBeat(beat) {
    if (!song || !song.barAt) return beat;
    var bo = song.barAt(beat); if (!bo || bo.mi === undefined) return beat;
    for (var i = 0; i < song.bars.length; i++) if (song.bars[i].mi === bo.mi) return song.bars[i].beat + (beat - bo.beat);
    return beat;
  }
  var fgR = null, fgMap = [], fgSys = -1, fgCropped = false, bg = false;   /* bg: the player plays on while Fingerings shows */
  /* while the music plays (Trix): each page is cut to its music, no title, page number or margins, and the pages meet,
     so the score reads as one long page with no big gaps; paused, the whole pages come back. The line being played
     keeps its place on screen across the switch. */
  function fgCrop(on) {
    if (on === fgCropped || !fgMap.length) return;
    fgCropped = on;
    var ref = fgMap.filter(function (m) { return m.line.style.display === ''; })[0], before = ref ? ref.line.getBoundingClientRect().top : null;
    Array.prototype.forEach.call(fgPages.querySelectorAll('svg.fg-page'), function (svg, pi) {
      var y0 = 0, y1 = PG_H;
      if (on) {
        var ms = fgMap.filter(function (m) { return m.pi === pi; });
        if (ms.length) {
          y0 = Math.max(0, Math.min.apply(null, ms.map(function (m) { return m.oy; })) - 6);
          y1 = Math.min(PG_H, Math.max.apply(null, ms.map(function (m) { return m.oy; })) + SYS_H * PG_K + 6);
        }
      }
      svg.setAttribute('viewBox', '0 ' + y0.toFixed(1) + ' ' + PG_W + ' ' + (y1 - y0).toFixed(1));
      svg.setAttribute('height', (y1 - y0).toFixed(1));
    });
    fgPages.classList.toggle('fg-cropped', on);
    if (ref) { var d = ref.line.getBoundingClientRect().top - before; if (Math.abs(d) > 0.5) window.scrollBy(0, d); }
  }
  function fgHead(jump) {
    if (!fgMap.length || !song || !fgR) return;
    var on = playing || counting || pos > 0.01;
    fgCrop(playing || counting);
    fgMap.forEach(function (m) { m.line.style.display = 'none'; });
    if (!on) { fgSys = -1; return; }
    var beat = writtenBeat(counting ? Math.max(countBeat, 0) : song.toBeat(pos)), m = fgMap[0];
    for (var i = 0; i < fgMap.length; i++) { if (fgMap[i].b0 <= beat + 1e-6) m = fgMap[i]; else break; }
    var x = m.ox + (fgR.xAt(Math.min(beat, m.b1)) + m.tx) * PG_K, y0 = m.oy + (Y0 - 22) * PG_K, y1 = m.oy + (Y0 + 4 * S + 22) * PG_K;
    var L = m.line; L.setAttribute('x1', x.toFixed(1)); L.setAttribute('x2', x.toFixed(1)); L.setAttribute('y1', y0.toFixed(1)); L.setAttribute('y2', y1.toFixed(1)); L.style.display = '';
    if (fgPages.classList.contains('zoomed') && (playing || counting)) {   /* zoomed in: follow the line sideways too */
      var lr = L.getBoundingClientRect(), pr = fgPages.getBoundingClientRect();
      if (lr.left < pr.left + 20 || lr.right > pr.right - 20) fgPages.scrollLeft += lr.left - pr.left - pr.width * 0.25;
    }
    /* Scrolling (Trix, 2026-12-05): only when a new line starts, never while a bar is being played (no turn a bar
       early). The least scroll that shows the new line whole and, if it fits, the line after it too (to read ahead),
       without pushing the line just played off unless the new line needs it. A jump back (a repeat, Loop) shows the
       new line whole. A tap or opening the page places the line a quarter of the way down, at once. F144: no
       animation under reduced motion. At most one scroll per line change. */
    var rm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    var E = fgEdges();
    if (window.__fgLog) window.__fgSi = m.si;   /* tests only */
    if (m.si !== fgSys) {
      var was = fgMap.filter(function (e) { return e.si === fgSys; })[0];
      fgSys = m.si;
      if (jump || !(playing || counting)) {
        var rc = L.getBoundingClientRect(), vh = window.innerHeight, top = rc.top - 30, bd = fgBand(m), bot = Math.max(rc.bottom, bd ? bd.b : 0);
        if (top < E[0] || bot > vh - 20) fgGo(top - vh * 0.25, jump || rm, m.si, 'place');
      } else {
        var cur = fgBand(m), dy = cur ? fgNeed(cur, E) : 0;
        if (cur && dy >= 0) {   /* going on down the music */
          var after = fgMap.filter(function (e) { return e.si === m.si + 1; })[0], ab = after && fgBand(after), pv = was && was.si < m.si ? fgBand(was) : null;
          var both = ab ? fgNeed({ t: cur.t, b: ab.b }, E) : dy;   /* the new line and the next, if they fit together */
          if (ab && ab.b - cur.t > E[1] - E[0]) both = dy;
          if (pv && both > pv.t - E[0]) both = Math.max(dy, pv.t - E[0]);   /* keep the line just played whole when the new one allows */
          dy = Math.max(dy, both);
        }
        if (Math.abs(dy) > 4) fgGo(dy, rm, m.si, 'change');   /* not for a few pixels */
      }
    }
  }
  /* the music's band of a line on screen (px): staff with room for fingerings and marks above, dynamics below,
     and the note names row under it when the level shows names (Trix: auto-scroll keeps the names on screen) */
  function fgBand(e) {
    var c = e.svg.getScreenCTM(); if (!c) return null;
    var lo = nmOn() ? Math.max(30, 40 + nmH()) : 30;
    return { t: c.f + c.d * (e.oy + (Y0 - 34) * PG_K), b: c.f + c.d * (e.oy + (BOT + lo) * PG_K) };
  }
  /* the part of the window the music can use: below the floating player bar (sticky 8 px from the top) */
  function fgEdges() {
    var t = 8, fb = document.querySelector('#view-fingering .fg-fitbar');
    if (fb && fb.getClientRects().length) { var cs = getComputedStyle(fb); t = (parseFloat(cs.top) || 0) + fb.getBoundingClientRect().height + 6; }
    return [t, window.innerHeight - 8];
  }
  /* the least scroll (px, + = down) that shows a band whole; a band taller than the window: its top at the top */
  function fgNeed(bd, E) {
    if (bd.b - bd.t > E[1] - E[0] || bd.t < E[0]) return bd.t - E[0];
    if (bd.b > E[1]) return bd.b - E[1];
    return 0;
  }
  function fgGo(dy, instant, si, kind) {
    if (window.__fgLog) window.__fgLog.push({ t: performance.now(), si: si, kind: kind });   /* tests only (tools/test/scroll-rule.js) */
    window.scrollTo({ top: Math.max(0, window.scrollY + dy), behavior: instant ? 'auto' : 'smooth' });
  }
  if (fgSel) {
    fgSel.addEventListener('change', function () { fgNote = ''; songSel.value = fgSel.value; load(+songSel.value); });   /* one current tune for both tools */
    $('fgImport').addEventListener('click', function () { $('mpImport').click(); });   /* the same import, the same list */
    $('fgDel').addEventListener('click', function () { APP.askDelete(fgSel); });   /* the player's delete, after asking: the same list (Trix) */
    /* a click or tap on a note jumps there (Trix), as on the MIDI player's score: paused, it shows lit with its fingering;
       playing, the music goes on from it. The nearest note in the system clicked, within 28 score units sideways.
       Not after a drag (text selection, scrolling). */
    var fgDown = null;
    fgPages.addEventListener('pointerdown', function (e) { fgDown = [e.clientX, e.clientY]; });
    function fgNoteAt(e) {
      var svg = e.target.closest && e.target.closest('svg.fg-page'); if (!svg || !fgR || !song) return -1;
      var pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
      var p = pt.matrixTransform(svg.getScreenCTM().inverse()), best = null, bd = Infinity;
      fgMap.forEach(function (m) {
        if (m.svg !== svg) return;
        var mid = m.oy + (Y0 + 2 * S) * PG_K, d = Math.abs(p.y - mid);
        if (d < bd && d < (2 * S + 50) * PG_K) { bd = d; best = m; }
      });
      if (!best) return -1;
      fgMap.forEach(function (m) {   /* the piece of that line under the tap */
        if (m.svg !== svg || m.oy !== best.oy) return;
        var xl = (p.x - m.ox) / PG_K - m.tx;
        if (xl >= fgR.xAt(m.b0) - 14 && xl <= fgR.xAt(m.b1) + 2) best = m;
      });
      var xi = (p.x - best.ox) / PG_K - best.tx, k = -1, dx = 28;
      song.notes.forEach(function (n, i) {
        if (n.b < best.b0 - 1e-6 || n.b >= best.b1 - 1e-6 || n.grace) return;
        var d = Math.abs(fgR.xAt(n.b) - xi); if (d < dx) { dx = d; k = i; }
      });
      return k;
    }
    function fgHeadAt(e) {   /* the (non-grace) note whose head is under the tap, 2 px of slack; -1 if none (Hermes F137) */
      var svg = e.target.closest && e.target.closest('svg.fg-page'); if (!svg) return -1;
      var k = -1, bd = Infinity;
      Array.prototype.forEach.call(svg.querySelectorAll('.mp-n[data-k]:not(.mp-grace) .head'), function (h) {
        var r = h.getBoundingClientRect(); if (!r.width && !r.height) return;
        if (e.clientX < r.left - 2 || e.clientX > r.right + 2 || e.clientY < r.top - 2 || e.clientY > r.bottom + 2) return;
        var d = Math.abs(e.clientX - (r.left + r.right) / 2) + Math.abs(e.clientY - (r.top + r.bottom) / 2);
        if (d < bd) { bd = d; k = +h.parentNode.getAttribute('data-k'); }
      });
      return k;
    }
    function fgSmallAt(e) {   /* the rest or grace note drawn under the tap (8 px of slack round a rest, 4 round a grace: it sits beside its note, Hermes F137) */
      var svg = e.target.closest && e.target.closest('svg.fg-page'); if (!svg) return null;
      var best = null, bd = Infinity;
      Array.prototype.forEach.call(svg.querySelectorAll('.mp-rest, .mp-grace'), function (g) {
        var r = g.getBoundingClientRect(); if (!r.width && !r.height) return;
        var sl = g.classList.contains('mp-grace') ? 4 : 8;
        if (e.clientX < r.left - sl || e.clientX > r.right + sl || e.clientY < r.top - sl || e.clientY > r.bottom + sl) return;
        var d = Math.abs(e.clientX - (r.left + r.right) / 2) + Math.abs(e.clientY - (r.top + r.bottom) / 2);
        if (d < bd) { bd = d; best = g; }
      });
      return best;
    }
    fgPages.addEventListener('click', function (e) {
      if (!song || !fgDown || Math.abs(e.clientX - fgDown[0]) > 6 || Math.abs(e.clientY - fgDown[1]) > 6) return;
      if (window.getSelection && String(window.getSelection())) return;
      var kh = fgHeadAt(e), hit = !playing && !counting && kh < 0 ? fgSmallAt(e) : null;   /* paused: a rest or a grace note under the tap opens its card (Trix); a notehead under it wins (Hermes F137) */
      if (hit) {
        var cy0 = e.clientY, at0 = { getBoundingClientRect: function () { return { top: cy0 - 12, bottom: cy0 + 12, height: 24 }; } };
        if (hit.getAttribute('data-k') !== null) fgCardOpen(+hit.getAttribute('data-k'), at0);
        else fgRestOpen(+hit.getAttribute('data-rb'), +hit.getAttribute('data-rv'), at0);
        return;
      }
      var k = kh >= 0 ? kh : fgNoteAt(e); if (k < 0) return;
      var t = song.notes[k].t;
      if (counting) { stopCount(); seekTo(Math.max(0, t - 0.001)); go(); return; }   /* during the count-in: straight on from the note */
      if (playing) { seekTo(Math.max(0, t - 0.001)); accStart(); return; }   /* playing: on from the note, the accompaniment with it */
      if (t < 0.01) { seekTo(0); showAt(true); }   /* the first note: at the top (the count-in still comes), shown */
      else seekTo(t + 0.001);   /* just inside the note, so it shows lit and resumes sounding */
      var cy = e.clientY; fgCardOpen(k, { getBoundingClientRect: function () { return { top: cy - 12, bottom: cy + 12, height: 24 }; } });   /* paused: what the note is and where it lies (Trix) */
    });
    /* Ctrl + mouse wheel zooms the pages (Trix), 50 % to 300 %, keeping the point under the pointer still; the PDF is not affected */
    var fgZoom = 1;
    function fgWide() {   /* past 100 %: the box spans the browser window, edge to edge (its column's own left offset undone) */
      var on = fgZoom > 1.001, bar = fgPages.parentNode.querySelector('.fg-fitbar'), host = fgPages.parentNode;
      fgPages.classList.remove('zoomed'); if (bar) bar.classList.remove('zoomed');
      if (on) {
        var left = fgPages.getBoundingClientRect().left + window.scrollX;
        host.style.setProperty('--fgml', -left + 'px');   /* on the parent: the pages and the button's strip both widen */
        host.style.setProperty('--fgvw', document.documentElement.clientWidth + 'px');
        fgPages.classList.add('zoomed'); if (bar) bar.classList.add('zoomed');
      }
    }
    window.addEventListener('resize', function () { if (fgZoom > 1.001) { var sl = fgPages.scrollLeft; fgWide(); fgPages.scrollLeft = sl; } if (fgShown && window.APP && APP.fgZoomUi) APP.fgZoomUi(); });
    function setZoom(z1, cx, cy) {   /* cx, cy: the screen point that stays still */
      var z0 = fgZoom; z1 = Math.max(0.5, Math.min(3, z1));
      if (Math.abs(z1 - z0) < 1e-3) return;
      var p0 = fgPages.querySelector('.fg-page'); if (!p0) return;
      var a = p0.getBoundingClientRect(), dx = cx - a.left, dy = cy - a.top, k = z1 / z0;
      if (!fgPages.classList.contains('zoomed')) fgPages.style.setProperty('--fgw', fgPages.clientWidth + 'px');   /* the column width = 100 % */
      fgZoom = z1;
      fgPages.style.setProperty('--fgz', z1.toFixed(3));
      fgWide();
      var b = p0.getBoundingClientRect();
      fgPages.scrollLeft += b.left + dx * k - cx;
      window.scrollBy(0, b.top + dy * k - cy);
      zoomUi();
    }
    /* two fingers zoom the pages (Trix 1.57: the buttons now set the note size), on every phone: the Android app's
       WebView has no pinch of its own. The browser's own pinch is kept off the pages (touch-action in fing.css) */
    var pz = null;
    function tdist(t) { return Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) || 1; }
    fgPages.addEventListener('touchstart', function (e) { if (e.touches.length === 2) pz = { d: tdist(e.touches), z: fgZoom }; }, { passive: true });
    fgPages.addEventListener('touchmove', function (e) {
      if (!pz || e.touches.length !== 2) return;
      e.preventDefault();
      setZoom(pz.z * tdist(e.touches) / pz.d, (e.touches[0].clientX + e.touches[1].clientX) / 2, (e.touches[0].clientY + e.touches[1].clientY) / 2);
    }, { passive: false });
    fgPages.addEventListener('touchend', function (e) { if (pz && e.touches.length < 2) { pz = null; fgFlash('zoom', Math.round(fgZoom * 100) + '%'); } });
    fgPages.addEventListener('gesturestart', function (e) { e.preventDefault(); });   /* iOS: not the page's own zoom on top */
    fgPages.addEventListener('wheel', function (e) {
      if (!e.ctrlKey) return;
      e.preventDefault();
      setZoom(fgZoom * Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.002)), e.clientX, e.clientY);
    }, { passive: false });
    /* zoom out / in on the floating pill (Trix), as in Play-along; each step shows the new size for a moment */
    function zoomUi() {}   /* the zoom buttons became the note-size button (Trix 1.57); pinch / Ctrl + wheel still zoom */
    zoomUi(); APP.fgZoomUi = zoomUi;
    /* Play-along's floating zoom (Trix): steps of 25 %, from 50 % up to the window's width (a phone, where that gains nothing: 300 %) */
    APP.fgZoomStep = function (up) {
      var col = fgPages.classList.contains('zoomed') ? parseFloat(getComputedStyle(fgPages).getPropertyValue('--fgw')) || fgPages.clientWidth : fgPages.clientWidth;
      var fit = (document.documentElement.clientWidth - 32) / col, top = fit > 1.1 ? Math.min(3, fit) : 3;
      if (up === undefined) return { z: fgZoom, top: top };   /* where it stands, for the buttons (Hermes F95) */
      var z = up ? Math.min(top, fgZoom * 1.25) : Math.max(0.5, fgZoom / 1.25);
      if (Math.abs(z - 1) < 0.06) z = 1;
      setZoom(z, window.innerWidth / 2, Math.min(window.innerHeight / 2, Math.max(0, fgPages.getBoundingClientRect().top + 40)));
      fgFlash('zoom', Math.round(fgZoom * 100) + '%');   /* the new size, fading (Trix) */
      return { z: fgZoom, top: top };
    };
    /* more controls (Trix): each one presses the MIDI player's own button; the Mixer and A–B panels move under the
       floating buttons while open from here, and back to the player's bar when opened there */
    var mpBarEl = $('mpBar'), fitBar = fgPages.parentNode.querySelector('.fg-fitbar');
    Array.prototype.forEach.call(fgPages.parentNode.querySelectorAll('.fg-fitbar [data-for]'), function (b) {
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        var id = b.dataset.for, src = $(id);
        if (id === 'mpMix' || id === 'mpAB') {
          if (mixPop.parentNode !== fitBar) { fitBar.appendChild(mixPop); fitBar.appendChild(abPop); }
          if (id === 'mpMix') { setABOpen(false); setMixOpen(mixPop.hidden); } else setABOpen(abPop.hidden);
          return;
        }
        if (src && !src.disabled) src.click();
      });
    });
    [mixBtn, abBtn].forEach(function (b) {   /* opened in the player: the panels go home to its bar first */
      b.addEventListener('click', function () { var home = paOn ? paFloatEl : mpBarEl; if (mixPop.parentNode !== home) { if (paOn) { home.appendChild(mixPop); home.appendChild(abPop); return; } mpBarEl.insertBefore(abPop, mpBarEl.firstChild); mpBarEl.insertBefore(mixPop, abPop); } }, true);
    });
    APP.fgxSync = function () {
      Array.prototype.forEach.call(fgPages.parentNode.querySelectorAll('.fg-fitbar [data-for]'), function (b) {
        var src = $(b.dataset.for); if (!src) return;
        b.disabled = !!src.disabled;
        if (src.hasAttribute('aria-pressed')) b.setAttribute('aria-pressed', src.getAttribute('aria-pressed'));
        if (b.dataset.for === 'mpMix') b.setAttribute('aria-expanded', !mixPop.hidden && mixPop.parentNode === fitBar ? 'true' : 'false');
        if (b.dataset.for === 'mpAB') b.setAttribute('aria-expanded', !abPop.hidden && abPop.parentNode === fitBar ? 'true' : 'false');
      });
    };
    APP.fgxSync();
    $('fgPlay').addEventListener('click', function () {   /* play / pause the MIDI player from here, staying on the pages (Trix); its speed, loop and A–B */
      if (!song) return;
      if (playing || counting) { pause(); return; }
      bg = true; play();   /* inside the tap, so the sound may start (iPhone) */
    });
    $('mpFg').addEventListener('click', function (e) { e.stopPropagation(); if (paOn) { paSeg.querySelector('[data-v="pages"]').click(); return; } APP.show('fingering'); window.scrollTo(0, 0); });   /* in Play-along: its Pages view (Trix, 2026-12-26) */
    $('mpFg').addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    document.addEventListener('i18n', function () { fgOptions(); if (fgShown) fgRender(); else fgDirty = true; });
    /* the iPhone Home Screen web app (Trix): window.print() does nothing there, so the page makes the PDF itself.
       Each A4 page is drawn at 300 dpi (its SVG with the styles and fonts written in, onto a canvas), the JPEGs
       go into a small PDF written here, and the share sheet offers it (Save to Files, AirDrop, Print). Sharing needs
       a fresh tap, so the button turns into "Share PDF" once the file is ready */
    var fgReady = null;
    APP.fgReset = function () { if (fgReady) { fgReady = null; fgButton(false); fgSay(''); } };   /* another tune: the old file is gone */
    function homeScreenIos() {
      var ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      return window.VT_FORCE_RASTER || (ios && !window.VTiOSApp && (navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches)));
    }
    function fgSay(t) { fgMsg.hidden = !t; fgMsg.textContent = t || ''; }
    function fgButton(ready) {
      I18N.put(fgPdf, ready ? 'vt.fingering.sharepdf.button.text' : 'vt.common.export.button.text');
      fgPdf.classList.toggle('ready', !!ready);   /* Play-along shows the icon only: the ready step is marked by colour */
    }
    var STYLE_PROPS = ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'stroke-opacity', 'opacity', 'font-family', 'font-size', 'font-weight', 'font-style', 'text-anchor', 'letter-spacing'];
    function pageSvgText(svgEl, fontCss) {
      var clone = svgEl.cloneNode(true), src = svgEl.querySelectorAll('*'), dst = clone.querySelectorAll('*');
      for (var i = 0; i < src.length; i++) {
        var cs = getComputedStyle(src[i]), st = [];
        STYLE_PROPS.forEach(function (pr) { var v = cs.getPropertyValue(pr); if (v) st.push(pr + ':' + v); });
        if (src[i].classList.contains('mp-pos')) st.push('transform:skewX(-14deg)', 'transform-box:fill-box', 'transform-origin:50% 100%');
        dst[i].setAttribute('style', st.join(';'));
        if (src[i].classList.contains('fg-head')) dst[i].setAttribute('data-drop', '1');   /* the play line: not in the PDF (Hermes F46) */
        else if (cs.display === 'none') dst[i].setAttribute('data-drop', '1');   /* hidden on screen, not in the PDF either (a take's result hides the fingerings; Trix: its marks are kept) */
        dst[i].removeAttribute('class');
      }
      Array.prototype.forEach.call(clone.querySelectorAll('[data-drop]'), function (el) { el.remove(); });
      clone.setAttribute('width', '2480'); clone.setAttribute('height', '3508');
      clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      var style = document.createElementNS('http://www.w3.org/2000/svg', 'style'); style.textContent = fontCss;
      clone.insertBefore(style, clone.firstChild);
      return new XMLSerializer().serializeToString(clone);
    }
    function fontFaces() {   /* the app's own fonts (inlined as data URLs in the page), so fingerings look the same */
      var out = [];
      Array.prototype.forEach.call(document.styleSheets, function (sh) { try { Array.prototype.forEach.call(sh.cssRules, function (r) { if (r.type === 5) out.push(r.cssText); }); } catch (e) {} });
      return out.join('\n');
    }
    function pageJpeg(svgText) {
      return new Promise(function (ok, bad) {
        var img = new Image();
        img.onload = function () {
          var c = document.createElement('canvas'); c.width = 2480; c.height = 3508;
          var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
          c.toBlob(function (b) { if (!b) { bad(new Error('jpeg')); return; } b.arrayBuffer().then(function (ab) { c.width = c.height = 1; ok(new Uint8Array(ab)); }, bad); }, 'image/jpeg', 0.9);
        };
        img.onerror = function () { bad(new Error('page image')); };
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgText);
      });
    }
    function pdfFromJpegs(jpegs, title) {   /* PDF 1.4: one A4 page per image (DCTDecode), no library */
      var enc = new TextEncoder(), parts = [], pos = 0, offs = [];
      function add(x) { var b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); pos += b.length; }
      function obj(n, body) { offs[n] = pos; add(n + ' 0 obj\n'); body(); add('\nendobj\n'); }
      var n = jpegs.length, W = 595.28, H = 841.89, kids = [];
      for (var i = 0; i < n; i++) kids.push((3 + 3 * i) + ' 0 R');
      add('%PDF-1.4\n'); add(new Uint8Array([37, 226, 227, 207, 211, 10]));
      obj(1, function () { add('<< /Type /Catalog /Pages 2 0 R >>'); });
      obj(2, function () { add('<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + n + ' >>'); });
      jpegs.forEach(function (jp, i) {
        var pg = 3 + 3 * i, ct = 'q ' + W + ' 0 0 ' + H + ' 0 0 cm /Im0 Do Q';
        obj(pg, function () { add('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + W + ' ' + H + '] /Resources << /XObject << /Im0 ' + (pg + 2) + ' 0 R >> >> /Contents ' + (pg + 1) + ' 0 R >>'); });
        obj(pg + 1, function () { add('<< /Length ' + ct.length + ' >>\nstream\n' + ct + '\nendstream'); });
        obj(pg + 2, function () { add('<< /Type /XObject /Subtype /Image /Width 2480 /Height 3508 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + jp.length + ' >>\nstream\n'); add(jp); add('\nendstream'); });
      });
      var info = 3 + 3 * n, hex = 'FEFF';
      for (var c = 0; c < title.length; c++) hex += ('000' + title.charCodeAt(c).toString(16)).slice(-4).toUpperCase();
      obj(info, function () { add('<< /Title <' + hex + '> /Creator (Violin Toolkit) >>'); });
      var xref = pos, rows = ['0000000000 65535 f '];
      for (var k = 1; k <= info; k++) rows.push(('000000000' + offs[k]).slice(-10) + ' 00000 n ');
      add('xref\n0 ' + (info + 1) + '\n' + rows.join('\n') + '\ntrailer\n<< /Size ' + (info + 1) + ' /Root 1 0 R /Info ' + info + ' 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
      var out = new Uint8Array(pos), o = 0; parts.forEach(function (b) { out.set(b, o); o += b.length; });
      return out;
    }
    function rasterPdf() {
      var zh = window.I18N && I18N.lang === 'zh', pages = Array.prototype.slice.call(fgPages.querySelectorAll('.fg-page')), fonts = fontFaces(), jpegs = [], title = fgFileName();
      fgPdf.disabled = true; fgSay(zh ? '正在生成 PDF…' : 'Making the PDF…');
      var chain = Promise.resolve();
      pages.forEach(function (pg, i) { chain = chain.then(function () { fgSay((zh ? '正在生成 PDF… ' : 'Making the PDF… ') + (i + 1) + '/' + pages.length); return pageJpeg(pageSvgText(pg, fonts)); }).then(function (j) { jpegs.push(j); }); });
      chain.then(function () {
        var bytes = pdfFromJpegs(jpegs, title);
        window.__fgPdfBytes = bytes;   /* tests read it */
        fgReady = new File([bytes], title + '.pdf', { type: 'application/pdf' });
        fgPdf.disabled = false; fgButton(true); fgSay(zh ? 'PDF 已就绪，点“分享 PDF”保存或发送。' : 'The PDF is ready: tap Share PDF to save or send it.');
      }).catch(function (e) { console.error('Fingerings PDF', e); fgPdf.disabled = false; fgSay(zh ? '无法生成 PDF。' : 'The PDF could not be made.'); });
    }
    function sharePdf() {
      var f = fgReady; fgReady = null; fgButton(false); fgSay('');
      if (navigator.canShare && navigator.canShare({ files: [f] })) { navigator.share({ files: [f], title: f.name }).catch(function () {}); return; }
      var u = URL.createObjectURL(f); window.open(u, '_blank') || (location.href = u);   /* no share sheet: open it (Safari's own share / print) */
    }
    /* an imported piece (Trix): before every export, a reminder that its pages are for personal use unless the
       original score's licence allows more; Cancel or Export, every time (no "don't show again") */
    var warn = $('fgWarn'), warnGo = $('fgWarnGo'), warnCancel = $('fgWarnCancel'), warnOpener = null, warnThen = null;
    function closeWarn() { warn.hidden = true; window.removeEventListener('keydown', onWarnKey, true); try { warnOpener.focus(); } catch (e) {} }
    function onWarnKey(e) {
      if (e.key === 'Escape') { e.stopPropagation(); closeWarn(); }
      else if (e.key === 'Tab') { e.stopPropagation(); e.preventDefault(); (document.activeElement === warnGo ? warnCancel : warnGo).focus(); }
    }
    warnCancel.addEventListener('click', closeWarn);
    warn.addEventListener('click', function (e) { if (e.target === warn) closeWarn(); });
    warnGo.addEventListener('click', function () { var f = warnThen; closeWarn(); if (f) f(); });   /* still inside the tap: printing and sharing are allowed */
    fgPdf.addEventListener('click', function () {
      if (!song) return;
      if (playing || counting) pause();   /* Export pauses the music first (Trix): the print / share window would leave a note sounding */
      if (fgReady) { sharePdf(); return; }
      var s = songs[+songSel.value];
      if (s && s.kept) { warnThen = exportPdf; warnOpener = fgPdf; warn.hidden = false; window.addEventListener('keydown', onWarnKey, true); warnGo.focus(); return; }
      exportPdf();
    });
    function exportPdf() {
      if (!song) return;
      fgCrop(false);   /* whole pages for the PDF */
      if (!window.VTiOSApp && homeScreenIos()) { rasterPdf(); return; }
      var ios = window.VTiOSApp && window.webkit && webkit.messageHandlers && webkit.messageHandlers.vt;
      if (ios) {   /* the iPhone app: only the A4 pages on screen (html.fg-shot), captured page by page into a PDF for the share sheet */
        document.documentElement.classList.add('fg-shot');
        webkit.messageHandlers.vt.postMessage({ print: fgFileName(), name: fgFileName(), pages: fgPages.querySelectorAll('.fg-page').length });
        return;
      }
      document.documentElement.classList.add('fg-printing');
      /* Safari on iPhone / iPad keeps its own margins (address, date, page numbers) whatever @page says, so an exact
         A4 page spilled its last lines onto a second sheet (Trix): there each page is drawn a little smaller to fit */
      var iosSafari = !window.VTiOSApp && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
      document.documentElement.classList.toggle('fg-print-fit', !!iosSafari);
      if (window.VTApp && VTApp.print) { VTApp.print(fgFileName()); return; }   /* the Android app: the system print screen (Save as PDF) */
      /* Save as PDF names the file after the page's title: the piece's name while the print screen is up, the
         app's own again afterwards (afterprint fires on save and on cancel; a timer in case a browser skips it) */
      var was = document.title, back = false, timer = 0;
      var restore = function () { if (back) return; back = true; document.title = was; window.removeEventListener('afterprint', restore); clearTimeout(timer); };
      document.title = fgFileName();
      window.addEventListener('afterprint', restore);
      timer = setTimeout(restore, 60000);
      setTimeout(function () { window.print(); }, 50);   /* the next tick, so the print preview reads the new title */
    }
    window.addEventListener('afterprint', function () { document.documentElement.classList.remove('fg-printing'); document.documentElement.classList.remove('fg-print-fit'); });
    APP.fgPrinted = function () { document.documentElement.classList.remove('fg-printing'); document.documentElement.classList.remove('fg-print-fit'); document.documentElement.classList.remove('fg-shot'); };   /* the apps call this when their print screen closes */
    APP.views.fingering = {
      show: function () { fgShown = true; fgOptions(); if (fgDirty) fgRender(); fgSys = -1; fgHead(true); if (APP.fgZoomUi) APP.fgZoomUi(); },
      hide: function () {
        partsOff();   /* the Violin/Accompaniment note leaves with its tool (Hermes F122: it lay over the Tuner) */
        paCardClose();   /* and the note card (Hermes F135: Back left it over the next tool, its keys dead) */
        fgShown = false;
        if (bg && APP.nextView !== 'midi') { bg = false; pause(); APP.board.player(false); }   /* playing on from the player: it stops when neither tool shows */
      }
    };
  }
  /* ---------- Play-along (跟音练习, Trix) ----------
     One take, two views of it: Pages (the Fingerings pages, turning with the take) and Live (the player's score strip and
     the fingerboard, with the note due and the note heard). The take is the player playing the tune from the top
     (with sound only after the player says they wear headphones) while the microphone is turned into numbers (assess.js
     framer: a pitch and a level every 512 samples; the audio itself is never kept). Stop ends a take for good; the
     analysis runs after it, in slices, and tints each bar. */
  var paBrowse = null, paDrag = null, paDragMoved = false;   /* Live, a result showing: the strip dragged by hand (Trix) */
  var paFloatEl = $('paFloat'), paLent, paFloatHome = paFloatEl.parentNode, paFloatNext = paFloatEl.nextSibling;
  var paView = 'pages', paRes = null, paSaved = null, paRaf = 0, paShowMode = 'both', paShowEl = $('paShow');   /* the switch is gone (Trix): pitch and timing marks always show together */
  try { var pv0 = localStorage.getItem('violin-pa-view'); paView = pv0 === 'live' || pv0 === 'fall' ? pv0 : pv0 === 'pv' ? 'live' : 'pages'; } catch (e) {}
  var paSub = paView === 'pages' ? 'live' : paView;   /* Live's own view (Trix, 2026-12-26): the score's view button picks it: live = the fingerboard, fall = the waterfall; no player's view in Play-along (Trix) */
  try { var ps0 = localStorage.getItem('violin-pa-sub'); if (paView === 'pages' && (ps0 === 'live' || ps0 === 'fall')) paSub = ps0; } catch (e) {}   /* fall: the waterfall over the fingerboard, otherwise as Live (Trix, 2026-12-26) */
  var paSeg = $('paSeg'), paRec = $('paRec'), paRecTxt = $('paRecTxt'), paTime = $('paTime'), paLvl = $('paLvl'), paMeter = $('paMeter');
  var paFill = $('paFill'), paTicks = $('paTicks'), paPage = $('paPage'), paBarNow = $('paBarNow'), paHp = $('paHp'), paWarn = $('paWarn');
  var paNeedle = $('paNeedle'), paNName = $('paNName'), paPin = $('paPin'), paNCents = $('paNCents'), paResEl = $('paRes'), paGate = $('paGate');
  var paCapCtx = null;   /* the audio context the capture module is loaded into (it registers once per context) */
  var PA_CAP = 'class PaCap extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(1024);this.n=0}' +
    'process(i){var x=i[0]&&i[0][0];if(!x)return true;for(var k=0;k<x.length;k++){this.b[this.n++]=x[k];if(this.n===1024){this.port.postMessage({f:currentFrame+k+1-1024,x:this.b},[this.b.buffer]);this.b=new Float32Array(1024);this.n=0}}return true}}' +
    'registerProcessor("pa-cap",PaCap);';
  APP.paShows = function (n) { return paView !== 'pages' ? n === 'midi' || n === 'board' : n === 'fingering'; };
  function paZh() { return window.I18N && I18N.lang === 'zh'; }
  function paLayout() {
    ['midi', 'board', 'fingering'].forEach(function (n) { var v = document.getElementById('view-' + n); if (v) v.hidden = !APP.paShows(n); });
    Array.prototype.forEach.call(paSeg.children, function (b) { b.setAttribute('aria-checked', (b.dataset.v === 'pages') === (paView === 'pages') ? 'true' : 'false'); });
    if (paView !== 'pages') { fgShown = false; shown = true; fit(); }
    else { shown = false; fgShown = true; fgOptions(); if (fgDirty) fgRender(); fgSys = -1; fgHead(true); }
    paRetint(); paUi(); paFitLive(); wfPlace();
    if (paOn) { appCall('rotate', paView === 'live'); holdUpright(); }   /* the phone apps turn only for Live's fingerboard */
  }
  var paLiveH = -1;
  function paFitLive() { if (!paOn || paView === 'pages' || !shown) return; var h = $('view-playalong').offsetHeight; if (h !== paLiveH) { paLiveH = h; fit(); } }   /* the needle, a result: Play-along's top changes height, the board refits */
  paSeg.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b || (b.dataset.v === 'pages') === (paView === 'pages')) return;
    paView = b.dataset.v === 'pages' ? 'pages' : paSub;   /* a change of view only: the take goes on; Live comes back in the view it had */
    if (paView === 'pages' && full) setFull(false);   /* full screen is Live's only: Pages leaves it (Trix; Hermes F94) */
    try { localStorage.setItem('violin-pa-view', paView); } catch (err) {}
    if (paOn) paLayout();
  });
  paShowEl.addEventListener('keydown', function (e) {   /* arrows move the choice, as in the View group (Hermes F89) */
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    var o = ['pitch', 'time', 'both'], i = o.indexOf(paShowMode);
    paShowEl.querySelector('[data-s="' + o[(i + (e.key === 'ArrowRight' ? 1 : 2)) % 3] + '"]').click();
    paShowEl.querySelector('[aria-checked="true"]').focus();
  });
  paShowEl.addEventListener('click', function (e) {   /* what the result shows (Trix): pitch, timing, or both; remembered */
    var b = e.target.closest('button'); if (!b) return;
    paShowMode = b.dataset.s; try { localStorage.setItem('violin-pa-show', paShowMode); } catch (err) {}
    paUi();
  });
  paSeg.addEventListener('keydown', function (e) {   /* arrow keys between the two, as a radio group */
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault(); paSeg.querySelector('[data-v="' + (paView === 'pages' ? 'live' : 'pages') + '"]').click(); paSeg.querySelector('[aria-checked="true"]').focus();
  });
  /* the record control: Start (a dot), Stop (a square) while a take runs, Start again (a dot) after one; never resume */
  function paUi() {
    var rec = !!paTake, busy = paTake && paTake.state === 'analysing';
    paRec.classList.toggle('rec', rec && !busy);
    var rk = busy ? ['vt.playalong.analysing.text', 'vt.playalong.analysing.aria'] : rec ? ['vt.playalong.stop.text', 'vt.playalong.stop.aria']
      : paRes ? ['vt.playalong.startagain.text', 'vt.playalong.startagain.aria'] : ['vt.playalong.start.text', 'vt.playalong.start.aria'];
    I18N.put(paRecTxt, rk[0]);
    paRec.disabled = !!busy || !song;
    I18N.put(paRec, rk[1], null, 'aria');
    paHp.hidden = !rec || busy;
    var hpTxt = $('paHpTxt'); if (hpTxt && paTake) I18N.put(hpTxt, paTake.sound ? 'vt.playalong.headphonesonlymicrophone.text' : 'vt.playalong.nosoundmicrophone.text');
    paNeedle.hidden = !(rec && !busy);   /* the pitch needle during a take, in both views (Trix); Live has no page / bar line */
    var live = paView !== 'pages', mic = document.querySelector('#pa .pa-mic');
    $('pa').classList.toggle('live', live); $('view-playalong').classList.toggle('pa-live', live); paFloatEl.classList.toggle('live', live); paFloatEl.hidden = !!(rec || busy) || full;   /* not during a take: the speed must stay put */
    /* Pages: the controls sit at the top of the pages and stay there while they scroll (Trix); Live keeps the pill at the bottom */
    if (!live) { if (paFloatEl.nextSibling !== fgPages) fgPages.parentNode.insertBefore(paFloatEl, fgPages); }
    else if (paFloatEl.parentNode !== paFloatHome) paFloatHome.insertBefore(paFloatEl, paFloatNext);
    paFloatEl.classList.toggle('top', !live);
    var pbar = paRec.parentNode;   /* one top bar in both views (Trix): Pages | Live, Start / Stop, the time, the pitch needle, the microphone level */
    if (pbar.lastElementChild !== mic || paNeedle.parentNode !== pbar) { pbar.appendChild(paTime); pbar.appendChild(paNeedle); pbar.appendChild(mic); }
    paResEl.hidden = !paRes || rec;
    var sh = document.getElementById('shell'); if (sh) { sh.classList.toggle('pa-result', !!(paRes && !paRes.empty) && !rec); sh.classList.toggle('pa-sp', paShowMode !== 'time'); sh.classList.toggle('pa-st', paShowMode !== 'pitch'); }   /* fingerings hidden while a result shows; Pitch | Timing | Both */
    Array.prototype.forEach.call(paShowEl.children, function (b) { b.setAttribute('aria-checked', b.dataset.s === paShowMode ? 'true' : 'false'); });
    if (songSel) songSel.disabled = rec; if (fgSel) fgSel.disabled = rec;
    paFitLive();
    paClock();
  }
  function paClock() {
    if (!song) { paTime.textContent = ''; return; }
    var p = Math.min(pos, song.end);
    paTime.textContent = fmt(p) + ' / ' + fmt(song.end);
    paFill.style.width = (song.end ? 100 * p / song.end : 0).toFixed(2) + '%';
    var beat = counting ? Math.max(0, countBeat) : song.toBeat(p), bo = song.barAt ? song.barAt(Math.max(0, beat)) : null;
    paBarNow.textContent = bo && (paTake || pos > 0.01) ? (bo.num === '0' ? 'Upbeat' : 'Bar ' + bo.num) : '';   /* Hermes F111 */
    var pg = null; if (fgMap.length) { var wb = writtenBeat(beat); fgMap.forEach(function (m) { if (m.b0 <= wb + 1e-6) pg = m.pi; }); }
    var nPg = fgMap.length ? fgMap[fgMap.length - 1].pi + 1 : 0;
    paPage.textContent = nPg && pg !== null ? 'Page ' + (pg + 1) + ' of ' + nPg : '';
  }
  function paTickMarks() { paTicks.textContent = ''; }   /* no page ticks on the progress bar (Trix) */

  /* the gate: before the microphone is even asked for (Cancel opens nothing), every take, never remembered */
  var paGateFrom = null;
  function paGateOpen() { paGateFrom = document.activeElement; paGate.hidden = false; $('paGo').focus(); }
  function paGateClose() { paGate.hidden = true; if (paGateFrom && paGateFrom.focus) paGateFrom.focus(); }
  paGate.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); paGateClose(); }
    else if (e.key === 'Tab') {   /* focus stays inside */
      var bs = Array.prototype.slice.call(paGate.querySelectorAll('button')), i = bs.indexOf(document.activeElement);
      e.preventDefault(); bs[(i + (e.shiftKey ? bs.length - 1 : 1)) % bs.length].focus();
    }
  });
  $('paCancel').addEventListener('click', paGateClose);
  $('paGo').addEventListener('click', function () { paGateClose(); paBegin(true); });
  $('paMute').addEventListener('click', function () { paGateClose(); paBegin(false); });
  paRec.addEventListener('click', function () {
    if (paTake) { if (paTake.state !== 'analysing') paStop(); return; }
    if (!song) return;
    paGateOpen();
  });
  function paSay(text) { paWarn.textContent = text; paWarn.hidden = !text; }
  function paBegin(sound) {
    /* iPhone (Trix, 2026-12-26: the take heard nothing): the audio session to play-and-record BEFORE the sound engine starts, as
       Pitch Check and the Tuner do. A context already running in 'playback' (the tune played before) gets silence from the
       microphone after the switch, so then a fresh one (APP.renew closes the old at the next start) */
    var micOn = false; for (var mk in APP.mics) if (APP.mics[mk]) micOn = true;
    if (!micOn && navigator.audioSession && navigator.audioSession.type !== 'play-and-record') APP.audioGen++;
    APP.mic('pa', true);
    if (!APP.board.prime()) { APP.mic('pa', false); return; }   /* inside the tap: the sound engine may start (iPhone) */
    var au = APP.board.audio(), ctx = au && au.ctx;
    if (!ctx || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { APP.mic('pa', false); paSay('The microphone is not available.'); return; }
    paLiveReset();
    var T = paTake = { state: 'starting', sound: sound, ctx: ctx, f0: -1, next: -1, fr: ASSESS.framer(ctx.sampleRate, window.yin, { peaks: song.notes.some(function (n, i) { return i && !n.grace && !song.notes[i - 1].grace && Math.abs(n.t - song.notes[i - 1].t) < 1e-4; }) }), quietSince: 0, warned: false, ctxGo: 0, recEnd: 0 };
    paRes = null; paBrowse = null; paClearTints(); paSay(''); paCardClose(); paUi();
    APP.mic('pa', true);
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }).then(function (stream) {
      if (paTake !== T) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
      T.stream = stream; T.src = ctx.createMediaStreamSource(stream);
      T.sink = ctx.createGain(); T.sink.gain.value = 0; T.sink.connect(ctx.destination);   /* pulls the capture node; silent */
      function feed(f, x) {
        if (paTake !== T || T.state === 'analysing') return;
        if (T.f0 < 0) { T.f0 = f; T.next = f; }
        if (f > T.next && f - T.next < ctx.sampleRate) T.fr.push(new Float32Array(f - T.next));   /* a dropped block: silence keeps the clock */
        T.fr.push(x); T.next = f + x.length;
      }
      function scriptNode() {   /* older browsers: a script processor */
        var n = ctx.createScriptProcessor(1024, 1, 1);
        n.onaudioprocess = function (e) { feed(Math.round(e.playbackTime * ctx.sampleRate), new Float32Array(e.inputBuffer.getChannelData(0))); };
        return n;
      }
      function workletNode() { var n = new AudioWorkletNode(ctx, 'pa-cap'); n.port.onmessage = function (e) { feed(e.data.f, e.data.x); }; return n; }
      /* the capture module: a blob: URL first; pages opened from a file (the iPhone app) refuse blob: worklets
         ("cross-origin"), so then a data: URL, then a script processor (Trix, 2026-12-25: Play-along said the microphone was not available) */
      var ready = paCapCtx === ctx ? Promise.resolve().then(workletNode)
        : ctx.audioWorklet && window.AudioWorkletNode
        ? ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([PA_CAP], { type: 'application/javascript' })))
            .catch(function () { return ctx.audioWorklet.addModule('data:application/javascript;charset=utf-8,' + encodeURIComponent(PA_CAP)); })
            .then(function () { paCapCtx = ctx; return workletNode(); }, scriptNode)
        : Promise.resolve().then(scriptNode);
      return ready.then(function (node) {
        if (paTake !== T) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
        T.node = node; T.src.connect(node); node.connect(T.sink);
        paStartTake(T);
      });
    }).catch(function (err) {
      if (paTake !== T) return;
      APP.mic('pa', false); paTake = null;
      paSay(err && err.name === 'NotAllowedError' ? 'The microphone is blocked.' : 'The microphone is not available.');
      paUi();
    });
  }
  function paStartTake(T) {
    /* the take: from the top at the speed chosen (Trix: practise slower), no loop or A–B; without sound nothing is scheduled at all */
    paSaved = { speed: speed, loop: loop, ab: ab }; T.speed = speed;
    pause(); loop = false; ab = null; abUi(); seekTo(0);
    if (paView === 'pages') fit();   /* the board plays the violin part, so it is in player mode even while the pages show */
    paMute = !T.sound;
    T.state = 'count';
    countIn(function () { T.ctxGo = T.ctx.currentTime; T.state = 'rec'; go(); });
    paUi(); paLoop();
  }
  function paLoop() {
    cancelAnimationFrame(paRaf);
    paRaf = requestAnimationFrame(function () {
      var T = paTake; if (!T || T.state === 'analysing') return;
      var fr = T.fr, k = fr.rms.length - 1, rms = k >= 0 ? fr.rms[k] : 0, f = k >= 0 ? fr.f[k] : 0;
      var db = rms > 0 ? 20 * Math.log(rms) / Math.LN10 : -90, lv = Math.max(0, Math.min(100, (db + 60) / 60 * 100));
      paLvl.style.width = lv.toFixed(0) + '%'; paMeter.setAttribute('aria-valuenow', Math.round(lv));
      if (T.state === 'rec') {   /* 2 s below the gate during the take: said once */
        var nowT = performance.now();
        if (rms > ASSESS.GATE) T.quietSince = 0; else if (!T.quietSince) T.quietSince = nowT;
        if (!T.warned && T.quietSince && nowT - T.quietSince > 2000) { T.warned = true; paSay('The microphone can not hear the violin.'); }
        if (rms > ASSESS.GATE * 2 && T.warned && !paWarn.hidden) paSay('');
      }
      paHeard(f, rms);   /* the needle in both views (Trix); the board disc only shows in Live */
      paClock();
      paLoop();
    });
  }
  /* live: the note due (lit on the board by the player, on its string and finger) against the note heard (Pitch
     Check's disc on that string, and a needle over ±50 cents); a pitch with no note due: a disc alone */
  /* the notes of a double stop or chord, each heard on its own (Trix, 2026-12-26: "Double stop should have 2 perfect or 2 goods, or 1 good,
     1 perfect over the finish line. Chord should have 3 or 4"): one pitch detector cannot read two notes at once, so each is measured
     at its own harmonics as the take's analysis does (ASSESS.chordCents), from the spectrum frames the take keeps for a tune with
     double stops (about every 21 ms). A frame's window is 85 ms long: for the first 0.1 s of a note (or 40 % of it, if shorter) it
     still holds the note before. Two strings on one pitch: the pitch detector's reading goes to each (paHeard) */
  function paMates(k) {   /* the notes starting with note k (it included), graces left out; null if it has none */
    var ns = song.notes, n = ns[k], g = []; if (!n || n.grace) return null;
    for (var j = Math.max(0, k - 8); j < Math.min(ns.length, k + 9); j++) if (!ns[j].grace && Math.abs(ns[j].t - n.t) < 1e-4) g.push(j);
    return g.length > 1 ? g : null;
  }
  function paSplit(g) { return !!g && g.some(function (k) { return Math.round(song.notes[k].m) !== Math.round(song.notes[g[0]].m); }); }   /* notes at different pitches */
  function paChord() {
    var T = paTake; if (!T || T.state !== 'rec' || !T.fr || !T.fr.pk) return;
    var fr = T.fr, from = T.pkK || 0, ns = song.notes, dk = -1, g; T.pkK = fr.pk.length; if (from >= fr.pk.length) return;
    for (var k = Math.max(0, ni - 8); k < ns.length && ns[k].t <= pos + 0.02; k++) if (ns[k].e > pos && !ns[k].grace) dk = k;
    if (dk < 0 || !paSplit(g = paMates(dk))) return;
    var due = ns[dk]; if ((pos - due.t) / speed < Math.min(0.1, (due.e - due.t) / speed * 0.4)) return;
    var hz = g.map(function (j) { return APP.board.hz(ns[j].m, ns[j].si, ns[j].fg === 0); });
    for (var q = from; q < fr.pk.length; q++) g.forEach(function (j, i) {
      if (ns[j].e <= pos) return;
      var c = ASSESS.chordCents(fr, fr.pt[q] - 1e-6, fr.pt[q] + 1e-6, hz, i); if (c.length) (paLiveC[j] = paLiveC[j] || []).push(c[0]);
    });
  }
  function paHeard(f, rms) {
    paChord();
    if (!f || rms <= ASSESS.GATE) { APP.board.heard(null); paNeedle.classList.add('quiet'); paNName.textContent = '\u00a0'; paNCents.textContent = '\u00a0'; paPin.style.left = '50%'; return; }
    paNeedle.classList.remove('quiet');
    var due = null, ns = song.notes, dk = -1;
    for (var k = Math.max(0, ni - 4); k < ns.length && ns[k].t <= pos + 0.02; k++) if (ns[k].e > pos - 0.05 && !ns[k].grace) { due = ns[k]; dk = k; }
    var m = 69 + 12 * Math.log(f / (APP.a4 || 440)) / Math.LN2;
    if (!due) { APP.board.heard({ m: m, cents: 99, si: -1 }); paNName.textContent = APP.board.name(Math.round(m)); paNCents.textContent = '—'; paPin.style.left = '50%'; return; }
    var c = 1200 * Math.log(f / APP.board.hz(due.m, due.si, due.fg === 0)) / Math.LN2;
    while (c > 600) c -= 1200; while (c < -600) c += 1200;
    if (paTake && paTake.state === 'rec' && pos >= due.t + 0.04) {   /* the waterfall's live answer (a moment after the start: not the bow's attack) */
      var mates = paMates(dk);
      if (!mates) (paLiveC[dk] = paLiveC[dk] || []).push(c);
      else if (!paSplit(mates)) mates.forEach(function (j) { (paLiveC[j] = paLiveC[j] || []).push(c); });   /* a unison on two strings: to each; notes at different pitches are measured by paChord */
    }
    APP.board.heard({ m: due.m + c / 100, cents: c, si: due.si });
    paNName.textContent = APP.board.name(due.m);
    paNCents.textContent = (c >= 0 ? '+' : '−') + Math.abs(Math.round(c)) + ' ¢';
    paPin.style.left = (50 + Math.max(-50, Math.min(50, c))).toFixed(1) + '%';
    paNeedle.classList.toggle('off', Math.abs(c) > 10);
  }
  /* Stop: the take is over for good (Start again begins a new one); what was captured is analysed */
  function paStop() {
    var T = paTake; if (!T || T.state === 'analysing') return;
    var started = T.state === 'rec';
    T.recEnd = Math.min(pos, song.end);
    T.state = 'analysing';
    if (T.stream) T.stream.getTracks().forEach(function (t) { t.stop(); });
    try { if (T.src) T.src.disconnect(); if (T.node) { T.node.disconnect(); if (T.node.port) T.node.port.onmessage = null; } if (T.sink) T.sink.disconnect(); } catch (e) {}
    APP.mic('pa', false);
    pause(); stopCount(); paMute = false;
    if (paSaved) { speed = paSaved.speed; loop = paSaved.loop; ab = paSaved.ab; abUi(); paSaved = null; }
    APP.board.heard(null); paSay(''); ui();
    paUi();
    if (!started || T.f0 < 0) { paTake = null; paRes = { empty: true, bars: [], partial: 'Nothing was recorded.' }; paShowResult(); return; }
    /* the score on the take's clock: a note at song time t was due at frame time t + shift */
    var shift = T.ctxGo - T.f0 / T.ctx.sampleRate, cut = T.recEnd + 0.05;
    var sp = T.speed || 1; paTakeSpeed = sp;   /* score seconds -> the take's seconds at the speed it was played */
    var notes = song.notes.filter(function (n) { return n.t < cut; }).map(function (n) { return { t: n.t / sp + shift, e: n.e / sp + shift, m: n.m, b: n.b, grace: n.grace, si: n.si, fg: n.fg }; });
    var job = ASSESS.job(T.fr, { notes: notes }, { hz: function (n) { return APP.board.hz(n.m, n.si, n.fg === 0); } }), t0 = performance.now();
    (function slice() {
      if (paTake !== T) return;
      if (!job.step(30)) { setTimeout(slice, 0); return; }
      T.fr = null;   /* the numbers from the microphone go too: only the per-note results stay, for this session */
      paTake = null;
      paRes = paSummarise(job.result, T.recEnd); paRes.secs = (performance.now() - t0) / 1000;
      paShowResult();
    })();
  }
  $('paLgBtn').addEventListener('click', function () {   /* the colour key: folded until asked for (Trix) */
    var open = this.getAttribute('aria-expanded') !== 'true'; this.setAttribute('aria-expanded', open ? 'true' : 'false'); $('paStats').classList.toggle('lg-open', open);   /* both keys open or close together (Trix) */
  });
  APP.paAnalysisSecs = function () { return paRes && paRes.secs; };   /* tests */
  function paSummarise(an, recEnd) {
    var bars = song.bars || [], recBeat = song.toBeat(recEnd), recBars = bars.filter(function (b) { return b.beat < recBeat - 1e-6; });
    var sum = ASSESS.summarise(an, recBars.length ? recBars : bars.slice(0, 1));
    var total = bars.length ? bars[bars.length - 1].num : '', lastRec = recBars.length ? recBars[recBars.length - 1].num : '';
    if (recBars.length && recBars.length < bars.length && bars[0].num === '0') sum.partial = lastRec === '0' ? 'Only the upbeat was recorded.' : 'Only the upbeat to bar ' + lastRec + ' of ' + total + ' was recorded.';   /* a pickup is the upbeat, not bar 0 (Hermes F111) */
    else if (recBars.length && recBars.length < bars.length) sum.partial = bars[0].num === lastRec ? 'Only bar ' + lastRec + ' of ' + total + ' was recorded.' : 'Only bars ' + bars[0].num + '–' + lastRec + ' of ' + total + ' were recorded.';   /* one bar: singular (Hermes F82) */
    sum.temper = APP.temper ? APP.temper.id : 'equal';
    sum.bars.forEach(function (b, i) { b.idx = i; b.notes.forEach(paTLim); });
    return sum;
  }
  APP.paRedraw = function () { if (paRes) paShowResult(); };   /* the pages were drawn again (note size): the result's marks too */
  function paShowResult() {
    var R = paRes;
    if (full) setFull(false);   /* the result shows above the score: out of full screen first */
    paUi();
    setTimeout(function () {   /* the take is over: up to the result, wherever the score had scrolled to (Trix) */
      if (paRes !== R || !paOn) return;
      var rm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
      try { window.scrollTo({ top: 0, behavior: rm ? 'auto' : 'smooth' }); } catch (e) { window.scrollTo(0, 0); }
    }, 50);
    if (!R.empty && APP.coach) setTimeout(function () { if (paRes === R && paOn) APP.coach.maybe('playalong:result'); }, 300);   /* the result's own tips, once (Trix) */
    var part = $('paPartial'); part.textContent = R.partial || ''; part.hidden = !R.partial;
    var st = $('paStats'), lgP = document.querySelector('.pa-lg-pitch'), lgT = document.querySelector('.pa-lg-time');
    $('paLegend').appendChild(lgP); $('paLegend').appendChild(lgT); st.textContent = '';   /* back in their store until the bars are drawn */
    if (!R.empty) {   /* a bar each for pitch and timing (Trix): how many notes fell in each band, the green share large */
      var all = [], P = { ok: 0, amber: 0, red: 0, miss: 0 }, T = { ok: 0, amber: 0, red: 0, miss: 0 };
      R.bars.forEach(function (b) { b.notes.forEach(function (r) { all.push(r); }); });
      all.forEach(function (r) {
        if (r.each && !r.noPitch && !r.missed) {   /* each note of a chord in Pitch (an unheard one: missed), the start once in Timing (Hermes F114) */
          r.each.forEach(function (o) { if (o.cents === undefined) { P.miss++; return; } var co = Math.abs(o.cents); P[co <= ASSESS.IN_TUNE ? 'ok' : co <= ASSESS.RED ? 'amber' : 'red']++; });
          if (r.timing === null || r.timing === undefined) T.miss++; else { var te = Math.abs(r.timing); T[te <= r.tOk ? 'ok' : te <= r.tRed ? 'amber' : 'red']++; }
          return;
        }
        if (r.noPitch) { if (r.timing === null || r.timing === undefined) T.miss++; else { var t0 = Math.abs(r.timing); T[t0 <= r.tOk ? 'ok' : t0 <= r.tRed ? 'amber' : 'red']++; } return; }   /* a double stop with no pitch to read: timing only */
        if (r.missed || r.cents === undefined) { var mm = r.chord && r.idx ? r.idx.length : 1; P.miss += mm; T.miss++; return; }   /* a missed chord: each of its notes (Hermes F115) */
        var c = Math.abs(r.cents); P[c <= ASSESS.IN_TUNE ? 'ok' : c <= ASSESS.RED ? 'amber' : 'red']++;
        if (r.timing === null || r.timing === undefined) { T.miss++; return; }
        var t = Math.abs(r.timing); T[t <= r.tOk ? 'ok' : t <= r.tRed ? 'amber' : 'red']++;
      });
      /* the score card (Trix, after MuseScore's result): an icon beside each large percentage, its name in small capitals under it */
      var PA_ICON = {   /* the fingerboard's icon for pitch, the metronome's for rhythm (Trix): the same drawings as their tool buttons */
        Pitch: '<svg class="pa-sb-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 3h11"/><path d="M8.4 3.5L7.2 21M10.8 3.5l-.5 17.5M13.2 3.5l.5 17.5M15.6 3.5L16.8 21" opacity=".7"/><path d="M7.7 11h8.6M7.3 17h9.4" opacity=".7"/><circle class="dot" cx="10.8" cy="7.3" r="1.3"/><circle class="dot" cx="15.6" cy="14" r="1.3"/></svg>',
        Timing: '<svg class="pa-sb-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M9.2 3h5.6l3.4 18H5.8z"/><path d="M12 17.5L15.6 6.5"/><circle class="dot" cx="14.2" cy="10.6" r="1.2"/></svg>'
      };
      [['Pitch', 'Pitch', P, ''], ['Timing', 'Rhythm', T, ' time']].forEach(function (row) {
        var C = row[2], n = C.ok + C.amber + C.red + C.miss; if (!n) return;
        var box = document.createElement('div'); box.className = 'pa-sb pa-sb-' + row[0].toLowerCase();
        var big = document.createElement('div'); big.className = 'pa-sb-big';
        big.innerHTML = PA_ICON[row[0]] + '<span translate="no">' + Math.round(100 * C.ok / n) + '%</span>'; box.appendChild(big);
        var cap = document.createElement('div'); cap.className = 'pa-sb-cap'; cap.textContent = row[1]; box.appendChild(cap);
        var bar = document.createElement('div'); bar.className = 'pa-sb-bar' + row[3]; bar.setAttribute('role', 'img');
        bar.setAttribute('aria-label', row[1] + ': ' + ['ok', 'amber', 'red', 'miss'].map(function (k) { return Math.round(100 * C[k] / n) + '%'; }).join(', '));
        ['ok', 'amber', 'red', 'miss'].forEach(function (k) {
          if (!C[k]) return;
          var seg = document.createElement('i'), pc = 100 * C[k] / n; seg.className = 's-' + k; seg.style.flex = '0 0 ' + pc.toFixed(2) + '%';
          seg.textContent = pc >= 12 ? Math.round(pc) + '%' : ''; seg.title = C[k] + ' / ' + n; seg.setAttribute('translate', 'no');
          bar.appendChild(seg);
        });
        box.appendChild(bar); box.appendChild(row[0] === 'Pitch' ? lgP : lgT); st.appendChild(box);   /* Pitch on the left, Timing on the right, each key under its own bar (Trix) */
      });
    }
    if (!R.empty && APP.rateMoment && st.querySelector('.pa-sb-pitch .pa-sb-big span') && parseInt(st.querySelector('.pa-sb-pitch .pa-sb-big span').textContent, 10) >= 50) APP.rateMoment();   /* a take with half the notes in tune: a good moment for the App Store rating, if one is due (iPhone app; Trix 1.70) */
    $('paTemper').textContent = R.empty ? '' : { equal: 'Measured against Equal temperament.', just: 'Measured against Just intonation.', pyth: 'Measured against Pythagorean tuning.' }[R.temper] || 'Measured against Equal temperament.';
    $('paLegend').hidden = true; $('paStats').classList.toggle('lg-open', $('paLgBtn').getAttribute('aria-expanded') === 'true'); $('paLgBtn').hidden = !!R.empty;   /* the key stays as the button left it (Trix: folded) */   /* no list of the worst bars (Trix): the tints show them, a tap opens one */
    paRetint();
  }

  /* the marks (Trix): each notehead coloured by its pitch — green within 10 cents, amber 10-25, red more; grey if missed or
     not assessed (a chord) — and a see-through rectangle behind the note for its timing: green within 1/16 of a beat (30-80 ms), amber to 1/8 (70-160 ms),
     red more (hatched, so it does not rest on colour alone). On the pages a repeat is printed once: its marks show the
     worse of the times through. A tap on a note opens its card */
  /* timing by the beat (Trix: 25 ms was too strict for a slow piece, too loose for a fast one): on time within 1/16 of the beat
     there (30 to 80 ms), clearly off past 1/8 of it (70 to 160 ms). The beat at the take's speed (Trix: takes follow the speed) */
  var paTakeSpeed = 1;   /* the last take's speed: a slower take has a longer beat, so wider timing bands */
  function paTLim(r) {
    /* the beat the music is counted in: the quarter, or the dotted quarter in 6/8, 9/8, 12/8 (Hermes) */
    var sg = song.sig || { num: 4, den: 4 }, bq = sg.den === 8 && sg.num % 3 === 0 && sg.num > 3 ? 1.5 : 4 / (sg.den || 4);
    var q = 500 * bq; try { if (r.b !== undefined && r.b !== null) q = (song.beatSec(r.b + 0.25) - song.beatSec(r.b)) * 4000 * bq; } catch (e) {}
    if (!(q > 0)) q = 500 * bq;
    q /= paTakeSpeed || 1;
    r.tOk = Math.round(Math.max(40, Math.min(120, q / 10))); r.tRed = Math.round(Math.max(90, Math.min(240, q / 5)));   /* 1/10 and 1/5 of the beat (Trix: a little looser than 1/16 and 1/8) */
  }
  var PA_WRONG = 75;   /* 75 cents or more off: a different note (Trix: "only if it's deviated too much") */
  /* the note played, as a red head on its line or space (its accidental against the key, ledger lines) beside the written one */
  function paPlayedHead(m, cx, cy, beat, atX) {
    var NS = 'http://www.w3.org/2000/svg', g = document.createElementNS(NS, 'g'), kn = song.keyAt ? song.keyAt(beat) : { sf: song.sf };
    var sharps = kn.sf >= 0, sp = (sharps ? SP_S : SP_F)[((m % 12) + 12) % 12], L = sp[0], acc = sp[1], oct = Math.floor(m / 12) - 1;
    var step = L + 7 * (oct - 4), y = yOf(step), wStep = 2 + (BOT - cy) / (S / 2), x = atX !== undefined ? atX : cx + (Math.abs(step - wStep) <= 1 ? 12 : 0);   /* atX: on the shadow's stem (Trix: the red head and its stem apart) */
    var keyAcc = {}; for (var i = 0; i < Math.abs(kn.sf); i++) keyAcc[(sharps ? SHARP_K : FLAT_K)[i]] = sharps ? 1 : -1;
    var html = '';
    for (var l = 0; l >= step; l -= 2) html += '<path class="ledger" d="M' + (x - 9) + ' ' + yOf(l) + 'h18"/>';
    for (l = 12; l <= step; l += 2) html += '<path class="ledger" d="M' + (x - 9) + ' ' + yOf(l) + 'h18"/>';
    if ((keyAcc[L] || 0) !== acc) html += '<g class="pa-wacc" transform="translate(' + x + ' ' + y + ') scale(.7) translate(' + (-x) + ' ' + (-y) + ')">' + APP.accSvg(acc > 0 ? '#' : acc < 0 ? 'b' : 'n', x - 12, y, S) + '</g>';
    html += '<ellipse class="pa-whead" cx="' + x + '" cy="' + y + '" rx="5.4" ry="3.9" transform="rotate(-20 ' + x + ' ' + y + ')"/>';
    g.setAttribute('class', 'pa-wrong'); g.innerHTML = html; g.py = y;
    return g;
  }
  function paClearTints() {
    paNoteSt = null; wfDirty();
    Array.prototype.forEach.call(document.querySelectorAll('.pa-tint, .pa-nm, .pa-tr, .pa-wrong, .pa-sh, .pa-bt'), function (el) { el.remove(); });
    Array.prototype.forEach.call(document.querySelectorAll('.mp-n.pa-p'), function (g) { g.classList.remove('pa-p', 'pa-ok', 'pa-amber', 'pa-red', 'pa-miss'); g.removeAttribute('data-pabar'); });
  }
  var PA_RANK = { ok: 0, na: 1, miss: 2, amber: 3, red: 4 };
  var paResOf = {}, paBarOf = {}, paPrinted = {}, paCardBar = -1, paCardEl = $('paCard');
  /* a tapped note (Trix): how far its pitch was off, and how early or late it started and ended; each time through a repeat */
  function paCardOpen(key, from) {
    if (!key || !song) return;
    var k = +key.slice(1), list = key[0] === 'p' ? (paPrinted[k] || [k]) : [k], bars = song.bars || [], n0 = song.notes[k];
    paCardBar = paBarOf[list[0]];
    $('paCardN').textContent = APP.board.name(n0.m);
    $('paCardT').textContent = bars[paCardBar] && bars[paCardBar].num === '0' ? 'Upbeat' : 'Bar ' + (bars[paCardBar] ? bars[paCardBar].num : '');
    var box = $('paCardB'); box.textContent = ''; box.classList.remove('has-fb');
    function line(t, cls) { var p0 = document.createElement('p'); p0.textContent = t; if (cls) p0.className = cls; box.appendChild(p0); }
    function ms(v, what, r) { return Math.abs(v) <= r.tOk ? what + ': on time (' + (v >= 0 ? '+' : '−') + Math.abs(v) + ' ms, within ' + r.tOk + ' ms)' : what + ': ' + Math.abs(v) + ' ms ' + (v > 0 ? 'late' : 'early'); }
    list.forEach(function (kk) {
      var r = paResOf[kk], b = bars[paBarOf[kk]];
      if (list.length > 1 && b) line(b.time + (['', 'st', 'nd', 'rd'][b.time] || 'th') + ' time', 'pa-pass');
      if (!r) { line('Not recorded.'); return; }
      if (r.missed) { line('Not heard.'); return; }
      var dbl = !r.idx || r.idx.length === 2, cname = dbl ? 'Double stop' : 'Chord';   /* by count (Hermes F113) */
      if (r.noPitch) { line(r.trill ? 'Trill: pitch not measured.' : r.far ? cname + ': started too far from its place for the pitch to be measured.' : cname + ': pitch not measured (' + (dbl ? 'two' : r.idx.length) + ' notes at once).'); if (r.timing !== null && r.timing !== undefined) line(ms(r.timing, 'Start', r)); if (r.exit !== undefined) line(ms(r.exit, 'End', r)); return; }
      if (r.each) line(cname + ':');
      if (r.chord && r.m !== undefined && !r.each) line(cname + ': measured on ' + APP.board.name(r.m) + '.');
      if (r.each) {   /* each note of the double stop, top first */
        r.each.slice().sort(function (u, v) { return v.m - u.m; }).forEach(function (o) {
          if (o.cents === undefined) { line(APP.board.name(o.m) + ': not measured'); return; }
          var c2 = Math.round(o.cents);
          line(APP.board.name(o.m) + ': ' + (Math.abs(c2) <= ASSESS.IN_TUNE ? 'in tune (' + (c2 >= 0 ? '+' : '−') + Math.abs(c2) + ' ¢)' : Math.abs(c2) + ' ¢ ' + (c2 > 0 ? 'high' : 'low')));
        });
        if (r.timing !== null && r.timing !== undefined) line(ms(r.timing, 'Start', r));
        if (r.exit !== undefined) line(ms(r.exit, 'End', r));
        return;
      }
      var c = Math.round(r.cents);
      if (Math.abs(c) >= PA_WRONG && Math.round(c / 100) !== 0) line('Played ' + APP.board.name(r.m + Math.round(c / 100)) + ' instead of ' + APP.board.name(r.m) + ' (' + (c >= 0 ? '+' : '−') + Math.abs(c) + ' ¢)');
      else line(Math.abs(c) <= ASSESS.IN_TUNE ? 'Pitch: in tune (' + (c >= 0 ? '+' : '−') + Math.abs(c) + ' ¢)' : 'Pitch: ' + Math.abs(c) + ' ¢ ' + (c > 0 ? 'high' : 'low'));
      if (r.spread) line('Vibrato range: ' + Math.round(r.spread) + ' ¢');
      if (r.timing !== null && r.timing !== undefined) line(ms(r.timing, 'Start', r));
      if (r.exit !== undefined) line(ms(r.exit, 'End', r));
    });
    var r1 = paResOf[list[0]], oth = [];
    if (r1 && r1.each) {   /* a double stop: this note's own reading, and the other notes beside it on the board (Trix) */
      var own = null; r1.each.forEach(function (o) { if (o.k === list[0]) own = o; else if (o.cents !== undefined && ns0(o.k).si >= 0) oth.push({ n: ns0(o.k), cents: o.cents }); });
      r1 = own && own.cents !== undefined ? { cents: own.cents, chord: true } : null;
    } else if (r1 && r1.chord && r1.pick !== list[0]) r1 = null;
    function ns0(kk) { return song.notes[kk]; }
    if (r1 && !r1.missed && r1.cents !== undefined && n0.si >= 0) {
      if (!r1.chord && n0.fg === 0 && Math.abs(r1.cents) > ASSESS.IN_TUNE && Math.abs(r1.cents) < PA_WRONG) line('Open string: tune the ' + PA_SNAME[n0.si] + ' string ' + (r1.cents > 0 ? 'down' : 'up') + ' by ' + Math.abs(Math.round(r1.cents)) + ' ¢.', 'pa-fb-say');   /* no finger to move: the string's tuning */
      if (paView === 'pages') {   /* Pages only: Live has the big fingerboard (Trix); the board on the right of the text */
        var fb = paFingerSvg(n0, r1, k, oth), txt = document.createElement('div'); txt.className = 'pa-fb-txt';
        while (box.firstChild) txt.appendChild(box.firstChild);
        if (n0.fg !== 0 && Math.abs(r1.cents) < PA_WRONG) txt.appendChild(fb.say);   /* a wrong note: 'Played B4 instead of A4' says it, the dot shows where */ box.appendChild(txt); box.appendChild(fb.svg); box.classList.add('has-fb');
      }
    }
    /* as the Symbols page does: in the half of the screen away from the note, so the note stays in sight */
    var rr = from && from.getBoundingClientRect ? from.getBoundingClientRect() : null, up = rr ? rr.top + rr.height / 2 > window.innerHeight / 2 : false;
    paCardEl.classList.toggle('up', up);
    $('paCardC').style.maxHeight = rr ? Math.max(160, up ? rr.top - 30 : window.innerHeight - rr.bottom - 30) + 'px' : '';
    paCardEl.hidden = false;
    try { $('paCardC').focus({ preventScroll: true }); } catch (e) {}
    /* Live (Trix): the note on the fingerboard too, the one written (lit on its string and finger) and the one played
       (Pitch Check's disc, as far above or below it as it was off) */
    if (paView === 'live') {
      var r0 = paResOf[list[0]];
      APP.board.allOff(); APP.board.hand(boardHand(n0)); APP.board.on(n0.m, 'pa-card', false, n0.si, n0.b, true);
      APP.board.heard(r0 && r0.cents !== undefined && !r0.missed ? { m: n0.m + r0.cents / 100, cents: r0.cents, si: Math.abs(r0.cents) >= PA_WRONG ? -1 : n0.si } : null);
    }
  }
  /* the card's picture (Trix): the note's string, from the scroll side to the bridge side, zoomed round the note; a ring where
     the finger should be (the written note, with its finger), a disc where it was (from the pitch played), and how far apart
     they are on a real violin (328 mm string) */
  var PA_OPEN = [55, 62, 69, 76], PA_SNAME = ['G', 'D', 'A', 'E'], PA_LEN = 328;
  function paFingerSvg(n, r, k, oth, minTop) {
    oth = (oth || []).filter(function (q) { return q.n.si !== n.si; });   /* the rest of a double stop, each on its own string */
    /* drawn like the MIDI player's board (Trix): all four strings, every note place from the open string up, the key's notes
       tinted, the written note lit in its string colour with its finger, and a disc where the played pitch puts the finger */
    /* where each note sits with Settings > Intonation (Trix: the card's board did not follow it) */
    var TN = function (m, s) { return APP.board.tempN ? APP.board.tempN(m, PA_OPEN[s]) : 0; };
    var si = n.si, open = PA_OPEN[si], ne = n.m - open + TN(n.m, si), na = ne + r.cents / 100, sa = si;
    while (na < -0.4 && sa > 0) { sa--; na = n.m + r.cents / 100 - PA_OPEN[sa] + TN(n.m, sa); }   /* lower than this open string: where it is played, a string down (Trix) */
    na = Math.max(-0.4, na);
    function mm(x) { return PA_LEN * (1 - Math.pow(2, -x / 12)); }
    oth.forEach(function (q) { q.ne = q.n.m - PA_OPEN[q.n.si] + TN(q.n.m, q.n.si); q.na = Math.max(-0.4, q.ne + q.cents / 100); });
    var top = Math.max(7, minTop || 0, Math.ceil(Math.max.apply(null, [ne, na].concat(oth.map(function (q) { return Math.max(q.ne, q.na); })))) + 1), COL = ['#66AEE6', '#74C493', '#E3A24C', '#E0457B'];
    var W = 150, X0 = 22, DX = (W - 2 * X0) / 3, Y0 = 26, H = Math.max(210, 22 * top + 40), K = (H - Y0 - 14) / mm(top), R = Math.min(10, K * (mm(1) - mm(0)) / 2 - 1);
    function Y(x) { return Y0 + K * mm(x); }
    var kn = song.keyAt ? song.keyAt(n.b || 0) : { sf: song.sf || 0 }, root = ((kn.sf * 7) % 12 + 12) % 12, inKey = {};
    [0, 2, 4, 5, 7, 9, 11].forEach(function (i) { inKey[(root + i) % 12] = true; });
    var kind = Math.abs(r.cents) <= ASSESS.IN_TUNE ? '#23963a' : Math.abs(r.cents) <= ASSESS.RED ? '#d68a00' : '#d23b2f';
    var o = ['<svg class="pa-fb" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" role="img" aria-label="Fingerboard">'];
    o.push('<rect x="4" y="' + (Y0 - 8) + '" width="' + (W - 8) + '" height="' + (H - Y0 + 4) + '" rx="8" class="pa-fb-wood"/>');
    o.push('<rect x="4" y="' + (Y0 - 10) + '" width="' + (W - 8) + '" height="4" rx="2" class="pa-fb-nut"/>');
    for (var s4 = 0; s4 < 4; s4++) {
      var x = X0 + s4 * DX;
      o.push('<text x="' + x + '" y="12" class="pa-fb-lab" fill="' + COL[s4] + '">' + PA_SNAME[s4] + '</text>');
      o.push('<line x1="' + x + '" y1="' + (Y0 - 6) + '" x2="' + x + '" y2="' + (H - 6) + '" stroke="' + COL[s4] + '" class="pa-fb-str"/>');
      for (var j = 0; j <= top; j++) {
        var oq = oth.filter(function (q) { return q.n.si === s4 && q.n.m - PA_OPEN[s4] === j; })[0];
        var m = PA_OPEN[s4] + j, y = Y(j + TN(m, s4)), lit = (s4 === si && j === n.m - open) || !!oq, key = inKey[m % 12];
        var nm = APP.board.name(m).replace(/-?\d+$/, '');
        o.push('<circle cx="' + x + '" cy="' + y.toFixed(1) + '" r="' + R.toFixed(1) + '" class="pa-fb-n' + (lit ? ' lit' : key ? ' key' : '') + '" style="--c:' + COL[s4] + '"/>');
        if (R >= 7) o.push('<text x="' + x + '" y="' + (y + 3).toFixed(1) + '" class="pa-fb-t' + (lit ? ' lit' : '') + '">' + (lit && (oq ? oq.n.fg : n.fg) > 0 ? (oq ? oq.n.fg : n.fg) : nm) + '</text>');
      }
    }
    if (Math.abs(r.cents) > ASSESS.IN_TUNE && (n.fg !== 0 || Math.abs(r.cents) >= PA_WRONG)) o.push('<circle cx="' + (X0 + sa * DX) + '" cy="' + Y(na).toFixed(1) + '" r="' + (R * 0.62).toFixed(1) + '" fill="' + kind + '" class="pa-fb-got"/>');   /* in tune or open: the written place only (Trix) */
    oth.forEach(function (q) {   /* the other note's own disc where its pitch puts the finger */
      if (Math.abs(q.cents) <= ASSESS.IN_TUNE) return;
      var kq = Math.abs(q.cents) <= ASSESS.RED ? '#d68a00' : '#d23b2f';
      o.push('<circle cx="' + (X0 + q.n.si * DX) + '" cy="' + Y(q.na).toFixed(1) + '" r="' + (R * 0.62).toFixed(1) + '" fill="' + kq + '" class="pa-fb-got"/>');
    });
    o.push('</svg>');
    var w = document.createElement('div'); w.innerHTML = o.join('');
    var d = mm(na) - mm(ne), p0 = document.createElement('p'); p0.className = 'pa-fb-say';
    p0.textContent = Math.abs(r.cents) <= ASSESS.IN_TUNE ? 'Finger in place.' : 'Finger about ' + Math.max(0.1, Math.abs(d)).toFixed(1) + ' mm too close to the ' + (d > 0 ? 'bridge' : 'scroll') + '.';
    return { svg: w.firstChild, say: p0 };
  }
  /* Fingerings, paused (Trix): a tapped note's card, as Play-along's, without a result: its name, string, finger and position,
     and the fingerboard with the note lit (and the other note of a double stop) */
  function fgCardOpen(k, from) {
    if (!song || !paCardEl || paOn) return;
    var n0 = song.notes[k]; if (!n0) return;
    if (paCardEl.parentNode !== document.body) document.body.appendChild(paCardEl);   /* it lives in Play-along's view, hidden here */
    var bars = song.bars || [], bi = -1; bars.forEach(function (b, i) { if (b.beat <= n0.b + 1e-6) bi = i; });
    $('paCardN').textContent = n0.wsp && n0.wsp[0] >= 0 && Math.abs(n0.wsp[1]) <= 2 ? 'CDEFGAB'[n0.wsp[0]] + ['𝄫', '♭', '', '♯', '𝄪'][n0.wsp[1] + 2] + n0.wsp[2] : APP.board.name(n0.m);   /* as written (E♭, not D♯) */
    $('paCardT').textContent = bars[bi] ? (bars[bi].num === '0' ? 'Upbeat' : 'Bar ' + bars[bi].num) : '';
    var box = $('paCardB'); box.textContent = ''; box.classList.remove('has-fb');
    function line(t) { var p0 = document.createElement('p'); p0.textContent = t; box.appendChild(p0); }
    var ORD = function (i) { return i + (i % 10 === 1 && i !== 11 ? 'st' : i % 10 === 2 && i !== 12 ? 'nd' : i % 10 === 3 && i !== 13 ? 'rd' : 'th'); };
    if (n0.si >= 0) line(n0.fg === 0 ? 'Open ' + PA_SNAME[n0.si] + ' string' : PA_SNAME[n0.si] + ' string, finger ' + n0.fg);
    else line('Above the fingerboard shown: heard, not lit.');   /* no string planned (Hermes F136: an empty card) */
    if (n0.si >= 0 && n0.fg !== 0) { if (n0.half) line('Half position'); else if (n0.hand >= 0) line(ORD(n0.hand + 1) + ' position'); }
    if (n0.tup) {   /* the ratio the file gives (Hermes F139: Caprice 24's 4:6, 3:4, 8:4, 9:4); a guess only when it gives none */
      var tn = n0.tn || (n0.tup === 5 || n0.tup === 6 || n0.tup === 7 ? 4 : 2);
      line(n0.tup === 3 && tn === 2 ? 'Triplet: three in the time of two' : n0.tup + ' notes in the time of ' + tn);
    }
    var lenV = fgLenUnnamed(n0); if (lenV !== null) line(lenV < 0.125 ? 'Shorter than a demisemiquaver' : 'Lasts ' + fgBeats(lenV) + ' beats (crotchets)');   /* a value with no Symbols card (Hermes F138) */
    var oth = song.notes.filter(function (q, i) { return i !== k && !q.grace && Math.abs(q.t - n0.t) < 1e-4; });
    if (oth.length) line('Double stop with ' + oth.map(function (q) { return APP.board.name(q.m); }).join(', '));
    var syms = fgSymbols(n0, k), symBox = null;
    if (syms.length) {   /* the Symbols page's cards for what is written on this note, centred in the space under the lines (Trix) */
      symBox = document.createElement('div'); symBox.className = 'fg-syms';
      syms.forEach(function (li) {
        var d = document.createElement('div'); d.className = 'fg-sym';
        var g = li.querySelector('.sym'); if (g) d.appendChild(g.cloneNode(true));
        var b = document.createElement('b'); b.textContent = li.getAttribute('data-sym'); d.appendChild(b);
        var sm = li.querySelector('small'); if (sm) { var s2 = document.createElement('small'); s2.textContent = sm.textContent; d.appendChild(s2); }
        var p1 = document.createElement('p'); p1.textContent = li.getAttribute('data-tip'); d.appendChild(p1);
        symBox.appendChild(d);
      });
    }
    var othB = oth.filter(function (q) { return q.si >= 0; }).map(function (q) { return { n: q, cents: 0 }; });
    if (n0.si >= 0) {
      var fb = paFingerSvg(n0, { cents: 0 }, k, othB);
      var txt = document.createElement('div'); txt.className = 'pa-fb-txt fg-txt';
      while (box.firstChild) txt.appendChild(box.firstChild);
      var more = null;
      if (symBox && syms.length > 1) {   /* the first card centred in the space under the lines (Trix), the rest side by side under both */
        more = document.createElement('div'); more.className = 'fg-syms wide';
        while (symBox.children.length > 1) more.appendChild(symBox.children[1]);
      }
      if (symBox) txt.appendChild(symBox);
      box.appendChild(txt); box.appendChild(fb.svg); box.classList.add('has-fb');
      if (more) box.appendChild(more);
    } else if (symBox) box.appendChild(symBox);
    var rr = from && from.getBoundingClientRect ? from.getBoundingClientRect() : null, up = rr ? rr.top + rr.height / 2 > window.innerHeight / 2 : false;
    paCardEl.classList.toggle('up', up);
    $('paCardC').style.maxHeight = rr ? Math.max(160, up ? rr.top - 30 : window.innerHeight - rr.bottom - 30) + 'px' : '';
    paCardEl.hidden = false;
    /* the board as tall as the lines and card beside it (Trix: no blank space under it): more of the string, further up */
    var fsv = box.querySelector('svg.pa-fb'), ftx = box.querySelector('.fg-txt');
    if (fsv && ftx) {
      var rs = fsv.getBoundingClientRect(), need = ftx.scrollHeight;
      if (rs.width && need > rs.height + 12) {
        var rows = Math.min(24, Math.floor((need * 150 / rs.width - 40) / 22));
        var fb2 = paFingerSvg(n0, { cents: 0 }, k, othB, rows);
        if (fb2.svg) fsv.parentNode.replaceChild(fb2.svg, fsv);
      }
    }
    try { $('paCardC').focus({ preventScroll: true }); } catch (e) {}
  }
  /* the written marks on a note, as the Symbols page names them: its length, accidental, slur, articulations, bowing, ornaments,
     and a dynamic or hairpin that starts on it */
  var SYM_ART = { staccato: 'Staccato', staccatissimo: 'Staccatissimo', tenuto: 'Tenuto', accent: 'Accent', 'strong-accent': 'Marcato',
    'up-bow': 'Up bow', 'down-bow': 'Down bow', fermata: 'Fermata', 'trill-mark': 'Trill', turn: 'Turn', 'inverted-turn': 'Inverted turn',
    'inverted-mordent': 'Mordent', 'inverted-mordent-long': 'Mordent', mordent: 'Lower mordent', 'mordent-long': 'Lower mordent' };
  var SYM_DYN = { ppp: 'Softest', pp: 'Very soft', p: 'Soft', mp: 'Fairly soft', mf: 'Fairly loud', f: 'Loud', ff: 'Very loud', fff: 'Loudest',
    sf: 'Sudden accent', sfz: 'Sudden accent', fz: 'Sudden accent', fp: 'Loud, then soft', sfp: 'Accent, then soft' };
  var FG_LEN = { 0.125: 'Demisemiquaver (32nd note)', 0.25: 'Semiquaver (16th note)', 0.375: 'Dotted semiquaver', 0.5: 'Quaver (eighth note)', 0.75: 'Dotted quaver', 1: 'Crotchet (quarter note)', 1.5: 'Dotted crotchet', 2: 'Minim (half note)', 3: 'Dotted minim', 4: 'Semibreve (whole note)' };
  function fgLenRaw(n) { return n.tup ? n.wl || 0 : n.wl || n.own || 0; }
  function fgOwn(n) {   /* the written value, in crotchets: on the ⅛ grid when it is within 0.03 of it (a dotted semiquaver is ⅜: Hermes F141),
       else to 0.01, so a MIDI length such as 0.3229 is not named a dotted note (Hermes F142) */
    var x = fgLenRaw(n), r = Math.round(x * 8) / 8;
    return Math.abs(r - x) <= 0.03 ? r : Math.round(x * 100) / 100;
  }
  function fgLenUnnamed(n) {   /* the value when no Symbols card names it (Hermes F138), else null */
    if (n.grace) return null;
    var own = fgOwn(n); if (FG_LEN[own]) return null;
    return own > 0 ? own : Math.round(fgLenRaw(n) * 1000) / 1000;
  }
  function fgBeats(v) { var w = Math.floor(v), f = { 0: '', 0.125: '⅛', 0.25: '¼', 0.375: '⅜', 0.5: '½', 0.625: '⅝', 0.75: '¾', 0.875: '⅞' }[v - w]; return f === undefined ? String(Math.round(v * 100) / 100) : (w ? w : '') + f || '0'; }
  function fgSymbols(n, k) {
    var want = [];
    if (!n.grace) {   /* the written value (a triplet quaver is a quaver; Trix: its card was missing) */
      var L = FG_LEN;
      var own = fgOwn(n); if (L[own]) want.push(L[own]);
    }
    if (n.wsp && n.wsp[0] >= 0) {   /* an accidental the key does not give */
      var kk = song.keyAt ? song.keyAt(n.b) : { sf: song.sf || 0 }, ka = 0;
      for (var j = 0; j < Math.abs(kk.sf); j++) if ((kk.sf > 0 ? [3, 0, 4, 1, 5, 2, 6] : [6, 2, 5, 1, 4, 0, 3])[j] === n.wsp[0]) ka = kk.sf > 0 ? 1 : -1;
      if (n.wsp[1] !== ka) want.push({ '2': 'Double sharp', '1': 'Sharp', '0': 'Natural', '-1': 'Flat', '-2': 'Double flat' }[String(n.wsp[1])]);
    }
    if (n.grace) want.push(n.grace === 'app' ? 'Appoggiatura' : 'Acciaccatura');
    var depth = 0; for (var i = 0; i < k; i++) (song.notes[i].slur || []).forEach(function (x) { depth += x.t === 'start' ? 1 : x.t === 'stop' && depth > 0 ? -1 : 0; });
    if (depth > 0 || (n.slur || []).some(function (x) { return x.t === 'start' || x.t === 'stop'; })) want.push('Slur');
    (n.art || []).forEach(function (a) { if (SYM_ART[a]) want.push(SYM_ART[a]); });
    if (n.pz) want.push('Pizzicato');
    if (n.harm) want.push('Harmonic');
    if (n.trem) want.push('Tremolo');
    (song.marks || []).forEach(function (m) {
      if (Math.abs(m.beat - n.b) > 1e-3) return;
      if (m.kind === 'dyn') String(m.text || '').split(' ').forEach(function (t) { if (SYM_DYN[t]) want.push(SYM_DYN[t]); });
      else if (m.kind === 'wedge' && m.text !== 'stop') want.push(m.text === 'crescendo' ? 'Get louder' : 'Get softer');
      else if (m.kind === 'words' && /^cresc/i.test(m.text)) want.push('Get louder');
      else if (m.kind === 'words' && /^(dim|decresc)/i.test(m.text)) want.push('Get softer');
    });
    var seen = {}, out = [];
    want.forEach(function (w) {
      if (!w || seen[w]) return; seen[w] = 1;
      var li = document.querySelector('#symbols li[data-sym="' + w + '"]'); if (li) out.push(li);
    });
    return out;
  }
  /* a tapped rest on the Fingerings pages (Trix): its Symbols card, with its bar and length */
  function fgRestOpen(b, v, from) {
    if (!song || !paCardEl || paOn) return;
    if (paCardEl.parentNode !== document.body) document.body.appendChild(paCardEl);
    var base = v === 3 ? 2 : v === 1.5 ? 1 : v === 0.75 ? 0.5 : v;
    var name = { 4: 'Semibreve rest', 2: 'Minim rest', 1: 'Crotchet rest', 0.5: 'Quaver rest', 0.25: 'Semiquaver rest' }[base];
    var bars = song.bars || [], bi = -1; bars.forEach(function (x, i) { if (x.beat <= b + 1e-6) bi = i; });
    $('paCardN').textContent = 'Rest';
    $('paCardT').textContent = bars[bi] ? (bars[bi].num === '0' ? 'Upbeat' : 'Bar ' + bars[bi].num) : '';
    var box = $('paCardB'); box.textContent = ''; box.classList.remove('has-fb');
    if (base !== v) { var p0 = document.createElement('p'); p0.textContent = 'Dotted: half as long again'; box.appendChild(p0); }
    var li = name && document.querySelector('#symbols li[data-sym="' + name + '"]');
    if (li) {
      var sb = document.createElement('div'), d = document.createElement('div'); sb.className = 'fg-syms'; d.className = 'fg-sym';
      var g = li.querySelector('.sym'); if (g) d.appendChild(g.cloneNode(true));
      var bb = document.createElement('b'); bb.textContent = name; d.appendChild(bb);
      var sm = li.querySelector('small'); if (sm) { var s2 = document.createElement('small'); s2.textContent = sm.textContent; d.appendChild(s2); }
      var p1 = document.createElement('p'); p1.textContent = li.getAttribute('data-tip'); d.appendChild(p1);
      sb.appendChild(d); box.appendChild(sb);
    }
    var rr = from.getBoundingClientRect(), up = rr.top + rr.height / 2 > window.innerHeight / 2;
    paCardEl.classList.toggle('up', up);
    $('paCardC').style.maxHeight = Math.max(160, up ? rr.top - 30 : window.innerHeight - rr.bottom - 30) + 'px';
    paCardEl.hidden = false;
    try { $('paCardC').focus({ preventScroll: true }); } catch (e) {}
  }
  APP.paForget = function () { if (paTake || !paRes) return; paRes = null; paBrowse = null; paClearTints(); paSay(''); paCardClose(); paUi(); };
  function paCardClose() { if (paCardEl.hidden) return; paCardEl.hidden = true; APP.board.off('pa-card'); APP.board.heard(null); }
  $('paCardC').addEventListener('click', paCardClose);   /* a tap on the card closes it */
  document.addEventListener('pointerdown', function (e) { if (!paCardEl.hidden && !$('paCardC').contains(e.target)) paCardClose(); }, true);   /* and a tap anywhere else */
  paCardEl.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { e.stopPropagation(); paCardClose(); }
    else if (e.key === 'Tab') { e.preventDefault(); $('paCardC').focus(); }   /* one stop, the card itself (Hermes F86) */
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !paCardEl.hidden) { e.stopPropagation(); paCardClose(); } }, true);   /* Esc closes it from anywhere */
  function paRetint() {
    paClearTints();
    if (!paOn || !paRes || paRes.empty || !song) return;   /* only while Play-along shows (Hermes: an analysis ending after the tool was left) */
    var bars = song.bars || [], ns = song.notes, st = {}, barOf = {};
    paResOf = {}; paBarOf = barOf; paPrinted = {};
    function tk(r) { if (r.timing === null || r.timing === undefined) return null; var a = Math.abs(r.timing); return a <= r.tOk ? 'ok' : a <= r.tRed ? 'amber' : 'red'; }
    paRes.bars.forEach(function (b, bi) {
      b.notes.forEach(function (r) {
        var kind = r.missed ? 'miss' : r.noPitch ? 'np' : r.cents === undefined ? 'na' : Math.abs(r.cents) <= ASSESS.IN_TUNE ? 'ok' : Math.abs(r.cents) <= ASSESS.RED ? 'amber' : 'red';
        /* far off (Trix: C written, D played): the written note grey, the note played drawn in red where it sits */
        var played = kind === 'red' && Math.abs(r.cents) >= PA_WRONG ? r.m + Math.round(r.cents / 100) : null;
        if (played !== null && played === r.m) played = null;
        var per = {}; if (r.each) r.each.forEach(function (o) { per[o.k] = o; });   /* a double stop measured note by note: each head its own */
        r.idx.forEach(function (k) {
          var o = per[k];
          if (o) {
            var ok2 = o.cents === undefined ? 'na' : Math.abs(o.cents) <= ASSESS.IN_TUNE ? 'ok' : Math.abs(o.cents) <= ASSESS.RED ? 'amber' : 'red';
            var pl2 = ok2 === 'red' && Math.abs(o.cents) >= PA_WRONG ? o.m + Math.round(o.cents / 100) : null; if (pl2 === o.m) pl2 = null;
            st[k] = { kind: ok2, time: tk(r), played: pl2, c: o.cents === undefined ? null : o.cents, t0: r.timing, t1: r.exit }; barOf[k] = bi; paResOf[k] = r; return;
          }
          st[k] = { kind: kind, time: r.missed ? null : tk(r), played: r.chord && r.pick !== k ? null : played, c: kind === 'np' ? 0 : kind === 'na' || r.missed ? null : r.cents,   /* a double stop with no pitch: its timing stem, at the written height, no head */ t0: r.missed ? null : r.timing, t1: r.missed ? null : r.exit }; barOf[k] = bi; paResOf[k] = r; });
      });
    });
    paNoteSt = st; wfDirty();
    /* each bar's colour as a heat map (Trix): every note's deviation — pitch in red-band units (|cents| / 25) plus start in
       red-band units (|ms| / its red limit), each capped at 2; a missed note 4; a double stop with no pitch its start twice; a
       chord's notes each with the chord's start — averaged per bar; then within this take the worst bar is red, the best green
       and the rest shade through amber by where they fall. Nothing heard: no colours at all */
    var grade = {}, heard = false, lo = Infinity, hi = -Infinity;
    paRes.bars.forEach(function (b, bi) {
      var sum = 0, n = 0;
      function tPart(r) { return r.timing == null ? 1 : Math.min(2, Math.abs(r.timing) / r.tRed); }
      b.notes.forEach(function (r) {
        if (r.missed) { var mc = r.chord && r.idx ? r.idx.length : 1; sum += 4 * mc; n += mc; return; }   /* a missed chord: each note (Hermes F115) */
        heard = true;
        if (r.noPitch) { sum += 2 * tPart(r); n++; return; }
        if (r.each) { r.each.forEach(function (o) { sum += (o.cents === undefined ? 2 : Math.min(2, Math.abs(o.cents) / ASSESS.RED)) + tPart(r); n++; }); return; }
        sum += (r.cents === undefined ? 2 : Math.min(2, Math.abs(r.cents) / ASSESS.RED)) + tPart(r); n++;
      });
      if (n) { grade[bi] = sum / n; lo = Math.min(lo, grade[bi]); hi = Math.max(hi, grade[bi]); }
    });
    if (!heard) grade = {};
    /* half where the bar ranks in this take, half how good it is outright (a deviation of 2 = both pitch and start at their red
       limits = fully red): a take's worst bar that is still good is amber, not red; a best bar that is poor is amber, not green (Trix) */
    else Object.keys(grade).forEach(function (bi) { var rel = hi - lo > 1e-9 ? (grade[bi] - lo) / (hi - lo) : 0.5, abs = Math.min(1, grade[bi] / 2); grade[bi] = 0.5 * rel + 0.5 * abs; });
    function heatFill(h) {   /* 0 green, 0.5 amber, 1 red */
      var G = [46, 160, 67], A = [232, 164, 32], R = [214, 48, 39], u = h <= 0.5 ? h * 2 : (h - 0.5) * 2, x = h <= 0.5 ? G : A, y = h <= 0.5 ? A : R;
      return 'rgba(' + [0, 1, 2].map(function (i) { return Math.round(x[i] + (y[i] - x[i]) * u); }).join(',') + ',' + (0.11 + 0.04 * (1 - Math.abs(h - 0.5) * 2)).toFixed(3) + ')';
    }
    function draw(root, merge) {
      if (!root) return;
      var NS = 'http://www.w3.org/2000/svg', spans = [];
      Array.prototype.forEach.call(root.querySelectorAll('.mp-n[data-k]:not(.mp-grace)'), function (g) {
        var k = +g.getAttribute('data-k'), m = merge ? merge[k] || st[k] : st[k], head = g.querySelector('ellipse.head');
        if (!m || !head) return;
        var wrong = m.played !== null && m.played !== undefined;
        g.classList.add('pa-p'); if (m.kind === 'miss' || m.kind === 'na' || wrong) g.classList.add('pa-miss');   /* the written note stays ink; grey when missed */
        if (wrong && (m.c === null || m.c === undefined)) g.parentNode.insertBefore(paPlayedHead(m.played, +head.getAttribute('cx'), +head.getAttribute('cy'), song.notes[k].b), g.nextSibling);   /* with a shadow it goes on the shadow's stem (below) */
        g.setAttribute('data-pabar', barOf[k]); g.setAttribute('data-pak', (merge ? 'p' : 's') + k);
        var gr = null; (merge ? paPrinted[k] || [k] : [k]).forEach(function (kk) { var gg = grade[barOf[kk]]; if (gg !== undefined && (gr === null || gg > gr)) gr = gg; });   /* repeats: the worse time round */
        if (gr !== null) {
          var hx0 = +head.getAttribute('cx'), par = g.parentNode, sp = null;
          for (var q = 0; q < spans.length; q++) if (spans[q].par === par && spans[q].bar === barOf[k]) { sp = spans[q]; break; }
          if (!sp) spans.push(sp = { par: par, bar: barOf[k], a: hx0, b: hx0, gr: gr }); sp.a = Math.min(sp.a, hx0); sp.b = Math.max(sp.b, hx0);
        }
        /* the shadow note (Trix): a coloured note behind the written one. Up / down = pitch (half a space per 25 ¢, at most 1.5
           spaces), head colour = pitch band; left / right = timing (the middle of start and end: left = early overall, 1 px per 7 ms,
           at most 18 px), stem colour = timing band; a longer stem = held longer than written, shorter = cut short, the written
           length when right; the head keeps its shape (Trix) */
        if (m.c !== null && m.c !== undefined) {
          var cx = +head.getAttribute('cx'), cy = +head.getAttribute('cy'), rx = +head.getAttribute('rx') || S * 0.6, ry = +head.getAttribute('ry') || S * 0.45;
          var t0 = m.t0 == null ? 0 : m.t0, t1 = m.t1 == null ? t0 : m.t1;
          var dy = wrong ? 0 : -Math.max(-1.5 * S, Math.min(1.5 * S, m.c / 25 * S / 2)), dx = Math.max(-18, Math.min(18, (t0 + t1) / 2 / 7));
          var pw = wrong ? paPlayedHead(m.played, cx, cy, song.notes[k].b) : null, lf = Math.max(0.45, Math.min(1.9, 1 + (t1 - t0) / 400)), hy = wrong ? pw.py : cy + dy, HR = rx, VR = ry, hx;   /* the written head's own size (Trix) */   /* lf: the stem's length against the written one */
          var up = true; Array.prototype.forEach.call(g.querySelectorAll('line, path.stem'), function (l) {   /* the stem goes the way the written one does (Hermes F92: stems are paths) */
            if (l.nodeName === 'path') {
              var md = (l.getAttribute('d') || '').match(/^M(-?[\d.]+) (-?[\d.]+)V(-?[\d.]+)/);
              if (md && Math.abs(+md[1] - cx) <= rx + 2 && Math.abs(+md[3] - +md[2]) > 2 * S) up = +md[3] < +md[2];
              return;
            }
            var x1 = +l.getAttribute('x1'), y1 = +l.getAttribute('y1'), y2 = +l.getAttribute('y2');
            if (Math.abs(x1 - cx) <= rx + 2 && Math.abs(y2 - y1) > 2 * S) up = Math.min(y1, y2) < cy - S;
          });
          var sxS = (up ? cx + rx : cx - rx) + dx, sy2 = up ? hy - 3.4 * S * lf : hy + 3.4 * S * lf, sh = document.createElementNS(NS, 'g');   /* the stem where the written one is, moved by the timing */
          hx = up ? sxS - HR + 1.2 : sxS + HR - 1.2;
          /* drawn as the written note's value (Trix): hollow from a minim, no stem on a semibreve, flags for quavers and shorter
             (a beamed note gets its flags here, since the shadow stands alone) */
          var nLen = +g.getAttribute('data-len') || 1, nDotted = nLen === 3 || nLen === 1.5 || nLen === 0.75 || nLen === 0.375 || nLen === 6, wd = g.querySelector('circle.dot'), ddy = wd ? +wd.getAttribute('cy') - cy : -S / 2, nHollow = nLen >= 2, nStem = nLen < 4, nFl = nLen <= 0.125 ? 3 : nLen <= 0.25 ? 2 : nLen < 1 ? 1 : 0, flagsSvg = '';
          for (var fq = 0; fq < nFl && m.time; fq++) {
            var fy = sy2 + (up ? 1 : -1) * fq * 7, fd = up ? 1 : -1;
            flagsSvg += '<path class="pa-sf ' + m.time + '" d="M' + sxS.toFixed(1) + ' ' + fy.toFixed(1) + 'c1 ' + (5 * fd) + ' 8 ' + (7 * fd) + ' 6 ' + (15 * fd) + 'c1 ' + (-6 * fd) + ' -3 ' + (-9 * fd) + ' -6 ' + (-10 * fd) + 'z"/>';
          }   /* the head hangs on the stem and grows away from it (Trix) */
          sh.setAttribute('class', 'pa-sh'); sh.setAttribute('data-pabar', barOf[k]); sh.setAttribute('data-pak', (merge ? 'p' : 's') + k);
          sh.innerHTML = '<rect class="pa-hit" x="' + (Math.min(cx, hx) - HR - 4).toFixed(1) + '" y="' + (cy - 2.5 * S).toFixed(1) + '" width="' + (Math.abs(hx - cx) + 2 * HR + 8).toFixed(1) + '" height="' + (5 * S).toFixed(1) + '"/>' +
            (m.time && nStem ? '<line class="pa-sk ' + m.time + '" x1="' + sxS.toFixed(1) + '" y1="' + hy.toFixed(1) + '" x2="' + sxS.toFixed(1) + '" y2="' + sy2.toFixed(1) + '"/>' + flagsSvg : '') +
            (wrong || m.kind === 'np' ? '' : '<ellipse class="pa-sd ' + (m.kind === 'na' ? 'ok' : m.kind) + (nHollow ? ' hollow' : '') + '" cx="' + hx.toFixed(1) + '" cy="' + hy.toFixed(1) + '" rx="' + HR.toFixed(1) + '" ry="' + VR.toFixed(1) + '" transform="rotate(-20 ' + hx.toFixed(1) + ' ' + hy.toFixed(1) + ')"/>' +
              (nDotted ? '<circle class="pa-sdt ' + (m.kind === 'na' ? 'ok' : m.kind) + '" cx="' + (hx + HR + 4.5).toFixed(1) + '" cy="' + (hy + ddy).toFixed(1) + '" r="1.9"/>' : ''));   /* a dotted value keeps its dot (Hermes F96) */   /* a wrong note: the red played head says the pitch */
          g.parentNode.insertBefore(sh, g);   /* behind the written note: its shadow */
          if (wrong) g.parentNode.insertBefore(paPlayedHead(m.played, cx, cy, song.notes[k].b, hx), g.nextSibling);   /* the note played, on its own stem */
        }
      });
      spans.forEach(function (sp) {   /* behind everything in its system / section, barline to barline (Trix) */
        if (!sp.par.paBl) sp.par.paBl = Array.prototype.map.call(sp.par.querySelectorAll('path.bl'), function (pth) { var mm = /^M\s*(-?[\d.]+)/.exec(pth.getAttribute('d') || ''); return mm ? +mm[1] : null; }).filter(function (x) { return x !== null; }).sort(function (u, v) { return u - v; });
        var L = sp.a - 16, R = sp.b + 24, pb = sp.par.paBl.filter(function (x) { return x < sp.a - 2; }).pop();
        if (pb !== undefined && pb > sp.a - 120) L = pb;   /* the bar's own opening barline; the first bar of a line starts just before its first note */
        var nb = sp.par.paBl.filter(function (x) { return x > sp.b + 2; })[0]; if (nb !== undefined && nb < sp.b + 120) R = nb;
        var r = document.createElementNS(NS, 'rect');
        r.setAttribute('class', 'pa-bt'); r.setAttribute('fill', heatFill(sp.gr)); r.setAttribute('data-heat', sp.gr.toFixed(2)); r.setAttribute('x', L.toFixed(1)); r.setAttribute('y', Y0 - 3 * S);
        r.setAttribute('width', (R - L).toFixed(1)); r.setAttribute('height', 10 * S); r.setAttribute('rx', 0);
        sp.par.insertBefore(r, sp.par.firstChild);
      });
    }
    /* the pages: each played note onto its printed note (the same bar of the score, the same place in it, the same pitch) */
    var first = {}, merged = {}, TR = { ok: 0, amber: 1, red: 2 };
    ns.forEach(function (n, k) {
      var bo = song.barAt ? song.barAt(n.b + 1e-6) : null, key = (bo && bo.mi !== undefined ? bo.mi : 'b') + ':' + (bo ? (n.b - bo.beat).toFixed(3) : n.b.toFixed(3)) + ':' + n.m;
      if (first[key] === undefined) first[key] = k;
      var w = first[key], s0 = st[k]; if (!s0) return;
      (paPrinted[w] = paPrinted[w] || []).push(k);
      if (barOf[w] === undefined) barOf[w] = barOf[k];
      var cur = merged[w];
      if (!cur) { merged[w] = { kind: s0.kind, time: s0.time, played: s0.played, c: s0.c, t0: s0.t0, t1: s0.t1 }; return; }
      if (s0.c !== null && s0.c !== undefined && (cur.c === null || cur.c === undefined || Math.abs(s0.c) > Math.abs(cur.c))) cur.c = s0.c;   /* a repeat: the worse time round shows */
      if (s0.time && (!cur.time || TR[s0.time] > TR[cur.time])) { cur.t0 = s0.t0; cur.t1 = s0.t1; }
      if (PA_RANK[s0.kind] > PA_RANK[cur.kind]) cur.kind = s0.kind;
      if (s0.played !== null && s0.played !== undefined && (cur.played === null || cur.played === undefined)) cur.played = s0.played;
      if (s0.time && (!cur.time || TR[s0.time] > TR[cur.time])) cur.time = s0.time;
    });
    draw(fgPages, merged);
    draw(svg, null);
  }
  /* the pages and the strip redraw themselves (a resize, a new layout): the tints come back */
  var paFgRender0 = fgRender; fgRender = function () { paFgRender0(); if (paOn) { paRetint(); paTickMarks(); } };
  var paDraw0 = drawScore; drawScore = function () { paDraw0(); if (paOn) paRetint(); };
  /* while the tool shows, a tap on the pages or the strip does not move the player (the take drives it) */
  [fgPages, scoreEl].forEach(function (el) {
    if (!el) return;
    el.addEventListener('click', function (e) {   /* a tap on a marked note (or its timing background) opens its card; any other tap does nothing */
      if (!paOn || (e.target.closest && e.target.closest('#mpTools'))) return;   /* the view buttons and Fingerings on the score still work */
      if (paDragMoved) { paDragMoved = false; e.stopImmediatePropagation(); e.preventDefault(); return; }   /* the end of a drag is not a tap */
      var t = e.target.closest && e.target.closest('[data-pabar]');
      if (!t && el === scoreEl && paRes) {   /* the strip's notes take no pointer: the marked note nearest the tap, within 24 px */
        var best = null, bd = 24;
        Array.prototype.forEach.call(svg.querySelectorAll('.mp-n.pa-p'), function (g) {
          var r = g.getBoundingClientRect(); if (!r.width) return;
          var d = Math.abs(e.clientX - (r.left + r.right) / 2); if (d < bd && e.clientY > r.top - 30 && e.clientY < r.bottom + 30) { bd = d; best = g; }
        });
        t = best;
      }
      e.stopImmediatePropagation(); e.preventDefault();
      if (t && !paTake) paCardOpen(t.getAttribute('data-pak'), t);   /* what happened on that note (Trix) */
    }, true);
  });
  /* Live with a result (Trix): drag the strip to go through the notes; a tap on one opens its card */
  function paBeatAtX(x) {   /* the beat drawn at x on the strip: xAt runs one way, so halve the range */
    var lo = -4, hi = song.beats + 4;
    for (var i = 0; i < 40; i++) { var mid = (lo + hi) / 2; if (xAt(mid) < x) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  }
  function paCanBrowse() { return paOn && paRes && !paRes.empty && !paTake && paView !== 'pages' && song && xAt; }
  scoreEl.addEventListener('pointerdown', function (e) {
    if (!paCanBrowse()) return;
    paDrag = { x: e.clientX, beat: paBrowse != null ? paBrowse : song.toBeat(pos), id: e.pointerId }; paDragMoved = false;
    try { scoreEl.setPointerCapture(e.pointerId); } catch (err) {}
  });
  scoreEl.addEventListener('pointermove', function (e) {
    if (!paDrag || e.pointerId !== paDrag.id) return;
    var dx = e.clientX - paDrag.x, z = full ? (fsShort ? 0.8 : 1.4) : 1;
    if (!paDragMoved && Math.abs(dx) < 6) return;
    paDragMoved = true;
    paBrowse = Math.max(-1, Math.min(song.beats, paBeatAtX(xAt(paDrag.beat) - dx / z)));
    scroll();
  });
  ['pointerup', 'pointercancel'].forEach(function (ev) { window.addEventListener(ev, function () { if (!paDrag) return; paDrag = null; if (paDragMoved) setTimeout(function () { paDragMoved = false; }, 0); }, true); });   /* released anywhere (off the strip too); only the click that ends this drag is swallowed */
  scoreEl.addEventListener('wheel', function (e) {   /* a trackpad or a mouse wheel: the same */
    if (!paCanBrowse() || Math.abs(e.deltaX) + Math.abs(e.deltaY) < 1) return;
    e.preventDefault();
    var b0 = paBrowse != null ? paBrowse : song.toBeat(pos);
    paBrowse = Math.max(-1, Math.min(song.beats, paBeatAtX(xAt(b0) + (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY))));
    scroll();
  }, { passive: false });
  document.addEventListener('visibilitychange', function () { if (document.hidden && paTake) paStop(); });   /* the phone locks or another app opens: the take ends there */
  document.addEventListener('i18n', function () { if (paOn) { paUi(); if (paRes) paShowResult(); } });
  /* the tune row (picker + Import) sits at the top of Play-along, above Pages | Live (Trix); back in Fingerings when it is left */
  var fgRowEl = document.querySelector('#view-fingering .fg-row'), fgRowHome = document.createComment('fg-row');
  if (fgRowEl) fgRowEl.parentNode.insertBefore(fgRowHome, fgRowEl);
  var fgPdfHome = document.createComment('fg-pdf');
  if ($('fgPdf')) $('fgPdf').parentNode.insertBefore(fgPdfHome, $('fgPdf'));
  /* the floating controls (Trix): slower / faster, the Mixer (no vibrato switch), A–B, fingerings shown, full screen (Live), lent by
     the player while Play-along shows and given back when it is left; each keeps a placeholder where it lives */
  paLent = ['mpSlower', '.mp-speed', 'mpFaster', 'mpMix', 'mpMixPop', 'mpAB', 'mpABPop', '.mp-lvwrap', 'mpFull'].map(function (q) {
    var el = q[0] === '.' ? bar.querySelector(q) || document.querySelector(q) : $(q), home = document.createComment('lent');
    if (el) el.parentNode.insertBefore(home, el);
    return { el: el, home: home };
  });
  function paFullSwap() {   /* in full screen the full-screen button lives at the board's corner as in the player; the pill hides */
    var f = $('mpFull'), x = paLent[paLent.length - 1];
    if (full) { if (f.parentNode === paFloatEl) x.home.parentNode.insertBefore(f, x.home.nextSibling); placeFull(); }
    else if (f.parentNode !== paFloatEl) { paFloatEl.appendChild(f); f.style.left = f.style.top = ''; }
    paUi();
  }
  function paLend(on) {
    paLent.forEach(function (x) {
      if (!x.el) return;
      if (on) paFloatEl.appendChild(x.el); else x.home.parentNode.insertBefore(x.el, x.home.nextSibling);
    });
    if (on) { var f = $('mpFull'); f.style.left = f.style.top = ''; }
    else placeFull();
  }
  function paRowUp(on) {
    paLend(on);
    if (!fgRowEl) return;
    if (on) $('view-playalong').insertBefore(fgRowEl, $('pa')); else fgRowHome.parentNode.insertBefore(fgRowEl, fgRowHome.nextSibling);
    /* Export (the Fingerings PDF) sits next to Import in the tune row here, both as icons only (Trix); back in its bar after */
    var pdf = $('fgPdf');
    if (pdf && on) fgRowEl.appendChild(pdf); else if (pdf && fgPdfHome.parentNode) fgPdfHome.parentNode.insertBefore(pdf, fgPdfHome.nextSibling);
  }
  APP.views.playalong = {
    show: function () { paRowUp(true); paOn = true; bg = false; appCall('rotate', false); paLayout(); paTickMarks(); if (paRes) paShowResult();
      if (paView === 'live' && phone() && innerWidth > innerHeight && !full) setFull(true, true);   /* entered sideways on Live: full screen, as the player's fingerboard (Hermes F150) */
    },
    hide: function () {
      partsOff();   /* the Violin/Accompaniment note leaves with its tool (Hermes F122: it lay over the Tuner) */
      if (paTake) paStop();   /* leaving the tool ends the take (the analysis still runs) */
      if (full) setFull(false); if (upRot) setUp(0); upHold = false;   /* the next tool upright */
      paRowUp(false); paOn = false; paBrowse = null; cancelAnimationFrame(paRaf); APP.board.heard(null); paClearTints(); paCardClose();   /* the browsed place is let go: the player follows the music again (Hermes F87) */
        /* the take's marks belong to Play-along: not on the Fingerings pages or their PDF (Hermes F84); back when it shows again */
      shown = false; fgShown = false; setMixOpen(false); setABOpen(false);
      if (APP.nextView !== 'midi' && APP.nextView !== 'fingering') { pause(); APP.board.player(false); }
      ['midi', 'board', 'fingering'].forEach(function (n) { var v = document.getElementById('view-' + n); if (v && APP.nextView !== n && !(APP.nextView === 'midi' && n === 'board')) v.hidden = true; });
    }
  };
  APP.mpNotes = function () { return song ? song.notes : null; };   /* tests */
  APP.paState = function () { return { pos: pos, speed: speed, take: paTake ? paTake.state : null, view: paView, result: paRes, mute: paMute, live: paLive, streak: paStreak, best: paBest, pops: paOn && song ? paWords().length : 0 }; };   /* tests */
  /* swipe between the tools (Trix): MIDI player, Fingerings and Play-along side by side, in that order; a swipe left on the
     player opens Fingerings, a swipe right on Fingerings opens the player, sliding in like a page, round in a loop. From the fingerboard
     too (Trix; in the player it only shows notes, a press plays nothing). Not from a slider, a list, an open panel, full screen, zoomed pages that scroll
     sideways, or Play-along */
  (function () {
    var sx = 0, sy = 0, st = 0, ok = false;
    function from(t) {
      if ((paOn && paTake) || full || !(shown || fgShown || paOn)) return false;   /* not while a Play-along take runs: leaving would end it */
      if (!t.closest) return true;
      if (paOn && paRes && t.closest('#mpScore')) return false;   /* dragging the result's strip (Trix) */
      if (t.closest('input, select, textarea, .mp-mixpop, .mp-abpop, .mp-lvmenu, [role="dialog"], .sheet')) return false;
      if (t.closest('.mp-pv.turn')) return false;   /* the 3D violin: a swipe there turns it, not the page (Trix) */
      if (fgShown && fgPages.classList.contains('zoomed') && fgPages.scrollWidth > fgPages.clientWidth + 2) return false;
      return true;
    }
    document.addEventListener('touchstart', function (e) {
      ok = e.touches.length === 1 && from(e.target);
      if (!ok) return;
      sx = e.touches[0].clientX; sy = e.touches[0].clientY; st = performance.now();
    }, { passive: true });

    document.addEventListener('touchend', function (e) {
      if (!ok) return; ok = false;
      var t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
      if (performance.now() - st > 700 || Math.abs(dx) < 70 || Math.abs(dy) > Math.abs(dx) * 0.6) return;
      /* the row (Trix): MIDI player, Fingerings, Play-along (where the build shows its tile) */
      var row = ['midi', 'fingering'].concat(document.querySelector('.launch-btn[data-view="playalong"]') ? ['playalong'] : []);
      /* a loop (Trix): past the last tool comes the first again, so a swipe left on Play-along opens the player, and a swipe
         right on the player opens Play-along; never while a take is being recorded (from() above) */
      var at = row.indexOf(paOn ? 'playalong' : shown ? 'midi' : 'fingering');
      if (at < 0 || row.length < 2) return;
      var to = row[(at + (dx < 0 ? 1 : -1) + row.length) % row.length];
      APP.show(to);
      var sec = document.getElementById('view-' + to);
      if (sec && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) {
        sec.classList.remove('slide-l', 'slide-r'); void sec.offsetWidth;
        sec.classList.add(dx < 0 ? 'slide-l' : 'slide-r');
        setTimeout(function () { sec.classList.remove('slide-l', 'slide-r'); }, 260);
      }
    }, { passive: true });
  })();
  /* ---------- Player's view (Trix, 2026-12-14) ----------
     the fingerboard as the player sees it from the chin rest: the neck running away up the screen to the scroll, the
     strings G D A E left to right, the note sounding ringed where the finger stops it, its string lit from the finger to
     the bridge (the part that sounds), the next note a faint ring. A canvas over the flat board (which still plays the
     notes); bar, string, finger, position and name in the corner. Not in full screen (the flat board there). */
  var pvUser = { yaw: 0, pitch: 0, zoom: 1, px: 0, py: 0 }, pvReset = null;   /* the 3D violin turned and zoomed by the player (Trix) */
  var pvOn = false, pvBox = null, pvCv = null, pvHud = null, pvBtn = $('mpPvBtn'), pvHudKey = '', pvCol = null, pvKeyS = '';
  pvOn = true; try { pvOn = localStorage.getItem('violin-midi-pv') !== 'off'; } catch (e) {}   /* the player's view is the default (Trix) */
  var PV_MARK = 0.2, PV_LEN = 328, PV_FB = 270, PV_BRIDGE = 328, PV_END = 328;   /* PV_END: as far as the picture draws the strings (the eye is above the board's end) */   /* mm: string length, fingerboard, nut to bridge */
  function pvN(si, midi) {   /* semitones above the open string with Settings > Intonation, as the flat board places it (Trix) */
    var n = midi - OPEN[si];
    return n > 0 && APP.board.tempN ? n + APP.board.tempN(midi, OPEN[si]) : n;
  }
  function pvZ(n) { return PV_LEN * (1 - Math.pow(2, -n / 12)); }   /* distance from the nut of n semitones up */
  /* the 3D violin's strings (probed on the model, in this frame): x and height at the nut and at z 220 */
  /* the 3D violin's strings, measured from the model's string tubes: [z, x, y] from the nut to the board's end (past it: the last slope) */
  var PV3_ST = [[[0, -7.55, 0.79], [50, -9.25, 0.3], [102, -11.15, 0.4], [162, -12.95, 0.2], [222, -14.55, 0], [275, -16, 0]],
    [[0, -2.4, 1.4], [50, -2.9, 1.3], [102, -3.35, 1.6], [162, -4.45, 2], [222, -5.15, 2.35], [275, -5.5, 2.5]],
    [[0, 3.45, 1.33], [50, 3.6, 1.5], [102, 4.35, 1.9], [162, 4.7, 2.45], [222, 5.35, 2.5], [275, 5.8, 2.9]],
    [[0, 7.7, 0.47], [50, 9.1, 0.3], [102, 10.7, 0.2], [162, 12.6, 0.1], [222, 14.55, -0.1], [275, 16.15, -0.3]]];
  function pv3S(si, z, k) {
    var s = PV3_ST[si], i = 1; while (i < s.length - 1 && z > s[i][0]) i++;
    var a = s[i - 1], b = s[i]; return a[k] + (b[k] - a[k]) * (z - a[0]) / (b[0] - a[0]);
  }
  function pvSX(si, z) {
    return pv3S(si, z, 1);   /* 2D and 3D alike, so the keys sit in the same places in both (Trix) */
  }
  function pvArch(x) { return -0.1 - 0.015 * x * x; }   /* the board's arched top, as the 3D violin's (the drawn board too) */
  function pvMk(si, z) { return pvArch(pvSX(si, z)); }   /* a mark on the board under string si */
  var PV_NUT_K = 1.45;   /* the nut's crest above the board's arch: the strings rest on it */
  var PV_NUT = 0.7;   /* the nut's edge towards the fingerboard: where an open string starts to sound (Trix: its key there) */
  function pvNutY() { return 1.9; }   /* a string's x: 16.5 mm apart at the nut, 34 at the bridge */
  function pvSY(z, si) { return pv3S(si, Math.min(z, 290), 2); }   /* the strings: close over the board (0.4 mm at the nut, 2.8 at its end) so the dots and rings under them line up from the player's eye (Trix), 13 mm at the bridge */
  /* the top's outline, right half, as on the 3D violin (measured, Trix: the 2D border where the 3D one is): [z, half-width, inset factor] */
  var PV_OUT = [[127, 0], [128, 30], [132, 46], [140, 57.5], [152, 68], [166, 76.5], [182, 81.4], [194, 82], [206, 80.4], [218, 77.4], [230, 74.6], [240, 71.6], [248, 67.6], [255, 62.6], [262, 57.5], [270, 53.8], [280, 53], [292, 54], [302, 56], [312, 60.5], [320, 66.5], [326, 80], [330, 91.8], [336, 91.2], [344, 90], [352, 90.8], [362, 94.2], [374, 97.6], [386, 99.6], [398, 100], [410, 99], [422, 95.3], [434, 90.4], [446, 81], [456, 70.5], [464, 59], [470, 46], [474, 30], [476.2, 0]];   /* [z, half-width]: smoothed from the model's measured outline (Trix: the border smooth; the upper corners rounded off so the upper bout runs into the waist in one curve, as the 3D one looks from the player's side) */
  var pvReachOf = null, pvReachT = 0;
  function pvReach() {   /* 0: the tune stays in 1st position (4th finger, 7 semitones up); 1: it reaches the octave and beyond */
    if (pvReachOf === song) return pvReachT;
    var top = 0;
    if (song) song.notes.forEach(function (n) { if (n.si >= 0) top = Math.max(top, n.m - OPEN[n.si]); });
    pvReachOf = song; pvReachT = Math.max(0, Math.min(1, (top - 7) / 7));
    return pvReachT;
  }
  function pvCam(W, H) {
    /* the picture turned so the neck leans to the right as it goes */
    /* the frame follows the tune (Trix): one that stays in 1st position is seen close, the top of the neck large, no bridge
       or board end; one that climbs is seen from further back, far enough for its highest note, up to the whole board */
    var tr = pvReach(), t = 0, L = function (p, q) { return p + (q - p) * t; }, LR = function (p, q) { return p + (q - p) * tr; };   /* t 0: one base camera; the tune's reach (tr) picks the angle below */
    /* seen from high above the body, looking down the neck to the scroll at the top right, as the Sketchfab model's
       own view (Trix, 2026-12-14) */
    var E = [30, L(300, 330), L(450, 500)], T = [0, L(0, -10), L(80, 140)], f = norm(sub(T, E)), r = norm(cross(f, [0, 1, 0])), u = cross(r, f);
    var foc = Math.min(W * L(4.2, 3.2), H * L(2.9, 2.2)), ang = 0.45, ca = Math.cos(ang), sa = Math.sin(ang), ox = W * L(0.6, 0.56), oy = H * L(0.42, 0.45);   /* the head a little to the right (Trix) */
    var raw = function (x, y, z) {   /* the picture at focal length 1, about (ox, oy) */
      var d = sub([x, y, z], E), dz = dot(d, f); if (dz < 25) dz = 25;
      var px = dot(d, r) / dz, py = -dot(d, u) / dz;
      return [px * ca - py * sa, px * sa + py * ca, dz];
    };
    /* the bridge stays out of the picture (Trix: the board's end is enough): on a wide screen, closer in until the strings
       run off the bottom edge, as long as the nut stays in view */
    var br = raw(0, 13, PV_BRIDGE), nu = raw(0, 3, -4);
    if (br[1] > 0 && oy + foc * br[1] < H + 12) foc = Math.max(foc, Math.min((H + 12 - oy) / br[1], nu[1] < 0 ? (oy - H * 0.08) / -nu[1] : Infinity));
    var uu = pv3On() ? pvUser : { yaw: 0, pitch: 0, zoom: 1, px: 0, py: 0 }, turned = uu.yaw || uu.pitch || uu.zoom !== 1 || uu.px || uu.py;
    /* the usual view, 2D and 3D alike (Trix chose both by turning the 3D violin, 2026-12-14): a tune in 1st position is
       seen close, the head large at the top right; one that climbs to the highest positions from further back, the whole
       neck and the upper body; in between, an angle between the two. The player's own turning (3D) goes on from it */
    var us = { yaw: LR(0, 0.04) + uu.yaw, pitch: uu.pitch, zoom: LR(1.216, 0.798) * uu.zoom, px: W * LR(-0.073, 0.016) + uu.px, py: H * LR(0.166, -0.033) + uu.py };
    {   /* round the same middle */
      var v = sub(E, T), dd = Math.sqrt(dot(v, v)), az = Math.atan2(v[0], v[2]) + us.yaw, el = Math.max(-1.4, Math.min(1.53, Math.asin(v[1] / dd) + us.pitch));
      E = [T[0] + dd * Math.cos(el) * Math.sin(az), T[1] + dd * Math.sin(el), T[2] + dd * Math.cos(el) * Math.cos(az)];
      f = norm(sub(T, E)); r = norm(cross(f, [0, 1, 0])); u = cross(r, f); foc *= us.zoom; ox += us.px; oy += us.py;   /* moved with two fingers */
    }
    var Pf = function (x, y, z) {
      var q = raw(x, y, z);
      return [ox + foc * q[0], oy + foc * q[1], foc / q[2]];   /* screen x, y and the scale there (px per mm) */
    };
    if (!turned) {   /* the head stays inside the box (Trix) */
      var hb = pvHeadBox(Pf), mg = 6;
      if (hb[2] > W - mg) ox -= hb[2] - (W - mg);
      if (hb[1] < mg) oy += mg - hb[1];
    }
    Pf.cam = { E: E, r: r, u: u, f: f, foc: foc, ca: ca, sa: sa, ox: ox, oy: oy };   /* the same camera for the 3D violin */
    return Pf;
  }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function norm(a) { var l = Math.sqrt(dot(a, a)) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  /* The 3D violin (Trix, 2026-12-14): "Violin" by Voldepreuss (Sketchfab), CC BY 4.0, packed by tools/pv3d/make.js into
     src/pv3d/violin.vtv (about 1.5 MB, already in this view's frame). Not in the page: downloaded from the website the
     first time the player's view opens (web page and phone apps alike), checked against this build's fingerprint and kept
     on the device (IndexedDB), so it opens offline after that. Without WebGL, without the file (offline, never fetched) or
     if anything fails, the drawn violin shows, and the next opening of the view tries again (at most once a minute).
     Drawn by a small WebGL renderer of our own with the player's view's camera; drawn again only when the picture's size
     or camera changes, the marks (dots, keys, the sounding string) stay on the 2D canvas above it. */
  var PV3_URL = 'https://trix69.github.io/violin-toolkit/src/pv3d/', PV3_H = '/*PV3DH*/', PV3_DB = 'violin-pv3d';
  var pv3 = { state: 'none', tried: 0, cv: null, gl: null, key: '', why: '' };   /* why: the message shown when 3D is wanted but could not
     be had (Trix: 3D is always the default; the first time it downloads; offline before that, a message says so) */
  /* 2D or 3D (Trix): the drawn violin or the model, chosen with the button in the view's corner; 3D unless 2D was chosen */
  var pv3Want = true; try { pv3Want = localStorage.getItem('violin-midi-pv3') !== '2d'; } catch (e) {}
  function pv3On() { return pv3Want && pv3.state === 'ready'; }
  function pv3Shows() { return pv3Want && (pv3.state === 'ready' || pv3.state === 'loading' || pv3.state === 'none'); }   /* 3D, or on its way */
  function pv3Db(mode, fn) {
    return new Promise(function (ok, no) {
      if (!window.indexedDB) { no(new Error('no IndexedDB')); return; }
      var rq = indexedDB.open(PV3_DB, 1);
      rq.onupgradeneeded = function () { rq.result.createObjectStore('f'); };
      rq.onerror = function () { no(rq.error); };
      rq.onsuccess = function () {
        var db = rq.result, tx = db.transaction('f', mode), r = fn(tx.objectStore('f'));
        tx.oncomplete = function () { db.close(); ok(r && r.result); };
        tx.onerror = tx.onabort = function () { db.close(); no(tx.error); };
      };
    });
  }
  function pv3Start() {
    if (pv3.state !== 'none' && pv3.state !== 'failed') return;
    if (pv3.state === 'failed' && Date.now() - pv3.tried < 60000) return;
    pv3.tried = Date.now();
    var probe = document.createElement('canvas'), gl = null;
    try { gl = probe.getContext('webgl', { failIfMajorPerformanceCaveat: true }); } catch (e) {}
    if (!gl) { pv3.state = 'off'; return; }   /* no (fast) WebGL here: the drawn violin, for good */
    var lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
    pv3.state = 'loading';
    pv3Db('readonly', function (s) { return s.get('violin'); }).catch(function () { return null; }).then(function (rec) {
      if (rec && rec.h === PV3_H && rec.buf) return rec.buf;
      /* the iPhone app has the model inside its page (iOS/prepare_web.sh sets window.VTPV3, base64) and never downloads it */
      if (window.VTOffline) { if (window.VTPV3) { var b = fromB64(window.VTPV3); window.VTPV3 = null; return b; } throw new Error('offline'); }
      if (navigator.onLine === false) throw new Error('offline');
      pv3.fetching = true; pv3Msg();
      return fetch(PV3_URL + 'violin.vtv', { cache: 'no-cache' }).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.arrayBuffer();
      }).then(function (buf) {
        var sub = window.crypto && crypto.subtle;
        return (sub ? sub.digest('SHA-1', buf).then(function (dg) {
          var hex = Array.prototype.map.call(new Uint8Array(dg), function (x) { return (x < 16 ? '0' : '') + x.toString(16); }).join('');
          if (hex.slice(0, PV3_H.length) !== PV3_H) throw new Error('stale');   /* the website has another version: not kept, not shown */
        }) : Promise.resolve()).then(function () {
          return pv3Db('readwrite', function (s) { return s.put({ h: PV3_H, buf: buf }, 'violin'); }).catch(function () {}).then(function () { return buf; });
        });
      });
    }).then(pv3Init).then(function () {
      pv3.state = 'ready'; pv3.key = ''; pv3.fetching = false; pv3Msg();
      if (pvLive()) pvPlace(); else pv3Ui();
    }).catch(function (e) {
      pv3.state = 'failed'; pv3.fetching = false; console.log('Player\'s view: the 3D violin is not shown (' + (e && e.message) + ')');
      var off = (e && e.message === 'offline') || navigator.onLine === false || (e && e.message === 'Failed to fetch' && navigator.onLine === false);
      pv3.why = pv3Want ? (off ? 'offline' : 'failed') : '';
      pv3Ui(); pv3Msg();
    });
  }
  function pv3Init(buf) {
    var dv = new DataView(buf), u8 = new Uint8Array(buf);
    if (String.fromCharCode(u8[0], u8[1], u8[2], u8[3]) !== 'VTV1') throw new Error('not a violin file');
    var jl = dv.getUint32(4, true), meta = JSON.parse(new TextDecoder().decode(u8.subarray(8, 8 + jl))), at = meta.at;
    var part = function (n) { return buf.slice(at[n][0], at[n][0] + at[n][1]); };
    var img = function (n, type) {
      return new Promise(function (ok, no) {
        var im = new Image(), url = URL.createObjectURL(new Blob([part(n)], { type: type }));
        im.onload = function () { URL.revokeObjectURL(url); ok(im); }; im.onerror = function () { URL.revokeObjectURL(url); no(new Error('texture')); };
        im.src = url;
      });
    };
    return Promise.all([img('col', 'image/jpeg'), img('mr', 'image/png')]).then(function (ims) {
      var cv = document.createElement('canvas'), gl = cv.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: true });
      if (!gl) throw new Error('no WebGL');
      cv.className = 'mp-pv3';
      var sh = function (type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
      var pr = gl.createProgram();
      gl.attachShader(pr, sh(gl.VERTEX_SHADER, [
        'attribute vec3 aP; attribute vec3 aN; attribute vec2 aU; attribute float aS;',
        'uniform vec3 uMin, uSc, uE, uR, uU, uF; uniform float uFoc, uCa, uSa, uOx, uOy, uW, uH;',
        'varying vec3 vN, vP; varying vec2 vU; varying float vS;',
        'void main() {',
        '  vec3 p = uMin + (aP + 32767.0) * uSc; vP = p; vN = aN; vU = aU; vS = aS;',
        '  vec3 d = p - uE; float vx = dot(d, uR), vy = dot(d, uU), vz = max(dot(d, uF), 1.0);',
        '  float sx = uFoc * (vx * uCa + vy * uSa), sy = uFoc * (vx * uSa - vy * uCa);',   /* as pvCam: screen = o + s / depth */
        '  gl_Position = vec4(2.0 * (uOx * vz + sx) / uW - vz, vz - 2.0 * (uOy * vz + sy) / uH, ((vz - 20.0) / 1500.0 * 2.0 - 1.0) * vz, vz);',
        '}'].join('\n')));
      gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, [
        'precision mediump float;',
        'uniform sampler2D uC, uM; uniform vec3 uEf, uL; uniform float uDbg; uniform vec4 uHide;',
        'varying vec3 vN, vP; varying vec2 vU; varying float vS;',
        'void main() {',
        /* a pressed string: its run from the nut to the bridge is left out, the marks draw it bent to the finger (Trix) */
        '  float h = dot(uHide, vec4(step(abs(vS - 1.0), 0.5), step(abs(vS - 2.0), 0.5), step(abs(vS - 3.0), 0.5), step(abs(vS - 4.0), 0.5)));',
        '  if (h > 0.5 && vP.z > ' + PV_NUT.toFixed(1) + ' && vP.z < ' + PV_BRIDGE.toFixed(1) + ') discard;',
        '  vec3 base = texture2D(uC, vU).rgb; base *= base;',   /* about linear */
        '  vec2 rm = texture2D(uM, vU).rg; float rough = clamp(rm.r, 0.06, 1.0), metal = rm.g * 0.45;',
        '  vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;',
        '  vec3 V = normalize(uEf - vP), L = normalize(uL), H = normalize(L + V);',
        '  float ndl = max(dot(N, L), 0.0), a = rough * rough, sp = min(2.0 / (a * a + 0.001) - 2.0, 1024.0);',
        '  float spec = pow(max(dot(N, H), 0.0), sp) * (sp + 8.0) / 25.0;',
        '  vec3 F0 = mix(vec3(0.04), base, metal);',
        '  vec3 F = F0 + (1.0 - F0) * pow(1.0 - max(dot(N, V), 0.0), 5.0) * (1.0 - rough) * 0.18;',   /* gentle at the grazing angles this view has */
        '  vec3 diff = base * (1.0 - metal);',
        '  vec3 amb = diff * mix(vec3(0.10, 0.09, 0.08), vec3(0.34, 0.31, 0.28), N.y * 0.5 + 0.5);',
        '  vec3 R = reflect(-V, N); float env = smoothstep(0.1, 0.9, R.y) * (1.0 - rough);',   /* a soft light from above, as a window */
        '  vec3 c = amb + diff * ndl * 1.6 + F * spec * ndl * 1.4 + F * env * 0.5;',
        '  if (uDbg > 0.5) c = base;',
        '  c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);',   /* filmic */
        '  gl_FragColor = vec4(sqrt(clamp(c, 0.0, 1.0)), 1.0);',
        '}'].join('\n')));
      gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
      gl.useProgram(pr);
      var binds = [], bufs = {}, attr = function (name, data, size, type, norm, stride) {
        var b = gl.createBuffer(), loc = gl.getAttribLocation(pr, name);
        gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        var bind = function () { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, type, norm, stride, 0); };
        bind(); binds.push(bind); bufs[name] = b;
      };
      attr('aP', new Int16Array(part('pos')), 3, gl.SHORT, false, 6);
      attr('aN', new Int8Array(part('nor')), 3, gl.BYTE, true, 4);
      attr('aU', new Uint16Array(part('uv')), 2, gl.UNSIGNED_SHORT, true, 4);
      var idx = new Uint16Array(part('idx'));
      attr('aS', pv3Strings(new Int16Array(part('pos')), idx, meta), 1, gl.FLOAT, false, 4);
      var ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
      var tex = function (unit, im, name) {
        var t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, im); gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.uniform1i(gl.getUniformLocation(pr, name), unit);
      };
      tex(0, ims[0], 'uC'); tex(1, ims[1], 'uM');
      var U = {}; ['uMin', 'uSc', 'uE', 'uR', 'uU', 'uF', 'uFoc', 'uCa', 'uSa', 'uOx', 'uOy', 'uW', 'uH', 'uL', 'uEf', 'uDbg', 'uHide'].forEach(function (n) { U[n] = gl.getUniformLocation(pr, n); });
      gl.uniform3fv(U.uMin, meta.pmin); gl.uniform3fv(U.uSc, meta.psc); gl.uniform3fv(U.uL, [-0.25, 1, 0.75]);
      gl.enable(gl.DEPTH_TEST);
      cv.addEventListener('webglcontextlost', function (e) { e.preventDefault(); pv3.state = 'failed'; pv3.tried = 0; if (pv3.cv && pv3.cv.parentNode) pv3.cv.parentNode.removeChild(pv3.cv); pv3.cv = null; if (pvLive()) pvDraw(); });
      pv3.cv = cv; pv3.gl = gl; pv3.U = U; pv3.n = meta.ni; pv3.pr = pr;
      pv3.bindMain = function () { gl.useProgram(pr); for (var a = 0; a < 8; a++) gl.disableVertexAttribArray(a); binds.forEach(function (f) { f(); }); };
      pv3MaskInit(gl, meta, bufs);
    });
  }
  function pv3Strings(pos, idx, meta) {   /* which string each vertex belongs to (1 G .. 4 E, 0 none): the model's pieces (vertices at
                                              one place joined) that run from the pegbox past the bridge, in order across */
    var n = meta.nv, par = new Int32Array(n), i, f = function (x) { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; }, at = new Map();
    for (i = 0; i < n; i++) par[i] = i;
    for (i = 0; i < n; i++) { var k = ((pos[i * 3] + 32768) * 65536 + (pos[i * 3 + 1] + 32768)) * 65536 + (pos[i * 3 + 2] + 32768); if (at.has(k)) par[f(i)] = f(at.get(k)); else at.set(k, i); }
    for (i = 0; i < idx.length; i += 3) { var a = f(idx[i]); par[f(idx[i + 1])] = a; par[f(idx[i + 2])] = a; }
    var C = {}, z = function (v) { return meta.pmin[2] + (pos[v * 3 + 2] + 32767) * meta.psc[2]; }, x = function (v) { return meta.pmin[0] + (pos[v * 3] + 32767) * meta.psc[0]; };
    for (i = 0; i < n; i++) { var r = f(i), c = C[r] || (C[r] = { v: [], z0: 1e9, z1: -1e9, xs: 0, xn: 0 }), zz = z(i); c.v.push(i); c.z0 = Math.min(c.z0, zz); c.z1 = Math.max(c.z1, zz); if (zz > 50 && zz < 200) { c.xs += x(i); c.xn++; } }
    var st = Object.keys(C).map(function (k) { return C[k]; }).filter(function (c) { return c.v.length < 3000 && c.z0 < -5 && c.z1 > PV_BRIDGE && c.xn; });
    st.sort(function (a, b) { return a.xs / a.xn - b.xs / b.xn; });
    var out = new Float32Array(n);
    if (st.length === 4) st.forEach(function (c, si) { c.v.forEach(function (v) { out[v] = si + 1; }); });
    return out;
  }
  function pv3Draw(P, W, H, hide) {   /* the violin under the marks; false if it cannot be drawn now. hide: strings pressed now */
    if (!pv3.cv || !pvBox) return false;
    if (pv3.cv.parentNode !== pvBox) pvBox.insertBefore(pv3.cv, pvBox.firstChild);
    var gl = pv3.gl, c = P.cam, dpr = Math.min(2, window.devicePixelRatio || 1);
    if (gl.isContextLost()) return false;
    hide = hide || [0, 0, 0, 0];
    var key = [W, H, dpr, c.E, c.foc, c.ox, c.oy, c.ca, pvBg(), hide].join();
    if (key === pv3.key) return true;   /* the same picture: nothing to draw again */
    pv3.key = key;
    var cw = Math.round(W * dpr), ch = Math.round(H * dpr);
    if (pv3.cv.width !== cw || pv3.cv.height !== ch) { pv3.cv.width = cw; pv3.cv.height = ch; }
    pv3.cv.style.width = W + 'px'; pv3.cv.style.height = H + 'px'; pv3.cv.style.background = pvBg();
    var U = pv3.U;
    if (pv3.M) pv3.bindMain();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, cw, ch); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform3fv(U.uE, c.E); gl.uniform3fv(U.uEf, c.E); gl.uniform1f(U.uDbg, window.VT_PV3DBG ? 1 : 0); gl.uniform4fv(U.uHide, hide); gl.uniform3fv(U.uR, c.r); gl.uniform3fv(U.uU, c.u); gl.uniform3fv(U.uF, c.f);
    gl.uniform1f(U.uFoc, c.foc); gl.uniform1f(U.uCa, c.ca); gl.uniform1f(U.uSa, c.sa); gl.uniform1f(U.uOx, c.ox); gl.uniform1f(U.uOy, c.oy); gl.uniform1f(U.uW, W); gl.uniform1f(U.uH, H);
    gl.drawElements(gl.TRIANGLES, pv3.n, gl.UNSIGNED_SHORT, 0);
    pv3MaskDraw(c, W, H);
    return true;
  }
  /* Where the wood hides the marks (Trix: from behind, the strings and keys showed through the violin): the marks are drawn
     on a 2D canvas over the model, so the model's depth is drawn into a small buffer (its strings left out), then a sheet
     lying over the fingerboard at the strings' height (pulled 2 mm towards the eye) is drawn where it is behind the model:
     those pixels are cleared from a mask the marks are cut with. Made again only when the picture changes, as the model. */
  var PV3_SHEET = (function () {
    var zs = [], xs = [], v = [], z, x, i, j, NX = 18;
    for (z = -12; z <= PV_END + 6; z += 6) zs.push(z);
    for (i = 0; i <= NX; i++) xs.push(-46 + 92 * i / NX);
    var yAt = function (x, z) {   /* the strings' height across, never below the board's arch */
      var sx = [0, 1, 2, 3].map(function (si) { return pvSX(si, z); }), sy = [0, 1, 2, 3].map(function (si) { return pvSY(z, si); }), y;
      if (x <= sx[0]) y = sy[0]; else if (x >= sx[3]) y = sy[3];
      else for (var k = 0; k < 3; k++) if (x <= sx[k + 1]) { y = sy[k] + (sy[k + 1] - sy[k]) * (x - sx[k]) / (sx[k + 1] - sx[k]); break; }
      return Math.max(y, pvArch(Math.max(-22, Math.min(22, x))) + 0.3);
    };
    var pt = function (i, j) { return [xs[i], yAt(xs[i], zs[j]), zs[j]]; };
    for (j = 0; j < zs.length - 1; j++) for (i = 0; i < NX; i++) {
      var a = pt(i, j), b = pt(i + 1, j), c = pt(i + 1, j + 1), d = pt(i, j + 1);
      v.push.apply(v, a.concat(b, c, a, c, d));
    }
    return new Float32Array(v);
  })();
  function pv3MaskInit(gl, meta, bufs) {
    try {
      var sh = function (type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
      var pr = gl.createProgram();
      gl.attachShader(pr, sh(gl.VERTEX_SHADER, [
        'attribute vec3 aP; attribute float aS;',
        'uniform vec3 uMin, uSc, uE, uR, uU, uF; uniform float uFoc, uCa, uSa, uOx, uOy, uW, uH, uQ, uB;',
        'varying float vS;',
        'void main() {',
        '  vec3 p = uQ > 0.5 ? uMin + (aP + 32767.0) * uSc : aP; vS = aS;',
        '  vec3 d = p - uE; float vx = dot(d, uR), vy = dot(d, uU), vz = max(dot(d, uF), 1.0);',
        '  float sx = uFoc * (vx * uCa + vy * uSa), sy = uFoc * (vx * uSa - vy * uCa), dz = max(vz - uB, 1.0);',
        '  gl_Position = vec4(2.0 * (uOx * vz + sx) / uW - vz, vz - 2.0 * (uOy * vz + sy) / uH, ((dz - 20.0) / 1500.0 * 2.0 - 1.0) * vz, vz);',
        '}'].join('\n')));
      gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, ['precision mediump float; varying float vS;', 'void main() { if (vS > 0.5) discard; gl_FragColor = vec4(0.0); }'].join('\n')));
      gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
      var M = { pr: pr, U: {}, aP: gl.getAttribLocation(pr, 'aP'), aS: gl.getAttribLocation(pr, 'aS'), bufs: bufs, sheet: gl.createBuffer(), nSheet: PV3_SHEET.length / 3, fb: gl.createFramebuffer(), tx: gl.createTexture(), rb: gl.createRenderbuffer(), w: 0, h: 0 };
      ['uMin', 'uSc', 'uE', 'uR', 'uU', 'uF', 'uFoc', 'uCa', 'uSa', 'uOx', 'uOy', 'uW', 'uH', 'uQ', 'uB'].forEach(function (n) { M.U[n] = gl.getUniformLocation(pr, n); });
      gl.useProgram(pr); gl.uniform3fv(M.U.uMin, meta.pmin); gl.uniform3fv(M.U.uSc, meta.psc);
      gl.bindBuffer(gl.ARRAY_BUFFER, M.sheet); gl.bufferData(gl.ARRAY_BUFFER, PV3_SHEET, gl.STATIC_DRAW);
      M.cv = document.createElement('canvas');
      pv3.M = M;
    } catch (e) { console.log('Player\'s view: no mask (' + e.message + ')'); pv3.M = null; }
    pv3.bindMain();
  }
  function pv3MaskDraw(c, W, H) {
    var M = pv3.M, gl = pv3.gl; pv3.mask = null;
    if (!M) return;
    var mw = Math.max(1, Math.round(W)), mh = Math.max(1, Math.round(H));   /* one mask pixel a CSS pixel */
    if (M.w !== mw || M.h !== mh) {
      M.w = mw; M.h = mh;
      gl.bindTexture(gl.TEXTURE_2D, M.tx); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, mw, mh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindRenderbuffer(gl.RENDERBUFFER, M.rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, mw, mh);
      gl.bindFramebuffer(gl.FRAMEBUFFER, M.fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, M.tx, 0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, M.rb);
      M.ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      M.px = new Uint8Array(mw * mh * 4); M.cv.width = mw; M.cv.height = mh; M.img = M.cv.getContext('2d').createImageData(mw, mh);
    }
    if (!M.ok) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); return; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, M.fb); gl.viewport(0, 0, mw, mh);
    gl.useProgram(M.pr); for (var a = 0; a < 8; a++) gl.disableVertexAttribArray(a);
    var U = M.U;
    gl.uniform3fv(U.uE, c.E); gl.uniform3fv(U.uR, c.r); gl.uniform3fv(U.uU, c.u); gl.uniform3fv(U.uF, c.f);
    gl.uniform1f(U.uFoc, c.foc); gl.uniform1f(U.uCa, c.ca); gl.uniform1f(U.uSa, c.sa); gl.uniform1f(U.uOx, c.ox); gl.uniform1f(U.uOy, c.oy); gl.uniform1f(U.uW, W); gl.uniform1f(U.uH, H);
    gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    /* the model's depth only, its strings left out */
    gl.colorMask(false, false, false, false); gl.depthFunc(gl.LESS); gl.uniform1f(U.uQ, 1); gl.uniform1f(U.uB, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, M.bufs.aP); gl.enableVertexAttribArray(M.aP); gl.vertexAttribPointer(M.aP, 3, gl.SHORT, false, 6, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, M.bufs.aS); gl.enableVertexAttribArray(M.aS); gl.vertexAttribPointer(M.aS, 1, gl.FLOAT, false, 4, 0);
    gl.drawElements(gl.TRIANGLES, pv3.n, gl.UNSIGNED_SHORT, 0);
    /* the sheet where it lies behind the model: cleared */
    gl.colorMask(true, true, true, true); gl.depthMask(false); gl.depthFunc(gl.GREATER); gl.uniform1f(U.uQ, 0); gl.uniform1f(U.uB, 2);
    gl.disableVertexAttribArray(M.aS); gl.vertexAttrib1f(M.aS, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, M.sheet); gl.enableVertexAttribArray(M.aP); gl.vertexAttribPointer(M.aP, 3, gl.FLOAT, false, 12, 0);
    gl.disable(gl.CULL_FACE); gl.drawArrays(gl.TRIANGLES, 0, M.nSheet);
    gl.depthMask(true); gl.depthFunc(gl.LESS);
    gl.readPixels(0, 0, mw, mh, gl.RGBA, gl.UNSIGNED_BYTE, M.px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, pv3.cv.width, pv3.cv.height);
    pv3.bindMain();
    var d = M.img.data, px = M.px, y, x, any = false;
    for (y = 0; y < mh; y++) { var r0 = (mh - 1 - y) * mw * 4, w0 = y * mw * 4; for (x = 0; x < mw; x++) { var v = px[r0 + x * 4]; d[w0 + x * 4 + 3] = v; if (v < 128) any = true; } }   /* GL rows run bottom up */
    if (!any) return;   /* nothing hidden: no mask */
    M.cv.getContext('2d').putImageData(M.img, 0, 0);
    pv3.mask = M.cv;
  }
  function pvBg() { return (getComputedStyle(stageEl).getPropertyValue('--board') || '').trim() || '#46524C'; }
  function pvColours() {
    var cs = getComputedStyle(document.documentElement);
    return HUE.map(function (h) { return (cs.getPropertyValue(h) || '').trim() || '#E3A24C'; });
  }
  function pvMake() {
    if (pvBox) return;
    pvBox = document.createElement('div'); pvBox.className = 'mp-pv'; pvBox.id = 'mpPv'; pvBox.setAttribute('aria-hidden', 'true');
    pvCv = document.createElement('canvas'); pvHud = document.createElement('div'); pvHud.className = 'mp-pv-hud';
    pvBox.appendChild(pvCv); pvBox.appendChild(pvHud);
    pvReset = document.createElement('button'); pvReset.type = 'button'; pvReset.className = 'mp-loop mp-pv-reset'; pvReset.hidden = true;
    pvReset.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/></svg>';
    pvReset.addEventListener('click', function (e) { e.stopPropagation(); pvTurn(0, 0, 1, true); });
    pvBox.appendChild(pvReset);
    pvTurnSetup();
    stageEl.parentNode.insertBefore(pvBox, stageEl.nextSibling);
  }
  function pvTurn(dyaw, dpitch, kz, reset, mx, my) {   /* turn / zoom / move the 3D violin, or back to the usual view */
    if (reset) pvUser = { yaw: 0, pitch: 0, zoom: 1, px: 0, py: 0 };
    else { pvUser.px += mx || 0; pvUser.py += my || 0; pvUser.yaw += dyaw; pvUser.pitch = Math.max(-1.6, Math.min(1.6, pvUser.pitch + dpitch)); pvUser.zoom = Math.max(0.5, Math.min(4, pvUser.zoom * kz)); }
    pvTurnUi();
    if (!pvTurn.raf) pvTurn.raf = requestAnimationFrame(function () { pvTurn.raf = 0; pvDraw(); });
  }
  function pvTurnUi() {
    if (!pvBox) return;
    var on = pv3On(), moved = pvUser.yaw || pvUser.pitch || pvUser.zoom !== 1 || pvUser.px || pvUser.py;
    pvBox.classList.toggle('turn', on);
    if (pvReset) { pvReset.hidden = !(on && moved); var tip = I18N.t('vt.midi.pv.resetview.button.title'); pvReset.title = tip; pvReset.setAttribute('aria-label', tip); }
  }
  function pvTurnSetup() {   /* drag to turn, two fingers to move and pinch to zoom (Trix), the wheel zooms, shift-drag or the
                               right button moves; double tap / double click for the usual view */
    var pts = {}, pinch = 0, lastTap = 0, mid = null, panBtn = false;
    var dist = function () { var k = Object.keys(pts); if (k.length < 2) return 0; var a = pts[k[0]], b = pts[k[1]]; return Math.hypot(a.x - b.x, a.y - b.y); };
    var centre = function () { var k = Object.keys(pts); if (k.length < 2) return null; var a = pts[k[0]], b = pts[k[1]]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
    pvBox.addEventListener('contextmenu', function (e) { if (pv3On()) e.preventDefault(); });
    pvBox.addEventListener('pointerdown', function (e) {
      if (!pv3On() || e.target === pvReset || pvReset.contains(e.target)) return;
      pts[e.pointerId] = { x: e.clientX, y: e.clientY }; pinch = dist(); mid = centre(); panBtn = e.button === 2 || e.shiftKey;
      try { pvBox.setPointerCapture(e.pointerId); } catch (er) {}
      var now = performance.now(); if (Object.keys(pts).length === 1 && now - lastTap < 300) pvTurn(0, 0, 1, true); lastTap = now;
      e.preventDefault();
    });
    pvBox.addEventListener('pointermove', function (e) {
      var p = pts[e.pointerId]; if (!p) return;
      var dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
      if (Object.keys(pts).length > 1) {
        var d = dist(), c = centre(), kz = pinch && d ? d / pinch : 1;
        pvTurn(0, 0, kz, false, mid ? c.x - mid.x : 0, mid ? c.y - mid.y : 0);   /* the violin follows the point between the fingers */
        pinch = d; mid = c;
      } else if (panBtn) pvTurn(0, 0, 1, false, dx, dy);
      else pvTurn(-dx * 0.006, dy * 0.005, 1);
    });
    var up = function (e) { delete pts[e.pointerId]; pinch = dist(); mid = centre(); };
    pvBox.addEventListener('pointerup', up); pvBox.addEventListener('pointercancel', up);
    pvBox.addEventListener('wheel', function (e) { if (!pv3On()) return; e.preventDefault(); pvTurn(0, 0, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
  }
  function pvLive() { return pvOn && shown && !full && !paOn && !wfOn; }   /* not in Play-along (Trix, 2026-12-26) */
  /* the views on the score (Trix, 2026-12-26): folded, one button beside Fingerings showing the next view, not highlighted; a tap goes
     to it: fingerboard, player's view, waterfall, fingerboard again. The arrow opens all three, the one showing highlighted */
  var vwTools = $('mpTools'), vwMore = $('mpVwMore'), bdBtn = $('mpBoardBtn'), vwCur = $('mpVwCur'), VW_NEXT = { board: 'pv', pv: 'wf', wf: 'board' };
  function vwMode() { if (paOn) return paView === 'fall' ? 'wf' : 'board'; return wfOn ? 'wf' : pvOn ? 'pv' : 'board'; }
  function vwNext(m) { return paOn ? (m === 'wf' ? 'board' : 'wf') : VW_NEXT[m]; }   /* Play-along: the fingerboard and the waterfall only, one button, no arrow */
  function vwFold(open) { vwTools.classList.toggle('open', open); vwMore.setAttribute('aria-expanded', open ? 'true' : 'false'); }
  function vwGo(m) {
    var was = vwMode(); vwFold(false); if (m === was) return;
    if (paOn) {   /* Play-along keeps its own choice, apart from the player's */
      paView = paSub = m === 'wf' ? 'fall' : 'live';
      try { localStorage.setItem('violin-pa-view', paView); localStorage.setItem('violin-pa-sub', paSub); } catch (e) {}
      paLayout(); pvPlace(); return;
    }
    if (m === 'wf') { if (pvOn) { pvOn = false; try { localStorage.setItem('violin-midi-pv', 'off'); } catch (e) {} } wfSet(true); return; }
    if (wfOn) { wfOn = false; try { localStorage.setItem('violin-midi-wf', 'off'); } catch (e) {} }
    pvSet(m === 'pv');
  }
  function pvUi() {
    var m = vwMode(), wb = $('mpWfBtn');
    [[wb, 'wf', 'vt.midi.waterfall.button.title'], [pvBtn, 'pv', 'vt.midi.playerview.button.title'], [bdBtn, 'board', 'vt.midi.boardview.button.title']].forEach(function (x) {
      var t = I18N.t(x[2]); x[0].title = t; x[0].setAttribute('aria-label', t); x[0].setAttribute('aria-pressed', m === x[1] ? 'true' : 'false');
      if (vwNext(m) === x[1] && vwCur.dataset.m !== x[1]) { vwCur.innerHTML = x[0].innerHTML; vwCur.dataset.m = x[1]; }
    });
    var nx = { wf: 'vt.midi.waterfall.button.title', pv: 'vt.midi.playerview.button.title', board: 'vt.midi.boardview.button.title' }[vwNext(m)];
    var tc = I18N.t('vt.midi.views.next.title', { view: I18N.t(nx) }); vwCur.title = tc; vwCur.setAttribute('aria-label', tc);
    var fg = $('mpFg'), ft = I18N.t(paOn ? 'vt.playalong.pages.fg.title' : 'vt.midi.fingerings.button.aria'); fg.title = paOn ? ft : I18N.t('vt.common.fingerings.button.title'); fg.setAttribute('aria-label', ft);
    shellEl.classList.toggle('mp-pv-on', pvLive());
    if (pvBox) pvBox.hidden = !pvLive();
  }
  function pvPlace() {
    wfPlace();
    pvUi();
    if (full) return;
    var b3 = pv3Btn.style;   /* 2D / 3D: in the corner the turn-sideways button has on the flat board */
    b3.left = (stageEl.offsetLeft + stageEl.offsetWidth - 46) + 'px'; b3.top = (stageEl.offsetTop + stageEl.offsetHeight - 46) + 'px';
    pv3Ui();
    if (!pvLive()) return;
    pvMake(); if (pv3Want) pv3Start();
    var W = stageEl.offsetWidth, H = Math.max(220, stageEl.offsetHeight), dpr = Math.min(2.5, window.devicePixelRatio || 1);
    pvBox.style.left = stageEl.offsetLeft + 'px'; pvBox.style.top = stageEl.offsetTop + 'px'; pvBox.style.width = W + 'px'; pvBox.style.height = H + 'px';
    if (pvCv.width !== Math.round(W * dpr) || pvCv.height !== Math.round(H * dpr)) { pvCv.width = Math.round(W * dpr); pvCv.height = Math.round(H * dpr); }
    pvCv.style.width = W + 'px'; pvCv.style.height = H + 'px'; pvBox.classList.toggle('short', H < 400);
    pvCol = pvColours(); pvHudKey = '';
    pvDraw(); pv3Ui(); pvTurnUi(); pv3Coach();
  }
  function pv3Coach() { if (APP.coach && shown && pvLive() && pv3On()) APP.coach.maybe('midi:pv3'); }   /* the 3D violin's tour, the first time it shows (Trix) */
  APP.pv3Coach = pv3Coach;
  var pv3Btn = $('mpPv3Btn'); stageEl.parentNode.insertBefore(pv3Btn, stageEl.nextSibling);   /* placed over the board, as the view button */
  function pv3Ui() {   /* the button shows the one it switches to, as the view button does; hidden where 3D cannot be drawn */
    var to3 = !pv3Shows();   /* offline without the 3D file the drawn violin shows: the button offers 3D (Trix) */
    pv3Btn.hidden = pv3.state === 'off';
    $('mpPv3Txt').textContent = to3 ? '3D' : '2D';
    var tip = to3 ? I18N.t('vt.midi.pv.showmodel.button.title') : I18N.t('vt.midi.pv.showdrawn.button.title');
    pv3Btn.title = tip; pv3Btn.setAttribute('aria-label', tip);
    if (pv3Card || pv3.why || pv3.fetching) pv3Msg();
  }
  pv3Btn.addEventListener('click', function () {
    pv3Want = !pv3Shows(); try { localStorage.setItem('violin-midi-pv3', pv3Want ? '3d' : '2d'); } catch (e) {}
    pv3.key = ''; pv3.why = '';
    if (pv3Want && pv3.state === 'failed') pv3.tried = 0;   /* asked for 3D: try the download again now */
    pv3Msg(); pvPlace();
  });
  /* the 3D violin's message (Trix): offline and not downloaded yet, or the download failed; a note while it downloads */
  var pv3Card = null, pv3Note = null;
  function pv3Msg() {
    if (!pvBox) return;
    if (!pv3Card) {
      pv3Card = document.createElement('div'); pv3Card.className = 'mp-pv-msg'; pv3Card.setAttribute('role', 'alertdialog'); pv3Card.hidden = true;
      pv3Card.innerHTML = '<svg class="ic" viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 8.8a15 15 0 0 1 4.2-2.6"/><path d="M10.7 5.1A15 15 0 0 1 22 8.8"/><path d="M5 12.9a10 10 0 0 1 5.2-2.7"/><path d="M15.5 10.6a10 10 0 0 1 3.5 2.3"/><path d="M8.5 16.4a5 5 0 0 1 7 0"/><path d="M12 20h.01"/><path d="M3 3l18 18"/></svg>' +
        '<p class="t"></p><p class="d"></p><div class="row"><button type="button" class="ok"></button><button type="button" class="go"></button></div>';
      pv3Card.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
      pv3Card.querySelector('.ok').addEventListener('click', function (e) { e.stopPropagation(); pv3Want = false; pv3.why = '';   /* 2D for now: 3D stays the default (Trix) */ pv3Msg(); pvPlace(); });
      pv3Card.querySelector('.go').addEventListener('click', function (e) { e.stopPropagation(); pv3.why = ''; pv3.tried = 0; pv3Msg(); pvPlace(); });
      pvBox.appendChild(pv3Card);
      pv3Note = document.createElement('p'); pv3Note.className = 'mp-pv-note'; pv3Note.hidden = true; pv3Note.setAttribute('role', 'status'); pvBox.appendChild(pv3Note);
    }
    var why = pvLive() && pv3Want ? pv3.why : '';
    pv3Card.hidden = !why;
    pvBox.setAttribute('aria-hidden', why || pv3.fetching ? 'false' : 'true');
    if (why) {
      pv3Card.classList.toggle('off', why === 'offline');
      pv3Card.querySelector('.t').textContent = I18N.t(why === 'offline' ? 'vt.midi.pv.offline.title' : 'vt.midi.pv.failed.title');
      pv3Card.querySelector('.d').textContent = I18N.t(why === 'offline' ? 'vt.midi.pv.offline.text' : 'vt.midi.pv.failed.text');
      pv3Card.querySelector('.ok').textContent = I18N.t('vt.midi.pv.usedrawn.button.text');
      pv3Card.querySelector('.go').textContent = I18N.t('vt.midi.pv.tryagain.button.text');
    }
    pv3Note.hidden = !(pv3.fetching && pv3Want && pvLive());
    if (!pv3Note.hidden) pv3Note.textContent = I18N.t('vt.midi.pv.downloading.text');
  }
  window.addEventListener('online', function () {   /* back online with the message up: download now */
    if (pv3.why && pv3Want) { pv3.why = ''; pv3.tried = 0; pv3Msg(); if (pvLive()) pvPlace(); }
  });
  function pvSet(on) {
    pvOn = on; try { localStorage.setItem('violin-midi-pv', on ? 'on' : 'off'); } catch (e) {}
    if (shown) appCall('rotate', !on && !wfOn);   /* the phone apps turn sideways only for the fingerboard */
    holdUpright();
    pvPlace();
  }
  pvBtn.addEventListener('click', function () { vwGo('pv'); });
  vwCur.addEventListener('click', function () { vwGo(vwNext(vwMode())); });
  bdBtn.addEventListener('click', function () { vwGo('board'); });
  vwMore.addEventListener('click', function () { vwFold(!vwTools.classList.contains('open')); });
  vwTools.addEventListener('pointerdown', function (e) { e.stopPropagation(); });   /* not a tap on the score */
  document.addEventListener('pointerdown', function (e) { if (!vwTools.contains(e.target)) vwFold(false); });
  /* Escape, and so a TV's Back (APP.back sends Escape), closes the open row first (Hermes F149; Trix, 2026-12-15: Back closes a window or menu first) */
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape' || !vwTools.classList.contains('open')) return;
    e.preventDefault(); e.stopPropagation(); var inRow = vwTools.contains(document.activeElement); vwFold(false); if (inRow && vwMore.offsetParent) vwMore.focus();
  }, true);
  if (APP.onTemper) APP.onTemper.push(function () { if (pvLive()) pvDraw(); });   /* Equal / Just moves the notes, as on the flat board */
  window.addEventListener('resize', function () { if (shown) pvPlace(); });
  /* the theme's string colours */
  document.addEventListener('i18n', function () { pvHudKey = ''; if (shown) pvPlace(); if (pvLive()) pvDraw(); });
  if (window.matchMedia) { var pvMq = matchMedia('(prefers-color-scheme: dark)'); if (pvMq.addEventListener) pvMq.addEventListener('change', function () { pvCol = null; if (pvLive()) pvDraw(); }); }

  /* ---------- the waterfall (Trix, 2026-12-26: the VR app's falling notes in the MIDI player and Play-along; drawn by
     src/fall.js). Over the board as the player's view is; the MIDI player's own button turns it on and off, Play-along has it
     as a third view. Paused, a drag moves through the music (the player: it starts from there). After a take each tile shows
     its result: pitch as its colour, timing as a stripe beside it */
  /* Play-along on the waterfall (Trix, 2026-12-26, as the VR panel): the response in words only, the tiles keep their strings'
     colours. Each note is judged on its pitch from the median of the cents heard of it: within IN_TUNE Perfect, within RED Good,
     beyond Sharp or Flat; nothing heard: no word. The word sits just over the line while the note sounds, then floats up and fades
     over 0.6 s; one a lane, the newest. A streak of Perfect and Good in a row from 3; after the take its best, and the analysed
     result in the same words on the tiles */
  var paLive = null, paLiveC = {}, paLiveK = 0, paStreak = 0, paBest = 0, paGrp = {};
  function paLiveReset() { paLive = {}; paLiveC = {}; paLiveK = 0; paStreak = 0; paBest = 0; paGrp = {}; }
  function paWord(kind, c) { return I18N.t(kind === 'ok' ? 'vt.playalong.judge.perfect.text' : kind === 'amber' ? 'vt.playalong.judge.good.text' : c > 0 ? 'vt.playalong.judge.sharp.text' : 'vt.playalong.judge.flat.text'); }
  function paLiveJudge() {
    if (!paLive || !paTake || paTake.state !== 'rec') return;
    var ns = song.notes;
    for (var k = paLiveK; k < ns.length && ns[k].t <= pos; k++) {
      if (paLive[k]) { if (k === paLiveK) paLiveK++; continue; }
      var n = ns[k], s = paLiveC[k];
      if (n.grace) { paLive[k] = { kind: 'skip' }; continue; }
      var g = paMates(k), split = paSplit(g), done = pos >= n.e - 0.02, enough = s && s.length >= (split ? 4 : 6) && pos >= n.t + Math.min(0.3, (n.e - n.t) * 0.6);
      if (!done && !enough) continue;
      if (!s || s.length < (split ? 2 : 3)) {   /* nothing of it heard: a note of a double stop or chord whose partner was heard (an octave's upper note
          has no harmonic of its own), or one too short for the spectrum to read, gets no word and leaves the streak as it is; else missed */
        if (!done) continue;
        var heard = split && g.some(function (j) { return j !== k && paLiveC[j] && paLiveC[j].length >= 2; }), brief = split && (n.e - n.t) / speed < 0.2;
        paLive[k] = heard || brief ? { kind: 'none' } : { kind: 'miss' }; if (!heard && !brief) paCount(n, 'red'); continue;
      }
      var a = s.slice().sort(function (x, y) { return x - y; }), med = a[a.length >> 1], kind = Math.abs(med) <= ASSESS.IN_TUNE ? 'ok' : Math.abs(med) <= ASSESS.RED ? 'amber' : 'red';
      paLive[k] = { kind: kind, c: med }; paCount(n, kind);
    }
  }
  /* the streak: a double stop or chord adds one, however many notes; one of its notes sharp or flat (or missed) ends it, and that chord does
     not raise the best */
  function paCount(n, kind) {
    var key = n.t.toFixed(4), gr = paGrp[key];
    if (kind === 'red') { if (gr && gr.added) { paBest = Math.max(gr.before, paBest === gr.best ? gr.before : paBest); } paStreak = 0; paGrp[key] = { broke: true }; return; }
    if (gr) return;
    paGrp[key] = { added: true, before: paBest }; paBest = Math.max(paBest, ++paStreak); paGrp[key].best = paBest;
  }

  function paWords(tnow) {   /* the words at the line: per lane the newest judged note, while it sounds and 0.6 s after */
    var out = [], ns = song.notes; if (!paLive) return out;
    for (var g = 0; g < 4; g++) for (var k = Math.min(ns.length - 1, paLiveK + 8); k >= Math.max(0, paLiveK - 40); k--) {
      var n = ns[k], r = paLive[k]; if (n.si !== g || n.t > pos) continue;
      var after = Math.max(0, (pos - n.e) / speed) / 0.6; if (after >= 1) break;
      if (!r) { if ((pos - n.t) / speed > 0.15) break; continue; }   /* not judged yet: the word before is not this note's */
      if (r.kind === 'skip') continue; if (r.kind === 'miss' || r.kind === 'none') break;
      out.push({ si: g, kind: r.kind, text: paWord(r.kind, r.c), age: after }); break;
    }
    return out;
  }
  var countBar = 0, countSecs = 0;   /* the count-in's length in beats and in seconds as played */
  var wfOn = false; try { wfOn = localStorage.getItem('violin-midi-wf') === 'on'; } catch (e) {}
  var wfBox = null, wfCv = null, wfBtn = $('mpWfBtn'), wfData = null, wfSig = '', wfView = null, paNoteSt = null, wfNeed = true;
  function wfLive() { return !!song && shown && !full && (paOn ? paView === 'fall' : wfOn); }
  function wfDirty() { wfNeed = true; if (wfBox && !wfBox.hidden) wfDraw(); }
  function wfMake() {
    if (wfBox) return;
    wfBox = document.createElement('div'); wfBox.className = 'mp-wf'; wfBox.id = 'mpWf'; wfBox.setAttribute('aria-hidden', 'true'); wfBox.hidden = true;
    wfCv = document.createElement('canvas'); wfBox.appendChild(wfCv);
    stageEl.parentNode.insertBefore(wfBox, stageEl.nextSibling);
    var y0 = null, from = 0, id = null;
    wfBox.addEventListener('pointerdown', function (e) {
      if (playing || counting || paTake || !wfData) return;
      id = e.pointerId; y0 = e.clientY; from = wfView !== null ? wfView : pos;
      try { wfBox.setPointerCapture(id); } catch (err) {}
    });
    wfBox.addEventListener('pointermove', function (e) {
      if (e.pointerId !== id || y0 === null) return;
      wfView = Math.max(0, Math.min(song.end, from + (e.clientY - y0) * FALL.secPerPx(wfCv, wfData, speed)));   /* down: on in the music, the tiles falling past the line as they do while it plays */
      wfDraw();
    });
    var up = function (e) {
      if (e.pointerId !== id) return; id = null; y0 = null;
      if (wfView !== null && !paOn) { var t = wfView; wfView = null; seekTo(t); }   /* the player starts from there */
    };
    wfBox.addEventListener('pointerup', up); wfBox.addEventListener('pointercancel', up);
  }
  function wfUi() { pvUi(); }
  function wfPlace() {
    var live = wfLive();
    shellEl.classList.toggle('mp-wf-on', live);
    wfUi();
    if (!live) { if (wfBox) wfBox.hidden = true; return; }
    wfMake();
    var W = stageEl.offsetWidth, H = Math.max(240, stageEl.offsetHeight), dpr = Math.min(2.5, window.devicePixelRatio || 1);
    wfBox.hidden = false;
    wfBox.style.left = stageEl.offsetLeft + 'px'; wfBox.style.top = stageEl.offsetTop + 'px'; wfBox.style.width = W + 'px'; wfBox.style.height = H + 'px';
    if (wfCv.width !== Math.round(W * dpr) || wfCv.height !== Math.round(H * dpr)) { wfCv.width = Math.round(W * dpr); wfCv.height = Math.round(H * dpr); }
    wfCv.style.width = W + 'px'; wfCv.style.height = H + 'px';
    wfNeed = true; wfDraw();
  }
  function wfSet(on) {
    wfOn = on; try { localStorage.setItem('violin-midi-wf', on ? 'on' : 'off'); } catch (e) {}
    if (shown && !paOn) appCall('rotate', !pvOn && !on);
    if (!paOn) holdUpright();
    pvPlace();
  }
  wfBtn.addEventListener('click', function () { vwGo('wf'); });
  document.addEventListener('i18n', wfUi);
  if (window.matchMedia) { var wfMq = matchMedia('(prefers-color-scheme: dark)'); if (wfMq.addEventListener) wfMq.addEventListener('change', function () { wfDirty(); }); }
  var wfLastAt = NaN;
  function wfDraw() {
    if (!wfBox || wfBox.hidden || !wfCv || !song || !window.FALL) return;
    /* the notes again when the tune or its fingering changes */
    var ns = song.notes, sig = ns.length + ':' + (song.end || 0);
    for (var i = 0; i < ns.length; i += 7) sig += ',' + ns[i].si + '.' + ns[i].fg + '.' + ns[i].hand;
    if (sig !== wfSig || !wfData) { wfSig = sig; wfData = FALL.build(song); wfNeed = true; }
    if (playing || counting) wfView = null;
    /* counting in: already falling, the first notes reaching the line as the count ends (Trix, 2026-12-26) */
    var at = wfView !== null ? wfView : counting && countBar > 0 ? pos - (countBase - countBeat) / countBar * countSecs * speed : pos;
    var live = paOn && !!paTake && paTake.state === 'rec', done = paOn && !paTake && !!paRes && !paRes.empty; if (live) paLiveJudge();
    if (!wfNeed && at === wfLastAt && !playing && !counting) return;
    wfNeed = false; wfLastAt = at;
    FALL.draw(wfCv, wfData, at, { inset: 0, speed: speed, playing: playing || counting, col: pvColours(), bg: pvBg(), res: null, words: done ? paNoteSt : null, word: paWord,
      pops: live ? paWords() : null,
      streak: live ? (paStreak >= 3 ? I18N.t('vt.playalong.streak.text', { n: paStreak }) : '') : done && paBest >= 3 ? I18N.t('vt.playalong.streak.best.text', { n: paBest }) : '' });
  }

  /* the notes to show: those sounding (or, at rest, the ones just played), and the next one */
  function pvNotes() {   /* the next note: the very next one ahead (Trix, 2026-12-14: D then D again shows the dashed circle
                            on the D that sounds, not on a later note; earlier it skipped repeats) */
    var ns = song.notes, now = active.filter(function (k) { return ns[k] && ns[k].si >= 0; }), nx = null;
    /* the next chord (or note): the first one ahead; all its notes are shown, one that is sounding now with the wider
       dashed ring round its disc */
    var nxs = [], k = ni;
    while (k < ns.length && !(ns[k].si >= 0 && ns[k].t > pos + 1e-6)) k++;
    while (k < ns.length) {
      var t0 = ns[k].t, grp = [];
      for (; k < ns.length && ns[k].t < t0 + 0.02; k++) if (ns[k].si >= 0) grp.push(k);
      if (grp.length) { nxs = grp; nx = grp[0]; break; }
    }
    return { now: now, next: nx, nexts: nxs };
  }
  /* the 3D violin's head, measured by tools/pv3d/head.js: the pegbox, the scroll and each peg's shaft, collar and
     thumbpiece as points round their outside (mm); the drawing projects them and fills their outline, so the drawn head
     stands where the model's does (Trix) */
  var PV_HEAD = {"box":[[7,0.5,0.5],[-7,0.5,0.5],[13,-11.5,-55.5],[-10.5,-0.5,0.5],[-13,-11.5,-55.5],[11,-1,0.5],[-11,-1,0.5],[-4,1,0.5],[9,0,0.5],[11.5,-12,-56],[-13.5,-15,-55.5],[11.5,-5.5,0.5],[-11.5,-5.5,0.5],[8,-28.5,-55.5],[10,-22,0.5],[13.5,-15,-55.5],[-10,-22,0.5],[10.5,-27,-2],[-10.5,-27,-2],[6,-29.5,0.5],[8,-40.5,-51],[-8.5,-27.5,0],[-3,-37,-54.5],[9.5,-27,-0.5],[-8,-40.5,-51],[-6,-29.5,0.5],[11,-27,-3.5],[-9.5,-27,-0.5],[3,-37,-54.5],[-11,-27,-3.5],[-7.5,-28.5,0],[0,-30,-1.5]],"scroll":[[10.5,-0.5,-68],[-10.5,-0.5,-68],[9,-1.5,-77],[11.5,-1.5,-64.5],[-10,-0.5,-72.5],[10,-0.5,-72.5],[-11.5,-1.5,-64.5],[-9,-1.5,-77],[8.5,-3.5,-81],[12,-3.5,-61],[-12,-3.5,-61],[-7.5,-6.5,-84],[-12.5,-6,-58.5],[-8.5,-3.5,-81],[22,-13,-70],[7.5,-6.5,-84],[12.5,-6,-58.5],[-22,-13,-71.5],[22,-13.5,-72.5],[-12.5,-8.5,-56.5],[-7,-10,-87],[18.5,-12,-63],[-22,-13.5,-68.5],[12.5,-8.5,-56.5],[-22,-14,-73],[22,-13,-70.5],[0,-14.5,-88.5],[13,-11.5,-55.5],[-22,-13.5,-71.5],[22,-15,-73.5],[-13,-11.5,-55.5],[22,-14.5,-67.5],[-19.5,-15,-62],[6.5,-14.5,-88.5],[-22,-15,-73.5],[-6.5,-14.5,-88.5],[19.5,-15,-62],[-22.5,-16.5,-69.5],[8,-32.5,-54],[-22,-17.5,-74],[22.5,-16.5,-70],[-19.5,-17,-62.5],[6,-19,-88.5],[13.5,-15,-55.5],[22,-17.5,-74],[-8,-32.5,-54],[-6,-19,-88.5],[20.5,-20,-64],[-20.5,-21,-65],[5.5,-23.5,-88],[-21.5,-19,-74],[21.5,-20,-73],[-7,-42.5,-57],[-5.5,-23.5,-88],[7,-42.5,-57],[-21.5,-22,-70.5],[21.5,-19,-74],[-5.5,-28.5,-86],[21,-22,-67],[5.5,-28.5,-86],[-21.5,-20,-73],[-5.5,-32.5,-83.5],[5.5,-32.5,-83.5],[-5.5,-36.5,-80],[6.5,-43,-62.5],[0,-32.5,-84],[-6.5,-43,-62.5],[5.5,-39.5,-76],[-5.5,-39.5,-76],[-6,-41.5,-71.5],[6,-42.5,-67]],"pegs":[{"shaft":[[14,-13,-14.5],[-25.5,-9,-16],[-25.5,-9,-19],[14,-13,-13.5],[14,-13,-15],[-25.5,-9.5,-20],[14,-13,-14],[14,-13.5,-16],[14,-13.5,-13],[-25.5,-10,-21],[-25.5,-9,-17.5],[-25.5,-16,-8],[14,-14,-16.5],[14,-14,-12.5],[-25.5,-10.5,-21.5],[14,-15,-17],[14,-14.5,-12],[-25.5,-17.5,-7.5],[-25.5,-12,-21.5],[14,-15,-12],[-25.5,-19,-7.5],[14,-15.5,-12.5],[14,-15.5,-17],[14,-15.5,-12],[-25.5,-14.5,-21],[14,-16,-17],[-25.5,-13,-21.5],[14,-16,-12],[-25.5,-20,-8],[14,-17.5,-16],[14,-16.5,-12.5],[-25.5,-22,-11.5],[14,-16.5,-17],[14,-17.5,-13.5],[-25.5,-21,-8.5],[-25.5,-22,-13],[14,-17.5,-13],[-25.5,-22,-10],[14,-17,-16.5],[-25.5,-21.5,-13.5],[14,-18,-15],[-25.5,-21.5,-9],[-22,-18,-18],[14,-18,-14],[14,-18,-15.5]],"collar":[[-28,-7.5,-18],[-30.5,-7.5,-19],[-30.5,-8,-20.5],[-27,-8,-17.5],[-27,-8,-20],[-26,-9,-16.5],[-28,-8.5,-21],[-26,-8.5,-19.5],[-30.5,-8.5,-21.5],[-26.5,-9,-20.5],[-27,-17,-7],[-29,-9.5,-22.5],[-26,-16.5,-8],[-26,-9,-20.5],[-30.5,-18.5,-6],[-30.5,-9.5,-22.5],[-26,-16,-8],[-26.5,-10.5,-22],[-28,-17.5,-6.5],[-30.5,-10,-23],[-26,-10.5,-21.5],[-27,-11,-22.5],[-30.5,-11,-23],[-26,-18,-7.5],[-26,-11.5,-22],[-30.5,-12,-23],[-26,-19,-7.5],[-30.5,-19.5,-6],[-29,-12.5,-23],[-26.5,-19.5,-7],[-26,-13,-21.5],[-26,-20,-7.5],[-30.5,-21,-6.5],[-27,-13.5,-22],[-28,-20,-6.5],[-26,-22,-13],[-30.5,-20.5,-6.5],[-30.5,-23,-10],[-26,-14.5,-21.5],[-26,-21.5,-9],[-30.5,-22,-7],[-26.5,-20.5,-7.5],[-30.5,-23,-8.5],[-30.5,-23,-10.5],[-26,-22,-11],[-30.5,-22.5,-7.5],[-26.5,-14,-21.5],[-26.5,-22,-8.5],[-26.5,-22.5,-9.5],[-29,-22.5,-8],[-26.5,-22,-12.5],[-28,-23,-11],[-27,-22.5,-9.5],[-30.5,-23,-9]],"head":[[-30.5,-7.5,-19],[-38.5,-8.5,-18],[-30.5,-8,-20.5],[-30.5,-7.5,-20],[-40,-9,-16.5],[-35.5,-8.5,-20.5],[-30.5,-8.5,-21.5],[-39,-8.5,-18.5],[-41,-10.5,-14.5],[-32.5,-8.5,-21.5],[-40,-16.5,-8],[-39,-9.5,-20],[-41.5,-12.5,-12],[-30.5,-9.5,-22.5],[-30.5,-18.5,-6],[-40.5,-10,-18],[-37,-10,-21.5],[-30.5,-18.5,-6.5],[-41,-11,-14.5],[-39,-11,-21],[-30.5,-10,-23],[-41.5,-11,-15],[-38.5,-17.5,-7],[-39,-12.5,-22],[-41,-15,-10],[-40.5,-12.5,-20.5],[-37,-12.5,-22.5],[-42,-14,-13.5],[-30.5,-11,-23],[-40,-14,-21],[-30.5,-20.5,-6.5],[-30.5,-12,-23],[-30.5,-19.5,-6],[-41.5,-18,-17],[-37,-18.5,-6.5],[-38.5,-13,-22],[-40.5,-19,-9],[-41,-16,-19],[-30.5,-23,-10],[-39,-19,-7.5],[-30.5,-21,-6.5],[-41,-20,-14.5],[-32.5,-20.5,-6.5],[-30.5,-23,-8.5],[-40.5,-19.5,-10],[-37,-20.5,-7.5],[-40,-14.5,-21],[-30.5,-22.5,-7.5],[-40,-21.5,-12.5],[-39,-21,-9],[-35.5,-22,-8],[-30.5,-23,-9],[-38.5,-22.5,-11],[-37,-22.5,-10],[-38.5,-22.5,-11.5],[-37,-23,-10.5]]},{"shaft":[[25.5,-12.5,-26],[-14,-16,-28],[25.5,-13,-23.5],[-14,-16,-29],[-14,-16.5,-30],[25.5,-18,-35],[25.5,-13.5,-22.5],[-14,-16.5,-29.5],[-14,-16.5,-27],[-14,-17,-30.5],[-14,-16,-28.5],[25.5,-18.5,-35.5],[25.5,-13,-24.5],[25.5,-14.5,-21.5],[-14,-17.5,-26.5],[-14,-17,-31],[-14,-16.5,-27.5],[25.5,-15,-21.5],[25.5,-20,-36],[-14,-18,-26.5],[-14,-18,-31],[25.5,-21,-36],[-14,-17.5,-31],[-14,-18.5,-26],[-14,-18.5,-31.5],[25.5,-16.5,-21],[-14,-19,-26],[-14,-19.5,-31],[25.5,-22,-36],[-14,-19,-31],[25.5,-19,-22],[-14,-19.5,-26.5],[25.5,-24,-35],[-14,-21,-29],[25.5,-23,-35.5],[25.5,-17.5,-21.5],[-14,-20,-31],[25.5,-25,-31.5],[-14,-20,-26.5],[-14,-21,-30],[-14,-21,-28],[-14,-20.5,-27],[-14,-21,-29.5],[25.5,-24.5,-34],[22.5,-22.5,-26.5],[25.5,-24.5,-33]],"collar":[[30.5,-11.5,-23],[28,-11.5,-24],[27,-12,-25],[29,-12.5,-21.5],[26,-12.5,-26],[26.5,-12.5,-22.5],[30.5,-20.5,-37.5],[30.5,-12.5,-21.5],[26.5,-13,-22],[27,-19,-36.5],[30.5,-13,-21],[26,-18.5,-35.5],[26,-13.5,-22],[27,-14,-21],[26,-13,-23],[30.5,-14,-20],[26,-14,-21.5],[29,-14.5,-20],[26.5,-20,-36.5],[26,-15,-21],[30.5,-15,-20],[26,-20,-36],[26.5,-15,-21],[28,-21,-37.5],[30.5,-21.5,-37.5],[26,-21.5,-36.5],[30.5,-17,-20],[26,-16,-21],[30.5,-22.5,-37.5],[30.5,-16,-20],[26,-22.5,-36.5],[27,-15.5,-20.5],[27,-21.5,-37],[26,-19,-22],[30.5,-25,-36],[26,-17.5,-21.5],[30.5,-23,-37.5],[26,-25,-31.5],[30.5,-24,-37],[29,-17,-20],[26.5,-23.5,-36.5],[30.5,-26,-34.5],[26,-24,-35.5],[27,-18,-21],[28,-23.5,-36.5],[30.5,-24.5,-36.5],[26.5,-24,-35.5],[26,-25,-33],[27,-24.5,-36],[26.5,-24.5,-34.5],[29,-25,-36],[27,-25.5,-32.5],[28,-25.5,-33.5],[29,-26,-34]],"head":[[37,-12,-23.5],[30.5,-11.5,-23],[38.5,-12,-24.5],[40,-13,-26],[30.5,-12.5,-21.5],[30.5,-11.5,-23.5],[41.5,-15.5,-30.5],[35.5,-12.5,-21.5],[40,-13,-25.5],[30.5,-20.5,-37.5],[39,-12.5,-23.5],[41,-17.5,-33],[30.5,-13,-21],[38.5,-19.5,-36.5],[37,-13.5,-21.5],[41.5,-16,-30.5],[30.5,-13.5,-20.5],[40.5,-14,-24.5],[40,-19,-35.5],[35.5,-14.5,-20.5],[41,-14,-28],[30.5,-14,-20],[39,-15,-21.5],[40.5,-14.5,-24],[38.5,-20,-36.5],[37,-15.5,-20.5],[30.5,-15,-20],[30.5,-21.5,-37.5],[40.5,-17,-22.5],[30.5,-22.5,-37.5],[42,-19.5,-28],[30.5,-16,-20],[35.5,-21.5,-37.5],[38.5,-17.5,-21],[30.5,-23,-37.5],[40.5,-20.5,-35],[41,-20,-24.5],[30.5,-17,-20],[39,-21.5,-36],[37,-17,-20.5],[41.5,-22,-30.5],[40,-18.5,-22],[30.5,-26,-34.5],[39,-23,-35.5],[41.5,-21.5,-27],[35.5,-23,-37],[30.5,-25,-36],[40.5,-23.5,-33],[30.5,-24,-37],[39,-23.5,-35],[38.5,-18,-21],[40,-24.5,-32],[32,-24.5,-36.5],[39,-24.5,-34],[41,-23,-29.5],[37,-24.5,-35],[38.5,-25,-33],[40,-24.5,-31.5],[37,-25.5,-34]]},{"shaft":[[12.5,-22,-41],[-27,-19.5,-37],[-23.5,-20,-42],[12.5,-22,-40],[12.5,-22,-41.5],[-27,-20.5,-34],[-27,-22.5,-47],[12.5,-22,-40.5],[12.5,-22.5,-42.5],[12.5,-22.5,-39.5],[-27,-21.5,-33.5],[12.5,-23,-43],[12.5,-23,-39],[-27,-25,-49],[12.5,-23.5,-43],[12.5,-23.5,-38.5],[-27,-23.5,-48],[-27,-22,-46],[-27,-22,-33],[12.5,-24.5,-43.5],[12.5,-24,-38.5],[-27,-23,-33],[-27,-26,-49],[12.5,-24.5,-38.5],[12.5,-25,-38.5],[-27,-27,-49],[12.5,-25,-43.5],[12.5,-25.5,-38.5],[-27,-24.5,-33],[12.5,-27,-42],[12.5,-26,-38.5],[-27,-29.5,-45],[12.5,-25.5,-43],[-27,-27.5,-48.5],[12.5,-27,-39.5],[-27,-26.5,-34.5],[-27,-28.5,-47.5],[-27,-25.5,-33.5],[12.5,-26.5,-39.5],[-27,-27,-35],[12.5,-26,-43],[12.5,-26,-39],[12.5,-27,-41],[12.5,-27,-40],[-27,-29,-46.5],[12.5,-27,-41.5],[-23.5,-29,-39.5]],"collar":[[-28,-19,-35.5],[-32,-19.5,-33.5],[-27.5,-22.5,-47],[-29,-19,-34.5],[-27.5,-19.5,-37],[-32,-24,-50],[-27.5,-19.5,-36.5],[-27.5,-22.5,-48],[-29,-19.5,-33.5],[-32,-20,-33],[-27.5,-20.5,-33.5],[-27.5,-22.5,-47.5],[-32,-20.5,-32],[-29,-23,-49],[-27.5,-21,-33],[-32,-21,-31.5],[-27.5,-20.5,-34],[-27.5,-25,-49.5],[-30.5,-21,-32],[-32,-25,-50.5],[-32,-24,-49.5],[-27.5,-25,-49],[-32,-22,-31.5],[-32,-25.5,-50.5],[-28,-25,-50],[-28,-23,-32],[-32,-22.5,-31.5],[-27.5,-23,-32.5],[-27.5,-26,-49.5],[-32,-26.5,-50.5],[-32,-23.5,-31.5],[-30.5,-26.5,-50.5],[-27.5,-23,-32],[-32,-27.5,-50.5],[-27.5,-27,-49],[-27.5,-24,-32.5],[-32,-25,-32],[-27.5,-27,-49.5],[-29,-24,-31.5],[-32,-28,-50],[-27.5,-28.5,-48],[-32,-24,-31.5],[-32,-30,-48],[-27.5,-28,-49],[-27.5,-26.5,-34.5],[-29,-28,-49.5],[-28,-25,-32.5],[-29,-26,-32.5],[-32,-29.5,-49],[-27.5,-30,-45.5],[-32,-28.5,-49.5],[-27.5,-29.5,-45],[-29,-29.5,-48],[-28,-26,-33.5],[-29,-30,-47]],"head":[[-32,-19.5,-33.5],[-40,-19.5,-35],[-42,-22,-45],[-41.5,-19.5,-36.5],[-32,-19.5,-34],[-38.5,-19.5,-34],[-41.5,-23,-47],[-32,-24,-50],[-32,-20,-33],[-42.5,-22,-45],[-38.5,-24,-49.5],[-42.5,-20.5,-39],[-32,-20.5,-32],[-41.5,-23,-47.5],[-43,-21,-42],[-38.5,-20.5,-33],[-40,-23.5,-48.5],[-32,-21,-31.5],[-40.5,-21.5,-33.5],[-32,-25,-50.5],[-37,-22,-32],[-42,-22,-35],[-32,-25.5,-50.5],[-32,-22.5,-31.5],[-41.5,-23.5,-47.5],[-40.5,-23,-33],[-37,-25.5,-50],[-43,-22.5,-38],[-40,-25,-49],[-32,-23.5,-31.5],[-41.5,-24.5,-34.5],[-32,-26.5,-50.5],[-43,-25.5,-44],[-38.5,-23.5,-32],[-38.5,-26,-49.5],[-32,-24,-31.5],[-42.5,-27,-37],[-32,-27.5,-50.5],[-42,-27,-46.5],[-32,-30,-48],[-40,-25.5,-33],[-33.5,-27.5,-50.5],[-32,-25,-32],[-43,-28,-40],[-32,-28,-50],[-37,-25,-32],[-40.5,-27.5,-48.5],[-41.5,-26,-34.5],[-41.5,-29.5,-45.5],[-32,-29.5,-49],[-38.5,-28.5,-49],[-32,-28.5,-49.5],[-40,-29.5,-47],[-42.5,-28.5,-43],[-40,-25.5,-33.5],[-42.5,-28,-40],[-37,-29.5,-48],[-40,-29.5,-46.5]]},{"shaft":[[23.5,-23.5,-52.5],[-16,-29,-53],[23.5,-23.5,-53.5],[23.5,-23.5,-51.5],[-16,-29,-53.5],[23.5,-23.5,-51],[-16,-29,-54],[-16,-29.5,-52],[23.5,-25.5,-56],[23.5,-24.5,-55],[23.5,-24.5,-50],[-16,-29.5,-55],[-16,-30,-51],[-16,-30,-55.5],[23.5,-27,-48.5],[-16,-30.5,-51],[-16,-31,-51],[-16,-30.5,-55.5],[23.5,-26,-56],[-16,-31,-55.5],[23.5,-36,-58],[-16,-31.5,-56],[-16,-31.5,-50.5],[-16,-32,-55.5],[-16,-32,-50.5],[23.5,-37.5,-50.5],[-16,-32.5,-51],[23.5,-37,-50.5],[-16,-32.5,-55.5],[23.5,-39.5,-55.5],[-16,-34,-53],[23.5,-37.5,-57.5],[23.5,-39.5,-52.5],[-16,-33,-51.5],[-16,-33.5,-54.5],[-16,-33,-51],[-16,-33,-55.5],[23.5,-38.5,-51.5],[-16,-34,-52.5],[23.5,-38.5,-56.5],[-16,-33.5,-55],[23.5,-39.5,-54],[-16,-33.5,-52],[-16,-34,-53.5],[-16,-34,-54],[23.5,-39.5,-55],[-16,-34,-52]],"collar":[[28.5,-21.5,-52],[27,-22,-51.5],[28.5,-22,-53],[28.5,-22,-50.5],[24.5,-22.5,-52.5],[27,-22,-50.5],[25.5,-22.5,-54.5],[28.5,-22,-51.5],[24,-22.5,-51.5],[28.5,-22.5,-54.5],[28.5,-22.5,-50],[24,-23,-53.5],[24.5,-23.5,-50],[25.5,-23.5,-55.5],[24,-23,-52.5],[28.5,-23,-49.5],[24.5,-24,-55.5],[24,-24,-50],[28.5,-23.5,-48.5],[24,-23.5,-53.5],[25.5,-24.5,-48.5],[24,-25,-56],[24,-23.5,-50.5],[24,-25,-49],[24,-26.5,-48.5],[28.5,-23,-54.5],[24,-36.5,-58],[28.5,-39,-58],[28.5,-24,-48.5],[28.5,-40.5,-52],[24,-38,-50.5],[28.5,-40,-52],[28.5,-40.5,-56.5],[25.5,-38.5,-58],[24,-40,-54],[24,-38,-57.5],[28.5,-41,-52.5],[24,-39.5,-56],[24,-39.5,-53],[28.5,-40,-57],[24,-39.5,-56.5],[28.5,-41.5,-54.5],[24,-39,-51.5],[24,-40,-55],[25.5,-39.5,-51],[24.5,-39.5,-56.5],[28.5,-41,-53.5],[24,-40,-53],[28.5,-41,-55],[25.5,-40.5,-53],[28.5,-41,-56],[24.5,-40.5,-54]],"head":[[31.5,-22,-52],[28.5,-22,-51.5],[28.5,-22,-53],[33.5,-22.5,-51],[28.5,-21.5,-52],[35,-23,-54],[28.5,-22,-50.5],[28.5,-22,-54],[37,-23.5,-52],[35,-23,-54.5],[33.5,-23,-50],[36.5,-23.5,-53.5],[28.5,-22.5,-50],[28.5,-22.5,-54.5],[36.5,-24,-50],[38,-25.5,-55.5],[28.5,-23,-49.5],[38.5,-25.5,-52],[36.5,-24,-55],[36.5,-25,-49],[28.5,-23.5,-48.5],[38,-26.5,-49],[35,-24,-49],[38,-25,-54],[39,-28,-56],[28.5,-23,-54.5],[39,-29,-49.5],[39,-31,-56.5],[39.5,-31,-56.5],[28.5,-39,-58],[39,-34,-57.5],[36.5,-25,-48.5],[39.5,-31.5,-52.5],[38,-36.5,-57.5],[39,-29,-49],[39,-34,-57],[39.5,-32,-50],[28.5,-40.5,-52],[39,-32,-49.5],[39,-34.5,-55.5],[39,-35,-50.5],[28.5,-41.5,-54.5],[38,-38,-52],[36.5,-38,-57.5],[38,-37.5,-51],[28.5,-40.5,-56.5],[38,-37,-56],[28.5,-41,-53.5],[35,-40,-52],[38.5,-38,-53.5],[30,-39.5,-57.5],[36.5,-39,-51.5],[28.5,-41,-55],[36.5,-39,-56.5],[36.5,-39.5,-52],[35,-39.5,-56.5],[28.5,-41,-56],[37,-39.5,-54.5],[28.5,-41,-52.5],[35,-40,-52.5],[33.5,-40.5,-55]]}],"volute":[19,-17.1,-69.5],"top":[[6,-5,-5],[-6,-5,-5],[3,-12,-56],[-6.5,-5.5,-18.5],[-3,-12,-56],[6.5,-5.5,-18.5],[6.5,-6.5,-22.5],[-6.5,-8,-28],[6.5,-9.5,-5],[6.5,-9.5,-8],[-6.5,-9.5,-5],[-6.5,-10.5,-22],[-6.5,-9.5,-6.5],[6.5,-10.5,-22]]};
  function pvHull(pts) {   /* the outline round projected points (monotone chain) */
    var p = pts.slice().sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; }), lo = [], hi = [], i, X = function (o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); };
    for (i = 0; i < p.length; i++) { while (lo.length > 1 && X(lo[lo.length - 2], lo[lo.length - 1], p[i]) <= 0) lo.pop(); lo.push(p[i]); }
    for (i = p.length - 1; i >= 0; i--) { while (hi.length > 1 && X(hi[hi.length - 2], hi[hi.length - 1], p[i]) <= 0) hi.pop(); hi.push(p[i]); }
    return lo.slice(0, -1).concat(hi.slice(0, -1));
  }
  function pvCen(pts) { var c = [0, 0, 0]; pts.forEach(function (p) { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; }); return c.map(function (v) { return v / pts.length; }); }
  function pvPart(ctx, P, pts, c0, c1, c2, ax) {   /* a part of the head: c0 light, c1 middle, c2 shade; lit across its axis ax
                                                       ([a, b] in mm, a round part: a highlight band along it), else from the top left */
    var q = pvHull(pts.map(function (p) { return P(p[0], p[1], p[2]); })), x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, g;
    q.forEach(function (p) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); });
    if (ax) {
      var a = P(ax[0][0], ax[0][1], ax[0][2]), b = P(ax[1][0], ax[1][1], ax[1][2]), dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
      var w = 0; q.forEach(function (p) { w = Math.max(w, Math.abs((p[0] - a[0]) * nx + (p[1] - a[1]) * ny)); });
      if (ny > 0) { nx = -nx; ny = -ny; }   /* light from above */
      g = ctx.createLinearGradient(a[0] + nx * w, a[1] + ny * w, a[0] - nx * w, a[1] - ny * w);
      g.addColorStop(0, c1); g.addColorStop(0.28, c0); g.addColorStop(0.5, c1); g.addColorStop(1, c2);
    } else { g = ctx.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, c0); g.addColorStop(0.45, c1); g.addColorStop(1, c2); }
    ctx.fillStyle = g; pvPoly(ctx, q); ctx.fill();
    return q;
  }
  function pvHeadDraw(ctx, P) {   /* far to near, so the nearer parts cover the farther */
    var E = P.cam.E, far = function (pts) { var s = 0; pts.forEach(function (p) { s += (p[0] - E[0]) * (p[0] - E[0]) + (p[1] - E[1]) * (p[1] - E[1]) + (p[2] - E[2]) * (p[2] - E[2]); }); return s / pts.length; };
    var list = [{ pts: PV_HEAD.box, k: 'box' }, { pts: PV_HEAD.scroll, k: 'scroll' }];
    PV_HEAD.pegs.forEach(function (pg) { list.push({ pts: pg.shaft.concat(pg.collar, pg.head), k: 'peg', pg: pg }); });
    list.forEach(function (it) { it.d = far(it.pts); }); list.sort(function (a, b) { return b.d - a.d; });
    var bi = list.findIndex(function (it) { return it.k === 'box'; }), si = list.findIndex(function (it) { return it.k === 'scroll'; });
    if (bi < si) { var tb = list[bi]; list.splice(bi, 1); list.splice(si, 0, tb); }   /* the pegbox in front of the scroll, as in 3D (Trix) */
    list.forEach(function (it) {
      if (it.k === 'box') {
        pvBoxDraw(ctx, P);
      } else if (it.k === 'scroll') {
        pvScrollDraw(ctx, P);
      } else {
        /* a peg as on the 3D violin (Trix): a thin stick from the pegbox, a collar, then the big thumbpiece; round glossy ebony */
        var hc = pvCen(it.pg.head), sd = hc[0] > 0 ? 1 : -1, py = hc[1], pz = hc[2];
        var ring = function (x, ry, rz) { var o = [], t; for (t = 0; t < 6.28; t += 0.4) o.push([sd * x, py + Math.sin(t) * ry, pz + Math.cos(t) * rz]); return o; };
        var axs = [[sd * 10, py, pz], [sd * 40, py, pz]];
        pvPart(ctx, P, ring(10, 2.9, 2.9).concat(ring(21.5, 3.7, 3.7)), '#5a5754', '#1a1918', '#050505', axs);   /* the stick */
        pvPart(ctx, P, ring(20.5, 4.6, 4.6).concat(ring(23.5, 5.4, 5.4)), '#8a8682', '#2e2c2a', '#0a0a0a', axs);   /* the collar */
        pvPart(ctx, P, ring(23.5, 5.6, 6.8).concat(ring(27, 6.8, 8.6), ring(32.5, 6.5, 8.2), ring(36.5, 4.2, 5.2)), '#8c8884', '#211f1e', '#070707', axs);   /* the thumbpiece */
      }
    });
  }
  function pvScrollDraw(ctx, P) {   /* the scroll as on the 3D violin (measured; Trix: not a croissant): its turns step in
                                       towards each side, the outer turn across the middle, then narrower turns, then the eye's boss;
                                       each turn a short drum, drawn far to near, its face towards the eye lit with a groove */
    var E = P.cam.E, sd = E[0] >= 0 ? 1 : -1;
    /* [x0, x1, centre y, centre z, radius up/down, radius along] */
    var ST = [[0, 7.5, -20, -74, 20, 14], [7.5, 14, -14.5, -69.5, 13.5, 9.5], [14, 19.5, -15, -70, 7.8, 7.5], [19.5, 22.5, -17, -70.5, 4.6, 4.4]].map(function (s) {
      var k = 0.86; return [s[0] * 0.92, s[1] * 0.92, s[2] + s[4] * (1 - k) - 1, s[3] - 2, s[4] * k, s[5] * k];   /* smaller and further back (Trix: it hid the pegbox), its top where the 3D one's is */
    });
    var ell = function (x, s) { var pts = [], t; for (t = 0; t < 6.29; t += 0.18) pts.push(P(x, s[2] + Math.sin(t) * s[4], s[3] + Math.cos(t) * s[5])); return pts; };
    var wood = function (s, x, face) {
      var o = P(x, s[2], s[3]), c = P(x, s[2] + s[4] * 0.55, s[3] + s[5] * 0.3), g = ctx.createRadialGradient(c[0], c[1], 0.5, o[0], o[1], Math.max(4, s[4] * o[2] * 1.25));
      g.addColorStop(0, face ? '#e8804c' : '#f5a06a'); g.addColorStop(0.5, face ? '#b9481f' : '#cc5522'); g.addColorStop(1, '#6a210b'); return g;
    };
    var drum = function (s, side) {   /* one turn, on one side (side 0: the middle one, both ways) */
      var xa = side ? side * s[0] : -s[1], xb = side ? side * s[1] : s[1];
      ctx.fillStyle = wood(s, (xa + xb) / 2); pvPoly(ctx, pvHull(ell(xa, s).concat(ell(xb, s)))); ctx.fill();
    };
    var far = -sd, near = sd, i;
    for (i = ST.length - 1; i > 0; i--) drum(ST[i], far);   /* the far side's turns, outermost first */
    drum(ST[0], 0);
    for (i = 1; i < ST.length; i++) {   /* the near side: the face of the turn before, then this turn over it */
      var pf = ST[i - 1], fx = near * pf[1];
      ctx.fillStyle = wood(pf, fx, true); pvPoly(ctx, ell(fx, pf)); ctx.fill();
      ctx.strokeStyle = 'rgba(60,12,3,.6)'; ctx.lineWidth = 1.2; pvPoly(ctx, ell(fx, pf)); ctx.stroke();   /* the groove round the turn */
      drum(ST[i], near);
    }
    var last = ST[ST.length - 1], ex = near * last[1];
    ctx.fillStyle = wood(last, ex, true); pvPoly(ctx, ell(ex, last)); ctx.fill();
    var eye = P(ex, last[2], last[3]); ctx.fillStyle = '#5a1a07'; ctx.beginPath(); ctx.arc(eye[0], eye[1], Math.max(1, 1.6 * eye[2]), 0, 6.3); ctx.fill();   /* the eye */
    /* gloss over the top of the middle turn */
    var g0 = P(-5, ST[0][2] + ST[0][4] - 0.3, ST[0][3] + 2), g1 = P(5, ST[0][2] + ST[0][4] - 0.3, ST[0][3] + 2);
    ctx.strokeStyle = 'rgba(255,230,200,.5)'; ctx.lineWidth = 1.6; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(g0[0], g0[1]); ctx.lineTo(g1[0], g1[1]); ctx.stroke();
  }
  var PV_BOX = { z1: -40, top: function (z) { return 0.8 + 0.23 * z; }, w: function (z) { return 11.3 + 0.035 * z; },
    wi: function (z) { return PV_BOX.w(z) - 5; }, zs: function () { var o = [], i; for (i = 0; i <= 10; i++) o.push(PV_BOX.z1 * i / 10); return o; } };
  function pvSlotPts(P) {   /* the pegbox's open top between the cheeks, on the screen */
    var zs = PV_BOX.zs();
    return zs.map(function (z) { return P(-PV_BOX.wi(z), PV_BOX.top(z), z); }).concat(zs.reverse().map(function (z) { return P(PV_BOX.wi(z), PV_BOX.top(z), z); }));
  }
  var PV_PEG_OF = [2, 0, 1, 3];   /* the peg each string winds on: D and G on the bass side, D nearer the nut; A and E on the treble side, A nearer */
  function pvBoxDraw(ctx, P) {   /* the pegbox as on the 3D violin (measured): two cheeks 5 mm thick, 22 mm across, sloping
                                    down and back from the nut, open on top, the strings' slot dark between them */
    var N = 10, Z1 = PV_BOX.z1, zs = PV_BOX.zs(), i;   /* as long as the 3D violin's shows: the scroll covers the rest */
    var top = PV_BOX.top, w = PV_BOX.w, wi = PV_BOX.wi, bot = function (z) { return -29 + 0.08 * z; };
    var path = function (pts) { ctx.beginPath(); pts.forEach(function (p, j) { if (j) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }); ctx.closePath(); };
    var strip = function (fa, fb) { var a = zs.map(fa), b = zs.map(fb).reverse(); return a.concat(b); };
    var grad = function (pts, c0, c1) { var x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; pts.forEach(function (p) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }); var g = ctx.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, c0); g.addColorStop(1, c1); return g; };
    var E = P.cam.E;
    /* the outer walls, the one facing the eye last */
    [-1, 1].sort(function (a, b) { return Math.abs(E[0] - b * 11) - Math.abs(E[0] - a * 11); }).forEach(function (sd) {
      var pts = strip(function (z) { return P(sd * w(z), top(z), z); }, function (z) { return P(sd * w(z), bot(z), z); });
      ctx.fillStyle = grad(pts, sd < 0 ? '#c4521f' : '#a63c16', sd < 0 ? '#7a2810' : '#5e1e0a'); path(pts); ctx.fill();
    });
    /* its back, rounding into the scroll */
    var back = [P(-w(Z1), top(Z1), Z1), P(w(Z1), top(Z1), Z1), P(w(Z1), bot(Z1), Z1), P(-w(Z1), bot(Z1), Z1)];
    ctx.fillStyle = '#8a2e10'; path(back); ctx.fill();
    /* the slot: dark inside, its far inner wall faintly lit */
    var slot = strip(function (z) { return P(-wi(z), top(z), z); }, function (z) { return P(wi(z), top(z), z); });
    var s0 = P(0, top(0), 0), s1 = P(0, top(Z1), Z1), sg = ctx.createLinearGradient(s0[0], s0[1], s1[0], s1[1]);
    sg.addColorStop(0, '#120503'); sg.addColorStop(1, '#2a0c05');
    ctx.fillStyle = sg; path(slot); ctx.fill();
    var far = E[0] > 0 ? -1 : 1, wall = strip(function (z) { return P(far * wi(z), top(z), z); }, function (z) { return P(far * wi(z), top(z) - 9, z); });
    ctx.save(); path(slot); ctx.clip(); ctx.fillStyle = 'rgba(160,60,25,.55)'; path(wall); ctx.fill(); ctx.restore();
    /* the cheeks' top edges: varnished, catching the light */
    [-1, 1].forEach(function (sd) {
      var rim = strip(function (z) { return P(sd * wi(z), top(z), z); }, function (z) { return P(sd * w(z), top(z) - 0.6, z); });
      ctx.fillStyle = grad(rim, '#f0915a', '#b4461c'); path(rim); ctx.fill();
      var a = zs.map(function (z) { return P(sd * (w(z) - 1.2), top(z) - 0.3, z); });
      ctx.strokeStyle = 'rgba(255,220,180,.55)'; ctx.lineWidth = 1; ctx.beginPath(); a.forEach(function (p, j) { if (j) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }); ctx.stroke();
    });
  }
  function pvHeadBox(P) {   /* the head's outline on the screen: [x0, y0, x1, y1] */
    var b = [1e9, 1e9, -1e9, -1e9], add = function (p) { var q = P(p[0], p[1], p[2]); b[0] = Math.min(b[0], q[0]); b[1] = Math.min(b[1], q[1]); b[2] = Math.max(b[2], q[0]); b[3] = Math.max(b[3], q[1]); };
    PV_HEAD.box.forEach(add); PV_HEAD.scroll.forEach(add); PV_HEAD.pegs.forEach(function (pg) { pg.head.forEach(add); });
    return b;
  }
  function pvSmooth(ctx, pts) {   /* a closed curve through the midpoints */
    var n = pts.length, mid = function (a, b) { return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }, s = mid(pts[n - 1], pts[0]);
    ctx.beginPath(); ctx.moveTo(s[0], s[1]);
    for (var i = 0; i < n; i++) { var q = mid(pts[i], pts[(i + 1) % n]); ctx.quadraticCurveTo(pts[i][0], pts[i][1], q[0], q[1]); }
    ctx.closePath();
  }
  function pvPoly(ctx, pts) { ctx.beginPath(); pts.forEach(function (p, i) { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }); ctx.closePath(); }
  function pvKey(ctx, P, si, n, name, solid, alpha, grow) {   /* a key as on the flat board (Trix): a disc in the string's colour with the
       note's name, lying on the board where the finger presses the string down (an open string's on the nut), at the same
       height as the string there and the key dots; not solid: the next note, a dashed circle */
    var z = n > 0 ? pvZ(n) : PV_NUT, x = pvSX(si, Math.max(0, z)), y = n > 0 ? pvMk(si, z) : pvNutY(), RX = n > 0 ? 6 : 5, RZ = RX, pts = [], a;   /* round on the board (Trix) */   /* open: on the nut's lower edge */
    /* the same size on screen all along the neck (Trix: nearer the bridge the notes lie closer together, so a disc growing
       with the perspective would crowd them): sized as at 2 semitones up, scaled back by the perspective here */
    var zr = pvZ(2), k = P(pvSX(si, zr), PV_MARK, zr)[2] / P(x, y, z)[2];
    RX *= k * (grow || 1); RZ *= k * (grow || 1);
    for (a = 0; a < 6.3; a += 0.2) { var px = x + Math.cos(a) * RX; pts.push(P(px, n > 0 ? pvArch(px) + 0.05 : y, z + Math.sin(a) * RZ)); }   /* flat on the arched board, following its curve (Trix) */
    ctx.globalAlpha = alpha === undefined ? 1 : alpha;
    if (solid) {
      ctx.fillStyle = pvCol[si]; pvPoly(ctx, pts); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 1; ctx.stroke();
      /* the name, upright, as large as fits inside the disc as drawn there: smaller near the nut where the disc is small,
         larger up the neck (Trix: it spilled out of small discs) */
      var c = P(x, y, z), ea = P(x + RX, y, z), eb = P(x, y, z + RZ);
      var r = Math.min(Math.hypot(ea[0] - c[0], ea[1] - c[1]), Math.hypot(eb[0] - c[0], eb[1] - c[1]));   /* the disc's narrower half-axis */
      ctx.font = '800 100px ' + (getComputedStyle(document.body).getPropertyValue('--font-note') || 'sans-serif');
      var w1 = ctx.measureText(name).width / 100, fs = Math.max(5, 2 * r * 0.9 / Math.sqrt(w1 * w1 + 0.72 * 0.72));   /* the text box's diagonal within the disc */
      ctx.fillStyle = '#15110F'; ctx.font = '800 ' + fs.toFixed(1) + 'px ' + (getComputedStyle(document.body).getPropertyValue('--font-note') || 'sans-serif');
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(name, c[0], c[1] + fs * 0.04);
    } else {
      ctx.strokeStyle = pvCol[si]; ctx.lineWidth = 2; ctx.setLineDash([4, 3]); pvPoly(ctx, pts); ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.globalAlpha = 1;
  }
  function pvDisc(P, si, n, f) {   /* a key's disc outline on the board, f times its size (the same on screen all along the neck) */
    var z = n > 0 ? pvZ(n) : PV_NUT, x = pvSX(si, Math.max(0, z)), y = n > 0 ? pvMk(si, z) : pvNutY(), RX = n > 0 ? 6 : 5, RZ = RX, pts = [], a;   /* round on the board (Trix) */
    var zr = pvZ(2), k = P(pvSX(si, zr), PV_MARK, zr)[2] / P(x, y, z)[2] * f;
    for (a = 0; a < 6.3; a += 0.16) { var px = x + Math.cos(a) * RX * k; pts.push(P(px, n > 0 ? pvArch(px) + 0.05 : y, z + Math.sin(a) * RZ * k)); }
    return pts;
  }
  function pvMix(hex, k) {   /* hex mixed with white: k of the colour */
    var h = String(hex).replace('#', ''); if (h.length === 3) h = h.replace(/./g, '$&$&');
    var c = [0, 2, 4].map(function (i) { return Math.round(parseInt(h.substr(i, 2), 16) * k + 255 * (1 - k)); });
    return 'rgb(' + c.join(',') + ')';
  }
  var pvCalm = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  function pvName(midi) { return String(APP.board.name ? APP.board.name(midi) : '').replace(/-?\d+$/, ''); }   /* the name without its octave, as on the keys */
  function pvDraw() {
    if (!pvLive() || !pvCv || !song) return;
    if (!pvCol) pvCol = pvColours();
    var dpr = pvCv.width / (parseFloat(pvCv.style.width) || 1), W = pvCv.width / dpr, H = pvCv.height / dpr, ctx = pvCv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var P = pvCam(W, H), i, si, hw = function (z) { return 11.4 + 10.2 * z / 265; };   /* the board's half width, as the 3D violin's */
    /* the 3D violin when it is here (drawn by WebGL under this canvas); this canvas then holds only the marks */
    var sn = pvNotes(), lit = {};
    sn.now.forEach(function (k) { var m = song.notes[k]; lit[m.si] = Math.max(lit[m.si] === undefined ? -1 : lit[m.si], pvN(m.si, m.m)); });
    var d3 = pv3On() && pv3Draw(P, W, H, [0, 1, 2, 3].map(function (s) { return lit[s] === undefined ? 0 : 1; }));
    if (pv3.cv) pv3.cv.style.visibility = d3 ? '' : 'hidden';
    if (d3) ctx.clearRect(0, 0, W, H);
    else {
    /* the room: dark, a warm light from above */
    ctx.fillStyle = pvBg(); ctx.fillRect(0, 0, W, H);   /* the fingerboard view's own colour, so switching views changes little (Trix) */
    /* the violin's top (Trix's photos from the chin): its outline from a 4/4 violin's proportions, the neck joining at 130 mm
       from the nut, 20 mm below the fingerboard's surface; purfling inside the edge, the f-holes beside the bridge */
    var TY = function (z) { return -19.5 - 0.1177 * (z - 150); }, side = function (k) {   /* TY: the top's edge, sloping away with the 3D violin's neck angle */   /* k: mm in from the edge */
      var O = PV_OUT, n = O.length, d = [], i, s, pts = [];
      for (i = 0; i < n - 1; i++) {   /* Catmull-Rom through the points, 6 steps a span: no kinks between them */
        var p0 = O[Math.max(0, i - 1)], p1 = O[i], p2 = O[i + 1], p3 = O[Math.min(n - 1, i + 2)];
        for (s = 0; s < 6; s++) { var t = s / 6, t2 = t * t, t3 = t2 * t;
          d.push([0, 1].map(function (c) { return 0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3); })); }
      }
      d.push(O[n - 1]);
      for (i = 0; i < d.length; i++) {   /* k mm in, along the outline's normal */
        var a = d[Math.max(0, i - 1)], b = d[Math.min(d.length - 1, i + 1)], tz = b[0] - a[0], tx = b[1] - a[1], l = Math.hypot(tz, tx) || 1;
        var x = d[i][1] - k * tz / l, z = d[i][0] + k * tx / l;
        if (x > 0) pts.push([x, z]);
      }
      return pts.concat(pts.slice().reverse().map(function (p) { return [-p[0], p[1]]; }));
    };
    var outl = side(0).map(function (p) { return P(p[0], TY(p[1]), p[1]); });
    var wood = ctx.createLinearGradient(0, H * 0.2, W, H);
    /* varnished maple and spruce as on the 3D violin Trix chose (Sketchfab, Voldepreuss): red-orange, glossy, a broad soft
       highlight on the far bout, a light rim along the edge, black purfling */
    wood.addColorStop(0, '#d2622f'); wood.addColorStop(0.45, '#b9481f'); wood.addColorStop(1, '#8a2c12');
    ctx.fillStyle = '#5a1a08'; pvSmooth(ctx, side(0).map(function (p) { return P(p[0] * 1.004, TY(p[1]) - 4, p[1]); })); ctx.fill();   /* the edge's thickness */
    ctx.fillStyle = wood; pvSmooth(ctx, outl); ctx.fill();
    ctx.save(); pvSmooth(ctx, outl); ctx.clip();
    [[0.22, 0.62, 0.32, 'rgba(255,150,90,.20)'], [0.85, 0.42, 0.38, 'rgba(255,236,214,.26)'], [0.55, 0.95, 0.4, 'rgba(90,20,6,.28)']].forEach(function (b) {
      var g = ctx.createRadialGradient(W * b[0], H * b[1], 2, W * b[0], H * b[1], Math.max(W, H) * b[2]);
      g.addColorStop(0, b[3]); g.addColorStop(1, b[3].replace(/[\d.]+\)$/, '0)')); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    });
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,175,125,.45)'; ctx.lineWidth = 1.2; pvSmooth(ctx, outl); ctx.stroke();   /* the rim catching the light */
    ctx.strokeStyle = 'rgba(25,8,2,.85)'; ctx.lineWidth = 1;
    [3.5, 5].forEach(function (k) { pvSmooth(ctx, side(k).map(function (p) { return P(p[0], TY(p[1]), p[1]); })); ctx.stroke(); });
    [-1, 1].forEach(function (sd) {   /* the f-holes, as on a classic violin: a small upper eye near the strings, a larger lower
                                          eye further out, the stem an S between them, its notches level with the bridge */
      var c = function (t) {   /* the stem's centre line, t 0 (upper eye) to 1 (lower eye) */
        var x = 23 + 24 * t + 7 * Math.sin(t * Math.PI * 2) * -1, z = 290 + 74 * t; return [sd * x, z];
      };
      var L = [], R = [], t, w;
      for (t = 0; t <= 1.0001; t += 0.05) { var q = c(t); w = 1.1 + 1.6 * Math.sin(t * Math.PI); L.push(P(q[0] - sd * w, TY(q[1]), q[1])); R.unshift(P(q[0] + sd * w, TY(q[1]), q[1])); }
      ctx.fillStyle = '#1a0a03'; pvPoly(ctx, L.concat(R)); ctx.fill();
      [[0, 3], [1, 4.6]].forEach(function (e) { var q = c(e[0]), pts = []; for (var a = 0; a < 6.3; a += 0.4) pts.push(P(q[0] + Math.cos(a) * e[1], TY(q[1]), q[1] + Math.sin(a) * e[1])); pvPoly(ctx, pts); ctx.fill(); });
      var nq = c(0.5); ctx.strokeStyle = '#1a0a03'; ctx.lineWidth = 1.2; var n0 = P(nq[0] - sd * 2, TY(nq[1]), nq[1]), n1 = P(nq[0] - sd * 7, TY(nq[1]), nq[1] - 0.5), n2 = P(nq[0] + sd * 2, TY(nq[1]), nq[1]), n3 = P(nq[0] + sd * 7, TY(nq[1]), nq[1] + 0.5);
      ctx.beginPath(); ctx.moveTo(n0[0], n0[1]); ctx.lineTo(n1[0], n1[1]); ctx.moveTo(n2[0], n2[1]); ctx.lineTo(n3[0], n3[1]); ctx.stroke();   /* the notches */
    });
    /* the spruce's grain: fine lines along the top */
    ctx.save(); pvSmooth(ctx, outl); ctx.clip();
    for (var gx = -100; gx <= 100; gx += 3.2) {   /* uneven, as real grain: some streaks darker and wider */
      var gv = Math.abs(Math.sin(gx * 1.7) * Math.cos(gx * 0.31)), g0 = P(gx, TY(127), 127), g1 = P(gx + 1.5 * Math.sin(gx), TY(477), 477);
      ctx.strokeStyle = 'rgba(95,24,6,' + (0.06 + 0.2 * gv).toFixed(3) + ')'; ctx.lineWidth = 0.6 + 1.4 * gv;
      ctx.beginPath(); ctx.moveTo(g0[0], g0[1]); ctx.lineTo(g1[0], g1[1]); ctx.stroke();
    }
    ctx.restore();
    ctx.lineCap = 'butt';
    /* the neck under the fingerboard, from the body up to the pegbox */
    ctx.fillStyle = '#6e2a10'; pvPoly(ctx, [P(-10.5, -6, 0), P(10.5, -6, 0), P(14, TY(127), 127), P(-14, TY(127), 127)]); ctx.fill();   /* narrower than the board, so it never shows along its edge (Trix) */
    pvHeadDraw(ctx, P);   /* the pegbox, scroll and pegs, where the 3D violin has them */
    ctx.lineCap = 'butt';
    /* the fingerboard: ebony, 24 mm wide at the nut, 43 at its end, its top arched as on the 3D violin (Trix: the keys
       in the same places in 2D and 3D); its sides and end face show */
    var AN = 12, across = function (z, k) { var pts = [], j, w = hw(z); for (j = 0; j <= AN; j++) { var x = -w + 2 * w * j / AN; pts.push(P(x, pvArch(x) * (k || 1), z)); } return pts; };
    ctx.fillStyle = '#14110e';
    var endTop = across(PV_FB); pvPoly(ctx, endTop.concat([P(hw(PV_FB), -7, PV_FB), P(-hw(PV_FB), -7, PV_FB)])); ctx.fill();
    [-1, 1].forEach(function (sd) { pvPoly(ctx, [P(sd * hw(0), pvArch(hw(0)), 0), P(sd * hw(PV_FB), pvArch(hw(PV_FB)), PV_FB), P(sd * hw(PV_FB), -7, PV_FB), P(sd * hw(0), -6, 0)]); ctx.fill(); });
    var ZN = 18, edge = function (sd) { var pts = [], j; for (j = 0; j <= ZN; j++) { var z = PV_FB * j / ZN, x = sd * hw(z); pts.push(P(x, pvArch(x), z)); } return pts; };
    var fb = edge(-1).concat(endTop, edge(1).reverse(), across(0).reverse());
    var f0 = P(0, 0, 0), f1 = P(0, 0, PV_FB), eb = ctx.createLinearGradient(f0[0], f0[1], f1[0], f1[1]);
    eb.addColorStop(0, '#1e1a16'); eb.addColorStop(1, '#2e2923');   /* ebony, warm, as on the 3D violin */
    ctx.fillStyle = eb; pvPoly(ctx, fb); ctx.fill();
    /* the arch: strips along the board, lighter where the top turns towards the light (the G side), darker on the far side */
    for (var j = 0; j < AN; j++) {
      var t0 = -1 + 2 * j / AN, t1 = -1 + 2 * (j + 1) / AN, tm = (t0 + t1) / 2, shade = -tm, strip = [];
      for (var q = 0; q <= ZN; q++) { var zq = PV_FB * q / ZN, xq = t0 * hw(zq); strip.push(P(xq, pvArch(xq), zq)); }
      for (q = ZN; q >= 0; q--) { zq = PV_FB * q / ZN; xq = t1 * hw(zq); strip.push(P(xq, pvArch(xq), zq)); }
      ctx.fillStyle = shade > 0 ? 'rgba(255,240,215,' + (0.10 * shade).toFixed(3) + ')' : 'rgba(0,0,0,' + (-0.28 * shade).toFixed(3) + ')';
      pvPoly(ctx, strip); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(255,235,205,.12)'; ctx.lineWidth = 1; pvPoly(ctx, fb); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,235,205,.25)'; ctx.lineWidth = 1.5; ctx.beginPath(); endTop.forEach(function (p, i) { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }); ctx.stroke();   /* its rounded end catching the light */
    }
    /* the hand's place: a pale band across the board over the notes this position reaches */
    var lead = sn.now.length ? sn.now[sn.now.length - 1] : sn.next, ln = lead !== null && lead !== undefined ? song.notes[lead] : null;
    if (ln && (ln.hand >= 0 || ln.half)) {
      var hs = ln.half ? 1 : POS_S[ln.hand], lo = hs - 1.5, hi = hs + 5.5, z0 = ln.half || ln.hand === 0 ? PV_NUT : pvZ(lo), z1 = pvZ(hi);   /* 1st and half position: from the nut, the open strings too (Trix) */
      ctx.fillStyle = d3 ? 'rgba(255,245,225,.10)' : 'rgba(255,255,255,.07)';
      var hk = 0.94, band = [], bz, bx, bj;   /* on the arched top, curving with it (Trix) */
      for (bj = 0; bj <= 10; bj++) { bz = z0 + (z1 - z0) * bj / 10; bx = -hw(bz) * hk; band.push(P(bx, pvArch(bx) + 0.05, bz)); }
      for (bj = 0; bj <= 12; bj++) { bx = hw(z1) * hk * (-1 + 2 * bj / 12); band.push(P(bx, pvArch(bx) + 0.05, z1)); }
      for (bj = 10; bj >= 0; bj--) { bz = z0 + (z1 - z0) * bj / 10; bx = hw(bz) * hk; band.push(P(bx, pvArch(bx) + 0.05, bz)); }
      for (bj = 12; bj >= 0; bj--) { bx = hw(z0) * hk * (-1 + 2 * bj / 12); band.push(P(bx, pvArch(bx) + 0.05, z0)); }
      pvPoly(ctx, band); ctx.fill();
    }
    /* the nut: ebony, its top curved with the board's arch (Trix), the strings resting on its crest; a low face towards
       the board, the crest, then its back falling to the pegbox */
    var NUT_W = 11.4, nutRow = function (k, z) { var o = [], j; for (j = 0; j <= 12; j++) { var x = -NUT_W + 2 * NUT_W * j / 12; o.push(P(x, pvArch(x) + k, z)); } return o; };
    var nutFoot = nutRow(0, PV_NUT), nutCrest = nutRow(PV_NUT_K, 0), nutBack = nutRow(PV_NUT_K - 0.6, -2.4);
    if (!d3) {
      ctx.fillStyle = '#1d1915'; pvPoly(ctx, nutCrest.concat(nutBack.slice().reverse())); ctx.fill();   /* its top, beyond the crest */
      ctx.fillStyle = '#100d0b'; pvPoly(ctx, nutFoot.concat(nutCrest.slice().reverse())); ctx.fill();   /* the face towards the board */
      ctx.strokeStyle = 'rgba(255,235,205,.3)'; ctx.lineWidth = 1; ctx.beginPath(); nutCrest.forEach(function (p, j) { if (j) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }); ctx.stroke();   /* the crest catching the light */
    }
    /* the key's notes: faint dots on each string, as on the flat board */
    var ks = keySet();
    if (ks) for (si = 0; si < 4; si++) for (var n = 1; n <= Math.min(ks.top, 24); n++) {
      if (!ks[(OPEN[si] + n) % 12]) continue;
      var zz = pvZ(pvN(si, OPEN[si] + n)), dx = pvSX(si, zz), dd = [];
      ctx.globalAlpha = (OPEN[si] + n) % 12 === ks.tonic ? 0.5 : 0.28; ctx.fillStyle = pvCol[si];
      for (var da = 0; da < 6.3; da += 0.35) { var ddx = dx + Math.cos(da) * 1.6; dd.push(P(ddx, pvArch(ddx) + 0.04, zz + Math.sin(da) * 1.6)); }   /* a flat circle lying on the board, not a ball (Trix) */
      pvPoly(ctx, dd); ctx.fill();
    }
    ctx.globalAlpha = 1;
    /* the strings, nut to bridge. A stopped string is pressed down onto the board at the finger (Trix): two straight
       runs meeting there, and only the run from the finger to the bridge sounds: it glows and shimmers while it plays */
    var tnow = performance.now();
    var tube = function (p0, p1, w0, w1, col, glow, off) {   /* a tapering strand from p0 to p1; off: its middle pushed sideways (px) */
      var dx = p1[0] - p0[0], dy = p1[1] - p0[1], l = Math.sqrt(dx * dx + dy * dy) || 1, nx = -dy / l, ny = dx / l, o = off || 0;
      var mx = (p0[0] + p1[0]) / 2 + nx * o * 2, my = (p0[1] + p1[1]) / 2 + ny * o * 2, wm = (w0 + w1) / 2;
      ctx.fillStyle = col;
      if (glow) { ctx.shadowColor = col; ctx.shadowBlur = glow; }
      ctx.beginPath();
      ctx.moveTo(p0[0] + nx * w0 / 2, p0[1] + ny * w0 / 2); ctx.quadraticCurveTo(mx + nx * wm / 2, my + ny * wm / 2, p1[0] + nx * w1 / 2, p1[1] + ny * w1 / 2);
      ctx.lineTo(p1[0] - nx * w1 / 2, p1[1] - ny * w1 / 2); ctx.quadraticCurveTo(mx - nx * wm / 2, my - ny * wm / 2, p0[0] - nx * w0 / 2, p0[1] - ny * w0 / 2);
      ctx.closePath(); ctx.fill(); ctx.shadowBlur = 0;
    };
    if (!d3) {
      /* over the nut and down into the pegbox, each string to its peg (Trix); seen only in the slot and over the nut */
      ctx.save(); pvPoly(ctx, pvSlotPts(P)); var nc = nutCrest.concat(nutBack.slice().reverse()); ctx.moveTo(nc[0][0], nc[0][1]); nc.forEach(function (p) { ctx.lineTo(p[0], p[1]); }); ctx.closePath(); ctx.clip('nonzero');
      for (si = 0; si < 4; si++) {   /* bending over the crest, then along the slot and down to its peg's shaft, as on the 3D violin */
        var pg = PV_HEAD.pegs[PV_PEG_OF[si]], pc = pvCen(pg.shaft), sx = pvSX(si, 0), sy = pvSY(0, si), px = Math.max(-PV_BOX.wi(pc[2]) + 1, Math.min(PV_BOX.wi(pc[2]) - 1, sx * 0.75));
        var q0 = [sx, sy, 0], q1 = [sx * 0.9, sy - 0.3, -6], q2 = [px, pc[1] + 2.9, pc[2]], bt, b0 = P(sx, sy, 0);
        ctx.strokeStyle = si === 0 ? '#a8925a' : '#cdb97a'; ctx.lineWidth = Math.min(5, Math.max(0.7, [0.62, 0.55, 0.5, 0.4][si] * b0[2])); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.beginPath();
        for (bt = 0; bt <= 20; bt++) {
          var u = bt / 20, v = 1 - u, q = [0, 1, 2].map(function (k) { return v * v * q0[k] + 2 * u * v * q1[k] + u * u * q2[k]; }), cur = P(q[0], q[1], q[2]);
          if (bt) ctx.lineTo(cur[0], cur[1]); else ctx.moveTo(cur[0], cur[1]);
        }
        ctx.stroke();
      }
      ctx.restore();
    }
    for (si = 0; si < 4; si++) {
      var gauge = [0.62, 0.55, 0.5, 0.4][si], sw = function (p) { return Math.min(5, Math.max(0.7, gauge * p[2])); };
      var a0 = P(pvSX(si, 0), pvSY(0, si), 0), a1 = P(pvSX(si, PV_END), pvSY(PV_END, si), PV_END), plain = si === 0 ? '#a8925a' : '#cdb97a';   /* gold-wound, as on the 3D violin */
      if (lit[si] === undefined && d3) continue;   /* the 3D violin has its own strings */
      if (lit[si] === undefined) { tube(a0, a1, sw(a0), sw(a1), plain); ctx.globalAlpha = 0.55; tube(a0, a1, sw(a0) * 0.35, sw(a1) * 0.35, '#f4e8bf'); ctx.globalAlpha = 1; continue; }   /* a glint along it */
      var zf = lit[si] > 0 ? pvZ(lit[si]) : 0, f0 = lit[si] > 0 ? P(pvSX(si, zf), pvMk(si, zf), zf) : a0;   /* pressed down to the board */
      if (lit[si] > 0) tube(a0, f0, sw(a0), sw(f0), plain);   /* nut to finger: still */
      /* as on the fingerboard view (Trix): from the finger the string is a thin bright line in its colour with a soft glow,
         pivoting at the finger so it shakes little there and most towards the bridge, a wedge of blur widening the same way;
         a short note or a pause: still */
      var col = pvCol[si], ln = lit[si], snote = sn.now.map(function (k) { return song.notes[k]; }).filter(function (q) { return q.si === si; })[0];
      var still = !playing || pvCalm.matches || (snote && snote.e - snote.t < 0.25);
      var dx = a1[0] - f0[0], dy = a1[1] - f0[1], L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L, e1 = a1;
      if (!still) {
        var tri = function (per, ph) { var u = ((tnow + ph) / per) % 2; return u < 1 ? u : 2 - u; };   /* 0..1..0, as 'alternate' */
        var sh = (tri(50, si * 17) * 2 - 1) * L * Math.tan(0.3 * Math.PI / 180);
        e1 = [a1[0] + nx * sh, a1[1] + ny * sh, a1[2]];
        var bw = 7 * (0.35 + 0.85 * (0.5 - 0.5 * Math.cos(Math.PI * tri(100, si * 31)))), gw = ctx.createLinearGradient(f0[0], f0[1], e1[0], e1[1]);
        gw.addColorStop(0, 'rgba(0,0,0,0)'); gw.addColorStop(0.6, col); gw.addColorStop(1, col);
        ctx.globalAlpha = 0.45; ctx.fillStyle = gw; ctx.shadowColor = col; ctx.shadowBlur = 2;
        ctx.beginPath(); ctx.moveTo(f0[0], f0[1]); ctx.lineTo(e1[0] + nx * bw, e1[1] + ny * bw); ctx.lineTo(e1[0] - nx * bw, e1[1] - ny * bw); ctx.closePath(); ctx.fill();
        ctx.globalAlpha = 1; ctx.shadowBlur = 0;
      }
      var lw0 = Math.max(1.5, sw(f0) * 0.7), lw1 = Math.max(1.5, sw(a1) * 0.7);
      tube(f0, e1, lw0 + 2, lw1 + 2, col, 10); ctx.globalAlpha = 0.6; tube(f0, e1, lw0, lw1, col, 3); ctx.globalAlpha = 1;
      tube(f0, e1, lw0, lw1, pvMix(col, 0.55));
    }
    /* the next note: a dashed circle where it will be played */
    /* the notes sounding: rings spreading out on the board while they play, and the key with its name on top */
    sn.now.forEach(function (k) {
      var m = song.notes[k], n0 = pvN(m.si, m.m), age = playing ? Math.max(0, (pos - m.t) / Math.max(speed, 0.1)) : 0;
      /* as on the fingerboard view (Trix): a glowing ring hugging the key, and while it plays two thin rings rippling out
         from it, one every half second, to 2.6 times its size */
      var hue = pvCol[m.si];
      if (playing && !pvCalm.matches) for (var w = 0; w < 2; w++) {
        var ph = age - w * 0.5; if (ph < 0) continue; ph = ph % 1; var e = 1 - Math.pow(1 - ph, 2);
        ctx.globalAlpha = 1 - e; ctx.strokeStyle = pvMix(hue, 0.75); ctx.lineWidth = 2.5; ctx.shadowColor = hue; ctx.shadowBlur = 6;
        pvPoly(ctx, pvDisc(P, m.si, n0, 1.22 * (1 + 1.6 * e))); ctx.stroke();
      }
      ctx.globalAlpha = 1; ctx.strokeStyle = pvMix(hue, 0.7); ctx.lineWidth = 2.5; ctx.shadowColor = hue; ctx.shadowBlur = 8;
      pvPoly(ctx, pvDisc(P, m.si, n0, 1.22)); ctx.stroke(); ctx.shadowBlur = 0;
      pvKey(ctx, P, m.si, n0, pvName(m.m), true);
    });
    /* the next note(s), dashed, over the sounding keys: one that is sounding now and played again gets a ring round its disc */
    sn.nexts.forEach(function (k) {
      var nn = song.notes[k], held = sn.now.some(function (q) { return song.notes[q].m === nn.m && song.notes[q].si === nn.si; });
      pvKey(ctx, P, nn.si, pvN(nn.si, nn.m), '', false, 0.9, held ? 1.35 : 1);
    });
    if (d3 && pv3.mask) {   /* the marks hidden where the wood is in front of them (Trix) */
      ctx.save(); ctx.globalCompositeOperation = 'destination-in'; ctx.imageSmoothingEnabled = true; ctx.drawImage(pv3.mask, 0, 0, W, H); ctx.restore();
    }
    pvText(sn);
  }
  var PV_SN = ['G', 'D', 'A', 'E'];
  function pvOrd(n, zh) { return zh ? ['一', '二', '三', '四', '五', '六', '七', '八', '九'][n - 1] || String(n) : n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'); }
  function pvText(sn) {
    var ns = song.notes, k = sn.now.length ? sn.now.reduce(function (a, b) { return ns[b].m > ns[a].m ? b : a; }) : sn.next;
    var grp = (sn.now.length ? sn.now : sn.nexts || []).filter(function (q) { return ns[q].si >= 0; });
    if (grp.length > 1) return pvChordText(sn, grp);   /* a double stop or chord: every note, and the open strings in it (Trix) */
    var key = k === null || k === undefined ? '' : k + ':' + (sn.now.length ? 1 : 0) + ':' + (window.I18N ? I18N.lang : '');
    if (key === pvHudKey) return;
    pvHudKey = key;
    if (!key) { pvHud.innerHTML = ''; return; }
    var m = ns[k], zh = window.I18N && I18N.lang === 'zh';
    var fg = m.fg === 0 ? I18N.t('vt.midi.pv.open.text') : m.fg ? String(m.fg) : '';   /* as a chord's notes: string · finger · note (Trix) */
    var ps = m.half ? I18N.t('vt.midi.pv.halfposition.text') : m.hand >= 0 ? I18N.t('vt.midi.pv.position.text', { n: pvOrd(m.hand + 1, zh) }) : '';
    var nm = APP.board.name ? APP.board.name(m.m) : '';
    pvHud.classList.toggle('next', !sn.now.length);
    pvHud.style.setProperty('--hue', 'var(' + HUE[m.si] + ')');
    var kn = song.keyAt ? song.keyAt(Math.max(0, m.b)) : { sf: song.sf, minor: song.minor };
    /* the position above, then string · finger · note, as for a chord (Trix); the octave number small and lowered, as elsewhere (Trix) */
    pvHud.innerHTML = '<p class="b">' + esc(fgKey(kn, zh)) + '</p>' + (ps ? '<p class="p cp">' + esc(ps) + '</p>' : '') +
      '<p class="s">' + [esc(I18N.t('vt.midi.pv.string.text', { s: PV_SN[m.si] })), fg ? esc(fg) : '', nm ? esc(nm).replace(/(\d+)$/, '<sub class="oc">$1</sub>') : ''].filter(Boolean).join(' · ') + '</p>';
  }
  function pvChordText(sn, grp) {   /* the key; "Double stop" or "Chord" and the hand's position; then each note, lowest string first, in its string's colour */
    var ns = song.notes, zh = window.I18N && I18N.lang === 'zh';
    grp = grp.slice().sort(function (a, b) { return ns[a].si - ns[b].si || ns[a].m - ns[b].m; });
    var key = 'c' + grp.join(',') + ':' + (sn.now.length ? 1 : 0) + ':' + (window.I18N ? I18N.lang : '');
    if (key === pvHudKey) return;
    pvHudKey = key;
    var st = grp.filter(function (q) { return ns[q].fg; }), hi = st.length ? st.reduce(function (a, b) { return ns[b].m > ns[a].m ? b : a; }) : -1, m = hi >= 0 ? ns[hi] : null;
    var ps = !m ? I18N.t('vt.midi.pv.openstrings.text') : m.half ? I18N.t('vt.midi.pv.halfposition.text') : m.hand >= 0 ? I18N.t('vt.midi.pv.position.text', { n: pvOrd(m.hand + 1, zh) }) : '';
    var kn = song.keyAt ? song.keyAt(Math.max(0, ns[grp[0]].b)) : { sf: song.sf, minor: song.minor };
    pvHud.classList.toggle('next', !sn.now.length);
    pvHud.innerHTML = '<p class="b">' + esc(fgKey(kn, zh)) + '</p><p class="p cp">' + [esc(I18N.t(grp.length > 2 ? 'vt.midi.pv.chord.text' : 'vt.midi.pv.doublestop.text')), ps ? esc(ps) : ''].filter(Boolean).join(' · ') + '</p>' +
      grp.map(function (q) {
        var n = ns[q], fg = n.fg === 0 ? I18N.t('vt.midi.pv.open.text') : n.fg ? String(n.fg) : '', nm = APP.board.name ? APP.board.name(n.m) : '';
        return '<p class="cn" style="color:var(' + HUE[n.si] + ')">' + [esc(I18N.t('vt.midi.pv.string.text', { s: PV_SN[n.si] })), fg ? esc(fg) : '', nm ? esc(nm).replace(/(\d+)$/, '<sub class="oc">$1</sub>') : ''].filter(Boolean).join(' · ') + '</p>';
      }).join('');
  }
  APP.views.midi = {
    show: function () { bg = false; appCall('rotate', !pvOn && !wfOn); shown = true; fit(); if (phone() && innerWidth > innerHeight && !full && !pvOn && !wfOn) setFull(true, true); holdUpright(); },   /* the phone apps turn only in the MIDI player (Trix) */   /* opened on a phone held sideways: full screen (Trix) */
    hide: function () {
      partsOff();   /* the Violin/Accompaniment note leaves with its tool (Hermes F122: it lay over the Tuner) */
      setFull(false); if (upRot) setUp(0); upHold = false; appCall('rotate', false); shown = false; setMixOpen(false); setABOpen(false);   /* A–B too (Hermes F47) */
      pvUi();
      if (APP.nextView === 'fingering') { bg = true; return; }   /* the music goes on into Fingerings, playing or paused where it is (Trix) */
      pause(); APP.board.player(false);
    }
  };
  load(0);
  tuneFromHash();   /* opened from a piece's QR */
})();
