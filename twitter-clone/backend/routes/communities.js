const express   = require('express');
const Community = require('../models/Community');
const Tweet     = require('../models/Tweet');
const User      = require('../models/User');
const { authMiddleware } = require('../middleware/auth');
const { enrichTweet, buildAuthorMap, buildTweetMap } = require('../utils/db');

const router = express.Router();

const DEFAULT_COMMUNITIES = [
  { _id: 'comm_build_in_public', name: 'Build in Public', topic: 'Technology', description: 'Share product updates, launch milestones, and lessons learned while building.', adminId: null, memberIds: [], createdAt: new Date('2026-09-01T10:00:00.000Z') },
  { _id: 'comm_design_ui',       name: 'Design & UI Craft', topic: 'Design', description: 'Typography, micro-interactions, design systems, and interface critiques.', adminId: null, memberIds: [], createdAt: new Date('2026-09-02T10:00:00.000Z') },
  { _id: 'comm_web_dev',         name: 'Web Developers', topic: 'Engineering', description: 'JavaScript, backend APIs, CSS tricks, and open-source tools.', adminId: null, memberIds: [], createdAt: new Date('2026-09-03T10:00:00.000Z') },
];

async function ensureDefaultCommunities() {
  const count = await Community.countDocuments();
  if (count === 0) {
    await Community.insertMany(DEFAULT_COMMUNITIES);
  }
}

async function formatCommunity(comm, userId) {
  const memberIds  = comm.memberIds || [];
  const postCount  = await Tweet.countDocuments({ communityId: String(comm._id) });
  return {
    id:          String(comm._id),
    name:        comm.name,
    topic:       comm.topic || 'General',
    description: comm.description || '',
    memberCount: memberIds.length,
    postCount,
    isJoined:    memberIds.includes(userId),
    isAdmin:     comm.adminId === userId,
    createdAt:   comm.createdAt,
  };
}

// ── GET /api/communities ──────────────────────────────────────────────────────
router.get('/', authMiddleware, async (req, res) => {
  try {
    await ensureDefaultCommunities();
    const query = String(req.query.q || '').trim().toLowerCase();
    let filter  = {};
    if (query) filter = { $or: [{ name: { $regex: query, $options: 'i' } }, { topic: { $regex: query, $options: 'i' } }, { description: { $regex: query, $options: 'i' } }] };

    const comms     = await Community.find(filter).lean();
    const formatted = await Promise.all(comms.map((c) => formatCommunity(c, req.user.id)));

    res.json({ joined: formatted.filter((c) => c.isJoined), discover: formatted.filter((c) => !c.isJoined), all: formatted });
  } catch (error) {
    console.error('[communities:GET /]', error.message);
    res.status(500).json({ error: 'Failed to fetch communities' });
  }
});

// ── POST /api/communities ─────────────────────────────────────────────────────
router.post('/', authMiddleware, async (req, res) => {
  try {
    const name        = typeof req.body.name        === 'string' ? req.body.name.trim()        : '';
    const topic       = typeof req.body.topic       === 'string' ? req.body.topic.trim()       : 'General';
    const description = typeof req.body.description === 'string' ? req.body.description.trim() : '';

    if (name.length < 2 || name.length > 60) return res.status(400).json({ error: 'Community name must be 2–60 characters' });
    if (description.length > 200) return res.status(400).json({ error: 'Description cannot exceed 200 characters' });

    const newComm = new Community({
      _id: `comm_${Date.now()}`,
      name, topic: topic || 'General', description,
      adminId: req.user.id,
      memberIds: [req.user.id],
      createdAt: new Date(),
    });
    await newComm.save();
    res.status(201).json(await formatCommunity(newComm.toObject(), req.user.id));
  } catch (error) {
    console.error('[communities:POST /]', error.message);
    res.status(500).json({ error: 'Failed to create community' });
  }
});

// ── POST /api/communities/:id/join ────────────────────────────────────────────
router.post('/:id/join', authMiddleware, async (req, res) => {
  try {
    await ensureDefaultCommunities();
    const comm = await Community.findById(req.params.id);
    if (!comm) return res.status(404).json({ error: 'Community not found' });

    const idx = (comm.memberIds || []).indexOf(req.user.id);
    if (idx === -1) comm.memberIds.push(req.user.id);
    else comm.memberIds.splice(idx, 1);
    await comm.save();

    res.json(await formatCommunity(comm.toObject(), req.user.id));
  } catch (error) {
    res.status(500).json({ error: 'Failed to toggle community membership' });
  }
});

// ── GET /api/communities/:id ──────────────────────────────────────────────────
router.get('/:id', authMiddleware, async (req, res) => {
  try {
    await ensureDefaultCommunities();
    const comm = await Community.findById(req.params.id).lean();
    if (!comm) return res.status(404).json({ error: 'Community not found' });

    const rawTweets = await Tweet.find({ communityId: String(comm._id) }).sort({ createdAt: -1 }).lean();
    const authorMap = await buildAuthorMap(rawTweets);
    const quoteIds  = rawTweets.map((t) => t.quoteTweetId).filter(Boolean);
    const tweetMap  = await buildTweetMap(quoteIds);
    const tweets    = rawTweets.map((t) => enrichTweet(t, authorMap, tweetMap));

    res.json({ community: await formatCommunity(comm, req.user.id), tweets });
  } catch (error) {
    console.error('[communities:GET /:id]', error.message);
    res.status(500).json({ error: 'Failed to fetch community' });
  }
});

// ── POST /api/communities/:id/posts ──────────────────────────────────────────
router.post('/:id/posts', authMiddleware, async (req, res) => {
  try {
    const content = typeof req.body.content === 'string' ? req.body.content.trim() : '';
    if (!content) return res.status(400).json({ error: 'Post cannot be empty' });
    if (content.length > 280) return res.status(400).json({ error: 'Post cannot exceed 280 characters' });

    await ensureDefaultCommunities();
    const comm = await Community.findById(req.params.id);
    if (!comm) return res.status(404).json({ error: 'Community not found' });

    if (!(comm.memberIds || []).includes(req.user.id)) comm.memberIds.push(req.user.id);
    await comm.save();

    const newTweet = new Tweet({
      _id: Date.now().toString(),
      authorId: req.user.id,
      communityId: String(comm._id),
      content, mediaUrl: null, mediaType: null,
      likes: [], reposts: [], replies: [], quoteTweetId: null,
      createdAt: new Date(),
    });
    await newTweet.save();

    const authorMap = await buildAuthorMap([newTweet.toObject()]);
    res.status(201).json(enrichTweet(newTweet.toObject(), authorMap, new Map()));
  } catch (error) {
    console.error('[communities:POST /:id/posts]', error.message);
    res.status(500).json({ error: 'Failed to post to community' });
  }
});

module.exports = router;
