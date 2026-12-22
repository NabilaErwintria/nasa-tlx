# Kuesioner NASA-TLX Web (Real-Time Excel & Spreadsheet)

Aplikasi website bertema **biru dan putih** untuk kuesioner penilaian analisis beban kerja mental menggunakan metode **NASA-TLX**, mengacu pada:
- **Desain kuesioner**: `2021_TA_IND_170601044_LAMPIRAN.pdf` (identitas operator, penjelasan 6 indikator, 15 perbandingan berpasangan, skala rating visual 0–100, dan panduan skala 0–25 / 26–50 / 51–75 / 76–100).
- **Format output Excel**: `Kuesioner_NASA_TLX_27_Responden.xlsx` (sheet `Baca Dulu`, `Rekap`, dan satu sheet perhitungan per responden `R-1`, `R-2`, ... lengkap dengan rumus `IF`, `COUNTIF`, `SUM`, `ROUND`, `TEXT`, tautan lintas-sheet, header `#D9E1F2`, teks input biru `#0000FF`, tautan hijau `#008000`, dan highlight skor/kategori `#FFF2CC`).

## Fitur Utama
1. **Form Kuesioner NASA-TLX lengkap** sesuai PDF lampiran:
   - Identitas: Hari/Tanggal, Nama Operator/Responden, Jenis Pekerjaan, Unit/Departemen (opsional), Usia.
   - **Bagian A**: 15 perbandingan berpasangan dengan rekap bobot (tally) sementara otomatis.
   - **Bagian B**: 6 skala rating visual bergaris (0–100, kelipatan 5, tanda tengah 50 lebih tinggi) lengkap dengan keterangan rentang 0–25 / 26–50 / 51–75 / 76–100 secara langsung.
   - Tombol **Isi Contoh (Citra)** untuk pengujian cepat (terverifikasi sesuai sheet `BNI-1`: total produk `1245`, skor `83,00`, kategori `Sangat Tinggi`).
2. **Update Excel Real-Time**:
   - Setiap ada responden baru menekan **Kirim Jawaban**, file `output/Hasil_Kuesioner_NASA_TLX.xlsx` langsung diperbarui otomatis beserta sheet baru (`R-1`, `R-2`, ...) dan baris baru pada `Rekap`.
   - Jika file `.xlsx` sedang dibuka di Microsoft Excel (terkunci Windows), data tetap aman tersimpan di `data/responses.json`, salinan terbaru disimpan ke `output/Hasil_Kuesioner_NASA_TLX_TERBARU.xlsx`, dan tombol **Download Excel (.xlsx)** selalu menghasilkan versi terbaru.
3. **Dashboard & Rekap Real-Time (SSE)**:
   - Terhubung secara real-time melalui Server-Sent Events (`/api/stream`), jadi setiap input baru langsung tampil di tabel rekap & grafik tanpa perlu refresh browser.
   - Dilengkapi pencarian, filter kategori, modal **Detail Step-by-Step**, hapus data, **Download Excel (.xlsx)**, dan **Download CSV**.
4. **Opsional: Sinkronisasi Real-Time ke Google Sheets**:
   - Tersedia script siap pakai di `apps-script/Code.gs` dengan format sheet dan rumus yang identik dengan Excel acuan.

## Cara Menjalankan (Lokal di Windows)

### Prasyarat
- Python 3.10+ (paket `openpyxl` sudah terpasang; jika belum, jalankan `pip install -r requirements.txt`).

### Menjalankan Server
- **Cara cepat**: klik ganda file **`start.bat`**.
- **Atau lewat terminal**:
  ```powershell
  cd "e:\1. Magang\28. Beban Kerja Nasa TLX\nasa-tlx-web"
  python server.py
  ```
- Buka browser di **`http://localhost:5000`**.
- File Excel yang diperbarui real-time ada di:
  `output\Hasil_Kuesioner_NASA_TLX.xlsx`

## Integrasi Google Sheets Real-Time (Opsional)
Jika Anda juga ingin setiap input baru masuk ke Google Sheets secara real-time:
1. Buat Google Spreadsheet baru → buka **Extensions > Apps Script**.
2. Salin seluruh isi `apps-script/Code.gs` ke editor Apps Script.
3. Ubah nilai `SECRET` menjadi kata rahasia Anda sendiri, lalu simpan.
4. Klik **Deploy > New deployment > Web app**:
   - *Execute as*: **Me**
   - *Who has access*: **Anyone**
5. Salin URL yang berakhiran `/exec`.
6. Salin `.env.example` menjadi `.env`, lalu isi:
   ```env
   GOOGLE_SCRIPT_URL=https://script.google.com/macros/s/XXXX/exec
   GOOGLE_SCRIPT_SECRET=kata_rahasia_anda
   ```
7. Restart `python server.py`. Setiap input baru otomatis masuk ke **file Excel lokal** sekaligus **Google Sheets** secara real-time!

## Struktur Folder
```text
nasa-tlx-web/
├── server.py                      # Server HTTP real-time (API + SSE + static files)
├── excel_exporter.py              # Pembuat & updater Excel sesuai format acuan
├── requirements.txt               # Dependensi Python (openpyxl)
├── start.bat                      # Launcher sekali klik untuk Windows
├── .env.example                   # Contoh konfigurasi Google Sheets & port
├── data/
│   └── responses.json             # Penyimpanan data responden
├── output/
│   └── Hasil_Kuesioner_NASA_TLX.xlsx  # File Excel hasil real-time
├── public/
│   ├── index.html                 # Antarmuka website biru-putih
│   ├── styles.css                 # Tema visual biru-putih responsif
│   └── app.js                     # Logika form, skala visual, SSE & dashboard
└── apps-script/
    └── Code.gs                    # Script Google Sheets real-time (opsional)
```
