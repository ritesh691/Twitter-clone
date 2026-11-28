const express = require('express');
const { readDB, writeDB } = require('../utils/db');
const { authMiddleware } = require('../middleware/auth');

const router = express.Router();

function enrichCall(call, db, currentUserId) {
  const isOutgoing = call.callerId === currentUserId;
  const partnerId = isOutgoing ? call.calleeId : call.callerId;
  const partner = db.users.find((u) => u.id === partnerId);
  return {
    id: call.id,
    type: call.type || 'audio',
    direction: isOutgoing ? 'outgoing' : 'incoming',
    status: call.status || 'completed',
    durationSeconds: Number(call.durationSeconds) || 0,
    createdAt: call.createdAt,
    partner: partner
      ? { id: partner.id, name: partner.name, username: partner.username }
      : { id: partnerId, name: 'User', username: 'user' },
  };
}

// GET /api/calls -> Call history for current user
router.get('/', authMiddleware, (req, res) => {
  const db = readDB();
  const filter = String(req.query.type || 'all').toLowerCase();
  const calls = (db.calls || [])
    .filter((c) => c.callerId === req.user.id || c.calleeId === req.user.id)
    .filter((c) => {
      if (filter === 'audio' || filter === 'video') return c.type === filter;
      if (filter === 'missed') return c.status === 'missed';
      return true;
    })
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .map((c) => enrichCall(c, db, req.user.id));

  res.json(calls);
});

// POST /api/calls -> Start/log an audio or video call
router.post('/', authMiddleware, (req, res) => {
  const db = readDB();
  const recipientId = req.body.recipientId;
  const type = req.body.type === 'video' ? 'video' : 'audio';

  const target = db.users.find((u) => u.id === recipientId || u.username === recipientId);
  if (!target) return res.status(404).json({ error: 'User not found' });
  if (target.id === req.user.id) return res.status(400).json({ error: 'You cannot call yourself' });

  const call = {
    id: `call_${Date.now()}`,
    callerId: req.user.id,
    calleeId: target.id,
    type,
    status: 'active',
    durationSeconds: 0,
    createdAt: new Date().toISOString(),
  };

  db.calls.push(call);
  writeDB(db);
  res.status(201).json(enrichCall(call, db, req.user.id));
});

// PATCH /api/calls/:id -> End or update a call
router.patch('/:id', authMiddleware, (req, res) => {
  const db = readDB();
  const call = (db.calls || []).find((c) => c.id === req.params.id);
  if (!call) return res.status(404).json({ error: 'Call not found' });
  if (call.callerId !== req.user.id && call.calleeId !== req.user.id) {
    return res.status(403).json({ error: 'Not authorized' });
  }

  if (typeof req.body.status === 'string') call.status = req.body.status;
  if (typeof req.body.durationSeconds === 'number') {
    call.durationSeconds = Math.max(0, Math.floor(req.body.durationSeconds));
  }

  writeDB(db);
  res.json(enrichCall(call, db, req.user.id));
});

// DELETE /api/calls/:id -> Delete a call log entry
router.delete('/:id', authMiddleware, (req, res) => {
  const db = readDB();
  const call = (db.calls || []).find((c) => c.id === req.params.id);
  if (!call) return res.status(404).json({ error: 'Call not found' });
  if (call.callerId !== req.user.id && call.calleeId !== req.user.id) {
    return res.status(403).json({ error: 'Not authorized' });
  }

  db.calls = db.calls.filter((c) => c.id !== req.params.id);
  writeDB(db);
  res.json({ success: true });
});

module.exports = router;
