/* The waterfall (Trix, 2026-12-26: from the VR app's falling notes, NoteFall.cs, for the MIDI player and Play-along).
   Four lanes, G D A E, in the strings' colours; each note a tile as long as it lasts, falling to a cream line at 90 % of
   the height: its lower end touches the line as it starts, goes on over it and loses its colour below it.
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
  var GONE = '#7E8481', CREAM = '#F1E6CF', RES = { ok: '#23963a', amber: '#d68a00', red: '#d23b2f', miss: '#9a9a9a', na: '#9a9a9a', np: '#9a9a9a' };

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
      return { i: i, t: n.t, e: Math.max(n.e, n.t + 0.04), si: n.si == null ? -1 : n.si, fg: n.fg == null ? -1 : n.fg,
        hand: n.half ? 0 : n.hand == null ? -1 : n.hand, harm: !!n.harm, alter: g[0], out: g[1], grace: !!n.grace,
        dot: /staccat|spiccato/.test(art), pz: !!n.pz, left: /stopped/.test(art), acc: /accent/.test(art) };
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
    var beats = song.bars && song.bars.length ? song.bars[song.bars.length - 1].beat : 0;
    var beat = beats > 0 && song.beatSec ? (sec(beats) - sec(0)) / beats : 0.5;
    return { tiles: tiles, runs: runs, hairs: hp, louds: dy, slurs: sl, bars: bars, ahead: Math.max(2.5, Math.min(8, 8 * (beat || 0.5))) };
  }

  function rr(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath(); c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r); c.lineTo(x + w, y + h - r);
    c.quadraticCurveTo(x + w, y + h, x + w - r, y + h); c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r); c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath();
  }

  /* the panel's measures, for drawing and for dragging */
  function frame(W, H, d, inset) {
    var pad = 8, top = 30, low = H - pad, left = 30, right = 34 + (inset || 0);   /* inset: room on the right for the player's buttons */
    var f = { W: W, H: H, top: top, low: low, hit: low - 0.1 * (low - top), x0: left, lw: (W - left - right) / 4, rx: W - right + 6 };
    f.pxs = (f.hit - top) / d.ahead;
    return f;
  }

  function draw(cv, d, at, o) {
    var dpr = cv.width / (parseFloat(cv.style.width) || cv.width || 1), W = cv.width / dpr, H = cv.height / dpr, c = cv.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    var F = frame(W, H, d, o.inset), y = function (t) { return F.hit - (t - at) * F.pxs; }, from = at - (F.low - F.hit) / F.pxs - 0.1, to = at + (F.hit - F.top) / F.pxs + 0.1;
    var res = o.res, col = o.col;
    c.fillStyle = o.bg; c.fillRect(0, 0, W, H);
    /* the lanes, their letters at the top */
    var LET = ['G', 'D', 'A', 'E'];
    c.textAlign = 'center'; c.textBaseline = 'middle';
    for (var s = 0; s < 4; s++) {
      var lx = F.x0 + s * F.lw;
      c.fillStyle = 'rgba(255,255,255,.04)'; if (s % 2 === 0) c.fillRect(lx, F.top, F.lw, F.low - F.top);
      c.strokeStyle = 'rgba(255,255,255,.18)'; c.lineWidth = 1; c.beginPath(); c.moveTo(lx + F.lw / 2, F.top); c.lineTo(lx + F.lw / 2, F.low); c.stroke();
      c.fillStyle = col[s]; c.font = '700 16px system-ui, -apple-system, sans-serif'; c.fillText(LET[s], lx + F.lw / 2, 15);
    }
    c.save(); c.beginPath(); c.rect(0, F.top, W, F.low - F.top); c.clip();
    /* bar lines */
    c.strokeStyle = 'rgba(255,255,255,.22)'; c.lineWidth = 1;
    d.bars.forEach(function (t) { if (t < from || t > to) return; var yy = Math.round(y(t)) + 0.5; c.beginPath(); c.moveTo(F.x0, yy); c.lineTo(F.x0 + 4 * F.lw, yy); c.stroke(); });
    /* the hand's positions: the ribbon on the right, a line across the lanes where the hand moves */
    d.runs.forEach(function (r, i) {
      if (r.e < from || r.t > to) return;
      var y0 = y(r.t), y1 = y(r.e), h = Math.max(1, Math.min(y0, F.low) - Math.max(y1, F.top)), hand = Math.max(0, Math.min(8, r.hand));
      c.fillStyle = PLACES[hand]; c.fillRect(F.rx, Math.max(y1, F.top), 22, h);
      if (h > 16) { c.fillStyle = hand >= 1 ? '#1C1C1C' : '#fff'; c.font = '700 11px system-ui, -apple-system, sans-serif'; c.fillText(ROMAN[hand], F.rx + 11, Math.max(Math.min(y0, F.low) - 10, Math.max(y1, F.top) + 8)); }
      if (i > 0) { c.strokeStyle = 'rgba(241,230,207,.45)'; c.setLineDash([4, 4]); c.beginPath(); c.moveTo(F.x0, y0); c.lineTo(F.rx + 22, y0); c.stroke(); c.setLineDash([]); }
    });
    /* hairpins and dynamics, on the left */
    c.strokeStyle = 'rgba(241,230,207,.8)'; c.lineWidth = 1.4;
    d.hairs.forEach(function (h) {
      if (h.e < from || h.t > to) return;
      var y0 = y(h.t), y1 = y(h.e), cx = 14, narrow = h.up ? y0 : y1, wide = h.up ? y1 : y0;
      c.beginPath(); c.moveTo(cx - 7, wide); c.lineTo(cx, narrow); c.lineTo(cx + 7, wide); c.stroke();
    });
    c.fillStyle = CREAM; c.font = 'italic 700 13px Georgia, "Times New Roman", serif';
    d.louds.forEach(function (l) { if (l.t < from || l.t > to) return; c.fillText(l.s, 14, y(l.t) - 8); });
    /* the tiles */
    var lane = function (si) { return F.x0 + si * F.lw; };
    d.tiles.forEach(function (n) {
      if (n.si < 0 || n.si > 3 || n.e < from || n.t > to) return;
      var y0 = y(n.t), y1 = y(n.e), x = lane(n.si) + F.lw * 0.15, w = F.lw * 0.7, h = Math.max(n.grace ? 5 : 8, y0 - y1 - 2), yt = y0 - h;
      var r = res && res[n.i], fill = r ? RES[r.kind] || RES.na : col[n.si];
      function body(colour, hollow) {
        rr(c, x, yt, w, h, 5);
        if (hollow) { c.lineWidth = 2.5; c.strokeStyle = colour; c.stroke(); }
        else { c.fillStyle = colour; c.fill(); }
      }
      if (r) body(fill, n.harm);
      else {   /* the string's colour above the line, grey below it */
        c.save(); c.beginPath(); c.rect(0, 0, W, F.hit); c.clip(); body(fill, n.harm); c.restore();
        c.save(); c.beginPath(); c.rect(0, F.hit, W, H); c.clip(); body(GONE, n.harm); c.restore();
      }
      if (r && r.time) { c.fillStyle = RES[r.time]; rr(c, x - 5, yt, 4, h, 2); c.fill(); }   /* the timing stripe, left of the tile */
      if (n.grace) return;
      /* the finger at the lower end, and its marks */
      var ty = y0 - 10, cx = x + w / 2, past = !r && ty > F.hit, ink = n.harm ? (past ? GONE : fill) : '#fff';
      c.font = '700 14px system-ui, -apple-system, sans-serif'; c.fillStyle = ink;
      if (h >= 14 && n.fg >= 0) c.fillText(String(n.fg), cx, ty);
      if (n.harm && h >= 24) { c.lineWidth = 1.4; c.strokeStyle = ink; c.beginPath(); c.arc(cx, ty - 13, 3, 0, Math.PI * 2); c.stroke(); }
      c.font = '700 12px system-ui, -apple-system, sans-serif';
      if (n.out && h >= 14) c.fillText(n.alter > 0 ? '♯' : n.alter < 0 ? '♭' : '♮', cx - 11, ty);
      if (h >= 14 && (n.pz || n.left)) { c.font = '700 10px system-ui, -apple-system, sans-serif'; c.fillText(n.left ? '+' : 'pz', cx + 13, ty); }
      else if (n.dot && h >= 14) { c.beginPath(); c.arc(cx + 11, ty, 2, 0, Math.PI * 2); c.fill(); }
      if (n.acc && h >= 30) { c.lineWidth = 1.5; c.strokeStyle = ink; c.beginPath(); c.moveTo(cx - 5, ty - 17); c.lineTo(cx + 5, ty - 14); c.lineTo(cx - 5, ty - 11); c.stroke(); }
    });
    /* slurs: a cream curve along the left of their notes */
    c.strokeStyle = 'rgba(241,230,207,.85)'; c.lineWidth = 1.6;
    d.slurs.forEach(function (p) {
      var a = d.tiles[p[0]], b = d.tiles[p[1]]; if (!a || !b || a.si < 0 || b.si < 0 || b.e < from || a.t > to) return;
      var ln = Math.min(a.si, b.si); for (var k = p[0]; k <= p[1]; k++) if (d.tiles[k].si >= 0) ln = Math.min(ln, d.tiles[k].si);
      var x = lane(ln) + F.lw * 0.1, y0 = y(a.t) - 3, y1 = y(d.tiles[p[1]].e) + 3, bow = Math.min(14, F.lw * 0.25);
      c.beginPath(); c.moveTo(x + 3, y0); c.bezierCurveTo(x - bow, y0 - (y0 - y1) * 0.2, x - bow, y1 + (y0 - y1) * 0.2, x + 3, y1); c.stroke();
    });
    c.restore();
    /* the line */
    c.fillStyle = CREAM; c.fillRect(F.x0 - 4, F.hit - 1.5, 4 * F.lw + 8, 3);
  }

  /* seconds of the song per pixel dragged, for the panel as it is now */
  function secPerPx(cv, d) { var dpr = cv.width / (parseFloat(cv.style.width) || cv.width || 1); return 1 / frame(cv.width / dpr, cv.height / dpr, d).pxs; }

  window.FALL = { build: build, draw: draw, secPerPx: secPerPx };
})();
