'use strict';

const { getAdminPassword, isAdminAuthenticated } = require('../../lib/auth');
const { getStorageMode } = require('../../lib/store');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ ok: false, error: 'Metode tidak diizinkan.' });
  }
  const passwordConfigured = Boolean(getAdminPassword());
  const authenticated = passwordConfigured && isAdminAuthenticated(req);
  return res.status(200).json({
    ok: true,
    authenticated,
    passwordConfigured,
    storageMode: getStorageMode(),
  });
};
