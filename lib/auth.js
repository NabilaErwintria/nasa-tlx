'use strict';

const crypto = require('crypto');

const COOKIE_NAME = 'nasatlx_admin_session';
const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 jam

function getAdminPassword() {
  return String(process.env.ADMIN_PASSWORD || '').trim();
}

function getSessionSecret() {
  const explicit = String(process.env.SESSION_SECRET || '').trim();
  if (explicit) return explicit;
  const pwd = getAdminPassword();
  return crypto.createHash('sha256').update(`nasa-tlx-session:${pwd}`).digest('hex');
}

function isSecureRequest(req) {
  if (process.env.VERCEL === '1') return true;
  const proto = String(req?.headers?.['x-forwarded-proto'] || '').toLowerCase();
  return proto === 'https';
}

function sha256(str) {
  return crypto.createHash('sha256').update(String(str)).digest();
}

function verifyPassword(inputPassword) {
  const expected = getAdminPassword();
  if (!expected) {
    return {
      ok: false,
      configured: false,
      error: 'ADMIN_PASSWORD belum diatur di Environment Variables.',
    };
  }
  const a = sha256(inputPassword || '');
  const b = sha256(expected);
  const match = crypto.timingSafeEqual(a, b);
  return { ok: match, configured: true };
}

function signToken(payloadObj) {
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string' || !getAdminPassword()) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data || data.role !== 'admin' || typeof data.exp !== 'number') return null;
    if (Date.now() > data.exp) return null;
    return data;
  } catch {
    return null;
  }
}

function parseCookies(req) {
  const raw = String(req?.headers?.cookie || '');
  const out = {};
  raw.split(';').forEach((pair) => {
    const idx = pair.indexOf('=');
    if (idx === -1) return;
    const k = pair.slice(0, idx).trim();
    const v = pair.slice(idx + 1).trim();
    out[k] = decodeURIComponent(v);
  });
  return out;
}

function createSessionCookie(req) {
  const token = signToken({
    role: 'admin',
    iat: Date.now(),
    exp: Date.now() + SESSION_TTL_MS,
  });
  const attrs = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
  ];
  if (isSecureRequest(req)) attrs.push('Secure');
  return attrs.join('; ');
}

function clearSessionCookie(req) {
  const attrs = [
    `${COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (isSecureRequest(req)) attrs.push('Secure');
  return attrs.join('; ');
}

function isAdminAuthenticated(req) {
  const cookies = parseCookies(req);
  if (cookies[COOKIE_NAME] && verifyToken(cookies[COOKIE_NAME])) {
    return true;
  }
  const auth = String(req?.headers?.authorization || '');
  if (auth.startsWith('Bearer ')) {
    const token = auth.slice(7).trim();
    if (verifyToken(token)) return true;
  }
  return false;
}

function requireAdmin(req, res) {
  if (!getAdminPassword()) {
    res.status(503).json({
      ok: false,
      error: 'ADMIN_PASSWORD belum diatur pada server. Tambahkan ADMIN_PASSWORD di Environment Variables.',
    });
    return false;
  }
  if (!isAdminAuthenticated(req)) {
    res.status(401).json({
      ok: false,
      error: 'Akses ditolak. Silakan login sebagai admin.',
    });
    return false;
  }
  return true;
}

module.exports = {
  COOKIE_NAME,
  getAdminPassword,
  verifyPassword,
  createSessionCookie,
  clearSessionCookie,
  isAdminAuthenticated,
  requireAdmin,
};
