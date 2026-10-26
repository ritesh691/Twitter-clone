const express = require('express');
const { readDB, writeDB } = require('../utils/db');
const { authMiddleware } = require('../middleware/auth');

const router = express.Router();

function withAuthor(message, db) {
  const author = db.users.find((user) => user.id === message.senderId);
  const recipient = db.users.find((user) => user.id === message.recipientId);
  return {
    ...message,
    author: author ? { id: author.id, name: author.name, username: author.username } : null,
    recipient: recipient ? { id: recipient.id, name: recipient.name, username: recipient.username } : null,
  };
}

// GET /api/messages/conversations -> Get aggregated list of unique conversations for current user
router.get('/conversations', authMiddleware, (req, res) => {
  const db = readDB();
  const myId = req.user.id;
  const userMap = new Map((db.users || []).map((u) => [u.id, u]));

  // Group messages involving current user by partnerId
  const partnerMap = new Map();

  (db.messages || []).forEach((msg) => {
    if (msg.senderId !== myId && msg.recipientId !== myId) return;
    const partnerId = msg.senderId === myId ? msg.recipientId : msg.senderId;
    const partner = userMap.get(partnerId);
    if (!partner) return;

    if (!partnerMap.has(partnerId)) {
      const partnerData = {
        id: partner.id,
        name: partner.name,
        username: partner.username,
        bio: partner.bio || '',
        createdAt: partner.createdAt,
      };
      partnerMap.set(partnerId, {
        user: partnerData,
        partner: partnerData,
        lastMessage: msg,
        unreadCount: 0,
      });
    }

    const conv = partnerMap.get(partnerId);
    if (new Date(msg.createdAt) >= new Date(conv.lastMessage.createdAt)) {
      conv.lastMessage = msg;
    }
    if (msg.recipientId === myId && !msg.read) {
      conv.unreadCount++;
    }
  });

  const conversations = Array.from(partnerMap.values()).sort(
    (a, b) => new Date(b.lastMessage.createdAt) - new Date(a.lastMessage.createdAt)
  );

  res.json(conversations);
});

// GET /api/messages/unread-count -> Total unread messages for current user
router.get('/unread-count', authMiddleware, (req, res) => {
  const db = readDB();
  const unreadCount = (db.messages || []).filter(
    (msg) => msg.recipientId === req.user.id && !msg.read
  ).length;
  res.json({ unreadCount });
});

// GET /api/messages -> raw messages list for current user
router.get('/', authMiddleware, (req, res) => {
  const db = readDB();
  const messages = (db.messages || []).filter(
    (message) => message.senderId === req.user.id || message.recipientId === req.user.id
  );
  res.json(messages.map((message) => withAuthor(message, db)));
});

// GET /api/messages/:userId -> conversation history with :userId + marks incoming as read
router.get('/:userId', authMiddleware, (req, res) => {
  const db = readDB();
  const targetId = req.params.userId;
  const targetUser = db.users.find((user) => user.id === targetId);
  if (!targetUser) return res.status(404).json({ error: 'User not found' });

  // Mark incoming unread messages as read
  let changed = false;
  (db.messages || []).forEach((msg) => {
    if (msg.recipientId === req.user.id && msg.senderId === targetId && !msg.read) {
      msg.read = true;
      changed = true;
    }
  });
  if (changed) writeDB(db);

  const messages = (db.messages || [])
    .filter(
      (message) =>
        (message.senderId === req.user.id && message.recipientId === targetId) ||
        (message.senderId === targetId && message.recipientId === req.user.id)
    )
    .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));

  res.json(messages.map((message) => withAuthor(message, db)));
});

// POST /api/messages/:userId/read -> explicitly mark conversation as read
router.post('/:userId/read', authMiddleware, (req, res) => {
  const db = readDB();
  const targetId = req.params.userId;
  let markedCount = 0;
  (db.messages || []).forEach((msg) => {
    if (msg.recipientId === req.user.id && msg.senderId === targetId && !msg.read) {
      msg.read = true;
      markedCount++;
    }
  });
  if (markedCount > 0) writeDB(db);
  res.json({ success: true, markedCount });
});

// POST /api/messages -> send a new direct message
router.post('/', authMiddleware, (req, res) => {
  const db = readDB();
  const recipientId = typeof req.body.recipientId === 'string' ? req.body.recipientId.trim() : '';
  const content = typeof req.body.content === 'string' ? req.body.content.trim() : '';

  if (!recipientId) return res.status(400).json({ error: 'Recipient is required' });
  if (recipientId === req.user.id) {
    return res.status(400).json({ error: 'You cannot send a message to yourself' });
  }

  const recipient = db.users.find((user) => user.id === recipientId);
  if (!recipient) return res.status(404).json({ error: 'Recipient not found' });

  const sender = db.users.find((user) => user.id === req.user.id);
  if ((recipient.blockedUsers || []).includes(req.user.id) || (sender?.blockedUsers || []).includes(recipientId)) {
    return res.status(403).json({ error: 'Cannot send messages to this user' });
  }
  if (recipient.allowDirectMessages === false && !(recipient.following || []).includes(req.user.id)) {
    return res.status(403).json({ error: 'This user only receives direct messages from people they follow' });
  }
  if (!content) return res.status(400).json({ error: 'Message cannot be empty' });
  if (content.length > 1000) return res.status(400).json({ error: 'Message cannot exceed 1000 characters' });

  const message = {
    id: Date.now().toString(),
    senderId: req.user.id,
    recipientId,
    content,
    read: false,
    createdAt: new Date().toISOString(),
  };

  db.messages = db.messages || [];
  db.messages.push(message);
  writeDB(db);
  res.status(201).json(withAuthor(message, db));
});

module.exports = router;
