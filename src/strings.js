(function () {
  /* String Tracker (Trix, 2026-12-05; like Strava's gear: the violin is the bike, a string set the shoes, practice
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
    'Add instrument': '添加乐器', 'Edit instrument': '编辑乐器', 'Name': '名称', 'Size': '尺寸', 'Notes': '备注',
    'Delete instrument': '删除乐器', 'Delete it, with its strings and practice?': '连同琴弦和练习记录一起删除？',
    'Which strings': '更换的琴弦', 'Brand': '品牌', 'Set name': '琴弦型号', 'Put on': '装上日期', 'Note': '备注',
    'Edit strings': '编辑琴弦记录', 'Delete this entry': '删除这条记录', 'Tap again to delete': '再按一次即删除',
    'Add practice': '添加练习', 'Edit practice': '编辑练习', 'Instrument': '乐器', 'Date': '日期', 'Minutes': '分钟',
    'Tuner': '调音器', 'Metronome': '节拍器', 'Added by hand': '手动添加', 'No practice logged yet.': '还没有练习记录。',
    'Pick at least one string.': '请至少选一根弦。', 'Enter minutes from 1 to 600.': '请输入 1 到 600 分钟。',
    'Pick a date that isn’t in the future.': '日期不能晚于今天。', 'Type a brand or a set name.': '请填写品牌或型号。',
    'Today': '今天', 'Unknown strings': '未注明的琴弦', 'Missing': '未记录'
  };
  function T(s) { return zh() && Z[s] ? Z[s] : s; }
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function date(k) { var p = k.split('-'); return zh() ? +p[0] + '年' + +p[1] + '月' + +p[2] + '日' : +p[2] + ' ' + MON[p[1] - 1] + ' ' + p[0]; }
  function mins(m) {   /* 45 min, 1 h 5 min / 45 分钟, 1 小时 5 分钟 */
    m = Math.round(m); var h = Math.floor(m / 60), r = m % 60, z = zh();
    if (h < 1) return m + (z ? ' 分钟' : ' min');
    return h + (z ? ' 小时' : ' h') + (r ? ' ' + r + (z ? ' 分钟' : ' min') : '');
  }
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
      sessions: Array.isArray(o.sessions) ? o.sessions : [], settings: F.settings(o.settings) };
    if (!D.instruments.length) D.instruments.push({ id: uid(), name: '', size: '4/4', notes: '', isDefault: true, createdAt: Date.now() });   /* one default on first use */
    if (!D.instruments.some(function (i) { return i.isDefault; })) D.instruments[0].isDefault = true;
    return D;
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(D)); } catch (e) {} }
  function data() { return D || load(); }
  function inst(id) { return data().instruments.filter(function (i) { return i.id === id; })[0]; }
  function instName(i) { return i && i.name ? i.name : T('My violin'); }
  function setName(x) { var s = [x.brand, x.name].filter(Boolean).join(' '); return s || T('Unknown strings'); }
  function retire() {   /* retiredAt follows the installs (kept in the record as the spec's model has it) */
    D.installs.forEach(function (x) { x.retiredAt = F.retiredAt(x, D.installs); });
  }

  /* ---- the page ---- */
  var shown = 10;
  function render() {
    var d = data(), t = today(), html = '';
    d.instruments.forEach(function (i) {
      var f = F.forecast({ instrumentId: i.id, installs: d.installs, sessions: d.sessions, settings: d.settings, today: t });
      html += '<article class="st-card" data-id="' + i.id + '"><div class="st-head"><h4 translate="no">' + esc(instName(i)) + '</h4><span class="st-size" translate="no">' + esc(i.size) + '</span>';
      if (f) html += '<span class="st-badge st-' + f.status + '" translate="no">' + T(f.status === 'fresh' ? 'Fresh' : f.status === 'wearing' ? 'Wearing' : 'Due') + '</span>';
      html += '</div>';
      if (f) {
        var pct = Math.round(f.wear * 100);
        html += '<div class="st-bar st-' + f.status + '" role="img" aria-label="' + esc(zh() ? '磨损 ' + Math.min(pct, 999) + '%' : Math.min(pct, 999) + '% worn') + '" translate="no"><i style="width:' + Math.min(100, pct) + '%"></i></div>'
          + '<p class="st-line" translate="no">' + (zh() ? '已用 ' + hrs(f.hoursUsed) + '，共 ' + hrs(d.settings.stringLifeHours) + ' · 已装 ' + f.worst.daysOn + ' 天' : hrs(f.hoursUsed) + ' of ' + hrs(d.settings.stringLifeHours) + ' · on for ' + f.worst.daysOn + (f.worst.daysOn === 1 ? ' day' : ' days')) + '</p>'
          + '<p class="st-due" translate="no">' + (zh() ? '预计 ' + date(f.dueDate) + ' 左右该换' : 'Due around ' + date(f.dueDate)) + '</p><ul class="st-on" translate="no">';
        f.parts.forEach(function (p) {
          html += '<li><span class="st-chips">' + p.strings.map(function (s) { return '<b class="st-s' + s + '">' + s + '</b>'; }).join('') + '</span><span>' + esc(setName(p.install)) + ' · ' + (zh() ? date(p.install.installedAt) + ' 装上' : 'since ' + date(p.install.installedAt)) + '</span></li>';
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
            + '<span class="st-what">' + esc(setName(x)) + '</span><span class="st-when">' + date(x.installedAt) + ' – ' + (x.retiredAt ? date(x.retiredAt) : T('On now')) + '</span></button></li>';
        });
        html += '</ul></details>';
      }
      html += '</article>';
    });
    $('stInsts').innerHTML = html;
    var tot = F.totals(d.sessions, t);
    $('stToday').textContent = mins(tot.today); $('stWeek').textContent = mins(tot.week); $('stAvg').textContent = mins(tot.avg28);
    var list = d.sessions.slice().sort(function (a, b) { return b.startedAt - a.startedAt; }), many = d.instruments.length > 1, sh = '';
    list.slice(0, shown).forEach(function (s) {
      var k = F.dayOf(s.startedAt);
      sh += '<li><button type="button" class="st-item" data-act="session" data-x="' + s.id + '"><span class="st-what">' + (k === t ? T('Today') : date(k)) + (many ? ' · ' + esc(instName(inst(s.instrumentId))) : '') + '</span>'
        + '<span class="st-when">' + T(s.source === 'tuner' ? 'Tuner' : s.source === 'metronome' ? 'Metronome' : 'Added by hand') + '</span><span class="st-min">' + mins(s.durationMinutes) + '</span></button></li>';
    });
    $('stSess').innerHTML = sh || '<li class="st-none">' + T('No practice logged yet.') + '</li>';
    $('stMore').hidden = list.length <= shown;
    ['stLife', 'stAge', 'stTyp'].forEach(function (id, n) { var el = $(id); if (document.activeElement !== el) el.value = [d.settings.stringLifeHours, d.settings.maxAgeMonths, d.settings.typicalMinutesPerDay][n]; });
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
    var d = data(), only = d.instruments.length < 2;
    open(i ? 'Edit instrument' : 'Add instrument',
      field('Name', '<input id="stfName" maxlength="40" autocomplete="off" value="' + esc(i ? i.name : '') + '" placeholder="' + esc(T('My violin')) + '">')
      + field('Size', '<select id="stfSize">' + SIZES.map(function (s) { return '<option' + ((i ? i.size : '4/4') === s ? ' selected' : '') + '>' + s + '</option>'; }).join('') + '</select>')
      + field('Notes', '<textarea id="stfNotes" maxlength="300" rows="2">' + esc(i ? i.notes : '') + '</textarea>')
      + '<label class="st-check"><input type="checkbox" id="stfDef"' + (i && i.isDefault ? ' checked disabled' : '') + '><span>' + T('Practice is logged to this one') + '</span></label>',
      function () {
        var x = i || { id: uid(), createdAt: Date.now(), isDefault: false };
        x.name = val('stfName'); x.size = $('stfSize').value; x.notes = val('stfNotes');
        if ($('stfDef').checked) d.instruments.forEach(function (o) { o.isDefault = o === x; });
        if (!i) d.instruments.push(x);
      },
      i && !only ? function () {
        d.instruments = d.instruments.filter(function (o) { return o !== i; });
        d.installs = d.installs.filter(function (o) { return o.instrumentId !== i.id; });
        d.sessions = d.sessions.filter(function (o) { return o.instrumentId !== i.id; });
        if (!d.instruments.some(function (o) { return o.isDefault; })) d.instruments[0].isDefault = true;
      } : null, 'Delete instrument');
    if (i && !only) $('stDlgDel').setAttribute('aria-describedby', 'stErr');
  }
  function editStrings(instrumentId, x) {
    var d = data(), on = x ? x.strings : ALL, t = today();
    open(x ? 'Edit strings' : 'Change strings',
      '<fieldset class="st-pick"><legend>' + T('Which strings') + '</legend>' + ALL.map(function (s) { return '<label class="st-s' + s + '"><input type="checkbox" value="' + s + '"' + (on.indexOf(s) >= 0 ? ' checked' : '') + '><b>' + s + '</b></label>'; }).join('') + '</fieldset>'
      + field('Brand', '<input id="stfBrand" maxlength="40" autocomplete="off" value="' + esc(x ? x.brand : '') + '">')
      + field('Set name', '<input id="stfSet" maxlength="60" autocomplete="off" value="' + esc(x ? x.name : '') + '">')
      + field('Put on', '<input type="date" id="stfDate" max="' + t + '" value="' + (x ? x.installedAt : t) + '">')
      + field('Note', '<input id="stfNote" maxlength="200" autocomplete="off" value="' + esc(x ? x.note : '') + '">'),
      function () {
        var strs = ALL.filter(function (s) { var c = form.querySelector('.st-pick input[value="' + s + '"]'); return c && c.checked; }), k = $('stfDate').value;
        if (!strs.length) { err('Pick at least one string.'); return false; }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || k > today()) { err('Pick a date that isn’t in the future.'); return false; }
        if (!val('stfBrand') && !val('stfSet')) { err('Type a brand or a set name.'); return false; }
        var y = x || { id: uid(), instrumentId: instrumentId, productId: null, retiredAt: null, createdAt: Date.now() };
        y.strings = strs; y.brand = val('stfBrand'); y.name = val('stfSet'); y.installedAt = k; y.note = val('stfNote');
        if (!x) d.installs.push(y);
        retire();
      },
      x ? function () { d.installs = d.installs.filter(function (o) { return o !== x; }); retire(); } : null);
  }
  function editSession(s) {
    var d = data(), t = today(), def = d.instruments.filter(function (i) { return i.isDefault; })[0];
    var k = s ? F.dayOf(s.startedAt) : t;
    open(s ? 'Edit practice' : 'Add practice',
      (d.instruments.length > 1 ? field('Instrument', '<select id="stfInst">' + d.instruments.map(function (i) { return '<option value="' + i.id + '"' + ((s ? s.instrumentId : def.id) === i.id ? ' selected' : '') + '>' + esc(instName(i)) + '</option>'; }).join('') + '</select>') : '')
      + field('Date', '<input type="date" id="stfDay" max="' + t + '" value="' + k + '">')
      + field('Minutes', '<input type="number" id="stfMin" inputmode="numeric" min="1" max="600" step="1" value="' + (s ? Math.round(s.durationMinutes) : 20) + '">'),
      function () {
        var day = $('stfDay').value, m = +$('stfMin').value;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day > today()) { err('Pick a date that isn’t in the future.'); return false; }
        if (!(m >= 1 && m <= 600)) { err('Enter minutes from 1 to 600.'); return false; }
        var p = day.split('-'), now = new Date(), when = day === F.dayOf(now) ? now.getTime() - m * 60000 : new Date(+p[0], p[1] - 1, +p[2], 12).getTime();
        if (day === F.dayOf(now) && F.dayOf(when) !== day) when = new Date(+p[0], p[1] - 1, +p[2], 0, 1).getTime();
        var y = s || { id: uid(), source: 'manual' };
        y.instrumentId = $('stfInst') ? $('stfInst').value : def.id; y.durationMinutes = m;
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
  $('stAddInst').addEventListener('click', function () { editInstrument(null); });
  $('stAddSess').addEventListener('click', function () { editSession(null); });
  $('stMore').addEventListener('click', function () { shown += 20; render(); });
  [['stLife', 'stringLifeHours'], ['stAge', 'maxAgeMonths'], ['stTyp', 'typicalMinutesPerDay']].forEach(function (p) {
    $(p[0]).addEventListener('change', function () {
      var d = data(), s = {}; s[p[1]] = $(p[0]).value;
      d.settings = F.settings(Object.assign({}, d.settings, s)); save(); render();   /* out of range: back to the nearest allowed value */
    });
  });
  document.addEventListener('i18n', function () { if (D) render(); });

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
