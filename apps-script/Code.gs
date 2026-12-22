/**
 * Google Apps Script - Sinkronisasi Real-Time Kuesioner NASA-TLX
 * Format sheet 100% mengikuti Kuesioner_NASA_TLX_27_Responden.xlsx:
 *   - Baca Dulu
 *   - Rekap (A: Kode, B: Responden, C: Unit, D..I: MD/PD/TD/OP/FR/EF, J: Total produk, K: Skor, L: Kategori, M: Tanggal, N: Usia)
 *   - Sheet per responden (R-1, R-2, ...) dengan rumus COUNTIF, produk, SUM, Skor / 15, dan IF Kategori
 */

const SECRET = 'GANTI_DENGAN_KATA_RAHASIA';

const INDICATORS = [
  ['MD', 'Kebutuhan Mental', 'Seberapa besar usaha mental yang dibutuhkan untuk pekerjaan Anda?'],
  ['PD', 'Kebutuhan Fisik', 'Seberapa besar usaha fisik yang dibutuhkan untuk pekerjaan Anda?'],
  ['TD', 'Kebutuhan Waktu', 'Seberapa besar tekanan waktu yang Anda rasakan saat melakukan pekerjaan?'],
  ['OP', 'Performansi', 'Seberapa besar tingkat keberhasilan Anda dalam melakukan pekerjaan?'],
  ['FR', 'Tingkat Frustrasi', 'Seberapa besar kecemasan, perasaan tertekan, dan stres yang Anda rasakan dalam pekerjaan?'],
  ['EF', 'Usaha', 'Seberapa besar kerja mental dan fisik yang dibutuhkan untuk menyelesaikan pekerjaan?'],
];

const IND_NAMES = {
  MD: 'Kebutuhan Mental',
  PD: 'Kebutuhan Fisik',
  TD: 'Kebutuhan Waktu',
  OP: 'Performansi',
  FR: 'Tingkat Frustrasi',
  EF: 'Usaha',
};

const PAIRS = [
  ['MD', 'PD'], ['MD', 'TD'], ['MD', 'OP'], ['MD', 'EF'], ['MD', 'FR'],
  ['PD', 'TD'], ['PD', 'OP'], ['PD', 'EF'], ['PD', 'FR'],
  ['TD', 'OP'], ['TD', 'EF'], ['TD', 'FR'],
  ['OP', 'EF'], ['OP', 'FR'],
  ['EF', 'FR'],
];

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    const d = JSON.parse(e.postData.contents);
    if (SECRET && d.secret !== SECRET) {
      return jsonOut({ ok: false, error: 'Akses ditolak: secret tidak cocok.' });
    }
    lock.waitLock(20000);
    const result = simpanResponden(d);
    return jsonOut({ ok: true, code: result.code });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function aman(v) {
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(v)) return "'" + v;
  return v;
}

function applyTable(sh, row, col, values, options) {
  const rng = sh.getRange(row, col, values.length, values[0].length);
  rng.setValues(values)
    .setBorder(true, true, true, true, true, true, '#000000', SpreadsheetApp.BorderStyle.SOLID)
    .setVerticalAlignment('top')
    .setWrap(true)
    .setFontFamily('Arial')
    .setFontSize(10);
  if (options && options.header) {
    rng.setBackground('#D9E1F2').setFontWeight('bold');
  }
  return rng;
}

