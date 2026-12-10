/* TMP Bergelora - mode tamu
 * Alur: pilih tim (layar awal, ketuk langsung kamera) -> kamera (full layar) ATAU galeri -> hasil langsung muncul -> [Unduh | Share moment | Edit]
 *       Edit -> [Unduh | Share moment]; Share moment -> popup quote (opsional) -> kirim
 */
(function () {
  'use strict';
  var C = window.TMP_CONFIG || {};
  if (new URLSearchParams(location.search).get('mode') === 'show') return; // ditangani show.js
  document.getElementById('guest').hidden = false;

  var MAX_SIDE = 1600; // sisi terpanjang foto akhir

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
    team: null, returnToEdit: false, raw: null, W: 1600, H: 900, rot: 0, filter: 'normal',
    bright: 0, contrast: 0, badge: null, badgeRect: null, base: null, adj: null,
    shared: false, busy: false, clientId: ''
  };
  var stage = document.createElement('canvas'); // kanvas kerja beresolusi penuh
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
    if (id !== 's-cam') {
      stopCam();
      // lepas kunci landscape agar layar hasil/popup quote bisa dipakai portrait (lebih mudah mengetik)
      try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (e) {}
      if (id !== 's-result') exitFs();
    }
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
      b.addEventListener('click', function () { chooseTeam(t); });
      grid.appendChild(b);
    });
  }
  function markTeam(t) {
    document.querySelectorAll('.team-card').forEach(function (c) { c.setAttribute('aria-pressed', String(!!t && c.dataset.key === t.key)); });
  }
  // Ketuk tim: dari alur awal langsung ke kamera; dari Edit (ganti tim) kembali ke Edit
  function chooseTeam(t) {
    state.team = t; state.badge = null; markTeam(t);
    if (state.returnToEdit) { state.returnToEdit = false; $('btn-team-cancel').hidden = true; go('s-edit'); prepare(); }
    else openCamera();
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
      await listCams(stream.getVideoTracks()[0].getSettings().deviceId);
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
      if (el.requestFullscreen && !document.fullscreenElement) el.requestFullscreen().then(function () {
        if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(function () {});
      }).catch(function () {});
    } catch (e) {}
    startCam();
  }

  // Foto akhir = persis yang terlihat di layar kamera (apa yang Anda lihat = hasilnya)
  function capture() {
    if (window.matchMedia && window.matchMedia('(orientation:portrait)').matches) { toast('Foto landscape yaa, putar HP dulu'); return; }
    var v = $('video');
    if (!v.videoWidth) { toast('Kamera belum siap'); return; }
    var f = $('flash'); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
    var vw = v.videoWidth, vh = v.videoHeight;
    var sa = v.clientWidth / Math.max(v.clientHeight, 1);
    sa = Math.max(0.6, Math.min(2.4, sa));
    var tw, th;
    if (vw / vh > sa) { th = vh; tw = vh * sa; } else { tw = vw; th = vw / sa; }
    var W, H;
    if (sa >= 1) { W = MAX_SIDE; H = Math.round(MAX_SIDE / sa); } else { H = MAX_SIDE; W = Math.round(MAX_SIDE * sa); }
    var c = document.createElement('canvas'); c.width = W; c.height = H;
    c.getContext('2d').drawImage(v, (vw - tw) / 2, (vh - th) / 2, tw, th, 0, 0, W, H);
    acceptRaw(c, W, H);
  }

  // Dipakai bersama oleh kamera dan galeri
  function acceptRaw(c, W, H) {
    state.raw = c; state.W = W; state.H = H;
    state.rot = 0; state.filter = 'normal'; state.bright = 0; state.contrast = 0;
    state.badge = null; state.shared = false; state.clientId = uuid();
    resetEditUI();
    stage.width = W; stage.height = H;
    [$('edit-canvas'), $('result-canvas')].forEach(function (cv) { cv.width = W; cv.height = H; });
    go('s-result');
    prepare();
  }

  // Pilih foto dari galeri: seluruh foto dipakai (tanpa dipotong), diperkecil ke sisi terpanjang 1600 px
  async function fromGallery(file) {
    if (!file) return;
    var okType = /^image\//.test(file.type) || /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name || '');
    if (!okType) { toast('File harus berupa foto'); return; }
    if (file.size > 30 * 1024 * 1024) { toast('Foto terlalu besar (maks. 30 MB)'); return; }
    var src = null, url = null;
    try {
      if (window.createImageBitmap) {
        try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { src = null; }
      }
      if (!src) { url = URL.createObjectURL(file); src = await loadImg(url); }
      if (!src) throw new Error('decode');
      var sw = src.width, sh = src.height;
      var sa = Math.max(0.6, Math.min(2.4, sw / sh)), tw, th;
      if (sw / sh > sa) { th = sh; tw = sh * sa; } else { tw = sw; th = sw / sa; } // hanya dipotong jika sangat ekstrem
      var W, H;
      if (sa >= 1) { W = MAX_SIDE; H = Math.round(MAX_SIDE / sa); } else { H = MAX_SIDE; W = Math.round(MAX_SIDE * sa); }
      var c = document.createElement('canvas'); c.width = W; c.height = H;
      c.getContext('2d').drawImage(src, (sw - tw) / 2, (sh - th) / 2, tw, th, 0, 0, W, H);
      if (src.close) src.close();
      acceptRaw(c, W, H);
    } catch (e) {
      toast('Foto tidak bisa dibuka. Coba foto lain (JPG/PNG).');
    } finally { if (url) URL.revokeObjectURL(url); $('gallery-input').value = ''; }
  }

  /* ---------- render ---------- */
  function resetEditUI() {
    $('rg-bright').value = 0; $('rg-contrast').value = 0; $('quote').value = ''; $('q-count').textContent = '0';
    document.querySelectorAll('[data-filter]').forEach(function (b) {
      var on = b.dataset.filter === 'normal'; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
    });
    setShare(null); closeShare();
    $('btn-res-share').disabled = false; $('btn-share').disabled = false;
  }
  async function prepare() {
    await assetsReady;
    var nt = !state.team || state.team.key === 'notim';
    $('badge-hint').hidden = nt;
    rebuildBase();
  }
  function rebuildBase() {
    var W = state.W, H = state.H;
    var c = document.createElement('canvas'); c.width = W; c.height = H;
    var x = c.getContext('2d'), raw = state.raw, r = state.rot % 4;
    var dw = r % 2 ? raw.height : raw.width, dh = r % 2 ? raw.width : raw.height;
    var s = Math.max(W / dw, H / dh);
    x.translate(W / 2, H / 2); x.rotate(r * Math.PI / 2); x.scale(s, s);
    x.drawImage(raw, -raw.width / 2, -raw.height / 2);
    state.base = c; applyAdjust(); draw(false);
  }
  // Filter lewat piksel (ctx.filter tidak konsisten di Safari iOS)
  function applyAdjust() {
    var W = state.W, H = state.H, f = state.filter, br = state.bright * 2, k = 1 + state.contrast / 100;
    if (f === 'normal' && br === 0 && k === 1) { state.adj = state.base; return; }
    var c = document.createElement('canvas'); c.width = W; c.height = H;
    var x = c.getContext('2d'); x.drawImage(state.base, 0, 0);
    var id = x.getImageData(0, 0, W, H), d = id.data;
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
    x.putImageData(id, 0, 0); state.adj = c;
  }
  function scheduleAdjust() {
    if (pendingAdj) return; pendingAdj = true;
    requestAnimationFrame(function () { pendingAdj = false; applyAdjust(); draw(false); });
  }

  function rrect(x, a, b, w, h, r) {
    x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r);
    x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath();
  }
  // Badge tim: ukuran tetap (kecil-sedang), hanya bisa digeser
  function badgeLayout(x) {
    var t = state.team; if (!t || t.key === 'notim') return null;
    var W = state.W, H = state.H, im = images[t.key];
    var ih = Math.min(H * 0.13, 140), pad = ih * 0.16, gap = ih * 0.14;
    var iw = im ? Math.min(ih * im.width / im.height, ih * 1.6) : ih;
    var fs = ih * 0.46;
    x.font = '700 ' + fs + 'px "Space Grotesk", sans-serif';
    var tw = x.measureText(t.name).width;
    var w = pad + iw + gap + tw + pad, h = ih + pad * 2, m = W * 0.035;
    var bx = state.badge ? state.badge.x : W - w - m, by = state.badge ? state.badge.y : m; // default: kanan atas
    bx = Math.max(0, Math.min(W - w, bx)); by = Math.max(0, Math.min(H - h, by));
    state.badge = { x: bx, y: by };
    return { x: bx, y: by, w: w, h: h, iw: iw, ih: ih, pad: pad, gap: gap, im: im, name: t.name, fs: fs };
  }
  function draw(forExport) {
    var W = state.W, H = state.H, x = stage.getContext('2d');
    // foto memenuhi seluruh bingkai
    x.fillStyle = '#1B0B3A'; x.fillRect(0, 0, W, H);
    if (state.adj) x.drawImage(state.adj, 0, 0, W, H);
    // bingkai neon di atas foto
    x.save(); x.shadowColor = '#FF2E93'; x.shadowBlur = 18;
    x.lineWidth = Math.max(8, W * 0.006); x.strokeStyle = '#FF2E93'; x.strokeRect(x.lineWidth / 2, x.lineWidth / 2, W - x.lineWidth, H - x.lineWidth);
    x.restore();
    x.lineWidth = Math.max(3, W * 0.0025); x.strokeStyle = '#29B6FF';
    var o = W * 0.014; x.strokeRect(o, o, W - 2 * o, H - 2 * o);
    // logo + "2026" kecil di kiri atas (boleh menutupi foto)
    if (images.logo) {
      var lh = Math.min(H * 0.2, 190), lw = lh * images.logo.width / images.logo.height;
      if (lw > W * 0.3) { lw = W * 0.3; lh = lw * images.logo.height / images.logo.width; }
      var lx = W * 0.035, ly = H * 0.04;
      x.save(); x.shadowColor = 'rgba(0,0,0,.55)'; x.shadowBlur = 20;
      x.drawImage(images.logo, lx, ly, lw, lh); x.restore();
      var fs = lh * 0.3, cx = lx + lw / 2, by0 = ly + lh + fs * 0.85;
      x.save(); x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.lineJoin = 'round';
      x.font = fs + 'px Bungee, sans-serif'; x.shadowColor = 'rgba(0,0,0,.5)'; x.shadowBlur = 12;
      x.lineWidth = fs * 0.2; x.strokeStyle = '#FF2E93'; x.strokeText('2026', cx, by0);
      x.fillStyle = '#FFD83D'; x.fillText('2026', cx, by0); x.restore();
    }
    // badge tim
    var L = badgeLayout(x);
    if (L) {
      rrect(x, L.x, L.y, L.w, L.h, L.ih * 0.24);
      x.fillStyle = 'rgba(27,11,58,0.85)'; x.fill();
      x.lineWidth = 3; x.strokeStyle = '#FFD83D'; x.setLineDash([]); x.stroke();
      if (L.im) x.drawImage(L.im, L.x + L.pad, L.y + (L.h - L.ih) / 2, L.iw, L.ih);
      x.fillStyle = '#fff'; x.textAlign = 'left'; x.textBaseline = 'middle';
      x.font = '700 ' + L.fs + 'px "Space Grotesk", sans-serif';
      x.fillText(L.name, L.x + L.pad + L.iw + L.gap, L.y + L.h / 2 + 2);
      var showHandle = !forExport && $('s-edit').classList.contains('active');
      if (showHandle) { x.setLineDash([12, 8]); x.lineWidth = 3; x.strokeStyle = 'rgba(255,255,255,.85)'; rrect(x, L.x - 6, L.y - 6, L.w + 12, L.h + 12, L.ih * 0.28); x.stroke(); x.setLineDash([]); }
      state.badgeRect = { x: L.x, y: L.y, w: L.w, h: L.h };
    } else state.badgeRect = null;
    // salin ke kanvas tampilan
    if (!forExport) {
      var targets = [$('edit-canvas'), $('result-canvas')];
      targets.forEach(function (cv) { if (cv.width) cv.getContext('2d').drawImage(stage, 0, 0); });
    }
  }
  function exportBlob(quality) {
    draw(true);
    return new Promise(function (res) {
      stage.toBlob(function (b) { draw(false); res(b); }, 'image/jpeg', quality);
    });
  }

  /* geser badge (di layar Edit) */
  function toCanvas(e) {
    var cv = $('edit-canvas'), r = cv.getBoundingClientRect();
    return { x: (e.clientX - r.left) * cv.width / r.width, y: (e.clientY - r.top) * cv.height / r.height };
  }
  function bindCanvas() {
    var cv = $('edit-canvas'), pad = function () { return state.W * 0.03; };
    cv.addEventListener('pointerdown', function (e) {
      var r = state.badgeRect; if (!r) return;
      var p = toCanvas(e), m = pad();
      if (p.x >= r.x - m && p.x <= r.x + r.w + m && p.y >= r.y - m && p.y <= r.y + r.h + m) {
        drag = { dx: p.x - r.x, dy: p.y - r.y }; cv.setPointerCapture(e.pointerId); e.preventDefault();
      }
    });
    cv.addEventListener('pointermove', function (e) {
      if (!drag) return; var p = toCanvas(e);
      state.badge = { x: p.x - drag.dx, y: p.y - drag.dy }; draw(false);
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

  /* ---------- share moment (popup quote opsional) ---------- */
  function openShare() {
    if (state.shared) { toast('Foto ini sudah dibagikan'); return; }
    setShare(null); $('share-modal').hidden = false;
    setTimeout(function () { try { $('quote').focus(); } catch (e) {} }, 50);
  }
  function closeShare() { $('share-modal').hidden = true; }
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
    state.busy = true; $('btn-share-send').disabled = true; $('btn-share-cancel').disabled = true;
    setShare('loading', 'Mengirim foto…', false);
    var ctl = new AbortController(), to = setTimeout(function () { ctl.abort(); }, 60000);
    try {
      var quote = cleanQuote($('quote').value); // opsional: boleh kosong
      var blob = await exportBlob(C.JPEG_QUALITY || 0.88);
      var image = await blobToDataURL(blob);
      var res = await fetch(C.API_URL, {
        method: 'POST', redirect: 'follow', signal: ctl.signal,
        headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // permintaan "simple": tanpa preflight CORS
        body: JSON.stringify({ clientId: state.clientId, team: state.team ? state.team.key : 'notim', quote: quote, image: image })
      });
      var json = await res.json();
      if (!json || !json.ok) throw new Error((json && json.error) || 'Gagal mengirim');
      state.shared = true; setShare(null); closeShare();
      $('done-img').src = URL.createObjectURL(blob);
      $('done-quote').textContent = quote ? '“' + quote + '”' : '';
      go('s-done');
    } catch (e) {
      var offline = !navigator.onLine || (e && e.name === 'TypeError');
      setShare(offline ? 'offline' : 'error',
        (e && e.name === 'AbortError') ? 'Terlalu lama. Cek sinyal, lalu coba lagi.' :
        offline ? 'Koneksi bermasalah. Fotomu aman di sini, coba lagi.' : ('Gagal: ' + (e && e.message ? e.message : 'coba lagi')), true);
    } finally {
      clearTimeout(to); state.busy = false; $('btn-share-send').disabled = false; $('btn-share-cancel').disabled = false;
    }
  }

  /* ---------- event ---------- */
  function bind() {
    $('btn-team-cancel').addEventListener('click', function () { state.returnToEdit = false; $('btn-team-cancel').hidden = true; go('s-edit'); prepare(); });
    $('btn-cam-back').addEventListener('click', function () { state.returnToEdit = false; markTeam(null); go('s-team'); });
    $('btn-cam-retry').addEventListener('click', function () { startCam($('cam-select').value || undefined); });
    $('cam-select').addEventListener('change', function (e) { startCam(e.target.value); });
    $('btn-shutter').addEventListener('click', capture);
    var pickGallery = function () { $('gallery-input').click(); };
    $('btn-gallery').addEventListener('click', pickGallery);
    $('btn-cam-gallery').addEventListener('click', pickGallery);
    $('gallery-input').addEventListener('change', function (e) { fromGallery(e.target.files && e.target.files[0]); });

    // layar hasil
    $('btn-res-retake').addEventListener('click', openCamera);
    $('btn-res-download').addEventListener('click', download);
    $('btn-res-share').addEventListener('click', openShare);
    $('btn-res-edit').addEventListener('click', function () { go('s-edit'); draw(false); });

    // layar edit
    $('btn-retake').addEventListener('click', openCamera);
    $('btn-rotate').addEventListener('click', function () { state.rot = (state.rot + 1) % 4; rebuildBase(); });
    $('btn-change-team').addEventListener('click', function () { state.returnToEdit = true; $('btn-team-cancel').hidden = false; markTeam(state.team); go('s-team'); });
    document.querySelectorAll('[data-filter]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.filter = b.dataset.filter;
        document.querySelectorAll('[data-filter]').forEach(function (o) { var on = o === b; o.classList.toggle('on', on); o.setAttribute('aria-pressed', String(on)); });
        scheduleAdjust();
      });
    });
    $('rg-bright').addEventListener('input', function (e) { state.bright = +e.target.value; scheduleAdjust(); });
    $('rg-contrast').addEventListener('input', function (e) { state.contrast = +e.target.value; scheduleAdjust(); });
    $('btn-download').addEventListener('click', download);
    $('btn-share').addEventListener('click', openShare);

    // popup share
    $('quote').addEventListener('input', function (e) { $('q-count').textContent = e.target.value.length; });
    $('btn-share-send').addEventListener('click', share);
    $('btn-share-retry').addEventListener('click', share);
    $('btn-share-cancel').addEventListener('click', closeShare);
    $('share-modal').addEventListener('click', function (e) { if (e.target === $('share-modal') && !state.busy) closeShare(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !state.busy) closeShare(); });

    // selesai
    $('btn-download2').addEventListener('click', download);
    $('btn-again').addEventListener('click', function () {
      state.team = null; state.returnToEdit = false; $('btn-team-cancel').hidden = true; markTeam(null); go('s-team');
    });

    var nb = $('net-banner');
    var upd = function () { nb.hidden = navigator.onLine; };
    window.addEventListener('online', upd); window.addEventListener('offline', upd); upd();
    document.addEventListener('visibilitychange', function () { if (document.hidden) stopCam(); });
  }

  buildTeams(); bind(); bindCanvas();
})();
