# Kuesioner NASA-TLX Web (Terpisah Responden & Admin — Siap Deploy Vercel)

Website bertema **biru dan putih** untuk kuesioner penilaian analisis beban kerja mental menggunakan metode **NASA-TLX**, dengan pemisahan penuh antara **halaman responden** dan **halaman rekap admin**, serta siap di-deploy ke **Vercel**.

## Pemisahan Halaman & Keamanan
| Halaman | URL | Akses | Isi |
| --- | --- | --- | --- |
| **Formulir Responden** | `/` | Publik | Hanya formulir identitas, 15 perbandingan berpasangan, skala rating 0–100, panduan skala, dan layar *Terima Kasih* setelah mengirim. **Tidak menampilkan skor, kategori, bobot, jumlah responden, link admin, maupun tombol Excel.** |
| **Panel Admin & Rekap** | `/admin` | Wajib Login (`ADMIN_PASSWORD`) | Dashboard KPI, grafik, tabel `Rekap`, detail perhitungan *step-by-step*, hapus responden, **Download Excel (.xlsx)**, **Download CSV**, dan tombol **Buka Google Sheets**. |

Endpoint `POST /api/submit` hanya mengembalikan:
```json
{ "ok": true, "message": "Terima kasih, jawaban kuesioner Anda telah berhasil direkam." }
```
Seluruh endpoint data & ekspor (`/api/admin/responses`, `/api/admin/export/xlsx`, `/api/admin/export/csv`) dilindungi cookie sesi `HttpOnly` bertanda tangan HMAC-SHA256 dan akan mengembalikan `401 Unauthorized` jika belum login sebagai admin.

---

## Panduan Deploy ke Vercel + Google Sheets Real-Time

Karena server Vercel tidak menyimpan file permanen di disk, penyimpanan **real-time** menggunakan **Google Sheets (Apps Script)** — gratis dan format spreadsheet-nya identik dengan `Kuesioner_NASA_TLX_27_Responden.xlsx`.

### Langkah 1: Siapkan Google Sheets
1. Buka Google Sheets, buat spreadsheet baru.
2. Klik **Extensions > Apps Script**.
3. Hapus kode bawaan, lalu tempel seluruh isi file **`apps-script/Code.gs`**.
4. Ganti nilai `SECRET` pada baris atas dengan kata rahasia panjang Anda sendiri, lalu klik **Save**.
5. Klik **Deploy > New deployment**:
   - Select type: **Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**
6. Berikan izin akses saat diminta, lalu salin URL yang berakhiran `/exec`.
7. Salin juga URL Google Spreadsheet Anda dari address bar browser (opsional, untuk tombol *Buka Google Sheets* di panel admin).

> **Catatan:** Saat pertama kali ada input masuk, script otomatis membuat sheet `Baca Dulu`, `Rekap`, sheet responden (`R-1`, `R-2`, …), serta sheet tersembunyi `_RawData` (jangan hapus `_RawData` karena dipakai dashboard `/admin` dan ekspor `.xlsx`).

### Langkah 2: Deploy ke Vercel
#### Opsi A — Lewat CLI
```powershell
cd "e:\1. Magang\28. Beban Kerja Nasa TLX\nasa-tlx-web"
npm install
npx vercel
```
Lalu tambahkan Environment Variables di dashboard Vercel (**Project Settings > Environment Variables**):
| Key | Nilai |
| --- | --- |
| `ADMIN_PASSWORD` | Password kuat untuk login ke `/admin` |
| `SESSION_SECRET` | String acak panjang untuk tanda tangan sesi login |
| `GOOGLE_SCRIPT_URL` | URL Web App Apps Script (berakhiran `/exec`) |
| `GOOGLE_SCRIPT_SECRET` | Sama persis dengan `SECRET` di `apps-script/Code.gs` |
| `GOOGLE_SHEETS_URL` | *(Opsional)* URL spreadsheet Google Sheets |

Setelah variabel tersimpan, deploy produksi:
```powershell
npx vercel --prod
```

#### Opsi B — Lewat GitHub + Dashboard Vercel
1. Push folder `nasa-tlx-web` ke repository GitHub.
2. Buka Vercel → **Add New Project** → pilih repository tersebut.
3. Masukkan Environment Variables di atas sebelum/sesudah klik **Deploy**.
4. Bagikan **hanya URL utama** (`https://domain-anda.vercel.app/`) kepada responden. Simpan URL `https://domain-anda.vercel.app/admin` untuk Anda/tim peneliti.

---

## Menjalankan Secara Lokal (Uji Coba di Komputer)
1. Salin `.env.example` menjadi `.env.local` dan isi minimal `ADMIN_PASSWORD` (bila `GOOGLE_SCRIPT_URL` dikosongkan di lokal, data otomatis tersimpan di `data/responses.json` dan `output/Hasil_Kuesioner_NASA_TLX.xlsx`).
2. Jalankan `npm install` (sekali saja agar fitur ekspor `.xlsx` aktif).
3. Jalankan `npm start` atau klik ganda **`start.bat`**.
4. Buka:
   - Form Responden: **`http://localhost:3000/`**
   - Dashboard Admin: **`http://localhost:3000/admin`**

---

## Struktur Proyek
```text
nasa-tlx-web/
├── vercel.json                 # Routing (/admin, /api/admin/export/*) & security headers
├── package.json                # Dependensi (exceljs) & script start
├── dev-server.js               # Server preview lokal yang identik dengan Vercel
├── start.bat                   # Launcher lokal Windows
├── .env.example                # Contoh Environment Variables
├── apps-script/
│   └── Code.gs                 # Google Sheets Web App (submit, list, delete + format Excel acuan)
├── lib/
│   ├── auth.js                 # Verifikasi password admin & cookie sesi HMAC-SHA256
│   ├── nasaTlx.js              # Validasi & perhitungan NASA-TLX + CSV
│   ├── excelBuilder.js         # Pembuat file .xlsx (ExcelJS) sesuai format acuan
│   └── store.js                # Adapter Google Sheets (Vercel) / lokal (dev)
├── api/
│   ├── submit.js               # POST publik (responden) — hanya mengembalikan pesan sukses
│   └── admin/
│       ├── login.js            # POST login admin
│       ├── logout.js           # POST logout admin
│       ├── check.js            # GET status sesi admin
│       ├── responses.js        # GET rekap & DELETE responden (wajib login)
│       └── export.js           # GET ekspor .xlsx / .csv (wajib login)
└── public/
    ├── index.html              # Halaman kuesioner khusus responden
    ├── app.js                  # Logika form responden & layar terima kasih
    ├── admin.html              # Halaman login & dashboard khusus admin
    ├── admin.js                # Logika dashboard admin, modal detail, hapus, ekspor
    └── styles.css              # Desain biru-putih bersama
```

> Setiap kali mengubah `apps-script/Code.gs`, jangan lupa memperbarui versi deployment di Apps Script: **Deploy > Manage deployments > Edit > Version: New version**.
