'use strict';

const { verifyPassword, createSessionCookie } = require('../../lib/auth');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Metode tidak diizinkan.' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const check = verifyPassword(String(body.password || ''));

    if (!check.configured) {
      return res.status(503).json({ ok: false, error: check.error });
    }
    if (!check.ok) {
      return res.status(401).json({ ok: false, error: 'Password admin salah.' });
    }

    res.setHeader('Set-Cookie', createSessionCookie(req));
    return res.status(200).json({ ok: true });
  } catch {
    return res.status(400).json({ ok: false, error: 'Permintaan login tidak valid.' });
  }
};
