'use strict';

const ExcelJS = require('exceljs');
const { INDICATORS, INDICATOR_NAMES, PAIRS, safeText, computeNasaTlx } = require('./nasaTlx');

const THIN_BORDER = {
  top: { style: 'thin', color: { argb: 'FF000000' } },
  left: { style: 'thin', color: { argb: 'FF000000' } },
  bottom: { style: 'thin', color: { argb: 'FF000000' } },
  right: { style: 'thin', color: { argb: 'FF000000' } },
};

const FILL_HEADER = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9E1F2' } };
const FILL_HIGHLIGHT = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF2CC' } };
const FILL_NOTE = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF4FF' } };

const FONT_NORMAL = { name: 'Arial', size: 10, color: { argb: 'FF000000' } };
const FONT_BOLD = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF000000' } };
const FONT_BLUE = { name: 'Arial', size: 10, color: { argb: 'FF0000FF' } };
const FONT_GREEN = { name: 'Arial', size: 10, color: { argb: 'FF008000' } };
const FONT_TITLE = { name: 'Arial', size: 11, bold: true, color: { argb: 'FF0F2A52' } };

const ALIGN_TOP_WRAP = { vertical: 'top', wrapText: true };
const ALIGN_CENTER_TOP_WRAP = { horizontal: 'center', vertical: 'top', wrapText: true };

function styleCell(cell, { font = FONT_NORMAL, fill = null, border = THIN_BORDER, alignment = ALIGN_TOP_WRAP, numFmt = null } = {}) {
  cell.font = font;
  if (fill) cell.fill = fill;
  if (border) cell.border = border;
  cell.alignment = alignment;
  if (numFmt) cell.numFmt = numFmt;
  return cell;
}

function buildBacaDulu(ws, totalResponses, lastUpdated) {
  ws.getColumn(1).width = 112;
  const rows = [
    ['HASIL KUESIONER PENGUKURAN BEBAN KERJA MENTAL (NASA-TLX)', FONT_TITLE, 22],
    ['Rumus: Produk = bobot × rating; Skor = jumlah produk ÷ 15. Bobot berasal dari 15 perbandingan berpasangan.', FONT_NORMAL, 19],
    ['File ini dihasilkan otomatis dari data terbaru kuesioner (hanya dapat diunduh melalui halaman Admin).', FONT_BOLD, 19],
    ["Struktur workbook mengikuti format Kuesioner_NASA_TLX_27_Responden.xlsx: sheet 'Baca Dulu', 'Rekap', dan satu sheet per responden (R-1, R-2, ...).", FONT_NORMAL, 28],
    ["Sheet 'Rekap' menampilkan kode, nama responden, unit/pekerjaan, nilai produk tiap indikator (MD, PD, TD, OP, FR, EF), total produk, skor, kategori, tanggal, dan usia.", FONT_NORMAL, 28],
    ['Batas kategori: >80 Sangat Tinggi; >60 s.d. 80 Tinggi; >40 s.d. 60 Sedang; ≤40 Di bawah Sedang.', FONT_NORMAL, 19],
    ['Keterangan warna: teks biru = input responden (dapat diubah langsung di Excel), teks hijau = tautan rumus antar-sheet, header biru muda (#D9E1F2), highlight skor/kategori (#FFF2CC).', FONT_NORMAL, 28],
    ['Keterangan kode indikator: MD/KM = Kebutuhan Mental, PD/KF = Kebutuhan Fisik, TD/KW = Kebutuhan Waktu, OP/P = Performansi, FR/TF = Tingkat Frustrasi, EF/TU = Usaha.', FONT_NORMAL, 28],
    [`Total responden tersimpan saat ini: ${totalResponses} orang.`, FONT_BOLD, 19],
    [`Pembaruan terakhir: ${lastUpdated || '-'}`, FONT_NORMAL, 19],
  ];
  rows.forEach(([text, font, height], idx) => {
    const row = ws.getRow(idx + 1);
    const cell = row.getCell(1);
    cell.value = text;
    cell.font = font;
    cell.alignment = ALIGN_TOP_WRAP;
    row.height = height;
  });
}

