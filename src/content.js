/* Content updates (Trix, 2026-12-12): text and the built-in tune list can change on the server without a new app
   version. version.json carries "content" (a number); content.json carries the same number with the text replacements
   (English and Chinese, keyed by the English text on screen) and the tune list. During the version check, with the
   automatic check on, a higher number downloads content.json in the background, with no window and nothing to answer;
   it is kept as the next content and used from the next launch. Data only: plain strings, never HTML or code. A file
   that fails the checks is dropped and the content built into this app stays.
   Runs first of the page's scripts: midi.js reads the tune list, i18n.js the text. */
(function () {
  var BUILT = /*CONTENT*/{ v: 0, app: '0', text: { en: {}, zh: {} } };   /* this build's own content (src/content/); qr: its pieces' QR codes (code:file) */
  var KEY = 'violin-content', NEXT = 'violin-content-next';
  var vb = document.querySelector('[data-version]'), APPV = vb ? vb.getAttribute('data-version') : '0';
  function num(v) { var p = String(v).split('.'); return +p[0] * 100 + +((p[1] || '0') + '0').slice(0, 2); }
  function str(x, max) { return typeof x === 'string' && x.length <= max; }
  function texts(t) {
    if (!t || typeof t !== 'object') return false;
    return ['en', 'zh'].every(function (l) {
      var o = t[l]; if (o == null) return true; if (typeof o !== 'object' || Array.isArray(o)) return false;
      return Object.keys(o).every(function (k) { return k.length <= 2000 && str(o[k], 2000); });
    });
  }
  function tune(d) {
    return d && str(d.title, 300) && str(d.c, 300) && (d.s == null || str(d.s, 300))
      && /^[A-Za-z0-9_-]+\.(mxl|mid)$/.test(d.f || '') && /^[0-9a-f]{10}$/.test(d.h || '')
      && (d.cr == null || (Array.isArray(d.cr) && d.cr.length === 4 && d.cr.every(function (x) { return str(x, 1000); })))
      && (d.q == null || (/^[a-z0-9]{2}$/.test(d.q.c || '') && /^[MmHhVvZz0-9 .,-]+$/.test(d.q.d || '') && d.q.d.length < 20000));
  }
  /* fit for this app: newer than its own content, meant for this version or older, well formed */
  function ok(p) {
    return !!(p && typeof p === 'object' && typeof p.v === 'number' && p.v > BUILT.v && /^[0-9]+(\.[0-9]+)?$/.test(p.app || '')
      && num(APPV) >= num(p.app) && texts(p.text)
      && (p.tunes == null || (Array.isArray(p.tunes) && p.tunes.length > 0 && p.tunes.length < 500 && p.tunes.every(tune))));
  }
  var pack = null;
  try {
    var ls = localStorage, nx = ls.getItem(NEXT);
    if (nx) { ls.removeItem(NEXT); try { if (ok(JSON.parse(nx))) ls.setItem(KEY, nx); } catch (e) {} }   /* downloaded last time: used from this launch */
    var p = JSON.parse(ls.getItem(KEY) || 'null');
    if (ok(p)) pack = p; else if (p) ls.removeItem(KEY);   /* this app's own content is as new (an app update), or it no longer fits */
  } catch (e) {}
  var cur = pack || BUILT;
  var fetching = false;
  window.VTContent = {
    v: cur.v,
    text: cur.text || {},
    tunes: pack && pack.tunes ? pack.tunes : null,   /* null: the list built into the app */
    /* the version check's version.json (build.py): a higher content number fetches content.json, kept for the next launch */
    check: function (j, url) {
      if (fetching || !j || typeof j.content !== 'number') return;
      var have = cur.v;
      try { var n = JSON.parse(localStorage.getItem(NEXT) || 'null'); if (n && n.v > have) have = n.v; } catch (e) {}
      if (j.content <= have) return;
      fetching = true;
      fetch(url, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
        .then(function (s) {
          var p = JSON.parse(s); if (!ok(p) || p.v !== j.content) return;
          /* the QR drawings this app already has stay out of storage (most of the file's size) */
          if (p.tunes) p.tunes.forEach(function (t) { if (t.q && (BUILT.qr || []).indexOf(t.q.c + ':' + t.f) >= 0) delete t.q; });
          localStorage.setItem(NEXT, JSON.stringify(p));
        })
        .catch(function () {}).then(function () { fetching = false; });
    }
  };
})();
