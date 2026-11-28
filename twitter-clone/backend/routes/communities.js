const express = require('express');
const { readDB, writeDB, enrichTweet } = require('../utils/db');
const { authMiddleware } = require('../middleware/auth');

const router = express.Router();

const DEFAULT_COMMUNITIES = [
  {
    id: 'comm_build_in_public',
    name: 'Build in Public',
    topic: 'Technology',
    description: 'Share product updates, launch milestones, and lessons learned while building.',
    memberIds: [],
    adminId: null,
    createdAt: '2026-09-01T10:00:00.000Z',
  },
  {
    id: 'comm_design_ui',
    name: 'Design & UI Craft',
    topic: 'Design',
    description: 'Typography, micro-interactions, design systems, and interface critiques.',
    memberIds: [],
    adminId: null,
    createdAt: '2026-09-02T10:00:00.000Z',
  },
  {
    id: 'comm_web_dev',
    name: 'Web Developers',
    topic: 'Engineering',
    description: 'JavaScript, backend APIs, CSS tricks, and open-source tools.',
    memberIds: [],
    adminId: null,
    createdAt: '2026-09-03T10:00:00.000Z',
  },
];

function ensureDefaultCommunities(db) {
  if (!db.communities || db.communities.length === 0) {
    db.communities = DEFAULT_COMMUNITIES.map((c) => ({ ...c, memberIds: [] }));
    writeDB(db);
  }
}

function formatCommunity(comm, db, userId) {
  const memberIds = comm.memberIds || [];
  const postCount = db.tweets.filter((t) => t.communityId === comm.id).length;
  return {
    id: comm.id,
    name: comm.name,
    topic: comm.topic || 'General',
    description: comm.description || '',
    memberCount: memberIds.length,
    postCount,
    isJoined: memberIds.includes(userId),
    isAdmin: comm.adminId === userId,
    createdAt: comm.createdAt,
  };
}

// GET /api/communities -> List joined & discoverable communities
router.get('/', authMiddleware, (req, res) => {
  const db = readDB();
  ensureDefaultCommunities(db);
  const query = String(req.query.q || '').trim().toLowerCase();
  const formatted = db.communities
    .filter((c) => !query || `${c.name} ${c.topic} ${c.description}`.toLowerCase().includes(query))
    .map((c) => formatCommunity(c, db, req.user.id));

  res.json({
    joined: formatted.filter((c) => c.isJoined),
    discover: formatted.filter((c) => !c.isJoined),
    all: formatted,
  });
});

// POST /api/communities -> Create a new community
router.post('/', authMiddleware, (req, res) => {
  const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
  const topic = typeof req.body.topic === 'string' ? req.body.topic.trim() : 'General';
  const description = typeof req.body.description === 'string' ? req.body.description.trim() : '';

  if (name.length < 2 || name.length > 60) {
    return res.status(400).json({ error: 'Community name must be 2–60 characters' });
  }
  if (description.length > 200) {
    return res.status(400).json({ error: 'Description cannot exceed 200 characters' });
  }

  const db = readDB();
  ensureDefaultCommunities(db);
  const newCommunity = {
    id: `comm_${Date.now()}`,
    name,
    topic: topic || 'General',
    description,
    adminId: req.user.id,
    memberIds: [req.user.id],
    createdAt: new Date().toISOString(),
  };
  db.communities.push(newCommunity);
  writeDB(db);
  res.status(201).json(formatCommunity(newCommunity, db, req.user.id));
});

// POST /api/communities/:id/join -> Join or leave a community
router.post('/:id/join', authMiddleware, (req, res) => {
  const db = readDB();
  ensureDefaultCommunities(db);
  const comm = db.communities.find((c) => c.id === req.params.id);
  if (!comm) return res.status(404).json({ error: 'Community not found' });

  comm.memberIds = comm.memberIds || [];
  const idx = comm.memberIds.indexOf(req.user.id);
  if (idx === -1) comm.memberIds.push(req.user.id);
  else comm.memberIds.splice(idx, 1);

  writeDB(db);
  res.json(formatCommunity(comm, db, req.user.id));
});

// GET /api/communities/:id -> Community detail + feed
router.get('/:id', authMiddleware, (req, res) => {
  const db = readDB();
  ensureDefaultCommunities(db);
  const comm = db.communities.find((c) => c.id === req.params.id);
  if (!comm) return res.status(404).json({ error: 'Community not found' });

  const tweets = db.tweets
    .filter((t) => t.communityId === comm.id)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .map((t) => enrichTweet(t, db));

  res.json({ community: formatCommunity(comm, db, req.user.id), tweets });
});

// POST /api/communities/:id/posts -> Post directly into a community
router.post('/:id/posts', authMiddleware, (req, res) => {
  const content = typeof req.body.content === 'string' ? req.body.content.trim() : '';
  if (!content) return res.status(400).json({ error: 'Post cannot be empty' });
  if (content.length > 280) return res.status(400).json({ error: 'Post cannot exceed 280 characters' });

  const db = readDB();
  ensureDefaultCommunities(db);
  const comm = db.communities.find((c) => c.id === req.params.id);
  if (!comm) return res.status(404).json({ error: 'Community not found' });

  comm.memberIds = comm.memberIds || [];
  if (!comm.memberIds.includes(req.user.id)) {
    comm.memberIds.push(req.user.id);
  }

  const newTweet = {
    id: Date.now().toString(),
    authorId: req.user.id,
    communityId: comm.id,
    content,
    mediaUrl: null,
    mediaType: null,
    likes: [],
    reposts: [],
    replies: [],
    quoteTweetId: null,
    createdAt: new Date().toISOString(),
  };
  db.tweets.push(newTweet);
  writeDB(db);
  res.status(201).json(enrichTweet(newTweet, db));
});

module.exports = router;
