/* The waterfall (Trix, 2026-12-26: from the VR app's falling notes, NoteFall.cs, for the MIDI player and Play-along).
   Four lanes, G D A E, in the strings' colours; each note a tile as long as it lasts, falling to a cream line at 90 % of
   the height: its lower end touches the line as it starts, goes on over it and loses its colour below it. As the VR panel
   now (its R199-R207): time as it passes (half speed, tiles twice as long), lanes tinted with their string's colour, the
   sounding string lit in its colour and swinging (notes of 0.25 s or more), the sounding tile in a cream border, its number
   kept at the panel's foot while a long note goes out below, thin white slurs, faint bar lines.
     the finger: its number at the tile's lower end, 0 an open string;
     the position: a ribbon on the right, a grey, lighter the higher, a Roman numeral for each (half position counts as I),
       with a line across the lanes where the hand moves;
     a note that leaves the key signature: its sharp, flat or natural left of the number;
     plucked: "pz" right of the number, + with the left hand; staccato a dot; an accent its wedge;
     hairpins, p and f on the left; a slur a cream curve along the left of its notes; a harmonic: a hollow tile with a small o.
   Play-along, after a take: each tile in its pitch colour (green, amber, red; grey missed) with a stripe for its timing.
   FALL.build(song) reads the song once (read only); FALL.draw(canvas, data, seconds, options) draws one frame. */
