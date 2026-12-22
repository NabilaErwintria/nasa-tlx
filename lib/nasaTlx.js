'use strict';

// Urutan indikator sesuai sheet Rekap & sheet responden Kuesioner_NASA_TLX_27_Responden.xlsx
const INDICATORS = [
  {
    code: 'MD',
    idCode: 'KM',
    name: 'Kebutuhan Mental',
    question: 'Seberapa besar usaha mental yang dibutuhkan untuk pekerjaan Anda?',
  },
  {
    code: 'PD',
    idCode: 'KF',
    name: 'Kebutuhan Fisik',
    question: 'Seberapa besar usaha fisik yang dibutuhkan untuk pekerjaan Anda?',
  },
  {
    code: 'TD',
    idCode: 'KW',
    name: 'Kebutuhan Waktu',
    question: 'Seberapa besar tekanan waktu yang Anda rasakan saat melakukan pekerjaan?',
  },
  {
    code: 'OP',
    idCode: 'P',
    name: 'Performansi',
    question: 'Seberapa besar tingkat keberhasilan Anda dalam melakukan pekerjaan?',
  },
  {
    code: 'FR',
    idCode: 'TF',
    name: 'Tingkat Frustrasi',
    question: 'Seberapa besar kecemasan, perasaan tertekan, dan stres yang Anda rasakan dalam pekerjaan?',
  },
  {
    code: 'EF',
    idCode: 'TU',
    name: 'Usaha',
    question: 'Seberapa besar kerja mental dan fisik yang dibutuhkan untuk menyelesaikan pekerjaan?',
  },
];

const CODE_ORDER = INDICATORS.map((i) => i.code);
const INDICATOR_NAMES = Object.fromEntries(INDICATORS.map((i) => [i.code, i.name]));

// 15 pasangan perbandingan berpasangan (PDF Lampiran hal. 89 & Excel rows 5-19)
const PAIRS = [
  ['MD', 'PD'], ['MD', 'TD'], ['MD', 'OP'], ['MD', 'EF'], ['MD', 'FR'],
  ['PD', 'TD'], ['PD', 'OP'], ['PD', 'EF'], ['PD', 'FR'],
  ['TD', 'OP'], ['TD', 'EF'], ['TD', 'FR'],
  ['OP', 'EF'], ['OP', 'FR'],
  ['EF', 'FR'],
];

function safeText(value) {
  if (typeof value === 'string' && value.length > 0 && /^[=+\-@\t\r]/.test(value)) {
    return "'" + value;
  }
  return value;
}

function classifyScore(score) {
  if (score > 80) return 'Sangat Tinggi';
  if (score > 60) return 'Tinggi';
  if (score > 40) return 'Sedang';
  return 'Di bawah Sedang';
}

function computeNasaTlx(pilihanAB, rawRatings) {
  if (!Array.isArray(pilihanAB) || pilihanAB.length !== 15) {
    throw new Error('Pilihan perbandingan berpasangan harus berjumlah tepat 15.');
  }
  if (!rawRatings || typeof rawRatings !== 'object') {
    throw new Error('Data rating indikator tidak valid.');
  }

  const weights = {};
  const pairNumbers = {};
  CODE_ORDER.forEach((c) => {
    weights[c] = 0;
    pairNumbers[c] = [];
  });

  const cleanChoices = [];
  const selectedCodes = [];

  for (let i = 0; i < 15; i++) {
    const ch = String(pilihanAB[i] || '').trim().toUpperCase();
    if (ch !== 'A' && ch !== 'B') {
      throw new Error(`Pilihan pasangan nomor ${i + 1} harus A atau B.`);
    }
    const chosen = ch === 'A' ? PAIRS[i][0] : PAIRS[i][1];
    cleanChoices.push(ch);
    selectedCodes.push(chosen);
    weights[chosen] += 1;
    pairNumbers[chosen].push(i + 1);
  }

  const ratings = {};
  const products = {};
  let totalProduct = 0;

  for (const code of CODE_ORDER) {
    const raw = rawRatings[code];
    if (raw === undefined || raw === null || raw === '') {
      throw new Error(`Rating indikator ${code} wajib diisi.`);
    }
    const num = Number(raw);
    if (!Number.isFinite(num) || num < 0 || num > 100) {
      throw new Error(`Rating ${code} harus berupa angka antara 0 dan 100.`);
    }
    const cleanVal = Number.isInteger(num) ? num : Math.round(num * 100) / 100;
    ratings[code] = cleanVal;
    const prod = Math.round(weights[code] * cleanVal * 100) / 100;
    products[code] = prod;
    totalProduct += prod;
  }

  totalProduct = Math.round(totalProduct * 100) / 100;
  const rawScore = totalProduct / 15;
  const score = Math.round(rawScore * 100) / 100;
  const category = classifyScore(rawScore);

  return {
    pilihan: cleanChoices,
    ratings,
    weights,
    products,
    pair_numbers: pairNumbers,
    selected_codes: selectedCodes,
    total_product: totalProduct,
    score,
    category,
  };
}

