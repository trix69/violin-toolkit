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
    'No strings logged yet.': '还没有记录琴弦。', 'Log strings': '记录琴弦', 'Change strings': '更换琴弦', 'Edit': '编辑',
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
    'Other': '其他', 'Brand': '品牌', 'Set (optional)': '型号（可不填）', 'Set name': '型号名称'
  };
  function T(s) { return zh() && Z[s] ? Z[s] : s; }
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function date(k) { var p = k.split('-'); return zh() ? +p[0] + '年' + +p[1] + '月' + +p[2] + '日' : +p[2] + ' ' + MON[p[1] - 1] + ' ' + p[0]; }
  function mins(m) {   /* 45 min, 1 h 5 min / 45 分钟, 1 小时 5 分钟 */
    m = Math.round(m); var h = Math.floor(m / 60), r = m % 60, z = zh();
    if (h < 1) return m + (z ? ' 分钟' : ' min');
    return h + (z ? ' 小时' : ' h') + (r ? ' ' + r + (z ? ' 分钟' : ' min') : '');
  }
  function month(k) { var p = k.split('-'); return p[1] + '/' + p[0]; }   /* MM/YYYY in both languages (Trix) */
  function due(k) { var p = k.split('-'); return zh() ? +p[0] + '年' + +p[1] + '月' : ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][p[1] - 1] + ' ' + p[0]; }
  function when(x) { return x.when === 'unknown' ? T('Don’t remember') : month(x.installedAt); }
  function hrs(x) { var v = Math.round(x * 10) / 10; return (v % 1 ? v.toFixed(1) : String(v)) + (zh() ? ' 小时' : ' h'); }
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
  function setName(x) { return [x.brand, x.name].filter(Boolean).join(' '); }
  /* the catalogue (src/strings-catalogue.json, built in as STRCAT) and its pictures: drawn here, an envelope with a coiled
     string and the set's short name, in a colour we chose per brand (no makers' photos or artwork) */
  var CAT = window.STRCAT || { brands: [], sets: [] };
  function prod(id) { return CAT.sets.filter(function (p) { return p.id === id; })[0]; }
  function brandOf(name) { return CAT.brands.filter(function (b) { return b.brand === name; })[0]; }
  function pic(colour, label) {
    return '<svg class="st-pic" viewBox="0 0 40 48" aria-hidden="true"><rect x="1" y="1" width="38" height="46" rx="5" fill="' + colour + '"/>'
      + '<path d="M1 14 20 24 39 14" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="1.5"/>'
      + '<circle cx="20" cy="22" r="8.5" fill="none" stroke="#fff" stroke-width="1.6"/><circle cx="20" cy="22" r="5" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="1.2"/>'
      + '<text x="20" y="42.5" text-anchor="middle" fill="#fff" font-size="9" font-weight="700" font-family="system-ui, sans-serif">' + esc(label) + '</text></svg>';
  }
  function picFor(x) {   /* a logged set: its catalogue picture, its brand's colour, or grey */
    var p = x.productId && prod(x.productId), b = p ? brandOf(p.brand) : brandOf(x.brand);
    return pic(b ? b.colour : '#6b7470', p ? p.short : b ? b.short : '?');
  }
  function violin() { var d = data(); return d.instruments.filter(function (i) { return i.isDefault; })[0]; }   /* one violin is tracked (Trix) */
  function retire() {   /* retiredAt follows the installs (kept in the record as the spec's model has it) */
    D.installs.forEach(function (x) { x.retiredAt = F.retiredAt(x, D.installs); });
  }

  /* ---- the page ---- */
  var shown = 10;
  function render() {
    var d = data(), t = today(), html = '';
    [violin()].forEach(function (i) {
      var f = F.forecast({ instrumentId: i.id, installs: d.installs, sessions: d.sessions, settings: d.settings, today: t });
      html += '<article class="st-card" data-id="' + i.id + '"><div class="st-head"><h4 translate="no">' + esc(instName(i)) + '</h4><span class="st-size" translate="no">' + esc(i.size) + '</span>';
      if (f) html += '<span class="st-badge st-' + f.status + '" translate="no">' + T(f.status === 'fresh' ? 'Fresh' : f.status === 'wearing' ? 'Wearing' : 'Due') + '</span>';
      html += '</div>';
      if (f) {
        var pct = Math.round(f.wear * 100);
        html += '<div class="st-bar st-' + f.status + '" role="img" aria-label="' + esc(zh() ? '磨损 ' + Math.min(pct, 999) + '%' : Math.min(pct, 999) + '% worn') + '" translate="no"><i style="width:' + Math.min(100, pct) + '%"></i></div>'
          + '<p class="st-line" translate="no">' + (zh() ? '已练 ' + hrs(f.hoursUsed) : hrs(f.hoursUsed) + ' practised') + ' · ' + (f.worst.install.when === 'unknown'
            ? (zh() ? '换弦日期不详，从首次使用（' + date(d.firstOpened) + '）算起' : 'change date not known, counted from first use (' + date(d.firstOpened) + ')')
            : (zh() ? '已装 ' + f.worst.daysOn + ' 天' : 'on for ' + f.worst.daysOn + (f.worst.daysOn === 1 ? ' day' : ' days'))) + '</p>'
          + '<p class="st-due" translate="no">' + (zh() ? '预计 ' + due(f.dueDate) + ' 左右该换' : 'Due around ' + due(f.dueDate)) + '</p><ul class="st-on" translate="no">';
        f.parts.forEach(function (p) {
          html += '<li>' + picFor(p.install) + '<span class="st-chips">' + p.strings.map(function (s) { return '<b class="st-s' + s + '">' + s + '</b>'; }).join('') + '</span><span>' + [esc(setName(p.install)), p.install.when === 'unknown' ? T('change date not known') : (zh() ? month(p.install.installedAt) + ' 装上' : 'since ' + month(p.install.installedAt))].filter(Boolean).join(' · ') + '</span></li>';
        });
        if (f.missing.length) html += '<li><span class="st-chips">' + f.missing.map(function (s) { return '<b class="st-s' + s + '">' + s + '</b>'; }).join('') + '</span><span>' + T('Missing') + '</span></li>';
        html += '</ul>';
      } else html += '<p class="st-line" translate="no">' + T('No strings logged yet.') + '</p>';
      html += '<div class="st-actions" translate="no"><button type="button" class="st-btn" data-act="strings">' + T(f ? 'Change strings' : 'Log strings') + '</button><button type="button" class="st-btn" data-act="inst">' + T('Edit') + '</button></div>';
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
    var tot = F.totals(d.sessions, t);
    $('stToday').textContent = mins(tot.today); $('stWeek').textContent = mins(tot.week); $('stAvg').textContent = mins(tot.avg28);
    var list = d.sessions.slice().sort(function (a, b) { return b.startedAt - a.startedAt; }), sh = '';
    list.slice(0, shown).forEach(function (s) {
      var k = F.dayOf(s.startedAt);
      sh += '<li><button type="button" class="st-item" data-act="session" data-x="' + s.id + '"><span class="st-what">' + (k === t ? T('Today') : date(k)) + '</span>'
        + '<span class="st-when">' + T(s.source === 'tuner' ? 'Tuner' : s.source === 'metronome' ? 'Metronome' : 'Added by hand') + '</span><span class="st-min">' + mins(s.durationMinutes) + '</span></button></li>';
    });
    $('stSess').innerHTML = sh || '<li class="st-none">' + T('No practice logged yet.') + '</li>';
    $('stMore').hidden = list.length <= shown;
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

  function editInstrument(i) {
    open('Edit violin',
      field('Name', '<input id="stfName" maxlength="40" autocomplete="off" value="' + esc(i.name) + '" placeholder="' + esc(T('My violin')) + '">')
      + field('Size', '<select id="stfSize">' + SIZES.map(function (s) { return '<option' + (i.size === s ? ' selected' : '') + '>' + s + '</option>'; }).join('') + '</select>')
      + field('Notes', '<textarea id="stfNotes" maxlength="300" rows="2">' + esc(i.notes) + '</textarea>'),
      function () { i.name = val('stfName'); i.size = $('stfSize').value; i.notes = val('stfNotes'); }, null);
  }
  function editStrings(instrumentId, x) {
    var d = data(), on = x ? x.strings : ALL, t = today(), opts = [], now = new Date(), cur = x && x.when !== 'unknown' ? x.installedAt.slice(0, 7) : '';
    for (var m = 0; m < 25; m++) { var dd = new Date(now.getFullYear(), now.getMonth() - m, 1); opts.push(F.dayKey(dd).slice(0, 7)); }
    if (cur && opts.indexOf(cur) < 0) opts.push(cur);   /* an older month already saved stays choosable */
    open(x ? 'Edit strings' : 'Change strings',
      '<fieldset class="st-pick"><legend>' + T('Which strings') + '</legend>' + ALL.map(function (s) { return '<label class="st-s' + s + '"><input type="checkbox" value="' + s + '"' + (on.indexOf(s) >= 0 ? ' checked' : '') + '><b>' + s + '</b></label>'; }).join('') + '</fieldset>'
      + field('Last string change', '<select id="stfWhen"><option value="unknown">' + T('Don’t remember') + '</option>' + opts.map(function (k) { return '<option value="' + k + '"' + (k === cur ? ' selected' : '') + '>' + month(k + '-01') + '</option>'; }).join('') + '</select>')
      + '<div class="st-f"><span id="stfBrandL">' + T('Brand (optional)') + '</span><div class="st-tiles" id="stfBrands" role="radiogroup" aria-labelledby="stfBrandL">'
      + CAT.brands.map(function (b) { return tile('brand', b.brand, pic(b.colour, b.short), b.brand); }).join('') + tile('brand', 'other', pic('#6b7470', '?'), T('Other')) + '</div>'
      + '<input id="stfBrand" maxlength="40" autocomplete="off" placeholder="' + esc(T('Brand')) + '" aria-label="' + esc(T('Brand')) + '" hidden></div>'
      + '<div class="st-f" id="stfSetF" hidden><span id="stfSetL">' + T('Set (optional)') + '</span><div class="st-tiles" id="stfSets" role="radiogroup" aria-labelledby="stfSetL"></div>'
      + '<input id="stfSet" maxlength="60" autocomplete="off" placeholder="' + esc(T('Set name')) + '" aria-label="' + esc(T('Set name')) + '" hidden></div>'
      + field('Note (optional)', '<input id="stfNote" maxlength="200" autocomplete="off" value="' + esc(x ? x.note : '') + '">'),
      function () {
        var strs = ALL.filter(function (s) { var c = form.querySelector('.st-pick input[value="' + s + '"]'); return c && c.checked; }), w = $('stfWhen').value;
        if (!strs.length) { err('Pick at least one string.'); return false; }
        var y = x || { id: uid(), instrumentId: instrumentId, productId: null, retiredAt: null, createdAt: Date.now() };
        /* a month counts from its 1st; "Don't remember" from the first time the app was opened (Trix) */
        if (w === 'unknown') { y.installedAt = d.firstOpened; y.when = 'unknown'; }
        else { y.installedAt = w + '-01'; y.when = 'month'; }
        var pp = selSet && selSet !== 'other' ? prod(selSet) : null;
        if (pp) { y.productId = pp.id; y.brand = pp.brand; y.name = pp.line; }
        else { y.productId = null; y.brand = selBrand === 'other' ? val('stfBrand') : selBrand; y.name = selBrand ? val('stfSet') : ''; }
        y.strings = strs; y.note = val('stfNote');
        if (!x) d.installs.push(y);
        retire();
      },
      x ? function () { d.installs = d.installs.filter(function (o) { return o !== x; }); retire(); } : null);
    /* brand, then set, each a row of pictures; Other asks for the name */
    var p0 = x && x.productId && prod(x.productId);
    selBrand = p0 ? p0.brand : x && x.brand ? (brandOf(x.brand) ? x.brand : 'other') : '';
    selSet = p0 ? p0.id : x && x.brand && x.name ? 'other' : '';
    $('stfBrand').value = x && selBrand === 'other' ? x.brand : '';
    $('stfSet').value = x && selSet === 'other' ? x.name : '';
    sync();
  }
  var selBrand = '', selSet = '';
  function tile(kind, v, art, label) { return '<button type="button" class="st-tile" role="radio" aria-checked="false" data-' + kind + '="' + esc(v) + '">' + art + '<span>' + esc(label) + '</span></button>'; }
  function sync() {
    Array.prototype.forEach.call($('stfBrands').children, function (b) { b.setAttribute('aria-checked', b.dataset.brand === selBrand ? 'true' : 'false'); });
    $('stfBrand').hidden = selBrand !== 'other';
    $('stfSetF').hidden = !selBrand;
    var list = selBrand && selBrand !== 'other' ? CAT.sets.filter(function (p) { return p.brand === selBrand; }) : [], b = brandOf(selBrand);
    $('stfSets').hidden = !list.length;
    $('stfSets').innerHTML = list.map(function (p) { return tile('set', p.id, pic(b.colour, p.short), p.line); }).join('') + (list.length ? tile('set', 'other', pic('#6b7470', '?'), T('Other')) : '');
    Array.prototype.forEach.call($('stfSets').children, function (t) { t.setAttribute('aria-checked', t.dataset.set === selSet ? 'true' : 'false'); });
    $('stfSet').hidden = !(selBrand === 'other' || selSet === 'other');
  }
  form.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('.st-tile'); if (!t) return;
    if (t.dataset.brand !== undefined) { var nb = t.dataset.brand === selBrand ? '' : t.dataset.brand; if (nb !== selBrand) selSet = ''; selBrand = nb; }   /* a second tap clears it */
    else selSet = t.dataset.set === selSet ? '' : t.dataset.set;
    sync();
    if (!$('stfBrand').hidden && t.dataset.brand === 'other') $('stfBrand').focus(); else if (!$('stfSet').hidden && t.dataset.set === 'other') $('stfSet').focus();
  });
  function editSession(s) {
    var d = data(), t = today(), def = violin();
    var k = s ? F.dayOf(s.startedAt) : t;
    open(s ? 'Edit practice' : 'Add practice',
      field('Date', '<input type="date" id="stfDay" max="' + t + '" value="' + k + '">')
      + field('Minutes', '<input type="number" id="stfMin" inputmode="numeric" min="1" max="600" step="1" value="' + (s ? Math.round(s.durationMinutes) : 20) + '">'),
      function () {
        var day = $('stfDay').value, m = +$('stfMin').value;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day > today()) { err('Pick a date that isn’t in the future.'); return false; }
        if (!(m >= 1 && m <= 600)) { err('Enter minutes from 1 to 600.'); return false; }
        var p = day.split('-'), now = new Date(), when = day === F.dayOf(now) ? now.getTime() - m * 60000 : new Date(+p[0], p[1] - 1, +p[2], 12).getTime();
        if (day === F.dayOf(now) && F.dayOf(when) !== day) when = new Date(+p[0], p[1] - 1, +p[2], 0, 1).getTime();
        var y = s || { id: uid(), source: 'manual' };
        y.instrumentId = def.id; y.durationMinutes = m;
        if (!s || F.dayOf(s.startedAt) !== day) y.startedAt = when;   /* the same day keeps its time */
        if (!s) d.sessions.push(y);
      },
      s ? function () { d.sessions = d.sessions.filter(function (o) { return o !== s; }); } : null);
  }

  $('stPage').addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-act]'); if (!b) return;
    var card = b.closest('.st-card'), id = card && card.dataset.id, d = data(), x = b.dataset.x;
    if (b.dataset.act === 'strings') editStrings(id, null);
    else if (b.dataset.act === 'inst') editInstrument(inst(id));
    else if (b.dataset.act === 'install') editStrings(id, d.installs.filter(function (o) { return o.id === x; })[0]);
    else if (b.dataset.act === 'session') editSession(d.sessions.filter(function (o) { return o.id === x; })[0]);
  });
  $('stMore').addEventListener('click', function () { shown += 20; render(); });

  document.addEventListener('i18n', function () { if (D) render(); });
  load();   /* at start-up, whatever tool opens: records the first time the app was opened (Trix) */

  var visible = false;
  APP.views.strings = {
    show: function () { load(); visible = true; render(); },
    hide: function () { visible = false; if (!dlg.hidden) close(); }
  };
  /* for the automatic logger (milestone 2) and tests */
  APP.strings = {
    data: function () { return data(); },
    addSession: function (s) { var d = load(); s.id = s.id || uid(); s.instrumentId = s.instrumentId || d.instruments.filter(function (i) { return i.isDefault; })[0].id; d.sessions.push(s); save(); if (visible) render(); return s; },
    reload: function () { load(); if (visible) render(); }
  };
})();
