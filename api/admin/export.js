'use strict';

const { requireAdmin } = require('../../lib/auth');
const { buildCsv } = require('../../lib/nasaTlx');
const { buildExcelBuffer } = require('../../lib/excelBuilder');
const { listResponses } = require('../../lib/store');

function stamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}`;
}

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ ok: false, error: 'Metode tidak diizinkan.' });
  }
  if (!requireAdmin(req, res)) return;

  try {
    const format = String(req.query?.format || 'xlsx').toLowerCase();
    const { responses } = await listResponses();

    if (format === 'csv') {
      const csv = buildCsv(responses);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="Rekap_NASA_TLX_${stamp()}.csv"`);
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).send(csv);
    }

    const buf = await buildExcelBuffer(responses);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="Hasil_Kuesioner_NASA_TLX_${stamp()}.xlsx"`
    );
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).send(buf);
  } catch (err) {
    const status = err && err.statusCode ? err.statusCode : 500;
    return res.status(status).json({
      ok: false,
      error: err && err.message ? err.message : 'Gagal membuat file ekspor.',
    });
  }
};
