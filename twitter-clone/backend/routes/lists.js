const express = require('express');
const { readDB, writeDB, enrichTweet } = require('../utils/db');
const { authMiddleware } = require('../middleware/auth');

const router = express.Router();

function normalizeUsername(value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase();
}

function formatList(list, db, currentUserId) {
  const owner = db.users.find((u) => u.id === list.ownerId);
  const members = (list.memberIds || [])
    .map((id) => db.users.find((u) => u.id === id))
    .filter(Boolean)
    .map((u) => ({ id: u.id, name: u.name, username: u.username }));
  return {
    id: list.id,
    name: list.name,
    description: list.description || '',
    isPrivate: Boolean(list.isPrivate),
    ownerId: list.ownerId,
    owner: owner ? { id: owner.id, name: owner.name, username: owner.username } : { id: list.ownerId, name: 'User', username: 'user' },
    memberCount: members.length,
    members,
    followerCount: (list.followerIds || []).length,
    isOwner: list.ownerId === currentUserId,
    isFollowing: (list.followerIds || []).includes(currentUserId),
    isPinned: (list.pinnedBy || []).includes(currentUserId),
    createdAt: list.createdAt,
  };
}

// GET /api/lists -> Get user's owned/followed lists and discoverable lists
router.get('/', authMiddleware, (req, res) => {
  const db = readDB();
  const userId = req.user.id;
  const visible = db.lists.filter((l) => !l.isPrivate || l.ownerId === userId);
  const myLists = visible
    .filter((l) => l.ownerId === userId || (l.followerIds || []).includes(userId))
    .map((l) => formatList(l, db, userId))
    .sort((a, b) => Number(b.isPinned) - Number(a.isPinned) || new Date(b.createdAt) - new Date(a.createdAt));
  const discoverLists = visible
    .filter((l) => l.ownerId !== userId && !(l.followerIds || []).includes(userId))
    .map((l) => formatList(l, db, userId))
    .sort((a, b) => b.followerCount - a.followerCount || new Date(b.createdAt) - new Date(a.createdAt));

  res.json({ myLists, discoverLists });
});

// POST /api/lists -> Create a new list
router.post('/', authMiddleware, (req, res) => {
  const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
  const description = typeof req.body.description === 'string' ? req.body.description.trim() : '';
  const isPrivate = Boolean(req.body.isPrivate);

  if (name.length < 1 || name.length > 50) {
    return res.status(400).json({ error: 'List name must be 1–50 characters' });
  }
  if (description.length > 160) {
    return res.status(400).json({ error: 'Description cannot exceed 160 characters' });
  }

  const db = readDB();
  const newList = {
    id: `list_${Date.now()}`,
    name,
    description,
    isPrivate,
    ownerId: req.user.id,
    memberIds: [],
    followerIds: [],
    pinnedBy: [],
    createdAt: new Date().toISOString(),
  };
  db.lists.push(newList);
  writeDB(db);
  res.status(201).json(formatList(newList, db, req.user.id));
});

// GET /api/lists/:id -> Get list details and member feed
router.get('/:id', authMiddleware, (req, res) => {
  const db = readDB();
  const list = db.lists.find((l) => l.id === req.params.id);
  if (!list) return res.status(404).json({ error: 'List not found' });
  if (list.isPrivate && list.ownerId !== req.user.id) {
    return res.status(403).json({ error: 'This list is private' });
  }

  const memberSet = new Set(list.memberIds || []);
  const tweets = db.tweets
    .filter((t) => memberSet.has(t.authorId))
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .map((t) => enrichTweet(t, db));

  res.json({ list: formatList(list, db, req.user.id), tweets });
});

// POST /api/lists/:id/follow -> Follow or unfollow a list
router.post('/:id/follow', authMiddleware, (req, res) => {
  const db = readDB();
  const list = db.lists.find((l) => l.id === req.params.id);
  if (!list) return res.status(404).json({ error: 'List not found' });
  if (list.isPrivate && list.ownerId !== req.user.id) {
    return res.status(403).json({ error: 'This list is private' });
  }

  list.followerIds = list.followerIds || [];
  const idx = list.followerIds.indexOf(req.user.id);
  if (idx === -1) list.followerIds.push(req.user.id);
  else list.followerIds.splice(idx, 1);

  writeDB(db);
  res.json(formatList(list, db, req.user.id));
});

// POST /api/lists/:id/pin -> Pin or unpin a list
router.post('/:id/pin', authMiddleware, (req, res) => {
  const db = readDB();
  const list = db.lists.find((l) => l.id === req.params.id);
  if (!list) return res.status(404).json({ error: 'List not found' });

  list.pinnedBy = list.pinnedBy || [];
  const idx = list.pinnedBy.indexOf(req.user.id);
  if (idx === -1) list.pinnedBy.push(req.user.id);
  else list.pinnedBy.splice(idx, 1);

  writeDB(db);
  res.json(formatList(list, db, req.user.id));
});

// POST /api/lists/:id/members -> Toggle a user in/out of a list (owner only)
router.post('/:id/members', authMiddleware, (req, res) => {
  const db = readDB();
  const list = db.lists.find((l) => l.id === req.params.id);
  if (!list) return res.status(404).json({ error: 'List not found' });
  if (list.ownerId !== req.user.id) {
    return res.status(403).json({ error: 'Only the list owner can manage members' });
  }

  const targetQuery = normalizeUsername(req.body.username || '');
  const targetUser = db.users.find(
    (u) => u.id === req.body.userId || normalizeUsername(u.username) === targetQuery
  );
  if (!targetUser) return res.status(404).json({ error: 'User not found' });

  list.memberIds = list.memberIds || [];
  const idx = list.memberIds.indexOf(targetUser.id);
  let action = 'added';
  if (idx === -1) {
    list.memberIds.push(targetUser.id);
  } else {
    list.memberIds.splice(idx, 1);
    action = 'removed';
  }

  writeDB(db);
  res.json({ action, list: formatList(list, db, req.user.id) });
});

// DELETE /api/lists/:id -> Delete a list (owner only)
router.delete('/:id', authMiddleware, (req, res) => {
  const db = readDB();
  const list = db.lists.find((l) => l.id === req.params.id);
  if (!list) return res.status(404).json({ error: 'List not found' });
  if (list.ownerId !== req.user.id) {
    return res.status(403).json({ error: 'Only the list owner can delete this list' });
  }

  db.lists = db.lists.filter((l) => l.id !== req.params.id);
  writeDB(db);
  res.json({ success: true });
});

module.exports = router;
