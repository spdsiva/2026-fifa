'use strict';

const express = require('express');
const router = express.Router();
const { all, run } = require('../db');
const { requireAdmin } = require('../middleware/auth');

// GET /api/announcements — public
router.get('/', async (req, res, next) => {
  try {
    const rows = await all('SELECT * FROM announcements ORDER BY created_at DESC');
    res.json({ success: true, announcements: rows.map(r => ({
      id:        r.id,
      type:      r.type,
      title:     r.title,
      text:      r.body,
      createdAt: r.created_at
    }))});
  } catch (err) { next(err); }
});

const ALLOWED_ANN_TYPES = new Set(['announce', 'fun', 'tip', 'hot']);

// POST /api/announcements — admin only
router.post('/', requireAdmin, async (req, res, next) => {
  try {
    const { type, title, text } = req.body;
    if (!text) return res.json({ success: false, message: 'Text is required' });
    const safeType = ALLOWED_ANN_TYPES.has(type) ? type : 'announce';
    const id = 'ann-' + Date.now();
    await run('INSERT INTO announcements (id, type, title, body) VALUES (?, ?, ?, ?)', [id, safeType, title || '', text]);
    res.json({ success: true, message: 'Announcement added', id });
  } catch (err) { next(err); }
});

// DELETE /api/announcements/:id — admin only
router.delete('/:id', requireAdmin, async (req, res, next) => {
  try {
    const info = await run('DELETE FROM announcements WHERE id = ?', [req.params.id]);
    if (info.affectedRows === 0) return res.json({ success: false, message: 'Announcement not found' });
    res.json({ success: true, message: 'Announcement deleted' });
  } catch (err) { next(err); }
});

module.exports = router;
