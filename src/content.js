/* Content updates (Trix, 2026-12-12): text and the built-in tune list can change on the server without a new app
   version. version.json carries "content" (a number); content.json carries the same number with the text replacements
   (English and Chinese, keyed by the English text on screen) and the tune list. During the version check, with the
   automatic check on, a higher number downloads content.json in the background, with no window and nothing to answer;
   it is kept as the next content and used from the next launch. Data only: plain strings, never HTML or code. A file
   that fails the checks is dropped and the content built into this app stays.
   Runs first of the page's scripts: midi.js reads the tune list, i18n.js the text.
   Copy keys (Trix, 2026-12-12): the UI copy is addressed by ids (vt.<area>.<slug>.<slot>,
   src/content/copy.json, both languages, baked below as COPY); content.json "copy" overrides a key's wording per
   language. An override for a key this app does not have is ignored and counted, never created. */
(function () {
  var COPY = /*COPY*/{};   /* key: [English, 中文] (src/content/copy.json) */
  var COPYTEST = /*COPYTEST*/false;   /* the test build: a missing key throws */
  var KEYRX = /^vt\.(start|tuner|board|metronome|midi|fingering|playalong|symbols|strings|settings|coach|common)(\.[a-z]+[0-9]*){0,3}\.(text|aria|title|ph|label|hint|error|tip|note)$/;
  var BUILT = /*CONTENT*/{ v: 0, app: '0', text: { en: {}, zh: {} } };   /* this build's own content (src/content/); qr: its pieces' QR codes (code:file) */
  var KEY = 'violin-content', NEXT = 'violin-content-next';
  var vb = document.querySelector('[data-version]'), APPV = vb ? vb.getAttribute('data-version') : '0';
  function num(v) { var p = String(v).split('.'); return +p[0] * 100 + +((p[1] || '0') + '0').slice(0, 2); }
  function str(x, max) { return typeof x === 'string' && x.length <= max; }
  function texts(t) {
    if (t == null) return true;   /* a pack may carry only copy overrides or only tunes */
    if (typeof t !== 'object') return false;
    return ['en', 'zh'].every(function (l) {
      var o = t[l]; if (o == null) return true; if (typeof o !== 'object' || Array.isArray(o)) return false;
      return Object.keys(o).every(function (k) { return k.length <= 2000 && str(o[k], 2000); });
    });
  }
  function copies(c) {
    if (c == null) return true;
    if (typeof c !== 'object' || Array.isArray(c)) return false;
    return Object.keys(c).every(function (l) {
      var o = c[l]; if ((l !== 'en' && l !== 'zh') || !o || typeof o !== 'object' || Array.isArray(o)) return false;
      return Object.keys(o).every(function (k) { return k.length <= 64 && KEYRX.test(k) && str(o[k], 2000); });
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
      && num(APPV) >= num(p.app) && texts(p.text) && copies(p.copy) && (p.pp == null || /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(p.pp))
      && (p.tunes == null || (Array.isArray(p.tunes) && p.tunes.length > 0 && p.tunes.length < 500 && p.tunes.every(tune))));
  }
  /* the iPhone app is fully offline (Trix, 2026-12-23, for the China mainland ICP exemption): no content updates; its
     tunes and words come only with an app update. A pack kept by an older version is dropped */
  var OFFLINE_APP = !!window.VTOffline;   /* set inside the iPhone app's page by iOS/prepare_web.sh */
  var pack = null;
  if (OFFLINE_APP) try { localStorage.removeItem(KEY); localStorage.removeItem(NEXT); } catch (e) {}
  if (!OFFLINE_APP) try {
    var ls = localStorage, nx = ls.getItem(NEXT);
    if (nx) { ls.removeItem(NEXT); try { if (ok(JSON.parse(nx))) ls.setItem(KEY, nx); } catch (e) {} }   /* downloaded last time: used from this launch */
    var p = JSON.parse(ls.getItem(KEY) || 'null');
    if (ok(p)) pack = p; else if (p) ls.removeItem(KEY);   /* this app's own content is as new (an app update), or it no longer fits */
  } catch (e) {}
  var cur = pack || BUILT;
  var fetching = false;
  /* copy overrides from the current content (a downloaded pack, else the ones built in: src/content/copy-overrides.json at
     build time, so a build made after an override was published shows it too): only keys this app has (the rest ignored, counted) */
  var OV = { en: {}, zh: {} }, ignored = 0;
  if (cur.copy && typeof cur.copy === 'object') ['en', 'zh'].forEach(function (l) {
    var o = cur.copy[l] || {};
    Object.keys(o).forEach(function (k) { if (Object.prototype.hasOwnProperty.call(COPY, k)) OV[l][k] = o[k]; else ignored++; });
  });
  function lang() {
    if (window.I18N && window.I18N.lang) return window.I18N.lang;
    try { return window.HASH_LANG || (localStorage.getItem('violin-lang') === 'zh' ? 'zh' : 'en'); } catch (e) { return 'en'; }
  }
  /* a key's text in a language (the current one by default): the override, else the app's own copy; {n}-style
     placeholders filled from vars */
  function t(key, vars, l) {
    if (!Object.prototype.hasOwnProperty.call(COPY, key)) {
      if (COPYTEST) throw new Error('copy: missing ' + key);
      try { console.log('copy: missing ' + key); } catch (e) {}
      return '';
    }
    l = l || lang();
    /* the key's override; else a text replacement for its English (content.json "text", the 1.62 form, still honoured);
       else the app's own copy */
    var ov = OV[l], tx = (cur.text || {})[l] || {}, en = COPY[key][0];
    var s = Object.prototype.hasOwnProperty.call(ov, key) ? ov[key] : Object.prototype.hasOwnProperty.call(tx, en) ? tx[en] : COPY[key][l === 'zh' ? 1 : 0];
    return vars ? s.replace(/\{([a-z0-9]+)\}/g, function (m, v) { return Object.prototype.hasOwnProperty.call(vars, v) ? String(vars[v]) : m; }) : s;
  }
  /* until i18n.js (the last script) replaces it with the full object: scripts can ask by key from the start */
  if (!window.I18N) window.I18N = { t: function (k, v) { return t(k, v); }, put: function (el, k, v, sl) { return window.VTCopy.put(el, k, v, sl); } };
  window.VTCopy = {
    t: t,
    has: function (k) { return Object.prototype.hasOwnProperty.call(COPY, k); },
    en: function (k) { return Object.prototype.hasOwnProperty.call(COPY, k) ? COPY[k][0] : null; },   /* the app's own English (the markup's) */
    test: COPYTEST,
    ignored: ignored,   /* overrides for keys this app does not have */
    overridden: Object.keys(OV.en).length + Object.keys(OV.zh).length,
    /* script-built elements: the key goes on the element, the i18n pass writes its text in the current language and
       again on every language change. slot: text (default), aria, title, ph, label */
    put: function (el, key, vars, slot) {
      var a = slot && slot !== 'text' ? 'data-vt-' + slot : 'data-vt';
      if (vars) el.setAttribute(a + '-v', JSON.stringify(vars)); else el.removeAttribute(a + '-v');
      var en = t(key, vars, 'en');
      if (a === 'data-vt') {   /* the element's own text: its first text node with words (icons and other children stay) */
        var tn = null;
        for (var c = el.firstChild; c; c = c.nextSibling) if (c.nodeType === 3 && /\S/.test(c.nodeValue)) { tn = c; break; }
        if (tn) tn.nodeValue = en; else if (el.children.length) el.appendChild(document.createTextNode(en)); else el.textContent = en;
      } else el.setAttribute({ 'data-vt-aria': 'aria-label', 'data-vt-title': 'title', 'data-vt-ph': 'placeholder', 'data-vt-label': 'data-label' }[a], en);
      el.setAttribute(a, key);
      return el;
    }
  };
  window.VTContent = {
    v: cur.v,
    pp: typeof cur.pp === 'string' ? cur.pp : '',   /* the privacy policy's date in this content (build.py asks again when newer) */
    text: cur.text || {},
    tunes: pack && pack.tunes ? pack.tunes : null,   /* null: the list built into the app */
    /* the version check's version.json (build.py): a higher content number fetches content.json, kept for the next launch */
    check: function (j, url) {
      if (OFFLINE_APP || fetching || !j || typeof j.content !== 'number') return;
      var have = cur.v;
      try { var n = JSON.parse(localStorage.getItem(NEXT) || 'null'); if (n && n.v > have) have = n.v; } catch (e) {}
      if (j.content <= have) return;
      fetching = true;
      fetch(url, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
        .then(function (s) {
          var p = JSON.parse(s);
          if (!ok(p) || p.v !== j.content) {   /* not for this app (made for a newer one): its policy date still asks, now */
            if (p && typeof p.pp === 'string' && window.APP && APP.ppAsk) APP.ppAsk(p.pp);
            return;
          }
          /* the QR drawings this app already has stay out of storage (most of the file's size) */
          if (p.tunes) p.tunes.forEach(function (t) { if (t.q && (BUILT.qr || []).indexOf(t.q.c + ':' + t.f) >= 0) delete t.q; });
          localStorage.setItem(NEXT, JSON.stringify(p));
        })
        .catch(function () {}).then(function () { fetching = false; });
    }
  };
})();
