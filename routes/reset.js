'use strict';

const express = require('express');
const router = express.Router();
const { run } = require('../db');

// POST /api/reset — admin only
router.post('/', async (req, res, next) => {
  try {
    const { target } = req.body;

    if (target === 'predictions') {
      await run('DELETE FROM predictions');
      return res.json({ success: true, message: 'All predictions cleared.' });
    }

    if (target === 'leaderboard') {
      await run('DELETE FROM leaderboard');
      return res.json({ success: true, message: 'Leaderboard cleared.' });
    }

    if (target === 'matches') {
      await run("DELETE FROM matches WHERE source != 'wc2026'");
      await run("UPDATE matches SET status = 'open', actual_home = NULL, actual_away = NULL, actual_winner = NULL WHERE source = 'wc2026'");
      return res.json({ success: true, message: 'Manually created matches cleared. WC2026 match scores and statuses reset.' });
    }

    if (target === 'announcements') {
      await run('DELETE FROM announcements');
      return res.json({ success: true, message: 'All announcements cleared.' });
    }

    if (target === 'all') {
      await run('DELETE FROM predictions');
      await run('DELETE FROM leaderboard');
      await run("DELETE FROM matches WHERE source != 'wc2026'");
      await run("UPDATE matches SET status = 'open', actual_home = NULL, actual_away = NULL, actual_winner = NULL WHERE source = 'wc2026'");
      await run('DELETE FROM announcements');
      return res.json({ success: true, message: 'All data cleared. WC2026 match scores and statuses reset.' });
    }

    res.json({ success: false, message: 'Unknown reset target: ' + target });
  } catch (err) { next(err); }
});

module.exports = router;
