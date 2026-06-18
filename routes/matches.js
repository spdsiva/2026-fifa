'use strict';

const express = require('express');
const router = express.Router();
const { all, get, run, withTransaction } = require('../db');
const { requireAdmin } = require('../middleware/auth');

// GET /api/matches?tournamentId=xxx  — public
router.get('/', async (req, res, next) => {
  try {
    const { tournamentId } = req.query;
    let rows;
    if (tournamentId) {
      rows = await all('SELECT * FROM matches WHERE tournament_id = ? ORDER BY match_date ASC', [tournamentId]);
    } else {
      rows = await all('SELECT * FROM matches ORDER BY match_date ASC');
    }
    res.json({ success: true, matches: rows.map(formatMatch) });
  } catch (err) { next(err); }
});

// GET /api/matches/:id
router.get('/:id', async (req, res, next) => {
  try {
    const match = await get('SELECT * FROM matches WHERE id = ?', [req.params.id]);
    if (!match) return res.json({ success: false, message: 'Match not found' });

    // Also return leaderboard for this match's tournament
    const leaderboard = await getLeaderboardData(match.tournament_id);
    res.json({ success: true, match: formatMatch(match), leaderboard });
  } catch (err) { next(err); }
});

// POST /api/matches — admin only (cookie or X-Admin-Token header checked by server middleware)
router.post('/', requireAdmin, async (req, res, next) => {
  try {
    const { matchId, tournamentId, homeTeam, awayTeam, date, venue, group } = req.body;
    if (!matchId || !homeTeam || !awayTeam || !date) {
      return res.json({ success: false, message: 'Missing required fields' });
    }
    const existing = await get('SELECT id FROM matches WHERE id = ?', [matchId]);
    if (existing) return res.json({ success: false, message: 'Match ID already exists' });

    await run(`
      INSERT INTO matches (id, tournament_id, home_team, away_team, match_date, venue, grp, source)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'manual')
    `, [matchId, tournamentId || 'default', homeTeam, awayTeam, date, venue || '', group || '']);

    res.json({ success: true, matchId });
  } catch (err) { next(err); }
});

// POST /api/matches/bulk — admin only
router.post('/bulk', requireAdmin, async (req, res, next) => {
  try {
    const { tournamentId, matches } = req.body;
    if (!Array.isArray(matches)) return res.json({ success: false, message: 'matches must be an array' });

    let created = 0;
    let skipped = 0;
    await withTransaction(async (conn) => {
      for (const m of matches) {
        const [info] = await conn.query(`
          INSERT IGNORE INTO matches (id, tournament_id, home_team, away_team, match_date, venue, grp, source)
          VALUES (?, ?, ?, ?, ?, ?, ?, 'wc2026')
        `, [m.matchId, tournamentId || 'default', m.homeTeam, m.awayTeam, m.date, m.venue || '', m.group || '']);
        if (info.affectedRows > 0) created++; else skipped++;
      }
    });

    res.json({ success: true, message: `Created ${created} matches, skipped ${skipped} duplicates` });
  } catch (err) { next(err); }
});

// PATCH /api/matches/:id/status — admin only
// Body: { status: 'open' | 'closed' }
// 'completed' is set automatically by the result endpoint; not accepted here.
// PATCH /api/matches/:id/pin — admin only, toggles pinned flag
router.patch('/:id/pin', requireAdmin, async (req, res, next) => {
  try {
    const { pinned } = req.body;
    const match = await get('SELECT id FROM matches WHERE id = ?', [req.params.id]);
    if (!match) return res.json({ success: false, message: 'Match not found' });
    await run('UPDATE matches SET pinned = ? WHERE id = ?', [pinned ? 1 : 0, req.params.id]);
    res.json({ success: true, pinned: pinned ? 1 : 0 });
  } catch (err) { next(err); }
});

router.patch('/:id/status', requireAdmin, async (req, res, next) => {
  try {
    const { status, clearScore } = req.body;
    const allowed = ['open', 'closed'];
    if (!allowed.includes(status)) {
      return res.json({ success: false, message: `Invalid status. Allowed: ${allowed.join(', ')}` });
    }
    const match = await get('SELECT id FROM matches WHERE id = ?', [req.params.id]);
    if (!match) return res.json({ success: false, message: 'Match not found' });
    if (clearScore) {
      await run('UPDATE matches SET status = ?, actual_home = NULL, actual_away = NULL, actual_winner = NULL WHERE id = ?', [status, req.params.id]);
    } else {
      await run('UPDATE matches SET status = ? WHERE id = ?', [status, req.params.id]);
    }
    res.json({ success: true, message: `Match status set to '${status}'` });
  } catch (err) { next(err); }
});

