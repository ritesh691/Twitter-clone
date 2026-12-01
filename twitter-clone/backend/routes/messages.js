const express = require('express');
const User    = require('../models/User');
const Message = require('../models/Message');
const { authMiddleware } = require('../middleware/auth');

const router = express.Router();

async function withAuthor(msg, userMap) {
  const sender    = userMap.get(msg.senderId);
  const recipient = userMap.get(msg.recipientId);
  return {
    ...msg,
    id: String(msg._id),
    author:    sender    ? { id: String(sender._id),    name: sender.name,    username: sender.username    } : null,
    recipient: recipient ? { id: String(recipient._id), name: recipient.name, username: recipient.username } : null,
  };
}

// ── GET /api/messages/conversations ──────────────────────────────────────────
router.get('/conversations', authMiddleware, async (req, res) => {
  try {
    const myId = req.user.id;
    const msgs = await Message.find({
      $or: [{ senderId: myId }, { recipientId: myId }],
    }).sort({ createdAt: 1 }).lean();

    // Collect all partner IDs
    const partnerIds = [...new Set(msgs.map((m) => m.senderId === myId ? m.recipientId : m.senderId))];
    const users = await User.find({ _id: { $in: partnerIds } }).select('_id username name bio createdAt').lean();
    const userMap = new Map(users.map((u) => [String(u._id), u]));

    const convMap = new Map();
    for (const msg of msgs) {
      const partnerId = msg.senderId === myId ? msg.recipientId : msg.senderId;
      const partner   = userMap.get(partnerId);
      if (!partner) continue;

      if (!convMap.has(partnerId)) {
        const pd = { id: String(partner._id), name: partner.name, username: partner.username, bio: partner.bio || '', createdAt: partner.createdAt };
        convMap.set(partnerId, { user: pd, partner: pd, lastMessage: msg, unreadCount: 0 });
      }
      const conv = convMap.get(partnerId);
      if (new Date(msg.createdAt) >= new Date(conv.lastMessage.createdAt)) conv.lastMessage = msg;
      if (msg.recipientId === myId && !msg.read) conv.unreadCount++;
    }

    const conversations = [...convMap.values()].sort(
      (a, b) => new Date(b.lastMessage.createdAt) - new Date(a.lastMessage.createdAt)
    );
    res.json(conversations);
  } catch (error) {
    console.error('[messages:GET /conversations]', error.message);
    res.status(500).json({ error: 'Failed to fetch conversations' });
  }
});

// ── GET /api/messages/unread-count ───────────────────────────────────────────
router.get('/unread-count', authMiddleware, async (req, res) => {
  try {
    const unreadCount = await Message.countDocuments({ recipientId: req.user.id, read: false });
    res.json({ unreadCount });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch unread count' });
  }
});

// ── GET /api/messages ─────────────────────────────────────────────────────────
router.get('/', authMiddleware, async (req, res) => {
  try {
    const myId = req.user.id;
    const msgs = await Message.find({ $or: [{ senderId: myId }, { recipientId: myId }] }).sort({ createdAt: 1 }).lean();
    const userIds = [...new Set(msgs.flatMap((m) => [m.senderId, m.recipientId]))];
    const users   = await User.find({ _id: { $in: userIds } }).select('_id username name').lean();
    const userMap = new Map(users.map((u) => [String(u._id), u]));
    res.json(await Promise.all(msgs.map((m) => withAuthor(m, userMap))));
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch messages' });
  }
});

// ── GET /api/messages/:userId ─────────────────────────────────────────────────
router.get('/:userId', authMiddleware, async (req, res) => {
  try {
    const myId     = req.user.id;
    const targetId = req.params.userId;

    const targetUser = await User.findById(targetId).lean();
    if (!targetUser) return res.status(404).json({ error: 'User not found' });

    // Mark incoming messages as read
    await Message.updateMany(
      { recipientId: myId, senderId: targetId, read: false },
      { $set: { read: true } }
    );

    const msgs = await Message.find({
      $or: [
        { senderId: myId,     recipientId: targetId },
        { senderId: targetId, recipientId: myId     },
      ],
    }).sort({ createdAt: 1 }).lean();

    const userMap = new Map([
      [myId,     { _id: myId,     username: 'me',                 name: 'Me'                  }],
      [targetId, { _id: targetId, username: targetUser.username,  name: targetUser.name        }],
    ]);
    // Overwrite with full user data
    const users = await User.find({ _id: { $in: [myId, targetId] } }).select('_id username name').lean();
    users.forEach((u) => userMap.set(String(u._id), u));

    res.json(await Promise.all(msgs.map((m) => withAuthor(m, userMap))));
  } catch (error) {
    console.error('[messages:GET /:userId]', error.message);
    res.status(500).json({ error: 'Failed to fetch conversation' });
  }
});

// ── POST /api/messages/:userId/read ──────────────────────────────────────────
router.post('/:userId/read', authMiddleware, async (req, res) => {
  try {
    const result = await Message.updateMany(
      { recipientId: req.user.id, senderId: req.params.userId, read: false },
      { $set: { read: true } }
    );
    res.json({ success: true, markedCount: result.modifiedCount });
  } catch (error) {
    res.status(500).json({ error: 'Failed to mark messages read' });
  }
});

// ── POST /api/messages ────────────────────────────────────────────────────────
router.post('/', authMiddleware, async (req, res) => {
  try {
    const recipientId = typeof req.body.recipientId === 'string' ? req.body.recipientId.trim() : '';
    const content     = typeof req.body.content     === 'string' ? req.body.content.trim()     : '';

    if (!recipientId) return res.status(400).json({ error: 'Recipient is required' });
    if (recipientId === req.user.id) return res.status(400).json({ error: 'You cannot send a message to yourself' });

    const [recipient, sender] = await Promise.all([
      User.findById(recipientId).lean(),
      User.findById(req.user.id).lean(),
    ]);
    if (!recipient) return res.status(404).json({ error: 'Recipient not found' });

    if ((recipient.blockedUsers || []).includes(req.user.id) || (sender?.blockedUsers || []).includes(recipientId)) {
      return res.status(403).json({ error: 'Cannot send messages to this user' });
    }
    if (recipient.allowDirectMessages === false && !(recipient.following || []).includes(req.user.id)) {
      return res.status(403).json({ error: 'This user only receives direct messages from people they follow' });
    }
    if (!content) return res.status(400).json({ error: 'Message cannot be empty' });
    if (content.length > 1000) return res.status(400).json({ error: 'Message cannot exceed 1000 characters' });

    const message = new Message({
      _id: Date.now().toString(),
      senderId: req.user.id,
      recipientId,
      content,
      read: false,
      createdAt: new Date(),
    });
    await message.save();

    const userMap = new Map([
      [String(sender._id),    sender],
      [String(recipient._id), recipient],
    ]);
    res.status(201).json(await withAuthor(message.toObject(), userMap));
  } catch (error) {
    console.error('[messages:POST /]', error.message);
    res.status(500).json({ error: 'Failed to send message' });
  }
});

module.exports = router;
