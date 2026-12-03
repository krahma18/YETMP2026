/* TMP Bergelora - mode slideshow (?mode=show) */
(function () {
  'use strict';
  if (new URLSearchParams(location.search).get('mode') !== 'show') return;
  var C = window.TMP_CONFIG || {};
  var $ = function (id) { return document.getElementById(id); };
  $('show').hidden = false;
  document.title = 'TMP Bergelora - Showing';

  var items = [], idx = 0, queue = [], seen = {}, bad = {}, front = $('slide-a'), back = $('slide-b');
  var slideSec = loadSpeed(), timer = null, firstLoad = true, playing = false, idleT = null;

  function loadSpeed() {
    try { var v = parseInt(localStorage.getItem('tmp_speed'), 10); if (v >= 3 && v <= 30) return v; } catch (e) {}
    return Math.max(3, Math.min(30, C.SLIDE_SECONDS || 10));
  }
  function preload(url) {
    return new Promise(function (res) { var i = new Image(); i.onload = function () { res(true); }; i.onerror = function () { res(false); }; i.src = url; });
  }

  async function fetchList() {
    if (!C.API_URL) { $('show-net').textContent = 'API_URL belum diisi di config.js'; $('show-net').hidden = false; return; }
    try {
      var r = await fetch(C.API_URL + '?action=list&t=' + Date.now(), { cache: 'no-store' });
      var j = await r.json();
      if (!j || !j.ok) throw new Error('bad');
      mergeItems(j.items || []);
      $('show-net').hidden = true;
    } catch (e) {
      $('show-net').textContent = 'Koneksi putus, memutar foto yang ada'; $('show-net').hidden = false; // tetap memutar yang sudah ada
    }
    if (!playing && items.length) { playing = true; next(); }
    if (!items.length) { $('show-empty').hidden = false; }
  }

  function mergeItems(list) {
    var ids = {}; list.forEach(function (it) { ids[it.id] = 1; });
    var currentId = items[idx % Math.max(items.length, 1)] && items[idx % items.length].id;
    if (!firstLoad) {
      list.forEach(function (it) { if (!seen[it.id]) queue.push(it); }); // foto baru diputar berikutnya
    }
    list.forEach(function (it) { seen[it.id] = 1; });
    queue = queue.filter(function (it) { return ids[it.id]; });
    items = list;
    var pos = items.findIndex(function (it) { return it.id === currentId; });
    idx = pos >= 0 ? pos + 1 : Math.min(idx, items.length);
    firstLoad = false;
    $('show-empty').hidden = items.length > 0;
  }

  async function next() {
    clearTimeout(timer);
    var it = null, tries = 0;
    while (tries++ < Math.max(items.length, 1) + queue.length) {
      var cand = queue.length ? queue.shift() : (items.length ? items[idx++ % items.length] : null);
      if (!cand) break;
      if (bad[cand.id] && bad[cand.id] > 2) continue;
      if (await preload(cand.url)) { it = cand; break; }
      bad[cand.id] = (bad[cand.id] || 0) + 1; // gagal muat: lewati
    }
    if (it) show(it);
    timer = setTimeout(next, slideSec * 1000);
  }

  function show(it) {
    back.querySelector('.ph').src = it.url;
    back.querySelector('.bg').src = it.url; // latar blur agar layar terisi penuh
    back.querySelector('.q').textContent = it.quote ? '“' + it.quote + '”' : ''; // textContent: aman dari XSS
    back.querySelector('.t').textContent = it.team && it.team !== 'No Tim' ? it.team : '';
    back.classList.add('on'); front.classList.remove('on');
    var t = front; front = back; back = t;
    var pos = items.findIndex(function (x) { return x.id === it.id; });
    $('show-count').textContent = items.length ? 'Foto ' + (pos + 1) + ' dari ' + items.length : '';
    $('show-empty').hidden = true;
  }

  /* pengaturan kecepatan (tampil hanya saat belum layar penuh) */
  var sp = $('speed'), spv = $('speed-val');
  function showSpeed() { spv.textContent = slideSec + ' dtk/foto'; }
  sp.value = slideSec; showSpeed();
  sp.addEventListener('input', function () {
    slideSec = +sp.value; showSpeed();
    try { localStorage.setItem('tmp_speed', String(slideSec)); } catch (e) {}
  });
  sp.addEventListener('change', function () {
    if (playing) { clearTimeout(timer); timer = setTimeout(next, slideSec * 1000); } // terapkan segera
  });
  ['click', 'mousemove', 'keydown'].forEach(function (ev) { $('show-ctrl').addEventListener(ev, function (e) { e.stopPropagation(); }); });
  $('btn-fs').addEventListener('click', function () { toggleFs(); });
  document.addEventListener('fullscreenchange', function () { $('show').classList.toggle('fs', !!document.fullscreenElement); });

  /* layar penuh, cegah layar tidur, sembunyikan kursor */
  function toggleFs() {
    try {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen();
    } catch (e) {}
  }
  var wl = null;
  async function keepAwake() {
    try { if ('wakeLock' in navigator) { wl = await navigator.wakeLock.request('screen'); wl.addEventListener('release', function () { wl = null; }); } } catch (e) {}
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden && !wl) keepAwake(); });
  function wake() {
    $('show').classList.remove('idle'); $('show-hint').style.visibility = 'visible';
    clearTimeout(idleT); idleT = setTimeout(function () { if (document.fullscreenElement) { $('show').classList.add('idle'); $('show-hint').style.visibility = 'hidden'; } }, 4000);
    if (!wl) keepAwake();
  }
  $('show').addEventListener('click', function () { toggleFs(); wake(); });
  document.addEventListener('mousemove', wake);
  document.addEventListener('keydown', function (e) { if (e.key === 'f' || e.key === 'F') toggleFs(); wake(); });

  wake(); fetchList(); setInterval(fetchList, (C.POLL_SECONDS || 25) * 1000);
})();