function pastikanSheetDasar(ss) {
  let info = ss.getSheetByName('Baca Dulu');
  if (!info) {
    info = ss.insertSheet('Baca Dulu', 0);
    info.setColumnWidth(1, 780);
    const notes = [
      ['HASIL KUESIONER PENGUKURAN BEBAN KERJA MENTAL (NASA-TLX)'],
      ['Rumus: Produk = bobot × rating; Skor = jumlah produk ÷ 15. Bobot berasal dari 15 perbandingan berpasangan.'],
      ['Spreadsheet ini diperbarui secara otomatis (real-time) setiap ada input baru dari website kuesioner.'],
      ['Struktur sheet mengikuti format Kuesioner_NASA_TLX_27_Responden.xlsx: Baca Dulu, Rekap, dan R-1, R-2, ...'],
      ['Batas kategori: >80 Sangat Tinggi; >60 s.d. 80 Tinggi; >40 s.d. 60 Sedang; ≤40 Di bawah Sedang.'],
      ['Warna: teks biru = input responden, teks hijau = tautan antar-sheet, header biru muda (#D9E1F2), highlight skor (#FFF2CC).'],
    ];
    info.getRange(1, 1, notes.length, 1).setValues(notes).setFontFamily('Arial').setFontSize(10).setWrap(true);
    info.getRange('A1').setFontWeight('bold').setFontSize(11).setFontColor('#0F2A52');
    info.getRange('A3').setFontWeight('bold');
  }

  let rek = ss.getSheetByName('Rekap');
  if (!rek) {
    rek = ss.insertSheet('Rekap', 1);
    const headers = ['Kode', 'Responden', 'Unit', 'MD', 'PD', 'TD', 'OP', 'FR', 'EF', 'Total produk', 'Skor', 'Kategori', 'Tanggal', 'Usia'];
    const widths = [70, 180, 270, 62, 62, 62, 62, 62, 62, 95, 78, 120, 98, 62];
    widths.forEach((w, i) => rek.setColumnWidth(i + 1, w));
    applyTable(rek, 1, 1, [headers], { header: true });
    rek.getRange(1, 4, 1, 11).setHorizontalAlignment('center');
    rek.setFrozenRows(1);
    rek.setFrozenColumns(3);
  }
  return rek;
}

