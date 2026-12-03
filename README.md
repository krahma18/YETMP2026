# TMP Bergelora 2026 - Photobooth + Slideshow

Arsitektur sama dengan photobooth sebelumnya: front-end statis di GitHub Pages, Google Apps Script sebagai API (Drive + Sheet).

```
TMP-Bergelora/
├─ index.html          halaman tamu (default) dan slideshow (?mode=show)
├─ config.js           API_URL + pengaturan (tanpa rahasia)
├─ css/style.css
├─ js/app.js           tim -> kamera -> edit -> unduh / bagikan
├─ js/show.js          slideshow
├─ assets/             logo.png, retro.png, radio.png, kaset.png, dingdong.png, tamagotchi.png (PNG transparan)
└─ apps-script/        Code.gs + appsscript.json  (ditempel ke Apps Script, BUKAN diunggah ke GitHub Pages)
```

## Alur tamu (cepat)
1. Layar awal langsung **pilih tim**; ketuk tim = langsung ke kamera **full layar** (tanpa bingkai penyempit; foto akhir = persis yang terlihat di layar kamera).
2. Setelah jepret, **hasil langsung muncul** dengan 3 pilihan: **Unduh**, **Share moment**, **Edit** (+ Foto ulang).
3. **Edit** (opsional): filter, kecerahan/kontras, putar, ganti tim, geser badge tim (ukuran badge tetap). Lalu pilih **Unduh** atau **Share moment**.
4. **Share moment** membuka popup quote (opsional, maks. 120 karakter) -> **Share**.
5. Foto dibingkai neon memenuhi seluruh area; logo TMP Bergelora + "2026" kecil di kiri atas, badge tim di kanan atas (bisa digeser di Edit). Slideshow menampilkan foto **full layar** dengan quote di atasnya. Sebelum layar penuh, ada slider **Kecepatan foto** (3-30 detik per foto, tersimpan di browser); slider hilang saat layar penuh.

## Keputusan teknis
- **Tanpa duplikasi file:** foto asli disimpan di subfolder tim; di folder "TMP Bergelora" dibuat *shortcut Drive* ke file yang sama. Slideshow membaca dari Sheet (kolom Link Tampil), jadi tetap jalan walau shortcut gagal dibuat.
- **CORS:** POST memakai `Content-Type: text/plain` (permintaan "simple", tanpa preflight). GET list memakai `fetch` biasa.
- **Keamanan:** tidak ada token di klien. Server memvalidasi tim (whitelist), quote (opsional, maks. 120, karakter kontrol dibuang), tipe JPEG (header file), ukuran (maks. 3 MB). Quote ditampilkan lewat `textContent` (aman XSS) dan kolom Quote di Sheet berformat teks (aman formula injection). `clientId` mencegah foto ganda saat tombol dicoba ulang.
- **Link Tampil:** `https://drive.google.com/thumbnail?id=<ID>&sz=w1600`. File dibuat "siapa pun dengan link bisa melihat" agar `<img>` bisa memuatnya.
- **Spreadsheet terpisah:** script berdiri sendiri dan menulis ke spreadsheet berdasarkan `SPREADSHEET_ID`.
- **Asumsi Sheet:** kolom A-G urut: Timestamp, Tim, Link Foto, ID File, Link Tampil, Quote, Status. Status kosong = tampil; hanya "Sembunyi" yang disembunyikan.

## Panduan dari awal (spreadsheet terpisah)
Anda butuh: akun Google (yang punya akses edit ke folder utama), akun GitHub, dan HP untuk uji.

### Langkah 1 - Siapkan folder Drive
1. Buka folder utama: `https://drive.google.com/drive/folders/1ETdbfCAWRS7e4j90SEGhUgO5FOSIuAMd`.
2. Pastikan akun yang nanti men-deploy script punya akses **Editor** ke folder ini. Subfolder (Retro, Radio, Kaset, Dingdong, Tamagotchi, No Tim, TMP Bergelora) dibuat otomatis, tidak perlu dibuat manual.
3. ID folder sudah terisi di `Code.gs` (`ROOT_FOLDER_ID`). Ganti hanya jika foldernya berubah.

### Langkah 2 - Siapkan spreadsheet baru (terpisah)
1. Buka `sheets.new` untuk membuat spreadsheet kosong, beri nama bebas (mis. "Data TMP Bergelora 2026").
2. Salin **ID spreadsheet** dari alamatnya: `https://docs.google.com/spreadsheets/d/`**`INI_ID_NYA`**`/edit`.
3. Tab "List Foto TMP Bergelora" dan headernya dibuat otomatis oleh script. Tidak perlu dibuat manual. Jika Anda membuatnya sendiri, namanya harus persis sama dan baris 1 berisi 7 header (lihat Asumsi Sheet).

