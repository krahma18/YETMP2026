/* TMP Bergelora - mode tamu: tim -> kamera -> edit -> unduh / bagikan */
(function () {
  'use strict';
  var C = window.TMP_CONFIG || {};
  if (new URLSearchParams(location.search).get('mode') === 'show') return; // ditangani show.js
  document.getElementById('guest').hidden = false;

  // Ukuran kanvas hasil (sisi terpanjang 1600 px)
  var FRAME_W = 1600, FRAME_H = 1400, PHOTO_X = 50, PHOTO_Y = 350, PHOTO_W = 1500, PHOTO_H = 1000;

  var TEAMS = [
    { key: 'retro',      name: 'Retro Tim',      icon: 'assets/retro.png' },
    { key: 'radio',      name: 'Radio Tim',      icon: 'assets/radio.png' },
    { key: 'kaset',      name: 'Kaset Tim',      icon: 'assets/kaset.png' },
    { key: 'dingdong',   name: 'Ding Dong Tim',  icon: 'assets/dingdong.png' },
    { key: 'tamagotchi', name: 'Tamagotchi Tim', icon: 'assets/tamagotchi.png' },
    { key: 'notim',      name: 'No Tim',         icon: null }
  ];

  var $ = function (id) { return document.getElementById(id); };
  var state = {
    team: null, returnToEdit: false, raw: null, rot: 0, filter: 'normal',
    bright: 0, contrast: 0, badge: null, badgeScale: 1, badgeRect: null,
    base: null, adj: null, shared: false, busy: false, clientId: ''
  };
  var stream = null, images = {}, drag = null, pendingAdj = false;

  /* ---------- util ---------- */
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('show'); }, 2600);
  }
  function loadImg(src) {
    return new Promise(function (res) {
      var i = new Image(); i.onload = function () { res(i); }; i.onerror = function () { res(null); }; i.src = src;
    });
  }
  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }
  function cleanQuote(s) {
    return String(s || '').replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, C.MAX_QUOTE || 120);
  }
  function go(id) {
    document.querySelectorAll('#guest .screen').forEach(function (s) { s.classList.toggle('active', s.id === id); });
    if (id !== 's-cam') { stopCam(); exitFs(); }
    window.scrollTo(0, 0);
  }
  function exitFs() { try { if (document.fullscreenElement) document.exitFullscreen(); } catch (e) {} }

  /* ---------- aset ---------- */
  var assetsReady = (function () {
    var jobs = [loadImg('assets/logo.png').then(function (i) { images.logo = i; })];
    TEAMS.forEach(function (t) { if (t.icon) jobs.push(loadImg(t.icon).then(function (i) { images[t.key] = i; })); });
    if (document.fonts && document.fonts.load) {
      jobs.push(document.fonts.load('40px Bungee').catch(function () {}));
      jobs.push(document.fonts.load('700 40px "Space Grotesk"').catch(function () {}));
    }
    return Promise.all(jobs);
  })();

  /* ---------- pilih tim ---------- */
  function buildTeams() {
    var grid = $('team-grid');
    TEAMS.forEach(function (t) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'team-card'; b.setAttribute('aria-pressed', 'false'); b.dataset.key = t.key;
      if (t.icon) { var im = document.createElement('img'); im.src = t.icon; im.alt = ''; b.appendChild(im); }
      else { var n = document.createElement('span'); n.className = 'noicon'; n.setAttribute('aria-hidden', 'true'); b.appendChild(n); }
      var l = document.createElement('span'); l.textContent = t.name; b.appendChild(l);
      b.addEventListener('click', function () { selectTeam(t); });
      grid.appendChild(b);
    });
  }
  function selectTeam(t) {
    state.team = t; state.badge = null;
    document.querySelectorAll('.team-card').forEach(function (c) { c.setAttribute('aria-pressed', String(c.dataset.key === t.key)); });
    $('btn-team-next').disabled = false;
    $('btn-team-next').textContent = state.returnToEdit ? 'Simpan pilihan tim' : 'Lanjut ke kamera';
  }

  /* ---------- kamera ---------- */
  function stopCam() {
    if (stream) { stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; }
    $('video').srcObject = null;
  }
  function camError(msg) { $('cam-msg-text').textContent = msg; $('cam-msg').hidden = false; }
  async function listCams(currentId) {
    var sel = $('cam-select');
    try {
      var devs = (await navigator.mediaDevices.enumerateDevices()).filter(function (d) { return d.kind === 'videoinput'; });
      sel.innerHTML = '';
      devs.forEach(function (d, i) {
        var o = document.createElement('option'); o.value = d.deviceId; o.textContent = d.label || ('Kamera ' + (i + 1));
        sel.appendChild(o);
      });
      if (currentId) sel.value = currentId;
    } catch (e) {}
  }
  async function startCam(deviceId) {
    stopCam(); $('cam-msg').hidden = true;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      camError('Browser ini tidak mendukung kamera. Buka lewat Chrome (Android) atau Safari (iPhone) dengan alamat https.'); return;
    }
    var video = { width: { ideal: 1920 }, height: { ideal: 1080 } };
    if (deviceId) video.deviceId = { exact: deviceId }; else video.facingMode = { ideal: 'environment' };
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: video });
      var v = $('video'); v.srcObject = stream; await v.play();
      var cur = stream.getVideoTracks()[0].getSettings().deviceId;
      await listCams(cur);
    } catch (e) {
      var m = 'Kamera tidak bisa dibuka.';
      if (e && e.name === 'NotAllowedError') m = 'Izin kamera ditolak. Izinkan kamera untuk situs ini di pengaturan browser, lalu coba lagi.';
      else if (e && e.name === 'NotFoundError') m = 'Kamera tidak ditemukan di perangkat ini.';
      else if (e && e.name === 'NotReadableError') m = 'Kamera sedang dipakai aplikasi lain. Tutup aplikasi itu, lalu coba lagi.';
      camError(m);
    }
  }
  function openCamera() {
    go('s-cam');
    $('cam-team').textContent = state.team ? state.team.name : '';
    try {
      var el = document.documentElement;
      if (el.requestFullscreen) el.requestFullscreen().then(function () {
        if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(function () {});
      }).catch(function () {});
    } catch (e) {}
    startCam();
  }
  function capture() {
    var v = $('video');
    if (!v.videoWidth) { toast('Kamera belum siap'); return; }
    var f = $('flash'); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
    // potong tengah dengan rasio 3:2
    var sw = v.videoWidth, sh = v.videoHeight, tw = sw, th = sw * 2 / 3;
    if (th > sh) { th = sh; tw = sh * 3 / 2; }
    var c = document.createElement('canvas'); c.width = PHOTO_W; c.height = PHOTO_H;
    c.getContext('2d').drawImage(v, (sw - tw) / 2, (sh - th) / 2, tw, th, 0, 0, PHOTO_W, PHOTO_H);
    state.raw = c; state.rot = 0; state.filter = 'normal'; state.bright = 0; state.contrast = 0;
    state.badge = null; state.badgeScale = 1; state.shared = false; state.clientId = uuid();
    resetEditUI();
    go('s-edit'); enterEdit();
  }

  /* ---------- edit ---------- */
  function resetEditUI() {
    $('rg-bright').value = 0; $('rg-contrast').value = 0; $('rg-badge').value = 100; $('quote').value = ''; $('q-count').textContent = '0';
    document.querySelectorAll('[data-filter]').forEach(function (b) {
      var on = b.dataset.filter === 'normal'; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
    });
    setShare(null); $('btn-share').disabled = false; $('btn-share').textContent = 'Bagikan';
  }
  async function enterEdit() {
    await assetsReady;
    var nt = !state.team || state.team.key === 'notim';
    $('lb-badge').hidden = nt; $('badge-hint').hidden = nt;
    rebuildBase();
  }
  function rebuildBase() {
    var c = document.createElement('canvas'); c.width = PHOTO_W; c.height = PHOTO_H;
    var x = c.getContext('2d'), raw = state.raw, r = state.rot % 4;
    var dw = r % 2 ? raw.height : raw.width, dh = r % 2 ? raw.width : raw.height;
    var s = Math.max(PHOTO_W / dw, PHOTO_H / dh);
    x.translate(PHOTO_W / 2, PHOTO_H / 2); x.rotate(r * Math.PI / 2); x.scale(s, s);
    x.drawImage(raw, -raw.width / 2, -raw.height / 2);
    state.base = c; applyAdjust(); draw(false);
  }
  // Filter lewat piksel (ctx.filter tidak konsisten di Safari iOS)
  function applyAdjust() {
    var c = document.createElement('canvas'); c.width = PHOTO_W; c.height = PHOTO_H;
    var x = c.getContext('2d'); x.drawImage(state.base, 0, 0);
    var f = state.filter, br = state.bright * 2, k = 1 + state.contrast / 100;
    if (f !== 'normal' || br !== 0 || k !== 1) {
      var id = x.getImageData(0, 0, PHOTO_W, PHOTO_H), d = id.data;
      for (var i = 0; i < d.length; i += 4) {
        var r = d[i], g = d[i + 1], b = d[i + 2], y;
        if (f === 'hangat') { r = r * 1.08 + 10; g = g * 1.02 + 3; b = b * 0.86; }
        else if (f === 'bw') { y = 0.299 * r + 0.587 * g + 0.114 * b; r = g = b = y; }
        else if (f === 'neon') {
          y = 0.299 * r + 0.587 * g + 0.114 * b;
          r = y + (r - y) * 1.7 + 14; g = y + (g - y) * 1.5 - 8; b = y + (b - y) * 1.7 + 22;
        }
        d[i] = (r - 128) * k + 128 + br; d[i + 1] = (g - 128) * k + 128 + br; d[i + 2] = (b - 128) * k + 128 + br;
      }
      x.putImageData(id, 0, 0);
    }
    state.adj = c;
  }
  function scheduleAdjust() {
    if (pendingAdj) return; pendingAdj = true;
    requestAnimationFrame(function () { pendingAdj = false; applyAdjust(); draw(false); });
  }

  function rrect(x, a, b, w, h, r) {
    x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r);
    x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath();
  }
  function badgeLayout(x) {
    var t = state.team; if (!t || t.key === 'notim') return null;
    var s = state.badgeScale, ih = 84 * s, pad = 14 * s, gap = 12 * s, im = images[t.key];
    var iw = im ? Math.min(ih * im.width / im.height, ih * 1.6) : ih;
    x.font = '700 ' + (40 * s) + 'px "Space Grotesk", sans-serif';
    var tw = x.measureText(t.name).width;
    var w = pad + iw + gap + tw + pad, h = ih + pad * 2;
    var bx = state.badge ? state.badge.x : 24, by = state.badge ? state.badge.y : PHOTO_H - h - 24;
    bx = Math.max(0, Math.min(PHOTO_W - w, bx)); by = Math.max(0, Math.min(PHOTO_H - h, by));
    state.badge = { x: bx, y: by };
    return { x: bx, y: by, w: w, h: h, iw: iw, ih: ih, pad: pad, gap: gap, im: im, name: t.name };
  }
  function draw(forExport) {
    var cv = $('edit-canvas'), x = cv.getContext('2d');
    var g = x.createLinearGradient(0, 0, 0, FRAME_H); g.addColorStop(0, '#1B0B3A'); g.addColorStop(1, '#3B1280');
    x.fillStyle = g; x.fillRect(0, 0, FRAME_W, FRAME_H);
    x.lineWidth = 10; x.strokeStyle = '#FF2E93'; x.strokeRect(14, 14, FRAME_W - 28, FRAME_H - 28);
    x.lineWidth = 4; x.strokeStyle = '#29B6FF'; x.strokeRect(30, 30, FRAME_W - 60, FRAME_H - 60);
    // logo + "2026"
    if (images.logo) {
      var lh = 230, lw = lh * images.logo.width / images.logo.height;
      x.drawImage(images.logo, (FRAME_W - lw) / 2, 40, lw, lh);
    }
    x.textAlign = 'center'; x.textBaseline = 'alphabetic';
    x.font = '64px Bungee, sans-serif'; x.lineJoin = 'round';
    x.lineWidth = 12; x.strokeStyle = '#FF2E93'; x.strokeText('2026', FRAME_W / 2, 318);
    x.fillStyle = '#FFD83D'; x.fillText('2026', FRAME_W / 2, 318);
    // foto
    x.save(); x.shadowColor = '#FF2E93'; x.shadowBlur = 24; x.fillStyle = '#fff';
    x.fillRect(PHOTO_X - 6, PHOTO_Y - 6, PHOTO_W + 12, PHOTO_H + 12); x.restore();
    if (state.adj) x.drawImage(state.adj, PHOTO_X, PHOTO_Y);
    // badge tim
    x.save(); x.translate(PHOTO_X, PHOTO_Y);
    var L = badgeLayout(x);
    if (L) {
      rrect(x, L.x, L.y, L.w, L.h, 20 * state.badgeScale);
      x.fillStyle = 'rgba(27,11,58,0.85)'; x.fill();
      x.lineWidth = 3; x.strokeStyle = '#FFD83D'; x.stroke();
      if (L.im) x.drawImage(L.im, L.x + L.pad, L.y + (L.h - L.ih) / 2, L.iw, L.ih);
      x.fillStyle = '#fff'; x.textAlign = 'left'; x.textBaseline = 'middle';
      x.font = '700 ' + (40 * state.badgeScale) + 'px "Space Grotesk", sans-serif';
      x.fillText(L.name, L.x + L.pad + L.iw + L.gap, L.y + L.h / 2 + 2);
      if (!forExport) { x.setLineDash([12, 8]); x.lineWidth = 3; x.strokeStyle = 'rgba(255,255,255,.8)'; rrect(x, L.x - 6, L.y - 6, L.w + 12, L.h + 12, 24 * state.badgeScale); x.stroke(); }
      state.badgeRect = { x: L.x + PHOTO_X, y: L.y + PHOTO_Y, w: L.w, h: L.h };
    } else state.badgeRect = null;
    x.restore();
  }
  function exportBlob(quality) {
    draw(true);
    return new Promise(function (res) {
      $('edit-canvas').toBlob(function (b) { draw(false); res(b); }, 'image/jpeg', quality);
    });
  }

  /* geser badge */
  function toCanvas(e) {
    var cv = $('edit-canvas'), r = cv.getBoundingClientRect();
    return { x: (e.clientX - r.left) * cv.width / r.width, y: (e.clientY - r.top) * cv.height / r.height };
  }
  function bindCanvas() {
    var cv = $('edit-canvas');
    cv.addEventListener('pointerdown', function (e) {
      var r = state.badgeRect; if (!r) return;
      var p = toCanvas(e);
      if (p.x >= r.x - 24 && p.x <= r.x + r.w + 24 && p.y >= r.y - 24 && p.y <= r.y + r.h + 24) {
        drag = { dx: p.x - r.x, dy: p.y - r.y }; cv.setPointerCapture(e.pointerId); e.preventDefault();
      }
    });
    cv.addEventListener('pointermove', function (e) {
      if (!drag) return; var p = toCanvas(e);
      state.badge = { x: p.x - drag.dx - PHOTO_X, y: p.y - drag.dy - PHOTO_Y }; draw(false);
    });
    var end = function () { drag = null; };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  }

  /* ---------- unduh ---------- */
  function fileName() {
    var d = new Date(), p = function (n) { return String(n).padStart(2, '0'); };
    var t = state.team ? state.team.key : 'notim';
    return 'TMP_' + t + '_' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()) + '.jpg';
  }
  async function download() {
    try {
      var blob = await exportBlob(C.DOWNLOAD_QUALITY || 0.93), name = fileName();
      var ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      if (ios && navigator.canShare && window.File) {
        var file = new File([blob], name, { type: 'image/jpeg' });
        if (navigator.canShare({ files: [file] })) {
          try { await navigator.share({ files: [file] }); return; }
          catch (e) { if (e && e.name === 'AbortError') return; }
        }
      }
      var url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
      toast('Foto diunduh');
    } catch (e) { toast('Gagal mengunduh, coba lagi'); }
  }

  /* ---------- bagikan ---------- */
  function setShare(kind, msg, retry) {
    var box = $('share-status');
    if (!kind) { box.hidden = true; return; }
    box.hidden = false; box.dataset.kind = kind; $('share-msg').textContent = msg; $('btn-share-retry').hidden = !retry;
  }
  function blobToDataURL(b) {
    return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(r.result); }; r.onerror = rej; r.readAsDataURL(b); });
  }
  async function share() {
    if (state.busy || state.shared) return;
    if (!C.API_URL) { setShare('error', 'API_URL belum diisi di config.js.', false); return; }
    if (!navigator.onLine) { setShare('offline', 'Tidak ada koneksi. Fotomu aman di sini, coba lagi saat online.', true); return; }
    state.busy = true; $('btn-share').disabled = true; $('btn-download').disabled = true;
    setShare('loading', 'Mengirim foto…', false);
    var ctl = new AbortController(), to = setTimeout(function () { ctl.abort(); }, 60000);
    try {
      var blob = await exportBlob(C.JPEG_QUALITY || 0.88);
      var image = await blobToDataURL(blob);
      var res = await fetch(C.API_URL, {
        method: 'POST', redirect: 'follow', signal: ctl.signal,
        headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // permintaan "simple": tanpa preflight CORS
        body: JSON.stringify({ clientId: state.clientId, team: state.team ? state.team.key : 'notim', quote: cleanQuote($('quote').value), image: image })
      });
      var json = await res.json();
      if (!json || !json.ok) throw new Error((json && json.error) || 'Gagal mengirim');
      state.shared = true; setShare(null);
      $('done-img').src = URL.createObjectURL(blob);
      $('done-quote').textContent = cleanQuote($('quote').value) ? '“' + cleanQuote($('quote').value) + '”' : '';
      go('s-done');
    } catch (e) {
      var offline = !navigator.onLine || (e && e.name === 'TypeError');
      setShare(offline ? 'offline' : 'error',
        (e && e.name === 'AbortError') ? 'Terlalu lama. Cek sinyal, lalu coba lagi.' :
        offline ? 'Koneksi bermasalah. Fotomu aman di sini, coba lagi.' : ('Gagal: ' + (e && e.message ? e.message : 'coba lagi')), true);
    } finally {
      clearTimeout(to); state.busy = false; $('btn-share').disabled = false; $('btn-download').disabled = false;
    }
  }

  /* ---------- event ---------- */
  function bind() {
    $('btn-start').addEventListener('click', function () { state.returnToEdit = false; go('s-team'); });
    $('btn-team-next').addEventListener('click', function () {
      if (!state.team) return;
      if (state.returnToEdit) { state.returnToEdit = false; go('s-edit'); enterEdit(); } else openCamera();
    });
    $('btn-cam-back').addEventListener('click', function () { go('s-team'); });
    $('btn-cam-retry').addEventListener('click', function () { startCam($('cam-select').value || undefined); });
    $('cam-select').addEventListener('change', function (e) { startCam(e.target.value); });
    $('btn-shutter').addEventListener('click', capture);

    $('btn-retake').addEventListener('click', function () { openCamera(); });
    $('btn-rotate').addEventListener('click', function () { state.rot = (state.rot + 1) % 4; rebuildBase(); });
    $('btn-change-team').addEventListener('click', function () { state.returnToEdit = true; go('s-team'); selectTeam(state.team || TEAMS[0]); });
    document.querySelectorAll('[data-filter]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.filter = b.dataset.filter;
        document.querySelectorAll('[data-filter]').forEach(function (o) { var on = o === b; o.classList.toggle('on', on); o.setAttribute('aria-pressed', String(on)); });
        scheduleAdjust();
      });
    });
    $('rg-bright').addEventListener('input', function (e) { state.bright = +e.target.value; scheduleAdjust(); });
    $('rg-contrast').addEventListener('input', function (e) { state.contrast = +e.target.value; scheduleAdjust(); });
    $('rg-badge').addEventListener('input', function (e) { state.badgeScale = +e.target.value / 100; draw(false); });
    $('quote').addEventListener('input', function (e) { $('q-count').textContent = e.target.value.length; });

    $('btn-download').addEventListener('click', download);
    $('btn-download2').addEventListener('click', download);
    $('btn-share').addEventListener('click', share);
    $('btn-share-retry').addEventListener('click', share);
    $('btn-again').addEventListener('click', function () { state.team = null; state.returnToEdit = false; document.querySelectorAll('.team-card').forEach(function (c) { c.setAttribute('aria-pressed', 'false'); }); $('btn-team-next').disabled = true; $('btn-team-next').textContent = 'Lanjut ke kamera'; go('s-team'); });

    var nb = $('net-banner');
    var upd = function () { nb.hidden = navigator.onLine; };
    window.addEventListener('online', upd); window.addEventListener('offline', upd); upd();
    document.addEventListener('visibilitychange', function () { if (document.hidden) stopCam(); });
  }

  buildTeams(); bind(); bindCanvas();
})();
