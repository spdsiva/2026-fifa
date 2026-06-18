'use strict';

const express = require('express');
const router = express.Router();
const { all, get, run } = require('../db');

// GET /api/tournaments
router.get('/', async (req, res, next) => {
  try {
    const rows = await all('SELECT * FROM tournaments ORDER BY created_at ASC');
    res.json({ success: true, tournaments: rows.map(r => ({
      tournamentId: r.id,
      name:         r.name,
      description:  r.description
    }))});
  } catch (err) { next(err); }
});

// POST /api/tournaments — admin only
router.post('/', async (req, res, next) => {
  try {
    const { tournamentId, name, description } = req.body;
    if (!tournamentId || !name) return res.json({ success: false, message: 'Missing required fields' });

    const existing = await get('SELECT id FROM tournaments WHERE id = ?', [tournamentId]);
    if (existing) return res.json({ success: false, message: 'Tournament ID already exists' });

    await run('INSERT INTO tournaments (id, name, description) VALUES (?, ?, ?)', [tournamentId, name, description || '']);
    res.json({ success: true, message: 'Tournament created' });
  } catch (err) { next(err); }
});

module.exports = router;