### Langkah 3 - Buat project Apps Script (berdiri sendiri)
1. Buka `script.google.com` -> **Proyek baru**. Beri nama "TMP Bergelora API".
2. Ganti seluruh isi `Code.gs` dengan isi file `apps-script/Code.gs`.
3. Di bagian atas `Code.gs`, isi `SPREADSHEET_ID: 'INI_ID_NYA'` (dari Langkah 2). Biarkan `ROOT_FOLDER_ID` apa adanya.
4. Klik ikon roda gigi (**Project Settings**) -> centang **Show "appsscript.json" manifest file in editor**. Kembali ke editor, buka `appsscript.json`, ganti isinya dengan `apps-script/appsscript.json`. Ini sekaligus mengaktifkan layanan Drive v3 dan zona waktu WIB.
   - Jika tidak ingin mengganti manifest: klik **+** di samping *Services*, pilih **Drive API**, versi **v3**, **Add**.
5. Simpan (Ctrl+S).

### Langkah 4 - Beri izin dan siapkan struktur
1. Di editor pilih fungsi **`cekKonfigurasi`** -> **Run**. Setujui permintaan izin (Pilih akun -> *Advanced* -> *Go to ... (unsafe)* -> *Allow*; ini normal untuk script buatan sendiri). Lihat **Execution log**: ketiga baris harus berawalan "OK".
2. Pilih fungsi **`setup`** -> **Run**. Hasilnya: 7 subfolder di Drive, dan tab **List Foto TMP Bergelora** + header + dropdown Status di spreadsheet.
3. Cek: buka folder Drive dan spreadsheet Anda, pastikan keduanya sudah terisi.

### Langkah 5 - Deploy sebagai Web App
1. **Deploy** -> **New deployment** -> ikon roda gigi -> **Web app**.
2. *Description*: "v1". *Execute as*: **Me**. *Who has access*: **Anyone**. Klik **Deploy**.
3. Salin **Web app URL** (berakhiran `/exec`).
4. Uji cepat: tempel `URL/exec?action=ping` di browser. Harus muncul `{"ok":true,...}`. Lalu `URL/exec?action=list` harus muncul `{"ok":true,"items":[],...}`.
5. Setiap kali `Code.gs` diubah: **Deploy -> Manage deployments -> edit (pensil) -> Version: New version -> Deploy**. URL tetap sama.

### Langkah 6 - Front-end di GitHub Pages
1. Di GitHub buat repo baru (mis. `tmp-bergelora`), **Public**.
2. Unggah semua isi folder ini **kecuali** `apps-script/` dan `README.md` (opsional). Pastikan `index.html`, `config.js`, `css/`, `js/`, `assets/` ada di root repo.
3. Edit `config.js`: isi `API_URL: 'https://script.google.com/macros/s/.../exec'` (dari Langkah 5), commit.
4. **Settings -> Pages** -> *Source*: Deploy from a branch, *Branch*: `main`, folder `/ (root)` -> Save. Tunggu 1-2 menit.
5. Alamat tamu: `https://<username>.github.io/tmp-bergelora/`. Alamat slideshow: tambahkan `?mode=show`.

### Langkah 7 - Uji end-to-end sebelum acara
1. Buka alamat tamu di HP, ambil foto, pilih tim, tulis quote (boleh kosong), tekan **Bagikan**.
2. Pastikan: file muncul di subfolder tim (mis. `Retro`), shortcut di `TMP Bergelora`, dan 1 baris baru di tab *List Foto TMP Bergelora* dengan Status `Tampil`.
3. Buka `?mode=show` di laptop: foto muncul dalam ±30 detik. Ubah Status jadi `Sembunyi`: foto hilang.
4. Selesaikan checklist uji di bawah.

### Jika bermasalah
| Gejala | Penyebab umum | Solusi |
|---|---|---|
| "SPREADSHEET_ID belum diisi" | ID belum ditempel | Isi di `CONFIG`, simpan, buat New version |
| `cekKonfigurasi`: spreadsheet GAGAL | ID salah / akun beda | Pakai akun yang punya akses ke spreadsheet itu |
| `Drive is not defined` | Drive v3 belum aktif | Langkah 3 poin 4 |
| Bagikan gagal "Gagal menyimpan" | Belum di-deploy ulang setelah edit | Deploy New version |
| Foto tidak tampil di slideshow, tapi masuk Drive | Berbagi link dilarang domain Workspace | Minta admin izinkan, atau deploy pakai akun Gmail pribadi |
| `API_URL belum diisi` | `config.js` belum diedit / cache | Isi lalu hard refresh |
| Kamera tidak mau jalan | Bukan https / izin ditolak | Pakai alamat github.io, izinkan kamera |

