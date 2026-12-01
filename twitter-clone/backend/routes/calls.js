const express = require('express');
const User    = require('../models/User');
const Call    = require('../models/Call');
const { authMiddleware } = require('../middleware/auth');

const router = express.Router();

async function enrichCall(call, currentUserId) {
  const isOutgoing = call.callerId === currentUserId;
  const partnerId  = isOutgoing ? call.calleeId : call.callerId;
  const partner    = await User.findById(partnerId).select('_id username name').lean();
  return {
    id:              String(call._id),
    type:            call.type || 'audio',
    direction:       isOutgoing ? 'outgoing' : 'incoming',
    status:          call.status || 'completed',
    durationSeconds: Number(call.durationSeconds) || 0,
    createdAt:       call.createdAt,
    partner: partner
      ? { id: String(partner._id), name: partner.name, username: partner.username }
      : { id: partnerId, name: 'User', username: 'user' },
  };
}

// ── GET /api/calls ────────────────────────────────────────────────────────────
router.get('/', authMiddleware, async (req, res) => {
  try {
    const filter = String(req.query.type || 'all').toLowerCase();
    let query    = { $or: [{ callerId: req.user.id }, { calleeId: req.user.id }] };

    if (filter === 'audio' || filter === 'video') query.type   = filter;
    if (filter === 'missed') query.status = 'missed';

    const calls = await Call.find(query).sort({ createdAt: -1 }).lean();
    res.json(await Promise.all(calls.map((c) => enrichCall(c, req.user.id))));
  } catch (error) {
    console.error('[calls:GET /]', error.message);
    res.status(500).json({ error: 'Failed to fetch calls' });
  }
});

// ── POST /api/calls ───────────────────────────────────────────────────────────
router.post('/', authMiddleware, async (req, res) => {
  try {
    const recipientId = req.body.recipientId;
    const type        = req.body.type === 'video' ? 'video' : 'audio';

    const target = await User.findOne({
      $or: [{ _id: recipientId }, { username: recipientId }],
    }).lean();
    if (!target) return res.status(404).json({ error: 'User not found' });
    if (String(target._id) === req.user.id) return res.status(400).json({ error: 'You cannot call yourself' });

    const call = new Call({
      _id: `call_${Date.now()}`,
      callerId: req.user.id,
      calleeId: String(target._id),
      type, status: 'active',
      durationSeconds: 0,
      createdAt: new Date(),
    });
    await call.save();
    res.status(201).json(await enrichCall(call.toObject(), req.user.id));
  } catch (error) {
    console.error('[calls:POST /]', error.message);
    res.status(500).json({ error: 'Failed to create call' });
  }
});

// ── PATCH /api/calls/:id ──────────────────────────────────────────────────────
router.patch('/:id', authMiddleware, async (req, res) => {
  try {
    const call = await Call.findById(req.params.id);
    if (!call) return res.status(404).json({ error: 'Call not found' });
    if (call.callerId !== req.user.id && call.calleeId !== req.user.id) {
      return res.status(403).json({ error: 'Not authorized' });
    }

    if (typeof req.body.status === 'string') call.status = req.body.status;
    if (typeof req.body.durationSeconds === 'number') {
      call.durationSeconds = Math.max(0, Math.floor(req.body.durationSeconds));
    }
    await call.save();
    res.json(await enrichCall(call.toObject(), req.user.id));
  } catch (error) {
    res.status(500).json({ error: 'Failed to update call' });
  }
});

// ── DELETE /api/calls/:id ─────────────────────────────────────────────────────
router.delete('/:id', authMiddleware, async (req, res) => {
  try {
    const call = await Call.findById(req.params.id).lean();
    if (!call) return res.status(404).json({ error: 'Call not found' });
    if (call.callerId !== req.user.id && call.calleeId !== req.user.id) {
      return res.status(403).json({ error: 'Not authorized' });
    }

    await Call.deleteOne({ _id: req.params.id });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete call' });
  }
});

module.exports = router;
