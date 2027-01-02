/* The full version (Trix, 2027-01-03; the same as the VR app's). The App Store and Google Play apps are free to get, with ten
   built-in songs open; one payment (Apple's or Google's, checked on the device: no server, no account) opens every song.
   Importing your own music, the tuner and every tool stay free. The website and the website's APK have everything.
   Anyone who had the app before the locks (1.71) keeps everything.
   The apps answer through window.VTShopAnswer({ owned, early, price, error }): the iPhone app (WebViewController.swift,
   StoreKit 2) and the Google Play app (Android/wrapper, Play Billing). The page asks with shop: state | buy | restore. */
(function () {
  var FREE = /*FREE*/[];
  var IOS = !!window.VTiOSApp, PLAY = !IOS && !!window.VTPlay && !!(window.VTApp && VTApp.shop);
  var STORE = IOS || PLAY;
  var OWN = 'violin-full', EARLY = 'violin-early';
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function put(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  /* the first start of a version with locks: had the app before? Anyone who used it had agreed to the privacy policy
     (violin-pp). Looked at once, before anything can write that key, and kept. The iPhone app also asks Apple when the
     app was first downloaded (early), which survives a new phone */
  if (STORE && get(EARLY) == null) put(EARLY, get('violin-pp') ? '1' : '0');
  var price = '', busy = false, note = '', noteErr = false, after = null, back = null;
  function send(what) { busy = what !== 'state'; try { if (IOS) window.webkit.messageHandlers.vt.postMessage({ shop: what }); else VTApp.shop(what); } catch (e) { busy = false; } }
  function $(id) { return document.getElementById(id); }
  function t(k, v) { return window.I18N && I18N.t ? I18N.t(k, v) : ''; }
  var S = window.VTShop = {
    on: STORE,
    open: function () { return !STORE || get(OWN) === '1' || get(EARLY) === '1'; },
    locked: function (f) { return !S.open() && FREE.indexOf(f) < 0; },
    free: FREE.length,
    /* a locked song was chosen: the unlock window; then() runs once everything is open */
    ask: function (title, then) { after = then || null; show(title); },
    settings: function () { after = null; show(''); }
  };
  function store() { return IOS ? 'App Store' : 'Google Play'; }
  function draw(title) {
    var box = $('shopAsk'); if (!box) return;
    if (title != null) { $('shopLocked').hidden = !title; $('shopLocked').textContent = title ? t('vt.settings.shop.locked.text', { title: window.I18N && I18N.title ? I18N.title(title) : title }) : ''; }
    $('shopPara').textContent = t('vt.settings.shop.para.text', { n: S.count || 72, free: S.free });
    $('shopBuy').textContent = price ? t('vt.settings.shop.buyprice.button.text', { price: price }) : t('vt.settings.shop.buy.button.text');
    $('shopBuy').disabled = $('shopRestore').disabled = busy;
    var m = $('shopMsg'); m.textContent = busy ? t('vt.settings.shop.wait.text', { store: store() }) : note; m.hidden = !m.textContent; m.classList.toggle('shop-err', !busy && noteErr);
  }
  function show(title) {
    var box = $('shopAsk'); if (!box) return;
    note = ''; back = document.activeElement; draw(title);
    box.hidden = false; window.addEventListener('keydown', key, true); $('shopBuy').focus();
    send('state');   /* the price in this country's money, and whether it is owned already */
  }
  function close() { var box = $('shopAsk'); if (!box || box.hidden) return; box.hidden = true; window.removeEventListener('keydown', key, true); try { back.focus(); } catch (e) {} }
  function key(e) {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    else if (e.key === 'Tab') {
      var b = [$('shopLater'), $('shopRestore'), $('shopBuy')].filter(function (x) { return !x.disabled; }), i = b.indexOf(document.activeElement);
      e.stopPropagation(); e.preventDefault(); b[(i + (e.shiftKey ? b.length - 1 : 1)) % b.length].focus();
    }
  }
  function changed() { try { document.dispatchEvent(new Event('vtshop')); } catch (e) {} ui(); }
  /* Settings > Help: "Unlock all songs", or that they are all open */
  function ui() {
    var l = $('shopLink'), o = $('shopOwned'); if (!l) return;
    l.hidden = !STORE || S.open(); o.hidden = !STORE || !S.open() || get(EARLY) === '1' && get(OWN) !== '1';
  }
  window.VTShopAnswer = function (a) {
    if (!a || typeof a !== 'object') return;
    var was = S.open();
    if (typeof a.price === 'string' && a.price) price = a.price;
    if (a.early === true) put(EARLY, '1');
    if (a.owned === true) put(OWN, '1');
    else if (a.owned === false && a.sure) put(OWN, '0');   /* the store says it is not (any more) owned: refunded */
    var wasBusy = busy; if (a.done) busy = false;
    noteErr = false;
    if (a.error === 'cancelled') note = '';
    else if (a.error === 'pending') note = t('vt.settings.shop.pending.text');
    else if (a.error === 'none') { note = t('vt.settings.shop.none.text', { store: store() }); noteErr = true; }
    else if (a.error === 'unavailable') { note = t('vt.settings.shop.unavailable.error'); noteErr = true; }
    else if (a.error) { note = t('vt.settings.shop.fail.error'); noteErr = true; }
    if (S.open() && !was) {
      note = t('vt.settings.shop.done.text'); changed();
      if (wasBusy || after) { var f = after; after = null; setTimeout(function () { close(); if (f) f(); }, 900); }
    } else if (was !== S.open()) changed();
    draw(null);
  };
  function init() {
    if (!$('shopAsk')) return;
    $('shopLater').addEventListener('click', close);
    $('shopAsk').addEventListener('click', function (e) { if (e.target === $('shopAsk')) close(); });
    $('shopBuy').addEventListener('click', function () { note = ''; send('buy'); draw(null); });
    $('shopRestore').addEventListener('click', function () { note = ''; send('restore'); draw(null); });
    var l = $('shopLink'); if (l) l.addEventListener('click', function () { S.settings(); });
    document.addEventListener('i18n', function () { if (!$('shopAsk').hidden) draw(null); });
    ui();
    if (STORE) send('state');   /* at start: a purchase made on another device, or a refund */
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
