/* First-use tips: the first time each tool opens, a short tour dims the page, spotlights one
   control at a time and explains it in a bubble. Finished or skipped tours are remembered in
   localStorage (violin-tips-seen; violin-tips-seen-test on the test site, renamed by make_pwa.py);
   Settings > Show tips again clears that.
   nav_js calls APP.coach.maybe(view) after showing a tool and after the start overlay closes. */
(function () {
  var KEY = 'violin-tips-seen';
  var TOURS = {
    tuner: [
      { sel: '#go', title: 'vt.common.starttuning.button.text', text: 'vt.coach.tuner.starttuning.tip' },
      { sel: '#turnBtn', title: 'vt.coach.tuner.turnsideways.title.text', when: function () { var b = document.getElementById('turnBtn'); return !!(b && b.getClientRects().length); },
        text: 'vt.coach.tuner.turnsideways.tip' },
      { sel: '#gauge', title: 'vt.coach.tuner.readneedle.title.text', text: 'vt.coach.tuner.readneedle.tip' },
      { sel: '#strings', title: 'vt.coach.tuner.hearstring.title.text', text: 'vt.coach.tuner.hearstring.tip' },
      { sel: '#view-tuner .seg', title: 'vt.coach.tuner.violinchromatic.title.text', text: 'vt.coach.tuner.violinchromatic.tip' }
    ],
    board: [
      { sel: '#board .note:not(.off)', one: true, title: 'vt.coach.board.pressholdnote.title.text', text: 'vt.coach.board.pressholdnote.tip' },
      { sel: '#board .note:not(.off)', one: true, title: 'vt.coach.board.holdsteadytone.title.text', text: 'vt.coach.board.holdsteadytone.tip' },
      { sel: '#keyrows, #keyFold', title: 'vt.coach.board.choosekey.title.text', text: 'vt.coach.board.choosekey.tip',
        fold: 'vt.coach.board.choosekey.fold.tip' },
      { sel: '.tempsel', title: 'vt.common.intonation.text', when: function () { return !APP.keysAll; },   /* the menu shows only with Key list > Folded */
        text: 'vt.coach.board.intonation.tip' },
      { sel: '#posbar button:not([data-id="pc"])', title: 'vt.coach.board.positions.title.text', text: 'vt.coach.board.positions.tip' },
      { sel: '#posbar [data-id="pc"]', title: 'vt.common.pitchcheck.button.text', text: 'vt.coach.board.pitchcheck.tip',
        pic: '<div class="coach-pic" aria-hidden="true"><p class="cp-cap">Example: F on the E string, in C major</p><div class="cp-row">' +
        ex('in', 50, 'In tune', '') + ex('sharp', 61, 'Too sharp', '+25¢') + ex('flat', 39, 'Too flat', '−25¢') + '</div></div>' }
    ],
    metronome: [
      { sel: '#mDial', title: 'vt.coach.metronome.startsettempo.title.text', text: 'vt.coach.metronome.startsettempo.tip' },
      { sel: '#view-metronome .sig', title: 'vt.coach.metronome.timesignature.title.text', text: 'vt.coach.metronome.timesignature.tip' },
      { sel: '#mBeats', title: 'vt.coach.metronome.accents.title.text', text: 'vt.coach.metronome.accents.tip' },
      { sel: '#mTap', title: 'vt.coach.metronome.tempo.title.text', text: 'vt.coach.metronome.tempo.tip' }
    ],
    /* Symbols (Trix, 2026-11-17) */
    symbols: [
      { sel: '#view-symbols .symsearch', title: 'vt.coach.symbols.search.title.text', text: 'vt.coach.symbols.search.tip' },
      { sel: '#symbols .sym-grid li', one: true, title: 'vt.coach.symbols.symbol.title.text', text: 'vt.coach.symbols.symbol.tip' },
      { sel: '#symbols h3', one: true, title: 'vt.coach.symbols.groupedbykind.title.text', text: 'vt.coach.symbols.groupedbykind.tip' }
    ],
    midi: [
      { sel: '#mpSong', title: 'vt.coach.midi.picktune.title.text', text: 'vt.coach.midi.picktune.tip' },
      { sel: '#mpSeek, #mpTime, #mpLoop, #mpAB, #mpStart, #mpSlower, #mpPlay, #mpFaster, .mp-speed', title: 'vt.coach.midi.playfollowalong.title.text', text: 'vt.coach.midi.playfollowalong.tip' },
      { sel: '#mpMix', title: 'vt.coach.midi.mixer.title.text', text: 'vt.coach.midi.mixer.tip' },
      { sel: '#mpFull', title: 'vt.coach.midi.fullscreen.title.text', text: 'vt.coach.midi.fullscreen.tip' },
      { sel: '#mpTools', title: 'vt.coach.midi.views.title.text', text: 'vt.coach.midi.views.tip' },   /* the views on the score (Trix, 2026-12-26) */
      { sel: '#mpImport', title: 'vt.coach.midi.importown.title.text', text: 'vt.coach.midi.importown.tip' }
    ],
    /* Fingerings (Trix, 2026-11-13): shown only when the page opens with nothing playing (see maybe()) */
    fingering: [
      { sel: '#fgSong', title: 'vt.coach.midi.picktune.title.text', text: 'vt.coach.fingering.picktune.tip' },
      { sel: '#fgPages .fg-page:first-child', title: 'vt.coach.fingering.fingerspositions.title.text', text: 'vt.coach.fingering.fingerspositions.tip' },
      { sel: '#fgPlay', title: 'vt.coach.fingering.play.title.text', text: 'vt.coach.fingering.play.tip' },
      { sel: '#view-fingering .fg-fitbar', title: 'vt.coach.fingering.morecontrols.title.text', text: 'vt.coach.fingering.morecontrols.tip' },   /* the pill (Hermes F99) */
      { sel: '#fgLvBtn', title: 'vt.common.fingeringsshown.title.text', text: 'vt.coach.fingering.fingeringsshown.tip' },   /* the level button (Trix, 2026-12-12) */
      { sel: '#fgPdf', title: 'vt.common.export.button.text', text: 'vt.coach.fingering.export.tip' }
    ],
    /* Play-along (Trix): the first visit, then a second tour after the first result ("view:part" keys run in that view) */
    playalong: [
      { sel: '#view-playalong #fgSong', title: 'vt.coach.midi.picktune.title.text', text: 'vt.coach.playalong.picktune.tip' },
      { sel: '#paSeg', title: 'vt.coach.playalong.pageslive.title.text', text: 'vt.coach.playalong.pageslive.tip' },
      { sel: '#paRec', title: 'vt.coach.playalong.starttake.title.text', text: 'vt.coach.playalong.starttake.tip' },
      { sel: '#pa .pa-mic', title: 'vt.coach.playalong.microphone.title.text', text: 'vt.coach.playalong.microphone.tip' },
      { sel: '#paFloat', title: 'vt.coach.playalong.listenfirst.title.text', text: 'vt.coach.playalong.listenfirst.tip' }
    ],
    /* the 3D violin in the MIDI player (Trix, 2026-12-14): once, the first time it shows, after the MIDI player's own tour */
    'midi:pv3': [
      { sel: '#mpPv', title: 'vt.coach.playerview.see.title.text', text: 'vt.coach.playerview.see.tip' },
      { sel: '#mpPv', title: 'vt.coach.playerview.turn.title.text', text: 'vt.coach.playerview.turn.tip' },
      { sel: '#mpPv3Btn', title: 'vt.coach.playerview.switch.title.text', text: 'vt.coach.playerview.switch.tip' },
      { sel: '#mpPvBtn', title: 'vt.coach.playerview.board.title.text', text: 'vt.coach.playerview.board.tip' }
    ],
    /* the level button for those who saw the Fingerings tour before it had this step: once, on their next visit */
    'fingering:levels': [
      { sel: '#fgLvBtn', title: 'vt.common.fingeringsshown.title.text', text: 'vt.coach.fingering.fingeringsshown.tip' }
    ],
    'playalong:result': [
      { sel: '#paStats', title: 'vt.coach.playalongresult.result.title.text', text: 'vt.coach.playalongresult.result.tip' },
      { sel: '#fgPages .pa-sh', one: true, mid: true, when: function () { return APP.paState && APP.paState().view === 'pages'; }, title: 'vt.coach.playalongresult.shadownotes.title.text', text: 'vt.coach.playalongresult.shadownotes.tip' },
      { sel: '#mpSvg .pa-sh', one: true, mid: true, fall: '#mpScore', when: function () { return APP.paState && APP.paState().view === 'live'; }, title: 'vt.coach.playalongresult.shadownotes.title.text', text: 'vt.coach.playalongresult.shadownotes.tip' },
      { sel: '#fgPages .pa-sh, #mpSvg .pa-sh', one: true, mid: true, fall: '#mpScore', title: 'vt.coach.playalongresult.note.title.text', text: 'vt.coach.playalongresult.note.tip' }
    ]
  };
  /* a small picture of the board for the Pitch Check tip: F on the E string in C major (low 1st finger),
     with the disc where it sits in tune, sharp and flat */
  function ex(kind, y, label, read) {
    return '<figure class="cp-' + kind + '"><svg viewBox="0 0 84 96"><rect width="84" height="96" rx="10" class="cp-board"/>' +
      '<line x1="42" y1="14" x2="42" y2="96" class="cp-string"/><line x1="0" y1="14" x2="84" y2="14" class="cp-nut"/>' +
      '<circle cx="42" cy="' + y + '" r="23" class="cp-disc"/><circle cx="42" cy="50" r="15" class="cp-note"/>' +
      '<text x="42" y="55.5" class="cp-name">F</text></svg><figcaption><b>' + label + '</b><span>' + (read || '&nbsp;') + '</span></figcaption></figure>';
  }
  var root = document.getElementById('coach'), hole = document.getElementById('coachHole'), tip = document.getElementById('coachTip');
  var arrow = document.getElementById('coachArrow'), stepEl = document.getElementById('coachStep');
  var titleEl = document.getElementById('coachTitle'), textEl = document.getElementById('coachText'), picEl = document.getElementById('coachPic');
  var skipBtn = document.getElementById('coachSkip'), nextBtn = document.getElementById('coachNext');
  var tour = null, view = '', idx = 0, target = null, targets = [], lastFocus = null, timer = 0, scrolled = false, inerted = [];

  /* names of the tools whose tour is done; "*" means all (the store-screenshot script sets that) */
  function seen() {
    try { var v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; }
  }
  function isSeen(v) { var s = seen(); return s.indexOf(v) >= 0 || s.indexOf('*') >= 0; }
  function remember(v) {
    var s = seen();
    if (s.indexOf(v) < 0) s.push(v);
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {}
  }
  /* wait while anything else is on top: the start overlay, Settings, Use offline, Symbols */
  function busy() {
    var l = document.getElementById('launch');
    if (l && !l.hidden) return true;
    return Array.prototype.some.call(document.querySelectorAll('.sheet'), function (s) { return !s.hidden; });
  }

  /* Put the bubble next to the spotlight without covering it: below, above, scrolled so it fits
     below, beside (wide screens), and only when none of those can work, over the lower part. */
  function fallEl(sel) { var el = sel && document.querySelector(sel); return el && el.getClientRects().length ? el : null; }   /* only one that shows (Pages hides the strip) */
  function midNow() { return !!(tour && tour[idx] && tour[idx].mid); }   /* the current step's mid (Hermes F102: s is step()'s own) */
  function place() {
    if (!tour || !target) return;
    var vw = document.documentElement.clientWidth, vh = window.innerHeight, g = 16, gap = 12, pad = 6;
    var w = Math.min(320, vw - 2 * g);
    tip.style.width = w + 'px';            /* width first, so the height read below is the wrapped height */
    var h = tip.offsetHeight;
    var r = targetRect();
    if (r.bottom <= 0 || r.top >= vh) {   /* scrolled away anyway (e.g. the browser bar resized): bring it back */
      target.scrollIntoView({ block: midNow() ? 'center' : 'nearest', inline: 'nearest' });   /* mid: a note under a floating bar is brought to the middle */
      r = targetRect();
    }
    /* clamp both ends of each pair so they can't cross when the target is partly off screen */
    var top = Math.max(4, Math.min(vh - 4, r.top - pad)), bottom = Math.max(top, Math.min(vh - 4, r.bottom + pad));
    var left = Math.max(4, Math.min(vw - 4, r.left - pad)), right = Math.max(left, Math.min(vw - 4, r.right + pad));
    hole.style.cssText = 'top:' + top + 'px;left:' + left + 'px;width:' + Math.max(0, right - left) + 'px;height:' + Math.max(0, bottom - top) + 'px';
    var cx = (left + right) / 2, cy = (top + bottom) / 2, x, y, side = '';
    if (bottom + gap + h <= vh - g) { y = bottom + gap; side = 'below'; }
    else if (top - gap - h >= g) { y = top - gap - h; side = 'above'; }
    else if (!scrolled && (r.height + 2 * pad) + gap + h + 2 * g <= vh) {
      /* the page can make room: scroll once so the target sits near the top with the bubble under it */
      scrolled = true;
      window.scrollBy(0, r.top - pad - g);
      return place();
    }
    else if (vw - right - gap - g >= w) { x = right + gap; side = 'right'; }
    else if (left - gap - g >= w) { x = left - gap - w; side = 'left'; }
    if (!side) {
      /* a short, wide screen (a phone on its side): no side has room for the full width, so try a
         narrower bubble beside the target before covering it */
      var sw = Math.floor(Math.max(vw - right - gap - g, left - gap - g));
      if (sw >= 180) {
        tip.style.width = sw + 'px';
        if (tip.offsetHeight + 2 * g <= vh) {
          w = sw; h = tip.offsetHeight;
          side = vw - right - gap - g >= left - gap - g ? 'right' : 'left';
          x = side === 'right' ? right + gap : left - gap - w;
        } else tip.style.width = w + 'px';
      }
    }
    if (side === 'below' || side === 'above') x = Math.max(g, Math.min(vw - g - w, cx - w / 2));
    else if (side) y = Math.max(g, Math.min(vh - g - h, cy - h / 2));
    else {
      /* no room anywhere (a tall target on a short screen): sit at the top or bottom edge, whichever
         hides less of the spotlight, without an arrow */
      x = Math.max(g, Math.min(vw - g - w, cx - w / 2));
      var upY = g, downY = vh - g - h;
      var hid = function (y0) { return Math.max(0, Math.min(y0 + h, bottom) - Math.max(y0, top)); };
      y = hid(upY) < hid(downY) ? upY : downY;
      if (h <= vh) y = Math.max(0, Math.min(y, vh - h));   /* it fits the screen: keep all of it on screen */
    }
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
    arrow.hidden = !side;
    arrow.className = 'coach-arrow ' + ({ below: 'up', above: 'down', right: 'lt', left: 'rt' }[side] || '');
    if (side === 'below' || side === 'above') { arrow.style.left = Math.max(14, Math.min(w - 14, cx - x)) + 'px'; arrow.style.top = ''; }
    else { arrow.style.top = Math.max(14, Math.min(h - 14, cy - y)) + 'px'; arrow.style.left = ''; }
  }
  /* a step can spotlight several elements (the 1st-3rd position buttons): the box round all of them */
  function targetRect() {
    var r = null;
    Array.prototype.forEach.call(targets, function (el) {
      var b = el.getBoundingClientRect();
      if (!b.width && !b.height) return;
      r = r ? { left: Math.min(r.left, b.left), top: Math.min(r.top, b.top), right: Math.max(r.right, b.right), bottom: Math.max(r.bottom, b.bottom) } : { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
    });
    r = r || target.getBoundingClientRect();
    /* never past the screen edges (a board taller than the screen) */
    r = { left: Math.max(r.left, 0), top: Math.max(r.top, 0), right: Math.min(r.right, window.innerWidth), bottom: Math.min(r.bottom, window.innerHeight) };
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, height: r.bottom - r.top };
  }
  /* after a rotation or resize, bring the target back into view before placing */
  function onResize() {
    if (!target) return;
    scrolled = false;
    target.scrollIntoView({ block: midNow() ? 'center' : 'nearest', inline: 'nearest' });   /* mid: a note under a floating bar is brought to the middle */
    place();
  }

  function step(i) {
    idx = i;
    var s = tour[i];
    targets = document.querySelectorAll(s.sel);
    target = Array.prototype.filter.call(targets, function (el) { return el.getClientRects().length; })[0] || targets[0];   /* #keyrows or #keyFold, whichever shows */
    if (!target || !target.getClientRects().length) { if (i + 1 < tour.length) step(i + 1); else close(); return; }
    if (s.one) {   /* one note, not all of them: the key note if it is on screen, else the first note that is (Trix: the box ran off the screen in 3rd position) */
      var bar = document.getElementById('posbar'), lim = bar && bar.getClientRects().length ? bar.getBoundingClientRect().top : window.innerHeight;   /* #posbar has no box outside the fingerboard (Hermes F103) */
      var vw = document.documentElement.clientWidth;
      var seen = Array.prototype.filter.call(targets, function (el) { var b = el.getBoundingClientRect(); return b.height && b.top >= 0 && b.bottom <= lim && b.left >= 0 && b.right <= vw; });
      target = seen.filter(function (el) { return el.classList.contains('root'); })[0] || seen[0] || fallEl(s.fall) || target;   /* fall: none on screen (Live's strip has moved on): spotlight the strip */
      targets = [target];
    }
    scrolled = false;
    target.scrollIntoView({ block: s.mid ? 'center' : 'nearest', inline: 'nearest' });   /* mid: a note under a floating bar is brought to the middle */
    stepEl.textContent = (i + 1) + ' / ' + tour.length;
    I18N.put(titleEl, s.title);   /* tour strings are copy keys (src/content/copy.json) */
    I18N.put(textEl, (target.id === 'keyFold' && s.fold) || s.text);
    picEl.innerHTML = s.pic || '';
    picEl.hidden = !s.pic;
    I18N.put(nextBtn, i + 1 < tour.length ? 'vt.common.next.button.text' : 'vt.common.gotit.button.text');
    /* place now as well as on the next frame: a browser that skips the frame (a hidden or covered
       window) must not leave the bubble unplaced at the top left */
    place();
    requestAnimationFrame(function () { place(); try { nextBtn.focus({ preventScroll: true }); } catch (e) {} });
  }
  function next() { if (idx + 1 < tour.length) step(idx + 1); else close(); }
  /* done = the person finished or skipped it (remembered); a tool switch only interrupts it */
  function close(done) {
    if (!tour) return;
    if (done !== false) { remember(view); if (view === 'fingering') remember('fingering:levels'); }   /* the full tour has the level step */
    var after = done !== false && view === 'midi';
    tour = null; target = null; targets = [];
    root.hidden = true;
    inerted.forEach(function (el) { el.inert = false; });
    inerted = [];
    document.removeEventListener('keydown', onKey, true);
    root.removeEventListener('wheel', noScroll);
    root.removeEventListener('touchmove', noScroll);
    window.removeEventListener('resize', onResize);
    window.removeEventListener('scroll', place, true);
    if (lastFocus && lastFocus.focus) { try { lastFocus.focus({ preventScroll: true }); } catch (e) {} }
    if (after && APP.pv3Coach) setTimeout(APP.pv3Coach, 300);   /* the 3D violin's tour next, if it shows */
  }
  /* the page behind must not scroll under the tour: inert stops clicks and focus, not scrolling */
  var SCROLL_KEYS = { ArrowUp: 1, ArrowDown: 1, PageUp: 1, PageDown: 1, Home: 1, End: 1, ' ': 1 };
  /* one finger or a wheel would scroll the page; two fingers are a pinch-zoom, which stays allowed */
  function noScroll(e) { if (e.touches && e.touches.length > 1) return; e.preventDefault(); }
  function onKey(e) {
    if (SCROLL_KEYS[e.key] && !(e.key === ' ' && e.target.tagName === 'BUTTON')) { e.preventDefault(); return; }
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); next(); }
    else if (e.key === 'Tab') {   /* keep focus on Skip and Next, in tab order both ways */
      if (e.shiftKey && document.activeElement !== nextBtn) { e.preventDefault(); nextBtn.focus(); }
      else if (!e.shiftKey && document.activeElement !== skipBtn) { e.preventDefault(); skipBtn.focus(); }
    }
  }
  function start(v) {
    if (tour || !TOURS[v] || busy()) return;
    tour = TOURS[v].filter(function (s) { return !s.when || s.when(); }); view = v; lastFocus = document.activeElement;
    root.hidden = false;
    /* the page behind is out of reach while the tour is up (screen readers and keyboard too) */
    Array.prototype.forEach.call(document.body.children, function (el) {
      if (el !== root && !el.inert && el.tagName !== 'SCRIPT') { el.inert = true; inerted.push(el); }
    });
    document.addEventListener('keydown', onKey, true);
    root.addEventListener('wheel', noScroll, { passive: false });
    root.addEventListener('touchmove', noScroll, { passive: false });
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', place, true);
    step(0);
  }

  nextBtn.addEventListener('click', next);
  skipBtn.addEventListener('click', function () { close(); });
  /* a tap anywhere outside the bubble moves on too, so the dimmed page never feels stuck */
  root.addEventListener('click', function (e) { if (!tip.contains(e.target)) next(); });

  APP.coach = {
    /* show this tool's tour once, after the page has settled and nothing else is open */
    maybe: function (v) {
      if (v === 'midi:pv3' && (tour || isSeen(v) || !isSeen('midi'))) return;   /* after the MIDI player's tour; never cancels it */
      clearTimeout(timer);
      if (v === 'fingering' && isSeen(v)) v = 'fingering:levels';   /* the tour seen before the level step: that step alone */
      if (isSeen(v)) return;
      /* Fingerings entered while a tune plays (or counts in): no tour, and it stays unseen for the next quiet visit (Trix) */
      var quiet = function () { return v !== 'fingering' || !(APP.midiPlaying && APP.midiPlaying()); };
      if (!quiet()) return;
      timer = setTimeout(function () {
        if (document.body.getAttribute('data-view') === v.split(':')[0] && !isSeen(v) && quiet()) start(v);
      }, 500);
    },
    /* show() calls this first: a tour for the old tool closes without counting as seen */
    interrupt: function () { clearTimeout(timer); close(false); },
    /* Settings > Show tips again */
    reset: function () {
      try { localStorage.removeItem(KEY); } catch (e) {}
    },
    start: start
  };
  /* a link like #tuner skips the start overlay and shows the tool before this script has loaded */
  APP.coach.maybe(document.body.getAttribute('data-view'));
})();
