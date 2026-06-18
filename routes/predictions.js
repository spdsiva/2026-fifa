'use strict';

const express = require('express');
const router = express.Router();
const { all, get, run } = require('../db');
const { requireAdmin } = require('../middleware/auth');

// GET /api/predictions/mine?phone=xxx — public, returns caller's own predictions for open matches
router.get('/mine', async (req, res, next) => {
  try {
    const { phone } = req.query;
    if (!phone || !/^[0-9]{10}$/.test(String(phone))) {
      return res.json({ success: false, message: 'Invalid phone' });
    }
    const rows = await all(`
      SELECT p.match_id, p.home_team, p.away_team, p.pred_home, p.pred_away, p.pred_winner
      FROM predictions p
      JOIN matches m ON m.id = p.match_id
      WHERE p.user_phone = ? AND m.status = 'open'
      ORDER BY m.match_date ASC
    `, [String(phone)]);
    res.json({ success: true, predictions: rows.map(r => ({
      matchId:    r.match_id,
      homeTeam:   r.home_team,
      awayTeam:   r.away_team,
      goalsHome:  r.pred_home,
      goalsAway:  r.pred_away,
      winner:     r.pred_winner,
    }))});
  } catch (err) { next(err); }
});

// GET /api/predictions/player?token=xxx — public
// token is an HMAC derived from the phone (never the raw phone).
// Returns all predictions for a player, joined with actual match results.
router.get('/player', async (req, res, next) => {
  try {
    const { token } = req.query;
    if (!token || !/^[0-9a-f]{20}$/.test(String(token))) {
      return res.json({ success: false, message: 'Invalid token' });
    }

    // Resolve token → phone by checking HMAC against all known phones
    const crypto = require('crypto');
    const secret = process.env.SESSION_SECRET || 'changeme-session-secret';
    const phoneToken = (p) =>
      crypto.createHmac('sha256', secret).update(String(p)).digest('hex').slice(0, 20);

    const knownPhones = await all('SELECT DISTINCT user_phone FROM predictions');
    const matched = knownPhones.find(r => phoneToken(r.user_phone) === String(token));
    if (!matched) return res.json({ success: false, message: 'Player not found' });

    const phone = matched.user_phone;

    const rows = await all(`
      SELECT
        p.match_id, p.home_team, p.away_team,
        p.pred_home, p.pred_away, p.pred_winner,
        p.points, p.submitted_at,
        m.actual_home, m.actual_away, m.actual_winner,
        m.status AS match_status, m.match_date, m.grp, m.venue
      FROM predictions p
      JOIN matches m ON m.id = p.match_id
      WHERE p.user_phone = ?
      ORDER BY m.match_date ASC
    `, [phone]);

    const nameRow = await get(
      'SELECT user_name FROM predictions WHERE user_phone = ? LIMIT 1',
      [phone]
    );

    res.json({
      success: true,
      playerName: nameRow ? nameRow.user_name : null,
      predictions: rows.map(r => {
        const completed = r.match_status === 'completed';
        return {
          matchId:      r.match_id,
          homeTeam:     r.home_team,
          awayTeam:     r.away_team,
          matchStatus:  r.match_status,
          matchDate:    r.match_date,
          group:        r.grp,
          venue:        r.venue,
          // Only reveal prediction details after the match is completed
          predHome:     completed ? r.pred_home    : null,
          predAway:     completed ? r.pred_away    : null,
          predWinner:   completed ? r.pred_winner  : null,
          points:       completed ? r.points       : null,
          actualHome:   completed ? r.actual_home  : null,
          actualAway:   completed ? r.actual_away  : null,
          actualWinner: completed ? r.actual_winner: null,
        };
      })
    });
  } catch (err) { next(err); }
});