function simpanResponden(d) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const rek = pastikanSheetDasar(ss);

  // Gunakan kode dari server jika dikirim, atau buat kode berikutnya
  let kode = d.code && !ss.getSheetByName(d.code) ? d.code : null;
  if (!kode) {
    let n = Math.max(1, rek.getLastRow());
    while (ss.getSheetByName('R-' + n)) n++;
    kode = 'R-' + n;
  }

  const sh = ss.insertSheet(kode, ss.getNumSheets());
  [60, 220, 380, 145, 180].forEach((w, i) => sh.setColumnWidth(i + 1, w));

  const unitDisplay = d.unit_display || (d.unit ? d.unit + ' - ' + d.pekerjaan : d.pekerjaan) || '-';
  sh.getRange('A1').setValue('KUESIONER NASA-TLX: ' + aman(d.nama) + ' (' + kode + ')').setFontFamily('Arial').setFontSize(10).setFontWeight('bold');
  sh.getRange('A2').setValue(aman(unitDisplay) + ' | Tanggal: ' + aman(d.tanggal) + ' | Usia: ' + d.usia + ' tahun').setFontFamily('Arial').setFontSize(10);
  sh.getRange('A3').setValue('Bagian A (Pembobotan): pada tiap pasangan, pilih yang lebih dominan. Isi A atau B di kolom biru.').setFontFamily('Arial').setFontSize(10);

  applyTable(sh, 4, 1, [['No', 'Indikator A', 'Indikator B', 'Pilihan (A/B)', 'Indikator terpilih']], { header: true });

  const pairRows = [];
  const pairNums = { MD: [], PD: [], TD: [], OP: [], FR: [], EF: [] };
  PAIRS.forEach(([a, b], i) => {
    const r = 5 + i;
    const ch = String(d.pilihan[i]).toUpperCase();
    const chosen = ch === 'A' ? a : b;
    pairNums[chosen].push(i + 1);
    pairRows.push([
      i + 1,
      IND_NAMES[a] + ' (' + a + ')',
      IND_NAMES[b] + ' (' + b + ')',
      ch,
      `=IF(D${r}="A","${a}",IF(D${r}="B","${b}",""))`,
    ]);
  });
  applyTable(sh, 5, 1, pairRows);
  sh.getRange('A5:A19').setHorizontalAlignment('center');
  sh.getRange('D5:D19').setFontColor('#0000FF').setHorizontalAlignment('center');
  sh.getRange('E5:E19').setHorizontalAlignment('center');

  sh.getRange('A21').setValue('Bagian B (Rating): beri nilai 0-100 untuk setiap indikator.').setFontFamily('Arial').setFontSize(10);
  applyTable(sh, 22, 1, [['Kode', 'Indikator', 'Pertanyaan', 'Rating (0-100)', 'Keterangan']], { header: true });
  const ratingRows = INDICATORS.map(([k, nm, q]) => [k, nm, q, Number(d.ratings[k]), 'Input kuesioner online']);
  applyTable(sh, 23, 1, ratingRows);
  sh.getRange('A23:A28').setHorizontalAlignment('center');
  sh.getRange('D23:D28').setFontColor('#0000FF').setHorizontalAlignment('center');

  sh.getRange('A30').setValue('PERHITUNGAN STEP BY STEP').setFontFamily('Arial').setFontSize(10).setFontWeight('bold');
  sh.getRange('A31').setValue('Langkah 1. Bobot = berapa kali indikator dipilih di Bagian A.  Langkah 2. Rating diambil dari Bagian B.  Langkah 3. Produk = bobot × rating.').setFontFamily('Arial').setFontSize(10);
  applyTable(sh, 32, 1, [['Kode', 'Bobot (tally)', 'Uraian perhitungan', 'Produk', 'Nomor pasangan terpilih']], { header: true });

  const calcRows = INDICATORS.map(([k], i) => {
    const r = 33 + i;
    const s = 23 + i;
    const ns = pairNums[k].length ? pairNums[k].join(', ') : '-';
    return [
      k,
      `=COUNTIF($E$5:$E$19,A${r})`,
      `=IF(B${r}=0,"Bobot 0, produk = 0",B${r}&" × "&ROUND(D${s},2)&" = "&ROUND(D${r},2))`,
      `=B${r}*N(D${s})`,
      ns,
    ];
  });
  applyTable(sh, 33, 1, calcRows);
  sh.getRange('A33:B38').setHorizontalAlignment('center');
  sh.getRange('D33:D38').setHorizontalAlignment('center');

  applyTable(sh, 39, 1, [
    ['Total', '=SUM(B33:B38)', '="Langkah 4. Total produk = "&D33&" + "&D34&" + "&D35&" + "&D36&" + "&D37&" + "&D38&" = "&D39', '=SUM(D33:D38)', '=IF(B39=15,"Bobot valid","Cek: bobot harus 15")'],
    ['Skor', 'Skor = total ÷ 15', '="Langkah 5. "&D39&" ÷ 15 = "&TEXT(D40,"0.00")', '=D39/15', ''],
    ['Kategori', 'Langkah 6. Klasifikasi', '>80 Sangat Tinggi; >60 s.d. 80 Tinggi; >40 s.d. 60 Sedang', '=IF(D40>80,"Sangat Tinggi",IF(D40>60,"Tinggi",IF(D40>40,"Sedang","Di bawah Sedang")))', ''],
  ]);
  sh.getRange('A39:D39').setFontWeight('bold');
  sh.getRange('A40:A41').setFontWeight('bold');
  sh.getRange('D40').setNumberFormat('0.00');
  sh.getRange('D40:D41').setBackground('#FFF2CC').setFontWeight('bold').setHorizontalAlignment('center');

  sh.getRange('A43:E43').merge()
    .setValue('Catatan: Data dikirim melalui Kuesioner Web NASA-TLX pada ' + (d.submitted_at || new Date().toISOString()) + '. Sel berwarna biru dapat diubah; perhitungan menyesuaikan otomatis.')
    .setBackground('#EEF4FF')
    .setBorder(true, true, true, true, true, true, '#000000', SpreadsheetApp.BorderStyle.SOLID)
    .setWrap(true)
    .setFontFamily('Arial')
    .setFontSize(10);

  // Tambah baris ke sheet Rekap dengan tautan antar-sheet
  const ref = `'${kode}'!`;
  const row = rek.getLastRow() + 1;
  applyTable(rek, row, 1, [[
    kode,
    aman(d.nama),
    aman(unitDisplay),
    `=${ref}D33`,
    `=${ref}D34`,
    `=${ref}D35`,
    `=${ref}D36`,
    `=${ref}D37`,
    `=${ref}D38`,
    `=${ref}D39`,
    `=${ref}D40`,
    `=${ref}D41`,
    aman(d.tanggal),
    Number(d.usia),
  ]]);
  rek.getRange(row, 4, 1, 9).setFontColor('#008000').setHorizontalAlignment('center');
  rek.getRange(row, 11).setNumberFormat('0.00');
  rek.getRange(row, 13, 1, 2).setHorizontalAlignment('center');

  return { code: kode };
}
