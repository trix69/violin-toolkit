/* Assessment (Trix): line a performance up against the score and measure it, note by note. Nothing here works out
   what was played; every note's pitch, time and bar comes from the score (song.notes), and the take is only measured
   against it.
   Two halves:
   - framer(sr, yin): fed the microphone's samples as they come (an AudioWorklet's 128-sample blocks), it keeps per
     frame only numbers: every 512 samples the loudness and yin pitch of the last 2048 (Pitch Check's detector and gate
     level), and a fine loudness trace (every 128 samples) for onsets. The audio itself is never stored.
   - analyse(fr, song, opts): onsets from the loudness trace (and from a change of pitch, for slurred notes), a banded
     dynamic-programming alignment of onsets to the score's notes, then per note: pitch (median of the note's middle,
     attack and release dropped), its 5th-95th percentile spread (vibrato), timing against the locally warped score
     time, missed and extra notes; then per bar and for the piece.
   Loaded by the page (window.ASSESS) and by the Node checks (module.exports). */
(function (root) {
  var WIN = 2048, HOP = 512, BLK = 128, EW = 512, GATE = 0.01;
  var IN_TUNE = 10, IN_TIME = 25, AMBER = 10, RED = 25;   /* cents, ms: the definitions, kept fixed between builds */

  /* double stops (Trix: why not pitch?): one pitch detector cannot read two notes at once, so a piece with double stops also
     keeps, every second frame, the 16 strongest peaks of the spectrum (frequency + level; numbers, not audio). Each note of a
     double stop is then measured from the peaks at its own harmonics. A 4096-sample Hann window, zero-padded to 8192 */
  var PW = 4096, PN = 8192, PK = 16, pfft = null;
  function fftSetup() {
    var cos = new Float64Array(PN / 2), sin = new Float64Array(PN / 2), rev = new Uint32Array(PN), hann = new Float64Array(PW), bits = Math.log2(PN), i;
    for (i = 0; i < PN / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / PN); sin[i] = -Math.sin(2 * Math.PI * i / PN); }
    for (i = 0; i < PN; i++) { var r = 0, x = i; for (var b = 0; b < bits; b++) { r = (r << 1) | (x & 1); x >>= 1; } rev[i] = r; }
    for (i = 0; i < PW; i++) hann[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (PW - 1));
    return { cos: cos, sin: sin, rev: rev, hann: hann, re: new Float64Array(PN), im: new Float64Array(PN), mag: new Float64Array(PN / 2) };
  }
  function peaksOf(win, sr) {   /* win: PW samples, oldest first -> Float32Array [f0, level0, f1, level1, ...] */
    var F = pfft || (pfft = fftSetup()), re = F.re, im = F.im, i, j, len;
    re.fill(0); im.fill(0);
    for (i = 0; i < PW; i++) re[F.rev[i]] = win[i] * F.hann[i];
    for (len = 2; len <= PN; len <<= 1) {
      var half = len >> 1, step = PN / len;
      for (i = 0; i < PN; i += len) for (j = 0; j < half; j++) {
        var c = F.cos[j * step], s2 = F.sin[j * step], a = i + j, b = a + half;
        var tr = re[b] * c - im[b] * s2, ti = re[b] * s2 + im[b] * c;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
    var lo = Math.floor(150 * PN / sr), hi = Math.min(PN / 2 - 2, Math.ceil(5000 * PN / sr)), mag = F.mag, top = 0;
    for (i = lo - 1; i <= hi + 1; i++) { mag[i] = Math.log(re[i] * re[i] + im[i] * im[i] + 1e-12); if (mag[i] > top) top = mag[i]; }
    var cand = [];
    for (i = lo; i <= hi; i++) if (mag[i] > mag[i - 1] && mag[i] >= mag[i + 1] && mag[i] > top - 11.5) {   /* within ~50 dB of the loudest */
      var d = mag[i - 1] - 2 * mag[i] + mag[i + 1], p = d < 0 ? 0.5 * (mag[i - 1] - mag[i + 1]) / d : 0;
      cand.push([(i + p) * sr / PN, mag[i] - 0.25 * (mag[i - 1] - mag[i + 1]) * p]);
    }
    cand.sort(function (u, v) { return v[1] - u[1]; });
    var out = new Float32Array(2 * PK);
    for (i = 0; i < Math.min(PK, cand.length); i++) { out[2 * i] = cand[i][0]; out[2 * i + 1] = cand[i][1]; }
    return out;
  }
  function framer(sr, yin, opts) {
    var ring = new Float32Array(WIN), filled = 0, pos = 0, since = 0, n = 0, hops = 0;
    var fr = { sr: sr, hop: HOP, win: WIN, t: [], rms: [], f: [], et: [], e: [], pt: [], pk: [] };
    var buf = new Float32Array(WIN), peaks = opts && opts.peaks, pring = peaks ? new Float32Array(PW) : null, ppos = 0, pbuf = peaks ? new Float32Array(PW) : null;
    fr.push = function (x) {   /* x: Float32Array of any length, in order */
      for (var i = 0; i < x.length; i++) {
        ring[pos] = x[i]; pos = (pos + 1) % WIN; if (filled < WIN) filled++;
        if (peaks) { pring[ppos] = x[i]; ppos = (ppos + 1) % PW; }
        n++; since++;
        if (n % BLK === 0 && filled >= EW) {   /* fine loudness: the last 512 samples (a cycle of the lowest note fits), every 128 */
          var s = 0, k, j;
          for (k = 0; k < EW; k++) { j = (pos - 1 - k + WIN) % WIN; s += ring[j] * ring[j]; }
          fr.et.push((n - EW / 2) / sr); fr.e.push(Math.sqrt(s / EW));
        }
        if (since >= HOP && filled === WIN) {
          since = 0;
          var e2 = 0;
          for (k = 0; k < WIN; k++) { buf[k] = ring[(pos + k) % WIN]; e2 += buf[k] * buf[k]; }
          var rms = Math.sqrt(e2 / WIN);
          fr.t.push((n - WIN / 2) / sr); fr.rms.push(rms);
          fr.f.push(rms > GATE ? yin(buf, sr, 150, 3000) : 0);
          if (peaks && (hops++ & 1) === 0 && n >= PW && rms > GATE) {
            for (k = 0; k < PW; k++) pbuf[k] = pring[(ppos + k) % PW];
            fr.pt.push((n - PW / 2) / sr); fr.pk.push(peaksOf(pbuf, sr));
          }
        }
      }
    };
    return fr;
  }

  function median(a) { if (!a.length) return NaN; var s = a.slice().sort(function (x, y) { return x - y; }), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; }
  function pct(a, p) { if (!a.length) return NaN; var s = a.slice().sort(function (x, y) { return x - y; }); return s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))]; }
  function midiOf(f) { return 69 + 12 * Math.log(f / 440) / Math.LN2; }

  /* onsets: the fine loudness rising through the gate, or jumping (x1.8 over its minimum in the last 130 ms, as the
     tuner's gate tests an attack); and, for slurred notes with no new attack, a settled change of pitch */
  function onsetJob(fr) {
    var gate = GATE, out = [], e = fr.e, et = fr.et, N = e.length, i = 1, phase = 0, si = 0, lastT = -1;
    var sm = new Float64Array(N), look = Math.round(0.13 * fr.sr / BLK);
    var lastPeak = -1, dq = new Int32Array(N + 1), qh = 0, qt = 0;
    var f = fr.f, t = fr.t, seg = [], gapN = 0, segT = [], pi = 0, pcs = [], lvT = null;
    function push(k) { while (qt > qh && sm[dq[qt - 1]] >= sm[k]) qt--; dq[qt++] = k; }
    return {
      done: false, out: out,
      step: function (n) {   /* about n blocks or frames of work */
        var stop = 0;
        if (phase === 0) {   /* ~13 ms smoothing */
          for (; si < N && stop < n; si++, stop++) { var s0 = 0, c0 = 0; for (var j = Math.max(0, si - 2); j <= Math.min(N - 1, si + 2); j++) { s0 += e[j]; c0++; } sm[si] = s0 / c0; }
          if (si >= N) phase = 1;
          return;
        }
        if (phase === 1) {
          for (; i < N && stop < n; i++, stop++) {
            /* the window: the last 130 ms, but not back past the last attack's peak (a held note is not a new jump) */
            push(i - 1);
            var from = Math.max(0, i - look, lastPeak + 1);
            while (qh < qt && dq[qh] < from) qh++;
            if (sm[i] < gate) continue;
            var lo = qh < qt ? sm[dq[qh]] : Infinity;
            var rise = sm[i - 1] < gate || sm[i] > Math.max(lo, gate * 0.3) * 1.8;
            if (!rise || et[i] - lastT < 0.06) continue;
            /* the onset: where the rise starts, back to the first block above a fifth of the level it reaches */
            var peakI = i; while (peakI + 1 < N && sm[peakI + 1] > sm[peakI] && et[peakI + 1] - et[i] < 0.08) peakI++;
            var k2 = i; while (k2 > 0 && sm[k2 - 1] > sm[peakI] * 0.2 && sm[k2 - 1] < sm[k2] && et[i] - et[k2 - 1] < 0.08) k2--;
            out.push({ t: et[k2], how: 'level' }); lastT = et[i];
            while (i + 1 < N && sm[i + 1] >= sm[i]) { i++; push(i - 1); }   /* past this rise */
            lastPeak = i;
          }
          if (i >= N) phase = 2;
          return;
        }
        if (phase === 2) {
          /* pitch changes (a slur: no new attack): three frames agreeing with each other (within 30 cents) and more than
             half a semitone from the settled pitch of the note before. The onset is midway between the last frame still
             on the old pitch and the first on the new one (the frames between straddle both) */
          for (; pi < f.length && stop < n; pi++, stop++) {
            if (!f[pi]) { gapN++; if (fr.rms[pi] <= GATE || gapN > 4) { seg = []; segT = []; } continue; }
            gapN = 0;
            seg.push(midiOf(f[pi])); segT.push(t[pi]);
            if (seg.length < 6) continue;
            if (seg.length > 64) { seg = seg.slice(-32); segT = segT.slice(-32); }
            var n3 = seg.slice(-3), lo3 = Math.min(n3[0], n3[1], n3[2]), hi3 = Math.max(n3[0], n3[1], n3[2]);
            if (hi3 - lo3 > 0.3) continue;
            var base = median(seg.slice(Math.max(0, seg.length - 23), -3)), nw = median(n3);
            if (Math.abs(nw - base) <= 0.5) continue;
            var k = seg.length - 4;
            while (k > 0 && Math.abs(seg[k] - base) > 0.25) k--;   /* the last frame still on the old pitch */
            var k3 = k + 1; while (k3 < seg.length - 3 && Math.abs(seg[k3] - nw) > 0.25) k3++;   /* the first on the new */
            var tc = (segT[k] + segT[k3]) / 2, near = false;
            if (!lvT) lvT = out.map(function (o) { return o.t; });   /* the level onsets, in time order */
            var lb = lowerBound(lvT, tc);
            near = (lb < lvT.length && Math.abs(lvT[lb] - tc) < 0.07) || (lb > 0 && Math.abs(lvT[lb - 1] - tc) < 0.07);
            for (var q = pcs.length - 1; q >= 0 && q >= pcs.length - 4; q--) if (Math.abs(pcs[q].t - tc) < 0.07) near = true;
            if (!near) pcs.push({ t: tc, how: 'pitch' });
            seg = seg.slice(k3); segT = segT.slice(k3);
          }
          if (pi >= f.length) { pcs.forEach(function (o) { out.push(o); }); out.sort(function (a, b) { return a.t - b.t; }); this.done = true; }
        }
      }
    };
  }
  /* onsets: the fine loudness rising through the gate, or jumping (x1.8 over its minimum in the last 130 ms, as the
     tuner's gate tests an attack); and, for slurred notes with no new attack, a settled change of pitch */
  function onsets(fr) { var j = onsetJob(fr); while (!j.done) j.step(1e9); return j.out; }

  function soundEnd(fr, from, limit) {
    var et = fr.et, e = fr.e, i = lowerBound(et, from), stop = limit === Infinity ? et.length : lowerBound(et, limit);
    for (; i < stop; i++) {
      if (e[i] >= GATE) continue;
      var j = i; while (j < stop && j < i + 8 && e[j] < GATE) j++;
      if (j - i >= 8 || j === et.length) return et[i];
    }
    return limit === Infinity ? null : limit;
  }
  function lowerBound(a, x) { var lo = 0, hi = a.length; while (lo < hi) { var m = (lo + hi) >> 1; if (a[m] < x) lo = m + 1; else hi = m; } return lo; }
  /* the frames between two times whose window lies inside them, as cents from a frequency (octave slips folded) */
  function centsIn(fr, a, b, hz) {
    var half = fr.win / 2 / fr.sr, out = [], i, i0 = lowerBound(fr.t, a - 0.06), i1 = lowerBound(fr.t, b + 0.06);
    function c(i) { var v = 1200 * Math.log(fr.f[i] / hz) / Math.LN2; while (v > 600) v -= 1200; while (v < -600) v += 1200; return v; }   /* an octave slip of the detector, not of the player */
    for (i = i0; i < i1; i++) if (!(fr.t[i] - half < a - 0.005 || fr.t[i] + half > b + 0.005) && fr.f[i] && fr.rms[i] > GATE) out.push(c(i));
    if (!out.length) for (i = i0; i < i1; i++) if (fr.t[i] >= a && fr.t[i] <= b && fr.f[i] && fr.rms[i] > GATE) out.push(c(i));   /* a short note: frames centred inside it */
    return out;
  }

  /* one note of a double stop or chord from the kept peaks (Trix, 2026-12-26: "Double stop should have 2 perfect or 2 goods ... Chord
     should have 3 or 4"), as the VR app measures it. Per frame, its harmonics 1-4 at least 120 cents from any of the other notes'
     first 6 (a neighbour out of tune came within the old 70: in a major seventh 38 sharp read as 31 flat), each matched to the
     strongest peak within 70 cents; the frame's reading is their level-weighted mean in cents. A frame counts only if a harmonic
     of its own sounds, one of its 1-4 that is none of the others' first 10 (a note left out was read from the other's 6th or
     8th); with no such harmonic (an octave's upper note) that test is skipped. Two strings on one pitch (within 30 cents) are one
     note. No harmonic 120 cents clear (a semitone): the old way, 70 cents from the others' first 5 (chordCentsWas) */
  function chordCents(fr, a, b, hzs, i) {
    var me = hzs[i], off = function (x, y) { return Math.abs(1200 * Math.log(x / y) / Math.LN2); }, others = hzs.filter(function (o, j) { return j !== i && off(o, me) > 30; });
    if (!others.length) return [];
    var hs = [], own = [], out = [], near = function (t, n) { var d = 1e9; others.forEach(function (o) { for (var h2 = 1; h2 <= n; h2++) d = Math.min(d, off(h2 * o, t)); }); return d; };
    for (var h = 1; h <= 4; h++) if (h * me < 4800) { if (near(h * me, 6) >= 120) hs.push(h); if (near(h * me, 10) >= 70) own.push(h); }
    for (var q = lowerBound(fr.pt, a), end = lowerBound(fr.pt, b); q < end; q++) {
      var pk = fr.pk[q], top = -Infinity, sw = 0, sc = 0; for (var z = 1; z < pk.length; z += 2) if (pk[z - 1] > 0 && pk[z] > top) top = pk[z];
      var peak = function (t) { var best = null; for (var y = 0; y < pk.length; y += 2) if (pk[y] > 0 && pk[y + 1] > top - 6.9 && off(pk[y], t) < 70 && (!best || pk[y + 1] > best[1])) best = [1200 * Math.log(pk[y] / t) / Math.LN2, pk[y + 1]]; return best; };   /* within ~30 dB of the frame's loudest */
      if (own.length && !own.some(function (h3) { return peak(h3 * me); })) continue;
      if (!hs.length) { out = out.concat(chordCentsWas({ pt: [fr.pt[q]], pk: [pk] }, fr.pt[q] - 1, fr.pt[q] + 1, [me].concat(others), 0)); continue; }
      hs.forEach(function (h3) { var p = peak(h3 * me); if (p) { var w = Math.exp(p[1] - top) * h3; sw += w; sc += w * p[0]; } }); if (sw > 0) out.push(sc / sw);   /* higher harmonics read cents more finely */
    }
    return out;
  }
  function chordCentsWas(fr, a, b, hzs, i) {   /* the measure before: harmonics 1-4 not within 70 cents of the others' first 5 */
    var out = [], i0 = lowerBound(fr.pt, a), i1 = lowerBound(fr.pt, b), hs = [];
    for (var h = 1; h <= 4; h++) {
      var tg = h * hzs[i], clash = false;
      hzs.forEach(function (o, j) { if (j === i) return; for (var h2 = 1; h2 <= 5; h2++) if (Math.abs(1200 * Math.log(h2 * o / tg) / Math.LN2) < 70) clash = true; });
      if (!clash && tg < 4800) hs.push(h);
    }
    if (!hs.length) return out;
    for (var q = i0; q < i1; q++) {
      var pk = fr.pk[q], sw = 0, sc = 0, top = -Infinity;
      for (var z = 1; z < pk.length; z += 2) if (pk[z - 1] > 0 && pk[z] > top) top = pk[z];
      hs.forEach(function (h2) {
        var tg2 = h2 * hzs[i], best = null;
        for (var z2 = 0; z2 < pk.length; z2 += 2) {
          if (!(pk[z2] > 0)) continue;
          var c = 1200 * Math.log(pk[z2] / tg2) / Math.LN2;
          if (Math.abs(c) < 70 && pk[z2 + 1] > top - 6.9 && (!best || pk[z2 + 1] > best[1])) best = [c, pk[z2 + 1]];
        }
        if (best) { var w = Math.exp(best[1] - top) * h2; sw += w; sc += w * best[0]; }
      });
      if (sw > 0) out.push(sc / sw);
    }
    return out;
  }

  /* the score's events: each onset of the solo (a chord's notes share one), graces left out */
  function events(song) {
    var ev = [];
    song.notes.forEach(function (n, k) {
      if (n.grace) return;
      var last = ev[ev.length - 1];
      if (last && Math.abs(last.t - n.t) < 1e-4) { last.idx.push(k); last.ms.push(n.m); last.chord = true; last.e = Math.max(last.e, n.e); last.orn = last.orn || (n.art || []).indexOf('trill-mark') >= 0; return; }
      ev.push({ t: n.t, e: n.e, m: n.m, ms: [n.m], idx: [k], chord: false, b: n.b, orn: (n.art || []).indexOf('trill-mark') >= 0 });
    });
    return ev;
  }

  /* alignment: onsets (time, pitch) to events (time, pitch), keeping their order. Matching costs the change of lag
     from the last match (allowed only within 35 % of the expected gap, plus 40 ms) and the pitch distance; an
     unmatched onset is an extra, an unmatched event a missed note. Built row by row (aligner.rows), so the page can
     do it in slices */
  function aligner(P, E) {
    var n = P.length, m = E.length, W = m + 1, INF = 1e18, X = 1.2, M = 1.5, row = 0;
    var cost = new Float64Array((n + 1) * W).fill(INF), lag = new Float64Array((n + 1) * W), lastE = new Float64Array((n + 1) * W), from = new Int8Array((n + 1) * W), has = new Uint8Array((n + 1) * W);
    cost[0] = 0;
    function cell(i, j) {
      var c = i * W + j; if (i === 0 && j === 0) return;
      var best = INF, bf = 0, bl = 0, be = 0, bh = 0, k;
      if (i > 0) { k = (i - 1) * W + j; if (cost[k] + X < best) { best = cost[k] + X; bf = 1; bl = lag[k]; be = lastE[k]; bh = has[k]; } }
      if (j > 0) { k = i * W + j - 1; if (cost[k] + M < best) { best = cost[k] + M; bf = 2; bl = lag[k]; be = lastE[k]; bh = has[k]; } }
      if (i > 0 && j > 0) {
        k = (i - 1) * W + j - 1;
        if (cost[k] < INF) {
          var p = P[i - 1], e = E[j - 1], L = p.t - e.t, step;
          if (has[k]) {
            var gap = Math.max(0.05, e.t - lastE[k]), dl = L - lag[k];
            step = Math.abs(dl) <= 0.35 * gap + 0.04 ? Math.pow(dl / (0.35 * gap + 0.04), 2) : INF;
          } else step = Math.abs(L) < 2.5 ? Math.abs(L) * 0.4 : INF;   /* the first note: near where the count-in put it */
          if (step < INF) {
            var pc = 0;
            if (p.m !== null) { pc = Infinity; e.ms.forEach(function (em) { var d = Math.abs(p.m - em); d = Math.min(d, Math.abs(d - 12), Math.abs(d - 24)) + (d > 6 ? 0.5 : 0); pc = Math.min(pc, d < 0.5 ? 0 : Math.min(d, 4) * 0.6); }); }   /* a double stop: the nearer of its notes */
            else pc = e.chord ? 0.3 : 0.5;
            if (has[k] && pc > 1.2 && Math.abs(L - lag[k]) > 0.1) step = INF;   /* far in time and in pitch at once: not this note (Hermes F116) */
            if (cost[k] + step + pc < best) { best = cost[k] + step + pc; bf = 3; bl = L; be = e.t; bh = 1; }
          }
        }
      }
      cost[c] = best; from[c] = bf; lag[c] = bl; lastE[c] = be; has[c] = bh;
    }
    return {
      done: function () { return row > n; },
      rows: function (k) { for (var end = Math.min(n, row + k - 1); row <= end; row++) for (var j = 0; j <= m; j++) cell(row, j); },
      result: function () {
        var pairs = [], extra = [], ii = n, jj = m;
        while (ii > 0 || jj > 0) {
          var f2 = from[ii * W + jj];
          if (f2 === 3) { pairs.push([ii - 1, jj - 1]); ii--; jj--; } else if (f2 === 1) { extra.push(ii - 1); ii--; } else { jj--; }
        }
        pairs.reverse(); extra.reverse();
        return { pairs: pairs, extra: extra };
      }
    };
  }
  function align(P, E) { var a = aligner(P, E); while (!a.done()) a.rows(64); return a.result(); }

  function now() { return typeof performance !== 'undefined' ? performance.now() : Date.now(); }
  /* the whole analysis as a job done in slices: job.step(ms) works for about that long and says when it is finished
     (the page runs it between frames after Stop; the Node checks run it in one go) */
  function job(fr, song, opts) {
    opts = opts || {};
    var hzOf = opts.hz || function (n) { return 440 * Math.pow(2, (n.m - 69) / 12); };
    var J = { done: false, stage: 0, result: null }, E, O, OJ, A, AL, oi = 0, byE, lags, G, res = [], ej = 0, WN = opts.warpN || 16;
    function warpAt(j) {   /* opts.local: a line through the 33 notes around (no reference playing); else the take's clock */
      var q0 = Math.max(0, Math.min(j - WN, E.length - 1 - 2 * WN)), q1 = Math.min(E.length - 1, q0 + 2 * WN), pts = [];
      for (var q = q0; q <= q1; q++) if (lags[q] !== null) pts.push([E[q].t - E[j].t, lags[q]]);
      if (pts.length < 4) return pts.length ? median(pts.map(function (p) { return p[1]; })) : 0;
      var a = 0, b = 0, use = pts;
      for (var it = 0; it < 3; it++) {
        var n = use.length, sx = 0, sy = 0, sxx = 0, sxy = 0;
        use.forEach(function (p) { sx += p[0]; sy += p[1]; sxx += p[0] * p[0]; sxy += p[0] * p[1]; });
        var den = n * sxx - sx * sx; b = den > 1e-9 ? (n * sxy - sx * sy) / den : 0; a = (sy - b * sx) / n;
        var rr = pts.map(function (p) { return Math.abs(p[1] - (a + b * p[0])); }), mad = median(rr);
        var keep = pts.filter(function (p, k) { return rr[k] <= Math.max(0.02, 2.5 * mad); });
        if (keep.length < 4) break;
        use = keep;
      }
      return a;
    }
    /* the take's clock (play-along: the player follows the app's reference, so on time means the score's clock):
       one tempo ratio for the whole take, the median of the slopes between pairs of matched notes at least a second
       apart, and one offset (latency, a late start) at the most common lag, so the notes played on time set it and
       the early and late ones do not pull it */
    function clock() {
      var pts = []; lags.forEach(function (L, j) { if (L !== null) pts.push([E[j].t, L]); });
      if (pts.length < 2) return { a: pts.length ? pts[0][1] : 0, b: 0 };
      var sl = [], step = Math.max(1, Math.floor(pts.length * pts.length / 40000));
      for (var i = 0, c = 0; i < pts.length; i++) for (var k = i + 1; k < pts.length; k++) if (pts[k][0] - pts[i][0] >= 1 && (c++ % step) === 0) sl.push((pts[k][1] - pts[i][1]) / (pts[k][0] - pts[i][0]));
      var b = sl.length ? median(sl) : 0;
      var r = pts.map(function (p) { return p[1] - b * p[0]; }).sort(function (x, y) { return x - y; }), best = -1, at = 0, lo = 0, hi = 0;
      for (i = 0; i < r.length; i++) {   /* the densest lag: an 8 ms triangle kernel over the sorted lags */
        while (r[i] - r[lo] >= 0.008) lo++;
        while (hi < r.length && r[hi] - r[i] < 0.008) hi++;
        var w = 0; for (k = lo; k < hi; k++) w += 1 - Math.abs(r[k] - r[i]) / 0.008;
        if (w > best) { best = w; at = r[i]; }
      }
      var near = r.filter(function (x) { return Math.abs(x - at) <= 0.01; });
      return { a: near.reduce(function (s2, x) { return s2 + x; }, 0) / near.length, b: b };
    }
    function note(e, j) {
      var r = { t: e.t, b: e.b, m: e.m, idx: e.idx, chord: e.chord };
      r.warp = opts.local ? warpAt(j) : G.a + G.b * e.t;
      if (byE[j] === undefined) { r.missed = true; return r; }
      var o = O[byE[j]], nextT = byE[j] + 1 < O.length ? O[byE[j] + 1].t : Infinity;
      r.onset = o.t; r.timing = Math.round((o.t - (e.t + r.warp)) * 1000);
      /* the end (Trix: early or late exit): where the level falls below the gate and stays there ~20 ms, or the next onset
         when the note runs into it (a slur, legato); against the note's own end in the score, on the same clock */
      var endT = soundEnd(fr, o.t + 0.05, nextT);
      if (endT !== null) r.exit = Math.round((endT - (e.e + r.warp)) * 1000);
      /* the window: from the onset to the next onset (an open string ringing on is not measured past it), and no
         longer than the note's own length allows; attack 80 ms and release 120 ms left out (less for short notes) */
      /* a trill alternates with the note above, so its pitch reads between the two: its start and end are still judged (Hermes F129) */
      if (e.orn) { r.noPitch = true; r.trill = true; return r; }
      var dur = (e.e - e.t), end = Math.min(nextT, o.t + dur * 1.25 + 0.1), L = end - o.t;
      var a = o.t + Math.min(0.08, 0.2 * L), b = end - Math.min(0.12, 0.2 * L);
      /* a double stop (Trix: they were all shown as missed): one pitch is heard at a time, so it is measured against the note of
         the two (or more) the frames sit nearest; r.m and r.pick name that note */
      var pick = 0, hz = hzOf(song.notes[e.idx[0]]), cs = centsIn(fr, a, b, hz);
      /* a double stop started far from its place (more than half a second, or half its length, off): the sound in its window
         may be another note's, so its pitch is not graded (Trix: a D4 read 49 cents low, started 1.7 s early) */
      if (e.chord && Math.abs(r.timing) > Math.max(500, 500 * (e.e - e.t))) { r.noPitch = true; r.far = true; return r; }
      if (e.chord && fr.pk && fr.pk.length) {   /* each note of the double stop measured on its own (see chordCents) */
        var hzs = e.idx.map(function (k) { return hzOf(song.notes[k]); });
        r.each = e.idx.map(function (k, q) {
          var cc = chordCents(fr, a, b, hzs, q), o = { k: k, m: song.notes[k].m };
          if (cc.length >= 3) o.cents = Math.round(median(cc) * 10) / 10;
          return o;
        });
        var meas = r.each.filter(function (o) { return o.cents !== undefined; });
        if (meas.length) {
          var wo = meas.reduce(function (u, v) { return Math.abs(v.cents) > Math.abs(u.cents) ? v : u; });   /* the event's own reading: its worse note */
          r.cents = wo.cents; r.m = wo.m; r.pick = wo.k; r.hz = hzOf(song.notes[wo.k]);
          return r;
        }
        delete r.each;
      }
      if (e.chord) {
        var best = Infinity;
        e.idx.forEach(function (k, q) { var h = hzOf(song.notes[k]), c2 = centsIn(fr, a, b, h); if (!c2.length) return; var md = Math.abs(median(c2)); if (md < best) { best = md; pick = q; hz = h; cs = c2; } });
        r.m = e.ms[pick]; r.pick = e.idx[pick];
      }
      /* two notes at once with no single pitch to read (a third, a sixth): its start is still judged */
      if (e.chord && (!cs.length || Math.abs(median(cs)) > 100)) { delete r.pick; r.m = e.m; r.noPitch = true; return r; }   /* (or a reading far from both: the detector's guess at the pair, not a note played) */   /* two notes at once with no single pitch to read (a third, a sixth): its start is still judged */
      if (!cs.length) { r.missed = true; r.timing = null; return r; }
      r.cents = Math.round(median(cs) * 10) / 10;
      r.hz = hz;
      if (cs.length >= 8) r.spread = Math.round((pct(cs, 0.95) - pct(cs, 0.05)) * 10) / 10;   /* vibrato: the 5th-95th percentile, beside the median */
      return r;
    }
    function repeats() {
      var et = fr.et, e = fr.e, added = 0;
      for (var j = 1; j < E.length; j++) {
        if (byE[j] !== undefined || byE[j - 1] === undefined || E[j].chord || E[j - 1].chord || Math.abs(E[j].m - E[j - 1].m) > 0.01) continue;
        var t0 = O[byE[j - 1]].t, gap = E[j].t - E[j - 1].t, due = t0 + gap;
        var nx = null; for (var q = j + 1; q < E.length && nx === null; q++) if (byE[q] !== undefined) nx = O[byE[q]].t - (E[q].t - E[j].t);   /* where the next found note puts it */
        if (nx !== null && Math.abs(nx - due) < 0.35 * gap) due = (due + nx) / 2;
        var a = Math.max(t0 + 0.25 * gap, due - 0.35 * gap), b = due + 0.35 * gap, i0 = lowerBound(et, a), i1 = lowerBound(et, b);
        if (i1 - i0 < 4) continue;
        var lo = Infinity, li = -1, k;
        for (k = i0; k < i1; k++) { var v = (e[Math.max(0, k - 1)] + e[k] + e[Math.min(e.length - 1, k + 1)]) / 3; if (v < lo) { lo = v; li = k; } }
        if (li < 0 || lo < GATE * 0.3) continue;   /* silence there: a real gap the level onsets would have found */
        var before = 0, after = 0, win = Math.round(0.05 * fr.sr / BLK);
        for (k = Math.max(0, li - win * 2); k < li - win / 2; k++) before = Math.max(before, e[k]);
        for (k = li + 1; k < Math.min(e.length, li + win * 2); k++) after = Math.max(after, e[k]);
        if (lo > 0.85 * Math.min(before, after)) continue;   /* no dip to speak of */
        O.push({ t: et[li], how: 'dip' }); added++;
      }
      if (added) O.sort(function (x, y) { return x.t - y.t; });
      return added > 0;
    }
    J.step = function (ms) {
      var t0 = now();
      while (!J.done && now() - t0 < ms) {
        if (J.stage === 0) { if (!OJ) { E = events(song); OJ = onsetJob(fr); } OJ.step(4000); if (OJ.done) { O = OJ.out; J.stage = 1; } }
        else if (J.stage === 1) {   /* each onset's pitch: the median of its frames until the next onset (for the alignment only) */
          for (var c = 0; c < 64 && oi < O.length; c++, oi++) {
            var o = O[oi], end = oi + 1 < O.length ? O[oi + 1].t : o.t + 2, fs = [], i0 = lowerBound(fr.t, o.t + 0.03), i1 = lowerBound(fr.t, end - 0.02);
            for (var i = i0; i < i1; i++) if (fr.f[i]) fs.push(midiOf(fr.f[i]));
            o.m = fs.length ? median(fs) : null;
          }
          if (oi >= O.length) { AL = aligner(O, E); J.stage = 2; }
        }
        else if (J.stage === 2) {
          AL.rows(Math.max(1, Math.floor(40000 / (E.length + 1))));
          if (AL.done()) {
            A = AL.result(); byE = {}; A.pairs.forEach(function (pr) { byE[pr[1]] = pr[0]; });
            /* a repeated note played with a smooth bow change makes no attack and no change of pitch, so it was not found
               (Trix: "two notes with the same pitch"). Once: for each such note the score says is there, look for the bow
               change where it was due (the deepest dip in the level, between the notes around it) and align again */
            if (!J.again && repeats()) { J.again = true; oi = 0; J.stage = 1; continue; }
            lags = E.map(function (e, j) { return byE[j] !== undefined ? O[byE[j]].t - e.t : null; }); J.stage = 3;
          }
        }
        else if (J.stage === 3) { G = clock(); J.stage = 4; }
        else if (J.stage === 4) { for (var k = 0; k < 32 && ej < E.length; k++, ej++) res.push(note(E[ej], ej)); if (ej >= E.length) J.stage = 5; }
        else { J.result = { notes: res, extra: A.extra.map(function (k2) { return { t: O[k2].t, m: O[k2].m }; }), onsets: O.length, clock: G }; J.done = true; }
      }
      return J.done;
    };
    return J;
  }
  function analyse(fr, song, opts) { var j = job(fr, song, opts); j.step(Infinity); return j.result; }

  /* per bar and for the piece, by the definitions (Trix's spec): in tune |cents| <= 10, in time |ms| <= 25; a bar
     with a double stop is assessed on the note heard (see note()) */
  function summarise(an, bars) {
    var B = bars.map(function (b, k) { return { num: b.num, beat: b.beat, next: k + 1 < bars.length ? bars[k + 1].beat : Infinity, notes: [] }; });
    an.notes.forEach(function (r) { for (var k = 0; k < B.length; k++) if (r.b >= B[k].beat - 1e-6 && r.b < B[k].next - 1e-6) { B[k].notes.push(r); break; } });
    B.forEach(function (b) {
      var ok = b.notes.filter(function (r) { return r.cents !== undefined; });
      b.missed = b.notes.filter(function (r) { return r.missed; }).length;
      if (!ok.length) { b.state = b.notes.length ? 'na' : 'empty'; return; }
      b.cents = ok.reduce(function (s, r) { return s + Math.abs(r.cents); }, 0) / ok.length;
      b.worst = ok.reduce(function (w, r) { return Math.abs(r.cents) > Math.abs(w.cents) ? r : w; });
      var tm = ok.filter(function (r) { return r.timing !== null && r.timing !== undefined; });
      b.timing = tm.length ? tm.reduce(function (s, r) { return s + r.timing; }, 0) / tm.length : 0;
      b.absTiming = tm.length ? tm.reduce(function (s, r) { return s + Math.abs(r.timing); }, 0) / tm.length : 0;
      b.state = b.cents > RED ? 'red' : b.cents > AMBER ? 'amber' : 'ok';
      b.clean = b.state === 'ok' && b.absTiming <= IN_TIME && !b.missed;
    });
    var all = an.notes.filter(function (r) { return r.cents !== undefined; });
    var timed = all.filter(function (r) { return r.timing !== null && r.timing !== undefined; });
    var assessed = B.filter(function (b) { return b.cents !== undefined; });
    var run = 0, longest = 0, from = null, best = null;
    B.forEach(function (b) { if (b.clean) { if (!run) from = b; run++; if (run > longest) { longest = run; best = [from.num, b.num]; } } else if (b.state !== 'empty') run = 0; });
    return {
      bars: B,
      inTune: all.length ? Math.round(100 * all.filter(function (r) { return Math.abs(r.cents) <= IN_TUNE; }).length / all.length) : null,
      inTime: timed.length ? Math.round(100 * timed.filter(function (r) { return Math.abs(r.timing) <= IN_TIME; }).length / timed.length) : null,
      worst: assessed.slice().sort(function (a, b) { return b.cents - a.cents; }).slice(0, 5),
      cleanRun: { bars: longest, from: best && best[0], to: best && best[1] },
      notes: all.length, missed: an.notes.filter(function (r) { return r.missed; }).length, extra: an.extra.length
    };
  }

  root.ASSESS = { framer: framer, onsets: onsets, events: events, align: align, analyse: analyse, job: job, summarise: summarise, chordCents: chordCents, median: median,
    WIN: WIN, HOP: HOP, GATE: GATE, IN_TUNE: IN_TUNE, IN_TIME: IN_TIME, AMBER: AMBER, RED: RED };
})(typeof window !== 'undefined' ? window : module.exports);