function validateSubmissionPayload(body) {
  if (!body || typeof body !== 'object') {
    throw new Error('Data kuesioner tidak valid.');
  }
  const tanggal = String(body.tanggal || '').trim();
  const nama = String(body.nama || '').trim();
  const pekerjaan = String(body.pekerjaan || '').trim();
  const unit = String(body.unit || '').trim();
  const usia = Number(body.usia);

  if (!tanggal) throw new Error('Hari/Tanggal wajib diisi.');
  if (!nama) throw new Error('Nama Operator/Responden wajib diisi.');
  if (!pekerjaan) throw new Error('Jenis Pekerjaan wajib diisi.');
  if (nama.length > 100 || pekerjaan.length > 100 || unit.length > 100) {
    throw new Error('Teks identitas terlalu panjang (maks. 100 karakter).');
  }
  if (!Number.isInteger(usia) || usia < 15 || usia > 80) {
    throw new Error('Usia harus berupa angka bulat antara 15 sampai 80 tahun.');
  }

  const calc = computeNasaTlx(body.pilihan, body.ratings);
  const unitDisplay = unit ? `${unit} - ${pekerjaan}` : pekerjaan;
  const submittedAt = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Jakarta' });

  return {
    tanggal,
    nama,
    pekerjaan,
    unit,
    unit_display: unitDisplay,
    usia,
    ...calc,
    submitted_at: submittedAt,
  };
}

function computeSummary(responses) {
  const total = responses.length;
  const categories = {
    'Sangat Tinggi': 0,
    Tinggi: 0,
    Sedang: 0,
    'Di bawah Sedang': 0,
  };
  const productSums = {};
  const ratingSums = {};
  const weightSums = {};
  CODE_ORDER.forEach((c) => {
    productSums[c] = 0;
    ratingSums[c] = 0;
    weightSums[c] = 0;
  });

  if (total === 0) {
    return {
      total: 0,
      avg_score: 0,
      max_score: 0,
      min_score: 0,
      categories,
      dominant_indicator: null,
      indicator_stats: CODE_ORDER.map((code) => ({
        code,
        name: INDICATOR_NAMES[code],
        avg_rating: 0,
        avg_weight: 0,
        avg_product: 0,
        total_product: 0,
      })),
    };
  }

  const scores = [];
  for (const r of responses) {
    scores.push(Number(r.score));
    const cat = r.category || 'Di bawah Sedang';
    categories[cat] = (categories[cat] || 0) + 1;
    for (const c of CODE_ORDER) {
      productSums[c] += Number(r.products?.[c] || 0);
      ratingSums[c] += Number(r.ratings?.[c] || 0);
      weightSums[c] += Number(r.weights?.[c] || 0);
    }
  }

  const stats = CODE_ORDER.map((code) => ({
    code,
    name: INDICATOR_NAMES[code],
    avg_rating: Math.round((ratingSums[code] / total) * 100) / 100,
    avg_weight: Math.round((weightSums[code] / total) * 100) / 100,
    avg_product: Math.round((productSums[code] / total) * 100) / 100,
    total_product: Math.round(productSums[code] * 100) / 100,
  }));

  const dominant = stats.reduce((best, cur) =>
    cur.total_product > best.total_product ? cur : best
  );

  return {
    total,
    avg_score: Math.round((scores.reduce((a, b) => a + b, 0) / total) * 100) / 100,
    max_score: Math.round(Math.max(...scores) * 100) / 100,
    min_score: Math.round(Math.min(...scores) * 100) / 100,
    categories,
    dominant_indicator: dominant,
    indicator_stats: stats,
  };
}

function buildCsv(responses) {
  const escCsv = (val) => {
    const s = String(safeText(val ?? ''));
    if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  };
  const header = [
    'Kode', 'Responden', 'Unit', 'MD', 'PD', 'TD', 'OP', 'FR', 'EF',
    'Total produk', 'Skor', 'Kategori', 'Tanggal', 'Usia',
  ];
  const lines = [header.map(escCsv).join(',')];
  for (const r of responses) {
    lines.push([
      r.code,
      r.nama,
      r.unit_display || r.pekerjaan || '',
      r.products.MD,
      r.products.PD,
      r.products.TD,
      r.products.OP,
      r.products.FR,
      r.products.EF,
      r.total_product,
      Number(r.score).toFixed(2),
      r.category,
      r.tanggal || '',
      r.usia ?? '',
    ].map(escCsv).join(','));
  }
  return '\ufeff' + lines.join('\r\n');
}

module.exports = {
  INDICATORS,
  CODE_ORDER,
  INDICATOR_NAMES,
  PAIRS,
  safeText,
  classifyScore,
  computeNasaTlx,
  validateSubmissionPayload,
  computeSummary,
  buildCsv,
};
