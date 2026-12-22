'use strict';

/**
 * Server lokal untuk menguji aplikasi Vercel (public/ + api/) tanpa perlu vercel CLI.
 * Jalankan: npm start  (atau klik ganda start.bat)
 */

const fs = require('fs');
const http = require('http');
const path = require('path');

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');

// Muat .env / .env.local secara sederhana
for (const envName of ['.env.local', '.env']) {
  const envPath = path.join(ROOT, envName);
  if (!fs.existsSync(envPath)) continue;
  for (const rawLine of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || !line.includes('=')) continue;
    const idx = line.indexOf('=');
    const key = line.slice(0, idx).trim();
    const val = line.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
    if (process.env[key] === undefined) process.env[key] = val;
  }
}

const ROUTES = {
  '/api/submit': require('./api/submit'),
  '/api/admin/login': require('./api/admin/login'),
  '/api/admin/logout': require('./api/admin/logout'),
  '/api/admin/check': require('./api/admin/check'),
  '/api/admin/responses': require('./api/admin/responses'),
  '/api/admin/export': require('./api/admin/export'),
};

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function enhanceRes(res) {
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (obj) => {
    const body = Buffer.from(JSON.stringify(obj), 'utf8');
    if (!res.headersSent) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Length', body.length);
    }
    res.end(body);
    return res;
  };
  res.send = (data) => {
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(String(data), 'utf8');
    if (!res.headersSent) {
      res.setHeader('Content-Length', buf.length);
    }
    res.end(buf);
    return res;
  };
  return res;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 200_000) {
        reject(new Error('Payload terlalu besar.'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        resolve(raw);
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  enhanceRes(res);
  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  let pathname = urlObj.pathname;

  // Samakan rewrite dengan vercel.json
  const query = Object.fromEntries(urlObj.searchParams.entries());
  if (pathname === '/api/admin/export/xlsx') {
    pathname = '/api/admin/export';
    query.format = 'xlsx';
  } else if (pathname === '/api/admin/export/csv') {
    pathname = '/api/admin/export';
    query.format = 'csv';
  }

  if (ROUTES[pathname]) {
    req.query = query;
    if (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH') {
      try {
        req.body = await readBody(req);
      } catch (err) {
        return res.status(400).json({ ok: false, error: err.message });
      }
    }
    return ROUTES[pathname](req, res);
  }

  // Static files
  let rel = pathname === '/' ? 'index.html' : pathname === '/admin' ? 'admin.html' : pathname.slice(1);
  if (!path.extname(rel) && fs.existsSync(path.join(PUBLIC_DIR, rel + '.html'))) {
    rel = rel + '.html';
  }
  const filePath = path.resolve(PUBLIC_DIR, rel);
  if (!filePath.startsWith(PUBLIC_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    return res.status(404).json({ ok: false, error: 'Halaman tidak ditemukan.' });
  }

  const ext = path.extname(filePath).toLowerCase();
  res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.end(fs.readFileSync(filePath));
});

const port = Number(process.env.PORT || 3000);
server.listen(port, () => {
  console.log('='.repeat(62));
  console.log('  KUESIONER NASA-TLX (MODE LOKAL / VERCEL PREVIEW)');
  console.log('='.repeat(62));
  console.log(`  Form Responden  : http://localhost:${port}/`);
  console.log(`  Dashboard Admin : http://localhost:${port}/admin`);
  console.log(`  Mode Simpan     : ${process.env.GOOGLE_SCRIPT_URL ? 'Google Sheets Real-Time' : 'Lokal (data/responses.json + output/*.xlsx)'}`);
  if (!process.env.ADMIN_PASSWORD) {
    console.log('  [PERINGATAN] ADMIN_PASSWORD belum diset di .env / .env.local!');
  }
  console.log('='.repeat(62));
});
