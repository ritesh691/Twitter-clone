const express = require('express');
const History = require('../models/History');
const { authMiddleware } = require('../middleware/auth');

const router = express.Router();

// ── GET /api/history ──────────────────────────────────────────────────────────
router.get('/', authMiddleware, async (req, res) => {
  try {
    const filterType = String(req.query.type || 'all').toLowerCase();
    const query = { userId: req.user.id };
    if (filterType !== 'all') query.type = filterType;

    const items = await History.find(query).sort({ visitedAt: -1 }).lean();
    res.json(items.map((i) => ({ ...i, id: String(i._id) })));
  } catch (error) {
    console.error('[history:GET /]', error.message);
    res.status(500).json({ error: 'Failed to fetch history' });
  }
});

// ── POST /api/history ─────────────────────────────────────────────────────────
router.post('/', authMiddleware, async (req, res) => {
  try {
    const type     = typeof req.body.type     === 'string' ? req.body.type.trim().toLowerCase()  : '';
    const targetId = typeof req.body.targetId === 'string' ? req.body.targetId.trim()            : '';
    const title    = typeof req.body.title    === 'string' ? req.body.title.trim()               : '';
    const subtitle = typeof req.body.subtitle === 'string' ? req.body.subtitle.trim()            : '';

    if (!type || !title) return res.status(400).json({ error: 'History type and title are required' });

    // Deduplicate: remove any existing identical entry for this user
    await History.deleteOne({ userId: req.user.id, type, targetId, title });

    // Cap at 100 items per user (remove oldest beyond limit)
    const count = await History.countDocuments({ userId: req.user.id });
    if (count >= 100) {
      const oldest = await History.find({ userId: req.user.id }).sort({ visitedAt: 1 }).limit(count - 99).select('_id').lean();
      await History.deleteMany({ _id: { $in: oldest.map((o) => o._id) } });
    }

    const id    = `hist_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const entry = new History({
      _id: id, userId: req.user.id, type, targetId, title, subtitle,
      visitedAt: new Date(),
    });
    await entry.save();

    res.status(201).json({ ...entry.toObject(), id: String(entry._id) });
  } catch (error) {
    console.error('[history:POST /]', error.message);
    res.status(500).json({ error: 'Failed to record history' });
  }
});

// ── DELETE /api/history ───────────────────────────────────────────────────────
router.delete('/', authMiddleware, async (req, res) => {
  try {
    await History.deleteMany({ userId: req.user.id });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to clear history' });
  }
});

// ── DELETE /api/history/:id ───────────────────────────────────────────────────
router.delete('/:id', authMiddleware, async (req, res) => {
  try {
    const entry = await History.findById(req.params.id).lean();
    if (!entry) return res.status(404).json({ error: 'History entry not found' });
    if (entry.userId !== req.user.id) return res.status(403).json({ error: 'Not authorized' });

    await History.deleteOne({ _id: req.params.id });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete history entry' });
  }
});

module.exports = router;
