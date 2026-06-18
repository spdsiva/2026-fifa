'use strict';

const crypto = require('crypto');
const ADMIN_TOKEN    = process.env.ADMIN_TOKEN    || 'changeme-token-in-production';
const SESSION_SECRET = process.env.SESSION_SECRET || 'changeme-session-secret';

// Re-export SESSION_SECRET so server.js can use it for cookie-parser
module.exports.SESSION_SECRET = SESSION_SECRET;

function safeCompare(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

module.exports.requireAdmin = function requireAdmin(req, res, next) {
  const headerToken = req.headers['x-admin-token'];
  const cookieAuth  = req.signedCookies && req.signedCookies['admin_auth'];
  if ((headerToken && safeCompare(headerToken, ADMIN_TOKEN)) || cookieAuth === 'ok') return next();
  res.status(401).json({ success: false, message: 'Unauthorized' });
};
