/* TMP Bergelora - mode slideshow (?mode=show) */
(function () {
  'use strict';
  if (new URLSearchParams(location.search).get('mode') !== 'show') return;
  var C = window.TMP_CONFIG || {};
  var $ = function (id) { return document.getElementById(id); };
  $('show').hidden = false;
  document.title = 'TMP Bergelora - Showing';

  var DEFAULT_SEC = 4; // lama tiap foto tampil (detik); bisa diubah lewat slider sebelum layar penuh
  var items = [], deck = [], lastId = null, queue = [], seen = {}, bad = {}, front = $('slide-a'), back = $('slide-b');
  var slideSec = loadSpeed(), timer = null, firstLoad = true, playing = false, idleT = null;

  function loadSpeed() {
    try { var v = parseInt(localStorage.getItem('tmp_speed2'), 10); if (v >= 3 && v <= 30) return v; } catch (e) {}
    return DEFAULT_SEC;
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

  // Urutan acak: setiap "putaran" mengacak semua foto, lalu diputar satu per satu (tanpa pengulangan sampai habis)
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function nextFromDeck() {
    if (!items.length) return null;
    if (!deck.length) {
      deck = shuffle(items.slice());
      if (deck.length > 1 && deck[0].id === lastId) { var t = deck[0]; deck[0] = deck[deck.length - 1]; deck[deck.length - 1] = t; } // jangan sama dengan foto terakhir
    }
    return deck.shift();
  }

  function mergeItems(list) {
    var ids = {}; list.forEach(function (it) { ids[it.id] = 1; });
    if (!firstLoad) {
      list.forEach(function (it) { if (!seen[it.id]) queue.push(it); }); // foto baru diputar berikutnya
    }
    list.forEach(function (it) { seen[it.id] = 1; });
    queue = queue.filter(function (it) { return ids[it.id]; });
    deck = deck.filter(function (it) { return ids[it.id]; }); // foto yang disembunyikan keluar dari putaran
    items = list;
    firstLoad = false;
    $('show-empty').hidden = items.length > 0;
  }

  async function next() {
    clearTimeout(timer);
    var it = null, tries = 0;
    while (tries++ < items.length + queue.length + 1) {
      var cand = queue.length ? queue.shift() : nextFromDeck();
      if (!cand) break;
      if (bad[cand.id] && bad[cand.id] > 2) continue;
      if (await preload(cand.url)) { it = cand; break; }
      bad[cand.id] = (bad[cand.id] || 0) + 1; // gagal muat: lewati
    }
    if (it) { lastId = it.id; show(it); }
    timer = setTimeout(next, slideSec * 1000);
  }

  function show(it) {
    back.querySelector('.ph').src = it.url;
    back.querySelector('.bg').src = it.url; // latar blur agar layar terisi penuh
    back.querySelector('.q').textContent = it.quote ? '“' + it.quote + '”' : ''; // textContent: aman dari XSS
    back.querySelector('.t').textContent = it.team && it.team !== 'No Tim' ? it.team : '';
    back.classList.add('on'); front.classList.remove('on');
    var t = front; front = back; back = t;
    $('show-count').textContent = items.length ? items.length + ' foto' : '';
    $('show-empty').hidden = true;
  }

  /* pengaturan kecepatan (tampil hanya saat belum layar penuh) */
  var sp = $('speed'), spv = $('speed-val');
  function showSpeed() { spv.textContent = slideSec + ' dtk/foto'; }
  sp.value = slideSec; showSpeed();
  sp.addEventListener('input', function () {
    slideSec = +sp.value; showSpeed();
    try { localStorage.setItem('tmp_speed2', String(slideSec)); } catch (e) {}
  });
  sp.addEventListener('change', function () {
    if (playing) { clearTimeout(timer); timer = setTimeout(next, slideSec * 1000); } // terapkan segera
  });
  ['click', 'mousemove', 'keydown'].forEach(function (ev) { $('show-ctrl').addEventListener(ev, function (e) { e.stopPropagation(); }); });
  $('btn-fs').addEventListener('click', function () { toggleFs(); });
  document.addEventListener('fullscreenchange', function () { $('show').classList.toggle('fs', !!document.fullscreenElement); });

  /* layar penuh, cegah layar tidur, sembunyikan kursor */
  function enterFs() {
    try {
      var el = document.documentElement;
      if (!document.fullscreenElement && el.requestFullscreen) { var p = el.requestFullscreen(); if (p && p.catch) p.catch(function () {}); }
    } catch (e) {}
  }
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
  // Layar penuh otomatis: browser hanya mengizinkan setelah sentuhan/klik/tombol pertama.
  // Dicoba langsung saat dibuka; jika ditolak, sentuhan/klik/tombol APA PUN (di luar panel kecepatan) langsung masuk layar penuh.
  enterFs();
  ['pointerdown', 'touchend', 'keydown'].forEach(function (ev) {
    document.addEventListener(ev, function (e) {
      if (document.fullscreenElement) return;
      if (e.target && e.target.closest && e.target.closest('#show-ctrl')) return;
      enterFs();
    }, true);
  });
  $('show').addEventListener('click', function () { enterFs(); wake(); }); // klik tidak lagi keluar dari layar penuh (keluar: Esc atau tombol F)
  document.addEventListener('mousemove', wake);
  document.addEventListener('keydown', function (e) { if (e.key === 'f' || e.key === 'F') toggleFs(); wake(); });

  wake(); fetchList(); setInterval(fetchList, (C.POLL_SECONDS || 25) * 1000);
})();
