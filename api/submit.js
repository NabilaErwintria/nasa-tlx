'use strict';

const { validateSubmissionPayload } = require('../lib/nasaTlx');
const { saveSubmission } = require('../lib/store');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Metode tidak diizinkan.' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    const entry = validateSubmissionPayload(body);
    await saveSubmission(entry);

    // Responden TIDAK boleh menerima skor, kategori, bobot, kode urut, maupun data rekap.
    return res.status(201).json({
      ok: true,
      message: 'Terima kasih, jawaban kuesioner Anda telah berhasil direkam.',
    });
  } catch (err) {
    const code = err && err.statusCode ? err.statusCode : 400;
    return res.status(code).json({
      ok: false,
      error: err && err.message ? err.message : 'Gagal menyimpan jawaban kuesioner.',
    });
  }
};
