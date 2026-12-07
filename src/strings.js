(function () {
  /* String Tracker (Trix, 2026-12-05; one violin only, strings G D A E left to right, brand and set name optional, the
     last string change as a month (MM/YYYY) or "Don't remember"; like Strava's gear: the violin is the bike, a string set the shoes, practice
     time the distance). Instruments, the strings on each, practice sessions and the forecast settings live in one
     local-storage record, violin-strings, and never leave the device. The forecast itself is STRF
     (strings-forecast.js, unit-tested). Text built here is in both languages (Z below) and marked translate="no";
     the page's fixed text goes through i18n.js. */
  var F = window.STRF, KEY = 'violin-strings', $ = function (id) { return document.getElementById(id); };
  var SIZES = ['4/4', '3/4', '1/2', '1/4', '1/8', '1/10', '1/16'], ALL = F.STRINGS;
  function zh() { return window.I18N && I18N.lang === 'zh'; }
  var Z = {
    'My violin': '我的小提琴', 'Fresh': '状态良好', 'Wearing': '渐渐磨损', 'Due': '该换了',
'Change strings': '更换琴弦', 'Edit': '编辑', 'Not logged yet': '尚未记录', 'Strings': '琴弦',
    'String history': '琴弦记录', 'On now': '在用', 'Practice is logged to this one': '练习时间记在这把琴上',
    'Edit violin': '编辑小提琴', 'Name': '名称', 'Size': '尺寸', 'Notes': '备注',
    'Which strings': '更换的琴弦', 'Brand (optional)': '品牌（可不填）', 'Set name (optional)': '型号（可不填）', 'Last string change': '上次换弦',
    'Don’t remember': '不记得了', 'Note (optional)': '备注（可不填）',
    'Edit strings': '编辑琴弦记录', 'Delete this entry': '删除这条记录', 'Tap again to delete': '再按一次即删除',
    'Add practice': '添加练习', 'Edit practice': '编辑练习', 'Instrument': '乐器', 'Date': '日期', 'Minutes': '分钟',
    'Tuner': '调音器', 'Metronome': '节拍器', 'Added by hand': '手动添加', 'No practice logged yet.': '还没有练习记录。',
    'Pick at least one string.': '请至少选一根弦。', 'Enter minutes from 1 to 600.': '请输入 1 到 600 分钟。',
    'Pick a date that isn’t in the future.': '日期不能晚于今天。',
    'Today': '今天', 'Missing': '未记录', 'change date not known': '换弦日期不详',
    'Other': '其他', 'Brand': '品牌', 'synthetic': '合成芯', 'steel': '钢芯', 'gut': '羊肠芯', 'steel (assumed)': '按钢芯计',
    'String type (optional)': '琴弦类型（可不填）', 'Not sure': '不确定', 'Changed': '换弦日期', 'Set (optional)': '型号（可不填）', 'Set name': '型号名称'
  };
  function T(s) { return zh() && Z[s] ? Z[s] : s; }
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function date(k) { var p = k.split('-'); return zh() ? +p[0] + '年' + +p[1] + '月' + +p[2] + '日' : +p[2] + ' ' + MON[p[1] - 1] + ' ' + p[0]; }
  function mins(m) {   /* 45 min, 1 h 5 min / 45 分钟, 1 小时 5 分钟 */
    m = Math.round(m); var h = Math.floor(m / 60), r = m % 60, z = zh();
    if (h < 1) return m + (z ? ' 分钟' : ' min');
    return h + (z ? ' 小时' : ' h') + (r ? ' ' + r + (z ? ' 分钟' : ' min') : '');
  }
  function month(k) { var p = k.split('-'); return zh() ? +p[0] + '年' + +p[1] + '月' : p[1] + '/' + p[0]; }   /* MM/YYYY; Chinese yyyy年m月 (Trix) */
  function due(k) { var p = k.split('-'); return zh() ? +p[0] + '年' + +p[1] + '月' : ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][p[1] - 1] + ' ' + p[0]; }
  function when(x) { return x.when === 'unknown' ? T('Don’t remember') : month(x.installedAt); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function today() { return F.dayKey(new Date()); }

  /* ---- storage ---- */
  var D = null;
  function load() {
    var o = null;
    try { o = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
    if (!o || typeof o !== 'object') o = {};
    D = { v: 1, instruments: Array.isArray(o.instruments) ? o.instruments : [], installs: Array.isArray(o.installs) ? o.installs : [],
      sessions: Array.isArray(o.sessions) ? o.sessions : [], settings: F.settings(null), firstOpened: /^\d{4}-\d{2}-\d{2}$/.test(o.firstOpened) ? o.firstOpened : '' };
    if (!D.firstOpened) {   /* the first time the app was opened (Trix): today, or the first day of practice time already counted */
      var u = null, first = today();
      try { u = JSON.parse(localStorage.getItem('violin-usage')); } catch (e) {}
      if (u && typeof u === 'object') Object.keys(u).forEach(function (k) { if (+u[k] > 0 && /^\d{4}-\d{2}-\d{2}$/.test(k) && k < first) first = k; });
      D.firstOpened = first; D.fresh = true;
    }
    D.installs.forEach(function (x) { if (x.when === 'unknown') x.installedAt = D.firstOpened; });   /* "Don't remember" counts from then */
    if (!D.instruments.length) D.instruments.push({ id: uid(), name: '', size: '4/4', notes: '', isDefault: true, createdAt: Date.now() });   /* one default on first use */
    if (!D.instruments.some(function (i) { return i.isDefault; })) D.instruments[0].isDefault = true;
    if (D.fresh) { delete D.fresh; save(); }
    return D;
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(D)); } catch (e) {} }
  function data() { return D || load(); }
  function inst(id) { return data().instruments.filter(function (i) { return i.id === id; })[0]; }
  function instName(i) { return i && i.name ? i.name : T('My violin'); }
  /* a string's type (1.59): the catalogue set's core, else the type chosen for an Other set, else not known (counts as steel, Trix) */
  function coreOf(x) { var p = x.productId && prod(x.productId); return p ? p.coreType : x.core || null; }
  function coreLabel(x, st) { if (st === 'E') return T('steel'); var c = coreOf(x); return c ? T(c) : T('steel (assumed)'); }   /* the E is solid steel in every set (Trix); synthetic or gut means G D A */
  function setName(x) { return [x.brand || (x.other ? T('Other') : ''), x.name || (x.setOther ? T('Other') : '')].filter(Boolean).join(' '); }   /* Other with no name typed shows "Other" (Trix) */
  /* the catalogue (src/strings-catalogue.json, built in as STRCAT) and its pictures: drawn here, an envelope with a coiled
     string and the set's short name, in a colour we chose per brand (no makers' photos or artwork) */
  var CAT = window.STRCAT || { brands: [], sets: [] };
  function prod(id) { return CAT.sets.filter(function (p) { return p.id === id; })[0]; }
  function brandOf(name) { return CAT.brands.filter(function (b) { return b.brand === name; })[0]; }
  /* a string pack, drawn: a dark band with the brand name in plain text (no logo), the pack in a colour close to the
     line's own, the line's short name and VIOLIN; dark text on a light pack */
  function light(c) { var n = parseInt(c.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255; return 0.299 * r + 0.587 * g + 0.114 * b > 150; }
  function pic(colour, label, word) {
    var ink = light(colour) ? '#1b1f1d' : '#fff';
    return '<svg class="st-pic" viewBox="0 0 40 48" aria-hidden="true"><rect x="1" y="1" width="38" height="46" rx="4" fill="' + colour + '"/>'
      + '<rect x="1" y="1" width="38" height="11" rx="4" fill="#111"/><rect x="1" y="7" width="38" height="5" fill="#111"/>'
      + (word ? '<text x="20" y="9" text-anchor="middle" fill="#fff" font-size="6" font-weight="700" font-family="system-ui, sans-serif"' + (word.length > 6 ? ' textLength="33" lengthAdjust="spacingAndGlyphs"' : '') + '>' + esc(word) + '</text>' : '')
      + '<circle cx="31" cy="30" r="10" fill="none" stroke="' + ink + '" stroke-opacity=".18" stroke-width="3"/>'
      + '<text x="20" y="32" text-anchor="middle" fill="' + ink + '" font-size="14" font-weight="800" font-family="system-ui, sans-serif">' + esc(label) + '</text>'
      + '<text x="20" y="43" text-anchor="middle" fill="' + ink + '" fill-opacity=".8" font-size="5" font-weight="600" letter-spacing=".6" font-family="system-ui, sans-serif">VIOLIN</text></svg>';
  }
  function picFor(x) {   /* a logged set: its catalogue picture, its brand's colour, or grey */
    var p = x.productId && prod(x.productId), b = p ? brandOf(p.brand) : brandOf(x.brand);
    return pic(p ? p.colour : b ? b.colour : '#6b7470', p ? p.short : b ? b.short : '?', b ? b.word : x.brand ? x.brand.toUpperCase().slice(0, 12) : '');
  }
  function violin() { var d = data(); return d.instruments.filter(function (i) { return i.isDefault; })[0]; }   /* one violin is tracked (Trix) */
  function retire() {   /* retiredAt follows the installs (kept in the record as the spec's model has it) */
    D.installs.forEach(function (x) { x.retiredAt = F.retiredAt(x, D.installs); });
  }

  /* ---- the page ---- */
  /* practice = the daily practice time the app already keeps (violin-usage, the Settings > Practice time chart: a
     tool running, Trix 2026-12-05), one entry per day */
  function practice(vid) {
    var u = null, out = [];
    try { if (APP.usage) APP.usage.days(); } catch (e) {}   /* saves the seconds not yet written */
    try { u = JSON.parse(localStorage.getItem('violin-usage')); } catch (e) {}
    if (u && typeof u === 'object') Object.keys(u).forEach(function (k) {
      var p = k.split('-'), v = +u[k];
      if (v > 0 && p.length === 3) out.push({ instrumentId: vid, startedAt: new Date(+p[0], p[1] - 1, +p[2], 12).getTime(), durationMinutes: v / 60 });
    });
    return out;
  }
  /* nothing logged yet: a full set assumed put on the first day the app was opened (Trix), not stored */
  function assumed(vid) { return { id: 'assumed', instrumentId: vid, strings: ALL.slice(), when: 'unknown', assumed: true, installedAt: data().firstOpened, brand: '', name: '' }; }
  function render() {
    var d = data(), t = today(), html = '';
    [violin()].forEach(function (i) {
      var sess = practice(i.id), mine = d.installs.filter(function (x) { return x.instrumentId === i.id; });
      var cur = F.current(d.installs, i.id), gap = ALL.filter(function (st) { return !cur[st]; }), as = assumed(i.id);
      as.strings = gap;   /* a string with nothing logged (none yet, or its entry deleted from history): assumed from first use, never "Missing" (Trix) */
      var f = F.forecast({ instrumentId: i.id, installs: gap.length ? [as].concat(d.installs) : d.installs, sessions: sess, settings: d.settings, today: t, coreOf: coreOf });
      html += '<article class="st-card" data-id="' + i.id + '"><div class="st-head"><h4 translate="no">' + esc(instName(i)) + '</h4><span class="st-size" translate="no">' + esc(i.size) + '</span>';
      html += '</div>';
      if (f) {
        /* no overall badge, bar, hours or due line (Trix): each string's row has them */
        /* each string on its own (Trix): when it was changed, hours since, status and due date */
        html += '<ul class="st-each" translate="no">';
        ALL.forEach(function (st) {
          var p = f.parts.filter(function (q) { return q.strings.indexOf(st) >= 0; })[0];
          if (!p) { html += '<li class="st-tap" data-act="one" data-st="' + st + '" role="button" tabindex="0"><b class="st-one st-s' + st + '">' + st + '</b><span class="st-each-main"><span class="st-each-name">' + T('Missing') + '</span></span></li>'; return; }
          var x = p.install, nm = x.assumed ? T('Not logged yet') : esc(setName(x)) || T('Strings');
          var since = x.when === 'unknown' ? T('change date not known') : (zh() ? month(x.installedAt) + '换' : 'changed ' + month(x.installedAt));
          html += '<li class="st-tap" data-act="one" data-st="' + st + '" role="button" tabindex="0" aria-label="' + esc(zh() ? '编辑 ' + st + ' 弦' : 'Edit the ' + st + ' string') + '"><b class="st-one st-s' + st + '">' + st + '</b>' + (x.assumed ? '' : picFor(x))
            + '<span class="st-each-main"><span class="st-each-name">' + nm + '</span><span class="st-each-meta">' + since + ' · ' + '<span style="white-space:nowrap">' + (zh() ? '已练 ' + Math.round(p.hoursUsed) + ' 小时' : Math.round(p.hoursUsed) + ' h practised') + '</span>' + ' · ' + coreLabel(x, st) + '</span>'
            + '<span class="st-each-when">' + (zh() ? '约 ' + due(p.dueDate) + ' 该换' : 'Due around ' + due(p.dueDate)) + '</span></span>'
            + '<span class="st-each-due"><span class="st-badge st-' + p.status + '">' + T(p.status === 'fresh' ? 'Fresh' : p.status === 'wearing' ? 'Wearing' : 'Due') + '</span></span>'
            + '<span class="st-each-bar st-' + p.status + '"><i style="width:' + Math.min(100, Math.round(p.wear * 100)) + '%"></i></span></li>';
        });
        html += '</ul>';
        if (f.parts.some(function (q) { return q.install.assumed; })) html += '<p class="st-assumed">' + (gap.length === 4 ? (zh() ? '尚未记录：按首次使用本应用（' + date(d.firstOpened) + '）时装上的一整套琴弦计算。' : 'Not logged yet: counted as a full set put on when you first used the app (' + date(d.firstOpened) + ').')
          : (zh() ? '尚未记录的琴弦：按首次使用本应用（' + date(d.firstOpened) + '）时装上计算。' : 'Strings not logged yet: counted as put on when you first used the app (' + date(d.firstOpened) + ').')) + '</p>';
      } else html += '<p class="st-line" translate="no">' + T('No strings logged yet.') + '</p>';
      html += '<div class="st-actions" translate="no"><button type="button" class="st-btn" data-act="strings">' + T('Change strings') + '</button><button type="button" class="st-btn" data-act="inst">' + T('Edit') + '</button></div>';
      var hist = d.installs.filter(function (x) { return x.instrumentId === i.id; }).sort(function (a, b) { return a.installedAt < b.installedAt ? 1 : a.installedAt > b.installedAt ? -1 : (b.createdAt || 0) - (a.createdAt || 0); });
      if (hist.length) {
        html += '<details class="st-hist" translate="no"><summary>' + T('String history') + ' (' + hist.length + ')</summary><ul>';
        hist.forEach(function (x) {
          html += '<li><button type="button" class="st-item" data-act="install" data-x="' + x.id + '"><span class="st-chips">' + x.strings.map(function (s) { return '<b class="st-s' + s + '">' + s + '</b>'; }).join('') + '</span>'
            + '<span class="st-what">' + esc(setName(x)) + '</span><span class="st-when">' + when(x) + ' – ' + (x.retiredAt ? month(x.retiredAt) : T('On now')) + '</span></button></li>';
        });
        html += '</ul></details>';
      }
      html += '</article>';
    });
    $('stInsts').innerHTML = html;
    var vid = violin().id, ps = practice(vid), tot = F.totals(ps, t), cur = F.current(d.installs, vid), first = null;
    /* practice since the strings were changed (Trix): from the EARLIEST change among the strings now on (one string changed
       12 months ago and three last month = 12 months), its whole day counted; a string with nothing logged = first use */
    ALL.forEach(function (st) { var x = cur[st] || { installedAt: d.firstOpened, when: 'unknown' }; if (!first || x.installedAt < first.installedAt) first = x; });
    var from = first.installedAt, since = 0;
    ps.forEach(function (s) { var k = F.dayOf(s.startedAt); if (k >= from && k <= t) since += +s.durationMinutes || 0; });
    var on = first.when === 'unknown' ? (zh() ? '首次使用' : 'first use') : first.when === 'day' ? date(from) : month(from);
    $('stSinceT').textContent = zh() ? '换弦以来（自' + on + '起）' : 'Since the strings were changed (' + on + ')';
    $('stToday').textContent = mins(tot.today); $('stWeek').textContent = mins(tot.week); $('stSince').textContent = mins(since); $('stAvg').textContent = mins(tot.avg28);
  }

  /* ---- the window for adding and editing ---- */
  var dlg = $('stDlg'), form = $('stDlgCard'), opener = null, onSave = null, onDel = null, armed = false;
  function field(label, inner) { return '<label class="st-f"><span>' + T(label) + '</span>' + inner + '</label>'; }
  function open(title, body, save, del, delLabel) {
    opener = document.activeElement;
    $('stDlgTitle').textContent = T(title);
    $('stDlgBody').innerHTML = body + '<p class="st-err" id="stErr" role="alert"></p>';
    $('stDlgCancel').textContent = zh() ? '取消' : 'Cancel';
    $('stDlgSave').textContent = zh() ? '保存' : 'Save';
    var db = $('stDlgDel'); db.hidden = !del; armed = false; db.textContent = T(delLabel || 'Delete this entry'); db.classList.remove('armed');
    onSave = save; onDel = del;
    dlg.hidden = false;
    window.addEventListener('keydown', onKey, true);
    try { form.focus({ preventScroll: true }); } catch (e) {}
  }
  function close() {
    dlg.hidden = true; onSave = onDel = null;
    window.removeEventListener('keydown', onKey, true);
    try { if (opener && document.contains(opener)) opener.focus(); else $('stPage').querySelector('button').focus(); } catch (e) {}
  }
  function onKey(e) {
    if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); close(); }
    else if (e.key === 'Tab') {
      var els = Array.prototype.filter.call(form.querySelectorAll('input, select, textarea, button'), function (x) { return !x.disabled && x.getClientRects().length; });
      var i = els.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); els[els.length - 1].focus(); }
      else if (!e.shiftKey && i === els.length - 1) { e.preventDefault(); els[0].focus(); }
      e.stopPropagation();
    }
  }
  function err(msg) { $('stErr').textContent = T(msg); }
  form.addEventListener('submit', function (e) { e.preventDefault(); if (onSave && onSave() !== false) { save(); close(); render(); } });
  $('stDlgCancel').addEventListener('click', close);
  dlg.addEventListener('click', function (e) { if (e.target === dlg) close(); });
  $('stDlgDel').addEventListener('click', function () {   /* a second tap deletes: no window on a window */
    var b = $('stDlgDel');
    if (!armed) { armed = true; b.classList.add('armed'); b.textContent = T('Tap again to delete'); return; }
    if (onDel) onDel(); save(); close(); render();
  });
  function val(id) { var el = $(id); return el ? el.value.trim() : ''; }

  /* "Last string change" lives on the violin (Trix): it dates the newest change still on the violin, or, with nothing
     logged, records a full set from that month. Change strings itself logs a change made today. */
  function whenSelect(x) {
    var cur = x && x.when !== 'unknown' ? x.installedAt.slice(0, 7) : '', opts = [], now = new Date();
    for (var m = 0; m < 25; m++) opts.push(F.dayKey(new Date(now.getFullYear(), now.getMonth() - m, 1)).slice(0, 7));
    if (cur && opts.indexOf(cur) < 0) opts.push(cur);   /* an older month already saved stays choosable */
    return '<select id="stfWhen"><option value="unknown">' + T('Don’t remember') + '</option>' + opts.map(function (k) { return '<option value="' + k + '"' + (k === cur ? ' selected' : '') + '>' + month(k + '-01') + '</option>'; }).join('') + '</select>';
  }
  function editInstrument(i) {
    open('Edit violin',
      field('Name', '<input id="stfName" maxlength="40" autocomplete="off" value="' + esc(i.name) + '" placeholder="' + esc(T('My violin')) + '">')
      + field('Size', '<select id="stfSize">' + SIZES.map(function (s) { return '<option' + (i.size === s ? ' selected' : '') + '>' + s + '</option>'; }).join('') + '</select>'),   /* no Notes (Trix) */
      function () { i.name = val('stfName'); i.size = $('stfSize').value; }, null);
  }
  /* the brand and set picker, shared by Change strings, a history entry and one string */
  function picker() {
    return '<div class="st-f"><span id="stfBrandL">' + T('Brand (optional)') + '</span><div class="st-tiles" id="stfBrands" role="radiogroup" aria-labelledby="stfBrandL">'
      + CAT.brands.map(function (b) { return tile('brand', b.brand, pic(b.colour, b.short, b.word), b.brand); }).join('') + tile('brand', 'other', pic('#6b7470', '?'), T('Other')) + '</div>'
      + '<input id="stfBrand" maxlength="40" autocomplete="off" placeholder="' + esc(T('Brand')) + '" aria-label="' + esc(T('Brand')) + '" hidden></div>'
      + '<div class="st-f" id="stfSetF" hidden><span id="stfSetL">' + T('Set (optional)') + '</span><div class="st-tiles" id="stfSets" role="radiogroup" aria-labelledby="stfSetL"></div>'
      + '<input id="stfSet" maxlength="60" autocomplete="off" placeholder="' + esc(T('Set name')) + '" aria-label="' + esc(T('Set name')) + '" hidden></div>'
      + '<div class="st-f" id="stfCoreF"><label for="stfCore">' + T('String type (optional)') + '</label><select id="stfCore"><option value="">' + T('Not sure') + '</option>'
      + ['synthetic', 'steel', 'gut'].map(function (c) { return '<option value="' + c + '">' + T(c) + '</option>'; }).join('') + '</select></div>';   /* for a set the app doesn't know; a known set has its own */
  }
  function pickerFrom(x) {
    var p0 = x && x.productId && prod(x.productId);
    selBrand = p0 ? p0.brand : x && (x.other || (x.brand && !brandOf(x.brand))) ? 'other' : x && x.brand ? x.brand : '';
    selSet = p0 ? p0.id : x && selBrand && selBrand !== 'other' && (x.setOther || x.name) ? 'other' : '';
    $('stfBrand').value = x && selBrand === 'other' ? x.brand || '' : '';
    $('stfSet').value = x && (selSet === 'other' || selBrand === 'other') ? x.name || '' : '';
    $('stfCore').value = x && !p0 && x.core ? x.core : '';
    sync();
  }
  function pickerTo(y) {
    var pp = selSet && selSet !== 'other' ? prod(selSet) : null;
    if (pp) { y.productId = pp.id; y.brand = pp.brand; y.name = pp.line; y.core = null; }
    else { y.productId = null; y.brand = selBrand === 'other' ? val('stfBrand') : selBrand; y.name = selBrand ? val('stfSet') : ''; y.core = $('stfCore').value || null; }
    y.other = selBrand === 'other'; y.setOther = !pp && !!selBrand && selBrand !== 'other' && selSet === 'other';   /* kept even with no name typed */
  }
  /* one string (Trix): tap its row to set its brand / set and its last change. A set shared with other strings is split,
     so only this string changes; with nothing logged yet the assumed full set is saved first. */
  function editOne(vid, st) {
    var d = data(), x = F.current(d.installs, vid)[st] || null, logged = d.installs.some(function (o) { return o.instrumentId === vid; });
    var shown = x || assumed(vid);   /* nothing logged for this string: show what its row shows */
    open(zh() ? st + ' 弦' : st + ' string', field('Last string change', whenSelect(shown)) + picker(), function () {
      var w0 = $('stfWhen').value, tmp = {}, base = shown || {}; pickerTo(tmp);
      if (shown && w0 === (base.when === 'unknown' ? 'unknown' : base.installedAt.slice(0, 7)) && tmp.brand === (base.brand || '') && tmp.name === (base.name || '') && tmp.productId === (base.productId || null) && tmp.other === !!base.other && tmp.setOther === !!base.setOther && tmp.core === (base.core || null)) return;   /* nothing changed: nothing written */
      if (!logged) { x = assumed(vid); delete x.assumed; x.id = uid(); x.productId = null; x.note = ''; x.retiredAt = null; x.createdAt = Date.now(); d.installs.push(x); }
      var y = x;
      if (x && x.strings.length > 1) {   /* split: this string gets its own record, the rest keep theirs */
        x.strings = x.strings.filter(function (s) { return s !== st; });
        y = JSON.parse(JSON.stringify(x)); y.id = uid(); d.installs.push(y);
      }
      if (!y) { y = { id: uid(), instrumentId: vid, productId: null, brand: '', name: '', note: '', retiredAt: null, createdAt: Date.now(), installedAt: d.firstOpened, when: 'unknown' }; d.installs.push(y); }
      y.strings = [st];
      var w = $('stfWhen').value, was = x ? (x.when === 'unknown' ? 'unknown' : x.installedAt.slice(0, 7)) : '';
      if (w !== was) {   /* unchanged: a change logged on its day keeps that day */
        if (w === 'unknown') { y.installedAt = d.firstOpened; y.when = 'unknown'; }
        else { y.installedAt = w + '-01'; y.when = 'month'; }
      }
      pickerTo(y);
      retire();
    }, null);
    pickerFrom(shown && !shown.assumed ? shown : null);
  }
  function editStrings(instrumentId, x) {
    var d = data(), on = x ? x.strings : ALL, t = today();
    open(x ? 'Edit strings' : 'Change strings',
      (x ? '<div class="st-f st-ro"><span>' + T('Changed') + '</span><output id="stfDate">' + (x.when === 'unknown' ? T('Don’t remember') : x.when === 'day' ? date(x.installedAt) : month(x.installedAt)) + '</output></div>' : '')   /* read only in a history entry (Trix); set on the string's row */
      + '<fieldset class="st-pick"><legend>' + T('Which strings') + '</legend>' + ALL.map(function (s) { return '<label class="st-s' + s + '"><input type="checkbox" value="' + s + '"' + (on.indexOf(s) >= 0 ? ' checked' : '') + '><b>' + s + '</b></label>'; }).join('') + '</fieldset>'
      + picker()
      + field('Note (optional)', '<input id="stfNote" maxlength="200" autocomplete="off" value="' + esc(x ? x.note : '') + '">'),
      function () {
        var strs = ALL.filter(function (s) { var c = form.querySelector('.st-pick input[value="' + s + '"]'); return c && c.checked; });
        if (!strs.length) { err('Pick at least one string.'); return false; }
        var y = x || { id: uid(), instrumentId: instrumentId, productId: null, retiredAt: null, createdAt: Date.now() };
        /* a month counts from its 1st; "Don't remember" from the first time the app was opened (Trix); both set on a string's row */
        if (!x) { y.installedAt = t; y.when = 'day'; }   /* changed today; an older date is set on the string's row (Trix) */
        pickerTo(y);
        y.strings = strs; y.note = val('stfNote');
        if (!x) d.installs.push(y);
        retire();
      },
      x ? function () { d.installs = d.installs.filter(function (o) { return o !== x; }); retire(); } : null);
    pickerFrom(x);   /* brand, then set, each a row of pictures; Other asks for the name */
  }
  var selBrand = '', selSet = '';
  function tile(kind, v, art, label) { return '<button type="button" class="st-tile" role="radio" aria-checked="false" data-' + kind + '="' + esc(v) + '">' + art + '<span>' + esc(label) + '</span></button>'; }
  function sync() {
    Array.prototype.forEach.call($('stfBrands').children, function (b) { b.setAttribute('aria-checked', b.dataset.brand === selBrand ? 'true' : 'false'); });
    $('stfBrand').hidden = selBrand !== 'other';
    $('stfSetF').hidden = !selBrand;
    var list = selBrand && selBrand !== 'other' ? CAT.sets.filter(function (p) { return p.brand === selBrand; }) : [], b = brandOf(selBrand);
    $('stfSets').hidden = !list.length;
    $('stfSets').innerHTML = list.map(function (p) { return tile('set', p.id, pic(p.colour, p.short, b.word), p.line); }).join('') + (list.length ? tile('set', 'other', pic('#6b7470', '?'), T('Other')) : '');
    Array.prototype.forEach.call($('stfSets').children, function (t) { t.setAttribute('aria-checked', t.dataset.set === selSet ? 'true' : 'false'); });
    $('stfSet').hidden = !(selBrand === 'other' || selSet === 'other');
    $('stfCoreF').hidden = !!(selSet && selSet !== 'other');   /* a catalogue set: its type is known */
  }
  form.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('.st-tile'); if (!t) return;
    if (t.dataset.brand !== undefined) { var nb = t.dataset.brand === selBrand ? '' : t.dataset.brand; if (nb !== selBrand) { selSet = ''; $('stfBrand').value = ''; $('stfSet').value = ''; } selBrand = nb; }   /* a second tap clears it; another brand starts empty */
    else selSet = t.dataset.set === selSet ? '' : t.dataset.set;
    sync();
    if (!$('stfBrand').hidden && t.dataset.brand === 'other') $('stfBrand').focus(); else if (!$('stfSet').hidden && t.dataset.set === 'other') $('stfSet').focus();
  });
  $('stPage').addEventListener('keydown', function (e) {   /* a string row is a button: Enter or Space opens it */
    if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('st-tap')) { e.preventDefault(); e.target.click(); }
  });
  $('stPage').addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-act]'); if (!b) return;
    var card = b.closest('.st-card'), id = card && card.dataset.id, d = data(), x = b.dataset.x;
    if (b.dataset.act === 'strings') editStrings(id, null);
    else if (b.dataset.act === 'inst') editInstrument(inst(id));
    else if (b.dataset.act === 'one') editOne(id, b.dataset.st);
    else if (b.dataset.act === 'install') editStrings(id, d.installs.filter(function (o) { return o.id === x; })[0]);
  });

  document.addEventListener('i18n', function () { if (D) render(); });
  load();   /* at start-up, whatever tool opens: records the first time the app was opened (Trix) */

  var visible = false;
  APP.views.strings = {
    show: function () { load(); visible = true; render(); },
    hide: function () { visible = false; if (!dlg.hidden) close(); }
  };
  /* tests */
  APP.strings = {
    data: function () { return data(); },
    reload: function () { load(); if (visible) render(); }
  };
})();