(function () {
  var NT = [0, 2, 4, 5, 7, 9, 11], SH = [3, 0, 4, 1, 5, 2, 6], FL = [6, 2, 5, 1, 4, 0, 3];
  var ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'];
  var PLACES = ['#626262', '#858585', '#A6A6A6', '#BABABA', '#CACACA', '#D8D8D8', '#E4E4E4', '#EFEFEF', '#FAFAFA'];   /* greys, lighter the higher: colour is the strings' (Trix) */
  var WORD = { ok: '#5BD37A', amber: '#F2B33D', red: '#F0675A' };   /* Perfect, Good, Sharp / Flat */
  var GONE = '#7E8481', RES = { ok: '#23963a', amber: '#d68a00', red: '#d23b2f', miss: '#9a9a9a', na: '#9a9a9a', np: '#9a9a9a' };

  /* its sharp or flat as the score spells it (a MIDI file: as the key's names do), and whether it leaves the key signature there */
  function sign(song, n) {
    var sf = (song.keyAt ? song.keyAt(Math.max(0, n.b || 0)) : song).sf || 0, w = n.wsp;
    if (w && w[0] >= 0 && (NT[w[0]] + w[1] - n.m) % 12 === 0) {
      var j = (sf > 0 ? SH : FL).indexOf(w[0]), ka = j < Math.abs(sf) ? (sf > 0 ? 1 : -1) : 0;
      return [w[1], w[1] !== ka];
    }
    var nm = window.APP && APP.board && APP.board.name ? String(APP.board.name(n.m)) : '';
    var alt = /[♯#]/.test(nm) ? 1 : /[♭b]/.test(nm.slice(1)) ? -1 : 0;
    return [alt, NT.indexOf(((n.m - 7 * sf) % 12 + 12) % 12) < 0];
  }

  function build(song) {
    var sec = function (b) { return song.beatSec ? song.beatSec(b) : 0; };
    var tiles = song.notes.map(function (n, i) {
      var g = sign(song, n), art = (n.art || []).join(' ');
      return { i: i, t: n.t, e: Math.max(n.e, n.t + 0.04), si: n.si == null ? -1 : n.si, fg: n.fg == null ? -1 : n.fg, m: n.m,
        hand: n.half ? 0 : n.hand == null ? -1 : n.hand, harm: !!n.harm, alter: g[0], out: g[1], grace: !!n.grace,
        dot: /staccat|spiccato/.test(art), pz: !!n.pz, left: /stopped/.test(art), acc: (n.art || []).indexOf('accent') >= 0, strong: (n.art || []).indexOf('strong-accent') >= 0 };   /* two kinds, drawn apart on purpose (Trix, 2026-12-26): > and ^ */
    });
    /* as long as written, not as the file sounds it (Trix, 2026-12-26: a MIDI file's notes cut short left big gaps): a note held to the
       next one as the score shows it (a short breath is no rest) meets it; a rest after it, or staccato, pizzicato, a grace: its own */
    var ns = song.notes;
    tiles.forEach(function (d, i) {
      var n = ns[i]; if (d.grace || d.dot || d.pz || n.b == null || !song.beatSec) return;
      var j = i + 1; while (j < ns.length && ns[j].b <= n.b + 1e-6) j++;
      var wl = n.full || n.len || 0, we = wl > 0 ? sec(n.b + wl) : d.e;
      if (j < ns.length && n.b + wl >= ns[j].b - 1e-3) we = ns[j].t;   /* written up to the next note: to its start */
      if (we > d.e) d.e = we;
    });
    /* the hand's positions in turn: an open string leaves the hand where it is */
    var runs = [];
    tiles.forEach(function (n) {
      if (n.hand < 0 || n.fg === 0 && !n.harm) return;
      var r = runs[runs.length - 1];
      if (r && r.hand === n.hand) r.e = Math.max(r.e, n.e); else runs.push({ t: n.t, e: n.e, hand: n.hand });
    });
    for (var k = 0; k + 1 < runs.length; k++) runs[k].e = runs[k + 1].t;
    /* hairpins, and cresc. / dim. in words up to the next dynamic sign (four beats without one) */
    var hp = [], dy = [], op = null, mk = (song.marks || []).slice().sort(function (a, b) { return a.beat - b.beat; });
    mk.forEach(function (m, i) {
      if (m.kind === 'wedge') { if (m.text === 'stop') { if (op && m.beat > op.beat) hp.push({ t: sec(op.beat), e: sec(m.beat), up: op.text === 'crescendo' }); op = null; } else op = m; }
      else if (m.kind === 'words' && /^(cresc|dim|decresc)/i.test(m.text)) {
        var nx = mk.slice(i + 1).filter(function (q) { return q.beat > m.beat && (q.kind === 'dyn' || q.kind === 'wedge' && q.text !== 'stop'); })[0];
        hp.push({ t: sec(m.beat), e: sec(nx ? Math.min(nx.beat, m.beat + 16) : m.beat + 4), up: /^cresc/i.test(m.text) });
      }
      var tx = String(m.text || '').replace(/\s+/g, '');
      if (m.kind === 'dyn' && /^[pmfszr]{1,5}$/.test(tx)) dy.push({ t: sec(m.beat), s: tx });
    });
    var sl = [], open = {};
    song.notes.forEach(function (n, i) {
      (n.slur || []).forEach(function (x) { if (x.t === 'stop' && open[x.n] !== undefined) { if (i > open[x.n]) sl.push([open[x.n], i]); delete open[x.n]; } });
      (n.slur || []).forEach(function (x) { if (x.t === 'start') open[x.n] = i; });
    });
    var bars = (song.bars || []).map(function (b) { return sec(b.beat); });
    return { tiles: tiles, runs: runs, hairs: hp, louds: dy, slurs: sl, bars: bars };
  }

  function rr(c, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    c.beginPath(); c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r); c.lineTo(x + w, y + h - r);
    c.quadraticCurveTo(x + w, y + h, x + w - r, y + h); c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r); c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath();
  }
  /* colours: '#rrggbb' mixed and made see-through */
  function rgb(h) { h = String(h).trim().replace('#', ''); if (h.length === 3) h = h.replace(/./g, '$&$&'); return [parseInt(h.slice(0, 2), 16) || 0, parseInt(h.slice(2, 4), 16) || 0, parseInt(h.slice(4, 6), 16) || 0]; }
  function mix(a, b, t) { var x = rgb(a), y = rgb(b); return '#' + [0, 1, 2].map(function (i) { return ('0' + Math.round(x[i] + (y[i] - x[i]) * t).toString(16)).slice(-2); }).join(''); }
  /* a tile's colour by how far up the string it is (Trix, 2026-12-26): the first-position fingers 9 % apart, the string's own
     colour for the 4th (a fifth up), darker toward the open string; a semitone between two of them (low 2, G♯ on the D string)
     the colour halfway between; a little lighter above the 4th; a harmonic (it sounds far above its stop) by its finger */
  var OPENM = [55, 62, 69, 76], DARK = [0.36, 0.315, 0.27, 0.225, 0.18, 0.09, 0.045, 0];   /* by semitones: 0 1 2 3 4 5 6 7 */
  function shade(h, n) {
    var st = n.harm || n.m == null ? (n.fg < 0 ? 7 : [0, 2, 4, 5, 7][Math.min(4, n.fg)]) : n.m - OPENM[n.si];
    return st < 7 ? mix(h, '#000000', DARK[Math.max(0, st)]) : mix(h, '#ffffff', Math.min(0.24, (st - 7) * 0.03));
  }
  function alpha(h, a) { var x = rgb(h); return 'rgba(' + x[0] + ',' + x[1] + ',' + x[2] + ',' + Math.max(0, Math.min(1, a)).toFixed(3) + ')'; }

  /* the panel's measures, as the VR panel's (NoteFall.cs, in its millimetres): the line a tenth of the lanes above their foot,
     about 2.9 s of playing above it; time as it passes, so at half speed the tiles are twice as long (VR, Trix 2026-12-26) */
  var AHEAD = 2.9;
  function frame(W, H, inset) {
    var top = 30, low = H - 8, left = 30, right = 34 + (inset || 0);   /* inset: room on the right for the player's buttons */
    var f = { W: W, H: H, top: top, low: low, hit: low - 0.1 * (low - top), x0: left, lw: (W - left - right) / 4, rx: W - right + 6 };
    f.pxs = (f.hit - top) / AHEAD; f.mm = Math.max(1.1, Math.min(2.2, f.lw / 43));   /* px a real second; px a VR millimetre (lanes 43 mm there) */
    return f;
  }

  function draw(cv, d, at, o) {
    var dpr = cv.width / (parseFloat(cv.style.width) || cv.width || 1), W = cv.width / dpr, H = cv.height / dpr, c = cv.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    var F = frame(W, H, o.inset), mm = F.mm, sp = Math.max(0.1, o.speed || 1), y = function (t) { return F.hit - (t - at) / sp * F.pxs; };
    var from = at - (F.low - F.hit) / F.pxs * sp - 0.05, to = at + (F.hit - F.top) / F.pxs * sp + 0.05;
    var res = o.res, col = o.col, bg = o.bg, LET = ['G', 'D', 'A', 'E'];
    var laneX = function (s) { return F.x0 + F.lw * (s + 0.5); }, tw = Math.min(F.lw * 0.825, 35.5 * mm * 1.2), half = tw / 2;
    var faded = mix('#ffffff', bg, 0.45);   /* white once a note is over */
    c.fillStyle = bg; c.fillRect(0, 0, W, H);
    c.fillStyle = 'rgba(0,0,0,.13)'; c.fillRect(0, 0, W, F.top);   /* the header, a shade darker */
    c.textAlign = 'center'; c.textBaseline = 'middle';
    for (var s = 0; s < 4; s++) {   /* each lane tinted with its string's colour; its letter at the top */
      c.fillStyle = mix(bg, col[s], 0.13); c.fillRect(F.x0 + s * F.lw + 1, F.top, F.lw - 2, F.low - F.top);
      c.fillStyle = mix(col[s], '#ffffff', 0.35); c.font = '700 16px system-ui, -apple-system, sans-serif'; c.fillText(LET[s], laneX(s), 15);
    }
    c.fillStyle = 'rgba(44,53,48,.55)'; c.fillRect(F.rx, F.top, 22, F.low - F.top);   /* the ribbon's track */
    c.save(); c.beginPath(); c.rect(0, F.top, W, F.low - F.top); c.clip();
    /* bar lines, faint (VR R207: 12 %) */
    c.fillStyle = 'rgba(237,230,211,.12)';
    d.bars.forEach(function (t) { if (t < from || t > to) return; c.fillRect(F.x0, Math.round(y(t)) - 0.5, 4 * F.lw, 1); });
    /* hairpins: after a letter on the same beat; their point where they start louder or end softer */
    var lx = 14;
    c.strokeStyle = '#EDE6D3'; c.lineWidth = 1.1;
    d.hairs.forEach(function (h) {
      if (h.e < from || h.t > to) return;
      var s0 = y(h.t) - 2; d.louds.forEach(function (l) { if (Math.abs(l.t - h.t) < 0.02) s0 -= 12.5 * mm; });
      var s1 = y(h.e) + 2; if (s1 >= s0) return;
      var op = 4.2 * mm, narrow = h.up ? s0 : s1, wide = h.up ? s1 : s0;
      c.beginPath(); c.moveTo(lx - op, wide); c.lineTo(lx, narrow); c.lineTo(lx + op, wide); c.stroke();
    });
    c.font = 'italic 700 13px Georgia, "Times New Roman", serif';
    d.louds.forEach(function (l) { if (l.t < from || l.t > to) return; c.fillStyle = l.t < at ? faded : '#ffffff'; c.fillText(l.s, lx, y(l.t) - 6.5 * mm); });
    /* the hand: the ribbon in greys, a numeral at the foot of each, a light grey line across where the hand moves */
    d.runs.forEach(function (r, i) {
      if (r.e < from || r.t > to) return;
      var hand = Math.max(0, Math.min(8, r.hand)), yb = Math.min(F.low, y(r.t) - 1), yt = Math.max(F.top, y(r.e) + 1);
      if (yb - yt > 1) { c.fillStyle = PLACES[hand]; rr(c, F.rx + 1, yt, 20, yb - yt, 4); c.fill(); }
      if (yb - yt > 28) { c.fillStyle = hand >= 1 ? '#1C1C1C' : '#ffffff'; c.font = '700 11px system-ui, -apple-system, sans-serif'; c.fillText(ROMAN[hand], F.rx + 11, yb - 11); }
      if (i > 0 && r.t > from) { c.fillStyle = 'rgba(208,208,208,.9)'; c.fillRect(F.x0, y(r.t) - 1, F.rx + 1 - F.x0, 2); }
    });
    /* the strings, under the tiles: one that sounds is bright in its colour with a glow; a note of a quarter second or more
       also swings it (10 a second, fixed at both ends) inside a pale spindle, as on the 3D violin; it fades over 0.25 s after */
    var lit = [0, 0, 0, 0], shake = [0, 0, 0, 0];
    d.tiles.forEach(function (n) {
      if (n.si < 0 || n.si > 3 || n.t > at || n.e < at - 0.3 * sp) return;
      var after = (at - n.e) / sp; if (after > 0.25) return;
      var l = after > 0 ? 1 - after / 0.25 : 1; lit[n.si] = Math.max(lit[n.si], l);
      if (o.playing && (n.e - n.t) / sp >= 0.25) shake[n.si] = Math.max(shake[n.si], 2.5 * mm * l *   /* half the VR panel's swing (Trix, 2026-12-26) */ (0.6 + 0.4 * Math.exp(-(at - n.t) / sp * 2.5)));
    });
    var swing = Math.sin(at / sp * 2 * Math.PI * 10), N = 24;
    for (var g = 0; g < 4; g++) {
      var x = laneX(g);
      if (lit[g] <= 0) { c.fillStyle = 'rgba(233,240,235,.2)'; c.fillRect(x - 0.6, F.top, 1.2, F.low - F.top); continue; }
      var sc = mix(col[g], '#ffffff', 0.25), k, u;
      c.fillStyle = alpha(sc, 0.3 * lit[g]); c.beginPath();   /* the spindle */
      for (k = 0; k <= N; k++) { u = k / N; c.lineTo(x - shake[g] * Math.sin(u * Math.PI), F.low - (F.low - F.top) * u); }
      for (k = N; k >= 0; k--) { u = k / N; c.lineTo(x + shake[g] * Math.sin(u * Math.PI), F.low - (F.low - F.top) * u); }
      c.fill();
      c.save(); c.shadowColor = alpha(sc, 0.5 * lit[g]); c.shadowBlur = 5 * mm * 1.6;
      c.strokeStyle = mix('#5E6863', sc, lit[g]); c.lineWidth = 2.2; c.beginPath();
      for (k = 0; k <= N; k++) { u = k / N; c.lineTo(x + shake[g] * Math.sin(u * Math.PI) * swing, F.low - (F.low - F.top) * u); }
      c.stroke(); c.restore();
    }
    /* the tiles */
    d.tiles.forEach(function (n) {
      if (n.si < 0 || n.si > 3 || n.e < from || n.t > to) return;
      var x = laneX(n.si), sounds = n.t <= at + 0.01 && n.e > at, over = n.e <= at, r = res && res[n.i];
      var D = function (q) { return over && !r ? mix(q, bg, 0.45) : q; };
      var base = r ? RES[r.kind] || RES.na : over ? GONE : shade(col[n.si], n);
      var yb = Math.min(F.low, y(n.t) - 0.6 * mm), yt = Math.max(F.top, Math.min(y(n.e) + 1.0 * mm, Math.max(yb, y(n.t)) - 6 * mm));
      if (yb - yt <= 0) return;
      if (n.grace) yt = Math.max(yt, yb - 6);
      if (sounds && !r) { c.fillStyle = '#EDE6D3'; rr(c, x - half - 3, yt - 3, tw + 6, yb - yt + 3, 7); c.fill(); }   /* the one sounding: a cream border */
      var body = function (b0, b1, q, cut) {   /* b0 top, b1 bottom; cut: its lower end is the line, straight across */
        if (b1 - b0 <= 0) return;
        c.fillStyle = q; rr(c, x - half, b0, tw, b1 - b0, 6); c.fill(); if (cut) c.fillRect(x - half, b1 - Math.min(7, b1 - b0), tw, Math.min(7, b1 - b0));
        if (!n.harm || yb - yt <= 8) return;   /* a harmonic: hollow */
        var h0 = b0 + 3, h1 = cut ? b1 : b1 - 3; if (h1 <= h0) return;
        c.fillStyle = mix('#2C3530', q, 0.1); rr(c, x - half + 3, h0, tw - 6, h1 - h0, 4); c.fill(); if (cut) c.fillRect(x - half + 3, h1 - Math.min(5, h1 - h0), tw - 6, Math.min(5, h1 - h0));
      };
      body(yt, yb, sounds && !n.harm && !r ? mix(base, '#ffffff', 0.12) : base, false);
      if (sounds && !r && yb > F.hit) body(Math.max(yt, F.hit), yb, GONE, yt < F.hit);   /* grey as far as it has passed the line */
      if (r && r.time) { c.fillStyle = RES[r.time]; rr(c, x - half - 6, yt, 4, yb - yt, 2); c.fill(); }   /* Play-along: the timing stripe */
      if (n.grace) return;
      /* its number at the lower end (the panel's foot while a long note goes out below), in the middle of a short tile */
      var hgt = yb - yt, ny = hgt < 19.5 * mm ? (yt + yb) / 2 : yb - 10.2 * mm;
      if (ny < F.top + 6 || ny > F.low - 6) return;
      var size = Math.max(12, Math.min(18, hgt * 0.6)), wh = D('#ffffff');
      c.fillStyle = wh; c.font = '700 ' + size + 'px system-ui, -apple-system, sans-serif';
      if (n.fg >= 0) c.fillText(String(n.fg), x, ny);
      if (n.harm) { c.strokeStyle = D('#EDE6D3'); c.lineWidth = 1.4; c.beginPath(); if (ny - yt > 17 * mm) c.arc(x, ny - 12.5 * mm, 2.5 * mm, 0, Math.PI * 2); else if (!n.out) c.arc(x - half + 7 * mm, ny - 3 * mm, 2.2 * mm, 0, Math.PI * 2); c.stroke(); }
      var mx = x + Math.min(11.8 * mm, half - 4);
      if (n.left) { c.fillRect(mx - 3.2 * mm, ny - 0.7, 6.4 * mm, 1.4); c.fillRect(mx - 0.7, ny - 3.2 * mm, 1.4, 6.4 * mm); }
      else if (n.pz) { c.font = '700 ' + Math.round(10 * mm / 1.5 + 4) + 'px system-ui, -apple-system, sans-serif'; c.fillText('pz', mx, ny); }
      var acc = n.acc || n.strong, both = n.dot && acc && !n.left && !n.pz, low = n.left || n.pz;
      if (n.dot) { c.beginPath(); c.arc(both ? mx - 4 * mm : mx, ny - (low ? 6.2 * mm : 0), low || both ? 1.6 * mm : 2.2 * mm, 0, Math.PI * 2); c.fill(); }
      if (acc) {   /* an accent >, a strong accent (marcato) ^, bolder, as the VR panel */
        var ax = mx + (both ? 2 * mm : 0), ay = ny + (low ? 6.2 * mm : 0); c.strokeStyle = wh; c.beginPath();
        if (n.strong) { c.lineWidth = 2.1; c.moveTo(ax - 2.4 * mm, ay + 2.6 * mm); c.lineTo(ax, ay - 2.6 * mm); c.lineTo(ax + 2.4 * mm, ay + 2.6 * mm); }
        else { c.lineWidth = 1.4; c.moveTo(ax - 3.4 * mm, ay - 2.4 * mm); c.lineTo(ax + 3.4 * mm, ay); c.lineTo(ax - 3.4 * mm, ay + 2.4 * mm); }
        c.stroke();
      }
      if (n.out) { c.font = '700 ' + (size - 1) + 'px system-ui, -apple-system, sans-serif'; c.fillText(n.alter > 0 ? '♯' : n.alter < 0 ? '♭' : '♮', x - Math.min(12 * mm, half - 3), ny); }
      var wr = o.words && o.words[n.i];   /* after a take: how it was heard, in a word over its number, where the tile has room */
      var ws = Math.max(10, Math.min(14, tw / 5.2)), wy = ny - size / 2 - ws * 0.85;
      if (wr && WORD[wr.kind] && wy - ws / 2 > yt + 2 && wy > F.top + 6 && !(n.harm && ny - yt > 17 * mm)) {
        c.save(); c.font = '800 ' + ws + 'px system-ui, -apple-system, sans-serif'; c.lineWidth = 3; c.strokeStyle = 'rgba(20,26,23,.75)';
        var wt = o.word(wr.kind, wr.c); c.strokeText(wt, x, wy); c.fillStyle = WORD[wr.kind]; c.fillText(wt, x, wy); c.restore();
      }
    });
    /* slurs: thin and white, from the first note's foot to the last one's head, along the left of the lanes they use */
    d.slurs.forEach(function (p) {
      var a = d.tiles[p[0]], b = d.tiles[p[1]]; if (!a || !b || a.si < 0 || b.si < 0) return;
      var y0 = y(a.t) - 1.6 * mm, y1 = y(b.e) + 2 * mm; if (y1 > F.low || y0 < F.top || y0 - y1 < 2) { if (y0 < F.top - 2 || y1 > F.low + 2 || y0 - y1 < 2) return; }
      var ln = 4; for (var k = p[0]; k <= p[1]; k++) if (d.tiles[k].si >= 0 && d.tiles[k].si < ln) ln = d.tiles[k].si;
      var xm = laneX(ln) - half - 3 * mm, xa = laneX(a.si) - half + 2.4 * mm, xb = laneX(b.si) - half + 2.4 * mm, hh = Math.min(7 * mm, (y0 - y1) / 2), M = 7;
      c.strokeStyle = b.e <= at ? mix('#ffffff', bg, 0.6) : '#ffffff'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(xa, y0);
      for (var q = 1; q <= 2 * M + 1; q++) {
        var u = (q <= M ? q : 2 * M + 1 - q) / M * Math.PI / 2;
        c.lineTo((q <= M ? xa : xb) + (xm - (q <= M ? xa : xb)) * Math.sin(u), q <= M ? y0 - hh * (1 - Math.cos(u)) : y1 + hh * (1 - Math.cos(u)));
      }
      c.stroke();
    });
    c.restore();
    /* the line */
    c.fillStyle = '#EDE6D3'; c.fillRect(6, F.hit - 0.6, W - 12, 2.2);
    /* Play-along, while playing (Trix, 2026-12-26, as the VR panel): the word just over the line while its note sounds (age 0), floating
       up and fading after; the streak (after the take: its best) in the corner */
    c.textAlign = 'center'; c.textBaseline = 'middle';
    (o.pops || []).forEach(function (p) {
      if (p.si < 0 || p.si > 3 || p.age < 0 || p.age >= 1) return;
      var a = 1 - p.age * p.age, sz = Math.round(Math.max(13, Math.min(20, F.lw * 0.3)) * (p.kind === 'ok' ? 1.12 : 1));
      c.save(); c.globalAlpha = Math.max(0, a); c.font = '800 ' + sz + 'px system-ui, -apple-system, sans-serif';
      var px = laneX(p.si), py = F.hit - 14 - p.age * 30;
      c.lineWidth = 4; c.strokeStyle = 'rgba(20,26,23,.85)'; c.strokeText(p.text, px, py);
      c.fillStyle = WORD[p.kind] || WORD.red; c.fillText(p.text, px, py); c.restore();
    });
    if (o.streak) {
      c.font = '700 14px system-ui, -apple-system, sans-serif'; c.textAlign = 'right';
      c.lineWidth = 4; c.strokeStyle = 'rgba(20,26,23,.85)'; c.strokeText(o.streak, W - 10, F.top + 14);
      c.fillStyle = '#EDE6D3'; c.fillText(o.streak, W - 10, F.top + 14); c.textAlign = 'center';
    }
  }

  /* seconds of the song per pixel dragged, for the panel as it is now */
  function secPerPx(cv, d, speed) { var dpr = cv.width / (parseFloat(cv.style.width) || cv.width || 1); return (speed || 1) / frame(cv.width / dpr, cv.height / dpr).pxs; }

  window.FALL = { build: build, draw: draw, secPerPx: secPerPx };
})();
