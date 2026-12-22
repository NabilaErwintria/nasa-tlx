'use strict';

const { requireAdmin } = require('../../lib/auth');
const { computeSummary } = require('../../lib/nasaTlx');
const { listResponses, deleteResponse } = require('../../lib/store');

module.exports = async function handler(req, res) {
  if (!requireAdmin(req, res)) return;

  try {
    if (req.method === 'GET') {
      const { mode, responses, sheetsUrl } = await listResponses();
      return res.status(200).json({
        ok: true,
        storageMode: mode,
        sheetsUrl: sheetsUrl || '',
        responses,
        summary: computeSummary(responses),
      });
    }

    if (req.method === 'DELETE') {
      const code = String(req.query?.code || '').trim();
      if (!code) {
        return res.status(400).json({ ok: false, error: 'Parameter code wajib diisi.' });
      }
      await deleteResponse(code);
      return res.status(200).json({ ok: true, deleted: code });
    }

    res.setHeader('Allow', 'GET, DELETE');
    return res.status(405).json({ ok: false, error: 'Metode tidak diizinkan.' });
  } catch (err) {
    const status = err && err.statusCode ? err.statusCode : 500;
    return res.status(status).json({
      ok: false,
      error: err && err.message ? err.message : 'Terjadi kesalahan pada server.',
    });
  }
};