## Panduan hari-H (slideshow)
1. Di laptop yang tersambung ke TV/proyektor, buka `https://<user>.github.io/<repo>/?mode=show` di Chrome.
2. Klik layar atau tekan **F** untuk layar penuh. Kursor hilang sendiri setelah 4 detik.
3. Sambung ke TV/proyektor lewat kabel HDMI (paling stabil) atau cast tab Chrome (menu ⋮ > Cast).
4. Cegah layar tidur: slideshow meminta *wake lock*; tetap atur juga **Sleep/Screen saver = Never** dan mode **Presentasi** saat tersambung ke listrik.
5. Foto baru masuk otomatis (cek tiap 25 detik) dan diputar berikutnya. Jika koneksi putus, foto yang sudah ada tetap berputar.
6. **Menyembunyikan foto tidak pantas:** buka Sheet, tab *List Foto TMP Bergelora*, ubah kolom **Status** foto itu menjadi `Sembunyi`. Hilang dari slideshow dalam ±40 detik (cache 15 detik + polling).
7. **Mengundang tamu:** buat QR dari alamat tamu (mis. lewat Google "QR code generator" atau Canva), cetak dan taruh di meja/panggung. Alamat tamu jangan memakai `?mode=show`.

## Checklist uji (wajib di perangkat asli)
**Android (Chrome)**
- [ ] Izin kamera muncul; daftar kamera terisi; ganti kamera berfungsi.
- [ ] Layar penuh + landscape otomatis; foto 1x tertangkap.
- [ ] Setelah jepret hasil langsung muncul; Unduh / Share moment / Edit berfungsi dari layar hasil.
- [ ] Edit: filter, kecerahan/kontras, putar, geser badge; lalu Unduh / Share moment.
- [ ] Popup quote: kosong tetap bisa Share; teks >120 karakter tidak bisa diketik.
- [ ] Unduh: file JPEG muncul di Downloads/Galeri.
- [ ] Bagikan: file masuk subfolder tim + shortcut di "TMP Bergelora" + 1 baris Sheet.

**iPhone (Safari)**
- [ ] Kamera berjalan (harus https). Layar penuh/auto-landscape tidak didukung iOS: putar HP manual (ada petunjuknya).
- [ ] Unduh membuka lembar Bagikan (pilih *Simpan Gambar* atau *Simpan ke File*).
- [ ] Filter tidak patah-patah; badge bisa digeser.
- [ ] Foto di layar kamera sama dengan hasil (tidak ada bagian terpotong yang tidak terlihat).

**Koneksi lambat/offline**
- [ ] Mode pesawat saat Bagikan: muncul "offline" + Coba lagi; Unduh tetap bisa.
- [ ] Sinyal buruk: tidak terjadi foto ganda setelah Coba lagi.
- [ ] Slideshow: cabut internet, foto tetap berputar; sambung lagi, foto baru masuk.
- [ ] Quote dikosongkan: foto tetap terkirim dan tampil tanpa teks quote.

## Pemeriksaan mandiri (sudah diperiksa pada kode)
- 6 pilihan tim ada; nama folder: Retro, Radio, Kaset, Dingdong, Tamagotchi, No Tim (+ "TMP Bergelora").
- Nama tab Sheet persis `List Foto TMP Bergelora`.
- Unduh memakai `toBlob` JPEG -> unduh langsung (iPhone lewat lembar Bagikan).
- Bagikan: simpan ke Drive + shortcut + tambah 1 baris Sheet.
- Slideshow menampilkan quote (jika ada) dan melewati yang Sembunyi.
- Tidak ada API key/token di kode klien (hanya URL Web App yang memang publik).

## Batas dan hal yang belum teruji
- Saya hanya menguji alur kamera -> edit dengan kamera palsu di browser desktop. **Belum teruji:** Apps Script live, Drive/Sheet, unduh di HP, kamera iPhone, layar penuh/cast.
- Kuota Apps Script (akun gratis): ±20.000 pemanggilan web app/hari dan waktu eksekusi 6 menit; upload 1 foto ±1-3 detik, jadi cukup untuk ratusan foto per acara. Pemuatan slideshow di-cache 15 detik.
- "Putar 90°" memotong foto agar tetap rasio 3:2 (bagian tepi hilang).
- Resolusi aset sumber ±500 px; ikon di badge kecil jadi aman, tapi jangan diperbesar.