// GET /api/predictions — admin only
// ?matchId=xxx  → predictions for one match
// ?recent=N     → predictions for the N most recently-dated matches (default 3)
// (no params)   → all predictions
router.get('/', requireAdmin, async (req, res, next) => {
  try {
    const { matchId, recent } = req.query;
    let rows;
    if (matchId) {
      rows = await all('SELECT * FROM predictions WHERE match_id = ? ORDER BY submitted_at ASC', [matchId]);
    } else if (recent != null) {
      const n = Math.max(1, Math.min(20, parseInt(recent) || 3));
      // Find the N most recently-dated matches that have at least one prediction
      const recentRows = await all(`
        SELECT DISTINCT p.match_id FROM predictions p
        JOIN matches m ON m.id = p.match_id
        ORDER BY m.match_date DESC
        LIMIT ?
      `, [n]);
      const recentMatchIds = recentRows.map(r => r.match_id);
      if (recentMatchIds.length === 0) return res.json({ success: true, predictions: [] });
      const placeholders = recentMatchIds.map(() => '?').join(',');
      rows = await all(
        `SELECT p.* FROM predictions p
         JOIN matches m ON m.id = p.match_id
         WHERE p.match_id IN (${placeholders})
         ORDER BY m.match_date DESC, p.submitted_at ASC`,
        recentMatchIds
      );
    } else {
      rows = await all('SELECT * FROM predictions ORDER BY submitted_at ASC');
    }
    res.json({ success: true, predictions: rows.map(formatPrediction) });
  } catch (err) { next(err); }
});

// POST /api/predictions — public
router.post('/', async (req, res, next) => {
  try {
    const { matchId, goalsHome, goalsAway, winner, userName, userPhone } = req.body;

    if (!matchId || goalsHome == null || goalsAway == null || !winner || !userName || !userPhone) {
      return res.json({ success: false, message: 'Missing required fields' });
    }

    // Validate phone (10-digit)
    if (!/^[0-9]{10}$/.test(String(userPhone))) {
      return res.json({ success: false, message: 'Invalid phone number' });
    }

    // Validate userName length
    const cleanName = String(userName).trim();
    if (!cleanName || cleanName.length > 100) {
      return res.json({ success: false, message: 'Name must be between 1 and 100 characters' });
    }

    // Validate goal counts (integers, 0–20)
    const gh = parseInt(goalsHome, 10);
    const ga = parseInt(goalsAway, 10);
    if (isNaN(gh) || isNaN(ga) || gh < 0 || gh > 20 || ga < 0 || ga > 20) {
      return res.json({ success: false, message: 'Invalid goal values' });
    }

    // Check match exists and is open — use DB values for teams, never trust client
    const match = await get('SELECT * FROM matches WHERE id = ?', [String(matchId)]);
    if (!match) return res.json({ success: false, message: 'Match not found' });
    if (match.status === 'completed' || match.status === 'closed') {
      return res.json({ success: false, message: 'This match is closed. Predictions are no longer accepted.' });
    }

    // Validate winner against actual match teams
    const allowedWinners = [match.home_team, match.away_team, 'draw'];
    if (!allowedWinners.includes(winner)) {
      return res.json({ success: false, message: 'Invalid winner selection' });
    }

    // Duplicate check + insert (UNIQUE constraint handles race condition)
    // Always use server-side timestamp — never trust client-supplied timestamp
    try {
      await run(`
        INSERT INTO predictions (match_id, user_name, user_phone, home_team, away_team, pred_home, pred_away, pred_winner, submitted_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        String(matchId), cleanName, String(userPhone),
        match.home_team, match.away_team,
        gh, ga, winner,
        new Date().toISOString()
      ]);
      res.json({ success: true, message: 'Prediction saved!' });
    } catch (err) {
      if (err.code === 'ER_DUP_ENTRY') {
        return res.json({ success: false, message: 'You have already submitted a prediction for this match.' });
      }
      throw err;
    }
  } catch (err) { next(err); }
});

function formatPrediction(p) {
  return {
    id:                   p.id,
    matchId:              p.match_id,
    userName:             p.user_name,
    phone:                maskPhone(p.user_phone),
    homeTeam:             p.home_team,
    awayTeam:             p.away_team,
    predictedHomeGoals:   p.pred_home,
    predictedAwayGoals:   p.pred_away,
    predictedWinner:      p.pred_winner,
    timestamp:            p.submitted_at,
    pointsAwarded:        p.points != null ? p.points : ''
  };
}

function maskPhone(phone) {
  const s = String(phone);
  if (s.length <= 4) return s;
  return '******' + s.slice(-4);
}

module.exports = router;
