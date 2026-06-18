'use strict';

const express = require('express');
const router  = express.Router();
const { all } = require('../db');
const crypto  = require('crypto');

// Opaque token — hides raw phone from the client while still allowing
// the player-detail endpoint to do a verified lookup.
function phoneToken(phone) {
  const secret = process.env.SESSION_SECRET || 'changeme-session-secret';
  return crypto.createHmac('sha256', secret).update(String(phone)).digest('hex').slice(0, 20);
}

// GET /api/leaderboard?tournamentId=xxx
router.get('/', async (req, res, next) => {
  try {
    const { tournamentId } = req.query;
    let rows;
    if (tournamentId) {
      rows = await all(`
        SELECT l.user_name, l.user_phone, l.points, l.exact_scores, l.correct_winners,
               (SELECT COUNT(*) FROM predictions p WHERE p.user_phone = l.user_phone) AS predictions_count
        FROM leaderboard l
        WHERE l.tournament_id = ?
        ORDER BY l.points DESC, l.exact_scores DESC
      `, [tournamentId]);
    } else {
      // Aggregate across all tournaments
      rows = await all(`
        SELECT l.user_name, l.user_phone,
               SUM(l.points) AS points,
               SUM(l.exact_scores) AS exact_scores,
               SUM(l.correct_winners) AS correct_winners,
               (SELECT COUNT(*) FROM predictions p WHERE p.user_phone = l.user_phone) AS predictions_count
        FROM leaderboard l
        GROUP BY l.user_phone, l.user_name
        ORDER BY points DESC, exact_scores DESC
      `);
    }

    const leaderboard = rows.map((r, i) => ({
      rank:             i + 1,
      name:             r.user_name,
      phone:            maskPhone(r.user_phone),
      phoneKey:         phoneToken(r.user_phone),  // opaque HMAC token — never the raw phone
      points:           Number(r.points) || 0,
      exactScores:      Number(r.exact_scores) || 0,
      correctWinners:   Number(r.correct_winners) || 0,
      predictionsCount: Number(r.predictions_count) || 0,
    }));

    res.json({ success: true, leaderboard });
  } catch (err) { next(err); }
});

function maskPhone(phone) {
  const s = String(phone);
  if (s.length <= 4) return s;
  return '******' + s.slice(-4);
}

module.exports = router;