function buildRekap(ws, responses) {
  const headers = [
    'Kode', 'Responden', 'Unit', 'MD', 'PD', 'TD', 'OP', 'FR', 'EF',
    'Total produk', 'Skor', 'Kategori', 'Tanggal', 'Usia',
  ];
  const widths = [9, 24, 38, 8, 8, 8, 8, 8, 8, 13, 10, 16, 13, 8];
  widths.forEach((w, i) => {
    ws.getColumn(i + 1).width = w;
  });

  const hdrRow = ws.getRow(1);
  hdrRow.height = 22;
  headers.forEach((text, i) => {
    styleCell(hdrRow.getCell(i + 1), {
      font: FONT_BOLD,
      fill: FILL_HEADER,
      alignment: i + 1 >= 4 ? ALIGN_CENTER_TOP_WRAP : ALIGN_TOP_WRAP,
    });
    hdrRow.getCell(i + 1).value = text;
  });

  responses.forEach((resp, idx) => {
    const r = idx + 2;
    const row = ws.getRow(r);
    const code = resp.code;
    const ref = `'${code}'!`;
    const unitDisplay = resp.unit_display || resp.pekerjaan || '-';

    row.getCell(1).value = safeText(code);
    styleCell(row.getCell(1));

    row.getCell(2).value = safeText(resp.nama);
    styleCell(row.getCell(2));

    row.getCell(3).value = safeText(unitDisplay);
    styleCell(row.getCell(3));

    for (let offset = 0; offset < 6; offset++) {
      const c = row.getCell(4 + offset);
      c.value = { formula: `${ref}D${33 + offset}`, result: resp.products?.[INDICATORS[offset].code] };
      styleCell(c, { font: FONT_GREEN, alignment: ALIGN_CENTER_TOP_WRAP });
    }

    const totalCell = row.getCell(10);
    totalCell.value = { formula: `${ref}D39`, result: resp.total_product };
    styleCell(totalCell, { font: FONT_GREEN, alignment: ALIGN_CENTER_TOP_WRAP });

    const scoreCell = row.getCell(11);
    scoreCell.value = { formula: `${ref}D40`, result: Number(resp.total_product) / 15 };
    styleCell(scoreCell, { font: FONT_GREEN, alignment: ALIGN_CENTER_TOP_WRAP, numFmt: '0.00' });

    const catCell = row.getCell(12);
    catCell.value = { formula: `${ref}D41`, result: resp.category };
    styleCell(catCell, { font: FONT_GREEN, alignment: ALIGN_CENTER_TOP_WRAP });

    row.getCell(13).value = safeText(resp.tanggal || '');
    styleCell(row.getCell(13), { alignment: ALIGN_CENTER_TOP_WRAP });

    row.getCell(14).value = Number(resp.usia || 0);
    styleCell(row.getCell(14), { alignment: ALIGN_CENTER_TOP_WRAP });

    row.height = String(unitDisplay).length > 36 || String(resp.nama).length > 24 ? 28 : 19;
  });

  ws.views = [{ state: 'frozen', xSplit: 3, ySplit: 1, topLeftCell: 'D2' }];
  ws.autoFilter = `A1:N${Math.max(1, responses.length + 1)}`;
}

