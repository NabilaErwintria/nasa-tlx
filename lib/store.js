'use strict';

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(process.cwd(), 'data');
const OUTPUT_DIR = path.join(process.cwd(), 'output');
const LOCAL_JSON = path.join(DATA_DIR, 'responses.json');
const LOCAL_XLSX = path.join(OUTPUT_DIR, 'Hasil_Kuesioner_NASA_TLX.xlsx');

function hasGoogleSheets() {
  return Boolean(String(process.env.GOOGLE_SCRIPT_URL || '').trim());
}

function getStorageMode() {
  if (hasGoogleSheets()) return 'google_sheets';
  if (process.env.VERCEL === '1') return 'unconfigured';
  return 'local';
}

async function callAppsScript(payload) {
  const url = String(process.env.GOOGLE_SCRIPT_URL || '').trim();
  const secret = String(process.env.GOOGLE_SCRIPT_SECRET || '').trim();
  if (!url) {
    const err = new Error(
      'GOOGLE_SCRIPT_URL belum diatur. Tambahkan GOOGLE_SCRIPT_URL dan GOOGLE_SCRIPT_SECRET di Environment Variables Vercel.'
    );
    err.statusCode = 503;
    throw err;
  }

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, secret }),
    redirect: 'follow',
  });

  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error('Respons Google Apps Script bukan JSON valid. Pastikan deploy sebagai Web App dengan akses "Anyone".');
  }
  if (!res.ok || !json.ok) {
    throw new Error(json.error || `Google Apps Script mengembalikan status ${res.status}`);
  }
  return json;
}

function readLocalResponses() {
  if (!fs.existsSync(LOCAL_JSON)) return [];
  try {
    const data = JSON.parse(fs.readFileSync(LOCAL_JSON, 'utf8'));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function writeLocalResponses(list) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = LOCAL_JSON + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(list, null, 2), 'utf8');
  fs.renameSync(tmp, LOCAL_JSON);
}

async function syncLocalExcelIfAvailable(list) {
  try {
    const { buildExcelBuffer } = require('./excelBuilder');
    const buf = await buildExcelBuffer(list);
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
    try {
      fs.writeFileSync(LOCAL_XLSX, buf);
    } catch (err) {
      if (err && (err.code === 'EBUSY' || err.code === 'EPERM')) {
        fs.writeFileSync(path.join(OUTPUT_DIR, 'Hasil_Kuesioner_NASA_TLX_TERBARU.xlsx'), buf);
      }
    }
  } catch {
    // exceljs belum terpasang di lokal — abaikan saat fallback
  }
}

function nextCode(list) {
  const existing = new Set(list.map((r) => r.code));
  let n = list.length + 1;
  while (existing.has(`R-${n}`)) n++;
  return `R-${n}`;
}

async function saveSubmission(entry) {
  const mode = getStorageMode();
  if (mode === 'unconfigured') {
    const err = new Error(
      'Penyimpanan real-time belum dikonfigurasi. Atur GOOGLE_SCRIPT_URL dan GOOGLE_SCRIPT_SECRET di Vercel Environment Variables.'
    );
    err.statusCode = 503;
    throw err;
  }

  if (mode === 'google_sheets') {
    await callAppsScript({
      action: 'submit',
      data: entry,
    });
    return { mode };
  }

  // Local dev mode
  const list = readLocalResponses();
  const code = nextCode(list);
  const fullEntry = { code, ...entry };
  list.push(fullEntry);
  writeLocalResponses(list);
  await syncLocalExcelIfAvailable(list);
  return { mode };
}

async function listResponses() {
  const mode = getStorageMode();
  if (mode === 'unconfigured') {
    const err = new Error(
      'GOOGLE_SCRIPT_URL belum dikonfigurasi di Vercel Environment Variables.'
    );
    err.statusCode = 503;
    throw err;
  }

  if (mode === 'google_sheets') {
    const json = await callAppsScript({ action: 'list' });
    return {
      mode,
      responses: Array.isArray(json.responses) ? json.responses : [],
      sheetsUrl: String(process.env.GOOGLE_SHEETS_URL || json.sheetsUrl || '').trim(),
    };
  }

  return {
    mode,
    responses: readLocalResponses(),
    sheetsUrl: '',
  };
}

async function deleteResponse(code) {
  const mode = getStorageMode();
  if (mode === 'unconfigured') {
    const err = new Error('GOOGLE_SCRIPT_URL belum dikonfigurasi di Vercel Environment Variables.');
    err.statusCode = 503;
    throw err;
  }

  if (mode === 'google_sheets') {
    await callAppsScript({ action: 'delete', code });
    return { mode };
  }

  const list = readLocalResponses();
  const filtered = list.filter((r) => r.code !== code);
  if (filtered.length === list.length) {
    const err = new Error(`Responden ${code} tidak ditemukan.`);
    err.statusCode = 404;
    throw err;
  }
  writeLocalResponses(filtered);
  await syncLocalExcelIfAvailable(filtered);
  return { mode };
}

module.exports = {
  getStorageMode,
  saveSubmission,
  listResponses,
  deleteResponse,
};
