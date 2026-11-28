const express = require('express');
const { readDB, writeDB } = require('../utils/db');
const { authMiddleware } = require('../middleware/auth');

const router = express.Router();

// GET /api/history -> Get browsing & activity history for current user
router.get('/', authMiddleware, (req, res) => {
  const db = readDB();
  const filterType = String(req.query.type || 'all').toLowerCase();
  const items = (db.history || [])
    .filter((item) => item.userId === req.user.id)
    .filter((item) => filterType === 'all' || item.type === filterType)
    .sort((a, b) => new Date(b.visitedAt) - new Date(a.visitedAt));

  res.json(items);
});

// POST /api/history -> Record a history event (profile view, search, post view, etc.)
router.post('/', authMiddleware, (req, res) => {
  const type = typeof req.body.type === 'string' ? req.body.type.trim().toLowerCase() : '';
  const targetId = typeof req.body.targetId === 'string' ? req.body.targetId.trim() : '';
  const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
  const subtitle = typeof req.body.subtitle === 'string' ? req.body.subtitle.trim() : '';

  if (!type || !title) {
    return res.status(400).json({ error: 'History type and title are required' });
  }

  const db = readDB();
  // Deduplicate recent identical entries by updating timestamp
  db.history = (db.history || []).filter(
    (item) => !(item.userId === req.user.id && item.type === type && item.targetId === targetId && item.title === title)
  );

  const entry = {
    id: `hist_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    userId: req.user.id,
    type,
    targetId,
    title,
    subtitle,
    visitedAt: new Date().toISOString(),
  };

  db.history.unshift(entry);
  // Cap history at 100 items per user
  let userCount = 0;
  db.history = db.history.filter((item) => {
    if (item.userId !== req.user.id) return true;
    userCount += 1;
    return userCount <= 100;
  });

  writeDB(db);
  res.status(201).json(entry);
});

// DELETE /api/history -> Clear all history for current user
router.delete('/', authMiddleware, (req, res) => {
  const db = readDB();
  db.history = (db.history || []).filter((item) => item.userId !== req.user.id);
  writeDB(db);
  res.json({ success: true });
});

// DELETE /api/history/:id -> Delete a single history item
router.delete('/:id', authMiddleware, (req, res) => {
  const db = readDB();
  const entry = (db.history || []).find((item) => item.id === req.params.id);
  if (!entry) return res.status(404).json({ error: 'History entry not found' });
  if (entry.userId !== req.user.id) return res.status(403).json({ error: 'Not authorized' });

  db.history = db.history.filter((item) => item.id !== req.params.id);
  writeDB(db);
  res.json({ success: true });
});

module.exports = router;