function buildRespondentSheet(ws, resp) {
  const widths = [8, 30, 54, 20, 24];
  widths.forEach((w, i) => {
    ws.getColumn(i + 1).width = w;
  });

  const code = resp.code;
  const nama = safeText(resp.nama);
  const unitDisplay = safeText(resp.unit_display || resp.pekerjaan || '-');
  const tanggal = safeText(resp.tanggal || '');
  const usia = resp.usia ?? '';
  const calc = resp.pair_numbers ? resp : { ...resp, ...computeNasaTlx(resp.pilihan, resp.ratings) };

  ws.getCell('A1').value = `KUESIONER NASA-TLX: ${nama} (${code})`;
  ws.getCell('A1').font = FONT_BOLD;
  ws.getCell('A2').value = `${unitDisplay} | Tanggal: ${tanggal} | Usia: ${usia} tahun`;
  ws.getCell('A2').font = FONT_NORMAL;
  ws.getCell('A3').value = 'Bagian A (Pembobotan): pada tiap pasangan, pilih yang lebih dominan. Isi A atau B di kolom biru.';
  ws.getCell('A3').font = FONT_NORMAL;

  ['No', 'Indikator A', 'Indikator B', 'Pilihan (A/B)', 'Indikator terpilih'].forEach((t, i) => {
    const cell = ws.getRow(4).getCell(i + 1);
    cell.value = t;
    styleCell(cell, {
      font: FONT_BOLD,
      fill: FILL_HEADER,
      alignment: [1, 4, 5].includes(i + 1) ? ALIGN_CENTER_TOP_WRAP : ALIGN_TOP_WRAP,
    });
  });

  PAIRS.forEach(([a, b], i) => {
    const r = 5 + i;
    const ch = String(calc.pilihan[i]).toUpperCase();
    const chosen = ch === 'A' ? a : b;
    const row = ws.getRow(r);
    row.getCell(1).value = i + 1;
    styleCell(row.getCell(1), { alignment: ALIGN_CENTER_TOP_WRAP });

    row.getCell(2).value = `${INDICATOR_NAMES[a]} (${a})`;
    styleCell(row.getCell(2));

    row.getCell(3).value = `${INDICATOR_NAMES[b]} (${b})`;
    styleCell(row.getCell(3));

    row.getCell(4).value = ch;
    styleCell(row.getCell(4), { font: FONT_BLUE, alignment: ALIGN_CENTER_TOP_WRAP });

    row.getCell(5).value = { formula: `IF(D${r}="A","${a}",IF(D${r}="B","${b}",""))`, result: chosen };
    styleCell(row.getCell(5), { alignment: ALIGN_CENTER_TOP_WRAP });
  });

  ws.getCell('A21').value = 'Bagian B (Rating): beri nilai 0-100 untuk setiap indikator.';
  ws.getCell('A21').font = FONT_NORMAL;

  ['Kode', 'Indikator', 'Pertanyaan', 'Rating (0-100)', 'Keterangan'].forEach((t, i) => {
    const cell = ws.getRow(22).getCell(i + 1);
    cell.value = t;
    styleCell(cell, {
      font: FONT_BOLD,
      fill: FILL_HEADER,
      alignment: [1, 4].includes(i + 1) ? ALIGN_CENTER_TOP_WRAP : ALIGN_TOP_WRAP,
    });
  });

  INDICATORS.forEach((ind, i) => {
    const r = 23 + i;
    const row = ws.getRow(r);
    row.height = 28;
    row.getCell(1).value = ind.code;
    styleCell(row.getCell(1), { alignment: ALIGN_CENTER_TOP_WRAP });

    row.getCell(2).value = ind.name;
    styleCell(row.getCell(2));

    row.getCell(3).value = ind.question;
    styleCell(row.getCell(3));

    row.getCell(4).value = Number(calc.ratings[ind.code]);
    styleCell(row.getCell(4), { font: FONT_BLUE, alignment: ALIGN_CENTER_TOP_WRAP });

    row.getCell(5).value = 'Input kuesioner online';
    styleCell(row.getCell(5));
  });

  ws.getCell('A30').value = 'PERHITUNGAN STEP BY STEP';
  ws.getCell('A30').font = FONT_BOLD;
  ws.getCell('A31').value = 'Langkah 1. Bobot = berapa kali indikator dipilih di Bagian A.  Langkah 2. Rating diambil dari Bagian B.  Langkah 3. Produk = bobot × rating.';
  ws.getCell('A31').font = FONT_NORMAL;

  ['Kode', 'Bobot (tally)', 'Uraian perhitungan', 'Produk', 'Nomor pasangan terpilih'].forEach((t, i) => {
    const cell = ws.getRow(32).getCell(i + 1);
    cell.value = t;
    styleCell(cell, {
      font: FONT_BOLD,
      fill: FILL_HEADER,
      alignment: [1, 2, 4].includes(i + 1) ? ALIGN_CENTER_TOP_WRAP : ALIGN_TOP_WRAP,
    });
  });

  INDICATORS.forEach((ind, i) => {
    const r = 33 + i;
    const s = 23 + i;
    const w = calc.weights[ind.code];
    const rt = calc.ratings[ind.code];
    const pr = calc.products[ind.code];
    const nums = calc.pair_numbers[ind.code] || [];
    const row = ws.getRow(r);

    row.getCell(1).value = ind.code;
    styleCell(row.getCell(1), { alignment: ALIGN_CENTER_TOP_WRAP });

    row.getCell(2).value = { formula: `COUNTIF($E$5:$E$19,A${r})`, result: w };
    styleCell(row.getCell(2), { alignment: ALIGN_CENTER_TOP_WRAP });

    row.getCell(3).value = {
      formula: `IF(B${r}=0,"Bobot 0, produk = 0",B${r}&" × "&ROUND(D${s},2)&" = "&ROUND(D${r},2))`,
      result: w === 0 ? 'Bobot 0, produk = 0' : `${w} × ${rt} = ${pr}`,
    };
    styleCell(row.getCell(3));

    row.getCell(4).value = { formula: `B${r}*N(D${s})`, result: pr };
    styleCell(row.getCell(4), { alignment: ALIGN_CENTER_TOP_WRAP });

    row.getCell(5).value = nums.length ? nums.join(', ') : '-';
    styleCell(row.getCell(5));
  });

  // Row 39: Total
  const r39 = ws.getRow(39);
  r39.height = 28;
  r39.getCell(1).value = 'Total';
  styleCell(r39.getCell(1), { font: FONT_BOLD, alignment: ALIGN_CENTER_TOP_WRAP });
  r39.getCell(2).value = { formula: 'SUM(B33:B38)', result: 15 };
  styleCell(r39.getCell(2), { font: FONT_BOLD, alignment: ALIGN_CENTER_TOP_WRAP });
  r39.getCell(3).value = {
    formula: '"Langkah 4. Total produk = "&D33&" + "&D34&" + "&D35&" + "&D36&" + "&D37&" + "&D38&" = "&D39',
    result: `Langkah 4. Total produk = ${INDICATORS.map((x) => calc.products[x.code]).join(' + ')} = ${calc.total_product}`,
  };
  styleCell(r39.getCell(3), { font: FONT_BOLD });
  r39.getCell(4).value = { formula: 'SUM(D33:D38)', result: calc.total_product };
  styleCell(r39.getCell(4), { font: FONT_BOLD, alignment: ALIGN_CENTER_TOP_WRAP });
  r39.getCell(5).value = { formula: 'IF(B39=15,"Bobot valid","Cek: bobot harus 15")', result: 'Bobot valid' };
  styleCell(r39.getCell(5));

  // Row 40: Skor
  const r40 = ws.getRow(40);
  r40.getCell(1).value = 'Skor';
  styleCell(r40.getCell(1), { font: FONT_BOLD, alignment: ALIGN_CENTER_TOP_WRAP });
  r40.getCell(2).value = 'Skor = total ÷ 15';
  styleCell(r40.getCell(2));
  r40.getCell(3).value = {
    formula: '"Langkah 5. "&D39&" ÷ 15 = "&TEXT(D40,"0.00")',
    result: `Langkah 5. ${calc.total_product} ÷ 15 = ${Number(calc.score).toFixed(2)}`,
  };
  styleCell(r40.getCell(3));
  r40.getCell(4).value = { formula: 'D39/15', result: Number(calc.total_product) / 15 };
  styleCell(r40.getCell(4), {
    font: FONT_BOLD,
    fill: FILL_HIGHLIGHT,
    alignment: ALIGN_CENTER_TOP_WRAP,
    numFmt: '0.00',
  });

  // Row 41: Kategori
  const r41 = ws.getRow(41);
  r41.height = 28;
  r41.getCell(1).value = 'Kategori';
  styleCell(r41.getCell(1), { font: FONT_BOLD, alignment: ALIGN_CENTER_TOP_WRAP });
  r41.getCell(2).value = 'Langkah 6. Klasifikasi';
  styleCell(r41.getCell(2));
  r41.getCell(3).value = '>80 Sangat Tinggi; >60 s.d. 80 Tinggi; >40 s.d. 60 Sedang';
  styleCell(r41.getCell(3));
  r41.getCell(4).value = {
    formula: 'IF(D40>80,"Sangat Tinggi",IF(D40>60,"Tinggi",IF(D40>40,"Sedang","Di bawah Sedang")))',
    result: calc.category,
  };
  styleCell(r41.getCell(4), {
    font: FONT_BOLD,
    fill: FILL_HIGHLIGHT,
    alignment: ALIGN_CENTER_TOP_WRAP,
  });

  // Row 43: Note
  ws.mergeCells('A43:E43');
  const r43 = ws.getRow(43);
  r43.height = 32;
  for (let c = 1; c <= 5; c++) {
    styleCell(r43.getCell(c), { fill: FILL_NOTE });
  }
  r43.getCell(1).value =
    `Catatan: Data dikirim melalui Kuesioner Web NASA-TLX pada ${resp.submitted_at || '-'}. ` +
    'Sel berwarna biru (pilihan A/B dan rating) dapat diubah; seluruh perhitungan menyesuaikan otomatis.';
}

async function buildExcelBuffer(responses) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Kuesioner NASA-TLX Web';
  wb.calcProperties.fullCalcOnLoad = true;

  const wsInfo = wb.addWorksheet('Baca Dulu');
  const lastUpdated = responses.length ? responses[responses.length - 1].submitted_at : '-';
  buildBacaDulu(wsInfo, responses.length, lastUpdated);

  const wsRekap = wb.addWorksheet('Rekap');
  buildRekap(wsRekap, responses);

  for (const resp of responses) {
    const ws = wb.addWorksheet(resp.code);
    buildRespondentSheet(ws, resp);
  }

  return Buffer.from(await wb.xlsx.writeBuffer());
}

module.exports = { buildExcelBuffer };
