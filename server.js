'use strict';

// override: true → the .env file wins over any (possibly blank) host-panel env vars
require('dotenv').config({ override: true });

const express = require('express');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const path = require('path');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'changeme-in-production';
const ADMIN_TOKEN    = process.env.ADMIN_TOKEN    || 'changeme-token-in-production';
const SESSION_SECRET = process.env.SESSION_SECRET || 'changeme-session-secret';

app.use(express.json({ limit: '100kb' }));
app.use(cookieParser(SESSION_SECRET));
app.set('trust proxy', 1);

// Security headers
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
  next();
});

// Timing-safe string comparison (prevents timing attacks on secrets)
function safeCompare(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

const apiLimiter    = rateLimit({ windowMs: 60_000,       max: 120, standardHeaders: true, legacyHeaders: false, message: { success: false, message: 'Too many requests, please slow down.' } });
const submitLimiter = rateLimit({ windowMs: 60_000,       max: 10,  standardHeaders: true, legacyHeaders: false, message: { success: false, message: 'Too many submissions, please wait a minute.' } });
const loginLimiter  = rateLimit({ windowMs: 15 * 60_000, max: 10,  standardHeaders: true, legacyHeaders: false, message: { success: false, message: 'Too many login attempts. Try again in 15 minutes.' } });
app.use('/api', apiLimiter);
app.post('/api/predictions', submitLimiter);

function requireAdmin(req, res, next) {
  const headerToken = req.headers['x-admin-token'];
  const cookieAuth  = req.signedCookies && req.signedCookies['admin_auth'];
  if ((headerToken && safeCompare(headerToken, ADMIN_TOKEN)) || cookieAuth === 'ok') return next();
  res.status(401).json({ success: false, message: 'Unauthorized' });
}

app.post('/api/admin/login', loginLimiter, (req, res) => {
  const { password } = req.body;
  if (!password || !safeCompare(password, ADMIN_PASSWORD)) {
    return res.status(401).json({ success: false, message: 'Invalid password' });
  }
  res.cookie('admin_auth', 'ok', {
    signed: true, httpOnly: true, sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 8 * 60 * 60 * 1000
  });
  res.json({ success: true, message: 'Logged in' });
});

app.post('/api/admin/logout', (req, res) => {
  res.clearCookie('admin_auth');
  res.json({ success: true });
});

app.get('/api/admin/status', (req, res) => {
  const cookieAuth  = req.signedCookies && req.signedCookies['admin_auth'];
  const headerToken = req.headers['x-admin-token'];
  res.json({ loggedIn: cookieAuth === 'ok' || headerToken === ADMIN_TOKEN });
});

// Seed the WC2026 matches via URL (idempotent). Protected by the admin token.
// Usage (browser):  /api/admin/seed?token=YOUR_ADMIN_TOKEN
// Usage (curl):     curl -H "X-Admin-Token: YOUR_ADMIN_TOKEN" https://your-site/api/admin/seed
app.get('/api/admin/seed', async (req, res) => {
  const token      = req.headers['x-admin-token'] || req.query.token;
  const cookieAuth = req.signedCookies && req.signedCookies['admin_auth'];
  if (!(token && safeCompare(token, ADMIN_TOKEN)) && cookieAuth !== 'ok') {
    return res.status(401).json({ success: false, message: 'Unauthorized' });
  }
  try {
    const { seedDatabase } = require('./seed');
    await seedDatabase();
    res.json({ success: true, message: 'Seed complete (existing rows were skipped).' });
  } catch (err) {
    console.error('[seed] Error:', err.message);
    res.status(500).json({ success: false, message: err.message });
  }
});

// API routes — per-route auth handled inside each router
app.use('/api/matches',       require('./routes/matches'));
app.use('/api/leaderboard',   require('./routes/leaderboard'));
app.use('/api/announcements', require('./routes/announcements'));
app.use('/api/predictions',   require('./routes/predictions'));
app.use('/api/tournaments',   requireAdmin, require('./routes/tournaments'));
app.use('/api/reset',         requireAdmin, require('./routes/reset'));

// Static files
app.use(express.static(path.join(__dirname, 'public'), { index: 'index.html' }));

// Leaderboard page — clean URL
app.get('/leaderboard', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'leaderboard.html'));
});

// Admin login — always accessible
app.get('/admin/login', (req, res) => {
  res.sendFile(path.join(__dirname, 'admin', 'login.html'));
});

// Admin panel — requires auth
app.get('/admin', requireAdmin, (req, res) => {
  res.sendFile(path.join(__dirname, 'admin', 'index.html'));
});
app.use('/admin', requireAdmin, express.static(path.join(__dirname, 'admin')));

app.use((req, res) => res.status(404).json({ success: false, message: 'Not found' }));
app.use((err, req, res, _next) => {
  console.error(err);
  res.status(500).json({ success: false, message: 'Internal server error' });
});

// ── Auto-close matches at kickoff ─────────────────────────────
// Every 60s: find open matches whose kickoff time has passed and close them.
// match_date is an ISO-8601 string with a timezone offset (e.g. +05:30), so we
// parse and compare it in JS — this handles the offset correctly.
const { all, run: dbRun } = require('./db');

async function runAutoClose() {
  try {
    const open = await all("SELECT id, match_date FROM matches WHERE status = 'open'");
    const now = Date.now();
    const toClose = open
      .filter(m => {
        const t = Date.parse(m.match_date);
        return !isNaN(t) && t <= now;
      })
      .map(m => m.id);

    if (toClose.length > 0) {
      const placeholders = toClose.map(() => '?').join(',');
      const result = await dbRun(`UPDATE matches SET status = 'closed' WHERE id IN (${placeholders})`, toClose);
      if (result.affectedRows > 0) {
        console.log(`[auto-close] Closed ${result.affectedRows} match(es) whose kickoff has passed.`);
      }
    }
  } catch (err) {
    console.error('[auto-close] Error:', err.message);
  }
}

// ── Startup ───────────────────────────────────────────────────
const { initDb } = require('./db');

(async () => {
  try {
    await initDb(); // create tables if they don't exist

    // Auto-seed the WC2026 matches on first run (idempotent — only if empty)
    const matchCount = await all('SELECT COUNT(*) AS c FROM matches');
    if (Number(matchCount[0].c) === 0) {
      const { seedDatabase } = require('./seed');
      await seedDatabase();
      console.log('[seed] Initial WC2026 matches loaded.');
    }

    app.listen(PORT, () => {
      console.log(`World Cup Prediction App running on http://localhost:${PORT}`);
      console.log(`Admin panel: http://localhost:${PORT}/admin/login`);
    });
    runAutoClose(); // run once on startup
    setInterval(runAutoClose, 60_000); // then every 60 seconds
  } catch (err) {
    console.error('Failed to start — database error:', err.message);
    process.exit(1);
  }
})();