// POST /api/matches/:id/result — admin only
router.post('/:id/result', requireAdmin, async (req, res, next) => {
  try {
    const { actualGoalsHome, actualGoalsAway, actualWinner } = req.body;
    if (actualGoalsHome == null || actualGoalsAway == null || !actualWinner) {
      return res.json({ success: false, message: 'Missing result fields' });
    }

    const match = await get('SELECT * FROM matches WHERE id = ?', [req.params.id]);
    if (!match) return res.json({ success: false, message: 'Match not found' });

    await run(`
      UPDATE matches SET actual_home = ?, actual_away = ?, actual_winner = ?, status = 'completed'
      WHERE id = ?
    `, [Number(actualGoalsHome), Number(actualGoalsAway), actualWinner, req.params.id]);

    // Calculate points for all predictions of this match
    await calculatePoints(req.params.id, Number(actualGoalsHome), Number(actualGoalsAway), actualWinner);

    // Rebuild leaderboard
    await updateLeaderboard(match.tournament_id);

    res.json({ success: true, message: 'Result saved and leaderboard updated!' });
  } catch (err) { next(err); }
});

// ── helpers ──

function formatMatch(m) {
  return {
    matchId:        m.id,
    tournamentId:   m.tournament_id,
    homeTeam:       m.home_team,
    awayTeam:       m.away_team,
    date:           m.match_date,
    venue:          m.venue,
    group:          m.grp,
    actualGoalsHome: m.actual_home != null ? m.actual_home : null,
    actualGoalsAway: m.actual_away != null ? m.actual_away : null,
    actualWinner:   m.actual_winner || null,
    status:         m.status,
    pinned:         m.pinned ? true : false,
    source:         m.source
  };
}

async function calculatePoints(matchId, actualHome, actualAway, actualWinner) {
  const preds = await all('SELECT * FROM predictions WHERE match_id = ?', [matchId]);

  await withTransaction(async (conn) => {
    for (const p of preds) {
      let points = 0;
      if (p.pred_winner === actualWinner) points = 3;
      if (p.pred_home === actualHome && p.pred_away === actualAway) points += 5;
      await conn.query('UPDATE predictions SET points = ? WHERE id = ?', [points, p.id]);
    }
  });
}

async function updateLeaderboard(tournamentId) {
  // Get all match IDs for this tournament
  const matchRows = await all('SELECT id FROM matches WHERE tournament_id = ?', [tournamentId]);
  const matchIds = matchRows.map(r => r.id);
  if (matchIds.length === 0) return;

  const placeholders = matchIds.map(() => '?').join(',');
  const preds = await all(
    `SELECT user_name, user_phone, points FROM predictions WHERE match_id IN (${placeholders}) AND points IS NOT NULL`,
    matchIds
  );

  const stats = {};
  for (const p of preds) {
    const key = p.user_phone;
    if (!stats[key]) stats[key] = { name: p.user_name, phone: p.user_phone, points: 0, exactScores: 0, correctWinners: 0 };
    stats[key].points += p.points;
    if (p.points >= 8) stats[key].exactScores++;
    else if (p.points >= 3) stats[key].correctWinners++;
  }

  // Rebuild leaderboard view — store per-tournament aggregates
  await withTransaction(async (conn) => {
    await conn.query('DELETE FROM leaderboard WHERE tournament_id = ?', [tournamentId]);
    for (const s of Object.values(stats)) {
      await conn.query(`
        INSERT INTO leaderboard (tournament_id, user_name, user_phone, points, exact_scores, correct_winners)
        VALUES (?, ?, ?, ?, ?, ?)
      `, [tournamentId, s.name, s.phone, s.points, s.exactScores, s.correctWinners]);
    }
  });
}

async function getLeaderboardData(tournamentId) {
  const rows = await all(`
    SELECT user_name, user_phone, points, exact_scores, correct_winners
    FROM leaderboard WHERE tournament_id = ?
    ORDER BY points DESC, exact_scores DESC
  `, [tournamentId]);

  return rows.map((r, i) => ({
    rank:           i + 1,
    name:           r.user_name,
    phone:          maskPhone(r.user_phone),
    points:         r.points,
    exactScores:    r.exact_scores,
    correctWinners: r.correct_winners
  }));
}

function maskPhone(phone) {
  const s = String(phone);
  if (s.length <= 4) return s;
  return '******' + s.slice(-4);
}

module.exports = router;
module.exports.getLeaderboardData = getLeaderboardData;

// GET /api/matches/:id/sentiment — public
// Returns winner vote distribution for a match (percentages only, never raw scores).
// Intentionally placed at the bottom so it doesn't appear in the matches list accidentally.
router.get('/:id/sentiment', async (req, res, next) => {
  try {
    const rows = await all(
      `SELECT pred_winner, COUNT(*) AS cnt FROM predictions WHERE match_id = ? GROUP BY pred_winner`,
      [req.params.id]
    );
    if (!rows.length) return res.json({ success: true, total: 0, breakdown: [] });

    const total = rows.reduce((s, r) => s + Number(r.cnt), 0);
    const breakdown = rows.map(r => ({
      winner: r.pred_winner,
      pct: Math.round((Number(r.cnt) / total) * 100),
    })).sort((a, b) => b.pct - a.pct);

    res.json({ success: true, total, breakdown });
  } catch (err) { next(err); }
});
