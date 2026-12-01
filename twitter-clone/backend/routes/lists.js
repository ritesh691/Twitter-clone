const express = require('express');
const User    = require('../models/User');
const Tweet   = require('../models/Tweet');
const List    = require('../models/List');
const { authMiddleware } = require('../middleware/auth');
const { enrichTweet, buildAuthorMap, buildTweetMap } = require('../utils/db');

const router = express.Router();

function normalizeUsername(value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase();
}

async function formatList(list, userId) {
  const ownerId  = list.ownerId;
  const memberIds = list.memberIds || [];
  const [ownerArr, membersArr] = await Promise.all([
    User.find({ _id: ownerId  }).select('_id username name').lean(),
    User.find({ _id: { $in: memberIds } }).select('_id username name').lean(),
  ]);
  const owner = ownerArr[0];
  return {
    id:           String(list._id),
    name:         list.name,
    description:  list.description || '',
    isPrivate:    Boolean(list.isPrivate),
    ownerId,
    owner: owner
      ? { id: String(owner._id), name: owner.name, username: owner.username }
      : { id: ownerId, name: 'User', username: 'user' },
    memberCount:  membersArr.length,
    members:      membersArr.map((u) => ({ id: String(u._id), name: u.name, username: u.username })),
    followerCount: (list.followerIds || []).length,
    isOwner:      list.ownerId === userId,
    isFollowing:  (list.followerIds || []).includes(userId),
    isPinned:     (list.pinnedBy   || []).includes(userId),
    createdAt:    list.createdAt,
  };
}

// ── GET /api/lists ────────────────────────────────────────────────────────────
router.get('/', authMiddleware, async (req, res) => {
  try {
    const userId = req.user.id;
    const lists  = await List.find({ $or: [{ isPrivate: false }, { ownerId: userId }] }).lean();

    const myLists = lists
      .filter((l) => l.ownerId === userId || (l.followerIds || []).includes(userId));
    const discoverLists = lists
      .filter((l) => l.ownerId !== userId && !(l.followerIds || []).includes(userId));

    const [myFormatted, discoverFormatted] = await Promise.all([
      Promise.all(myLists.map((l) => formatList(l, userId))),
      Promise.all(discoverLists.map((l) => formatList(l, userId))),
    ]);

    res.json({
      myLists: myFormatted.sort((a, b) => Number(b.isPinned) - Number(a.isPinned) || new Date(b.createdAt) - new Date(a.createdAt)),
      discoverLists: discoverFormatted.sort((a, b) => b.followerCount - a.followerCount || new Date(b.createdAt) - new Date(a.createdAt)),
    });
  } catch (error) {
    console.error('[lists:GET /]', error.message);
    res.status(500).json({ error: 'Failed to fetch lists' });
  }
});

// ── POST /api/lists ───────────────────────────────────────────────────────────
router.post('/', authMiddleware, async (req, res) => {
  try {
    const name        = typeof req.body.name        === 'string' ? req.body.name.trim()        : '';
    const description = typeof req.body.description === 'string' ? req.body.description.trim() : '';
    const isPrivate   = Boolean(req.body.isPrivate);

    if (name.length < 1 || name.length > 50) return res.status(400).json({ error: 'List name must be 1–50 characters' });
    if (description.length > 160) return res.status(400).json({ error: 'Description cannot exceed 160 characters' });

    const newList = new List({
      _id: `list_${Date.now()}`,
      name, description, isPrivate,
      ownerId: req.user.id,
      memberIds: [], followerIds: [], pinnedBy: [],
      createdAt: new Date(),
    });
    await newList.save();
    res.status(201).json(await formatList(newList.toObject(), req.user.id));
  } catch (error) {
    console.error('[lists:POST /]', error.message);
    res.status(500).json({ error: 'Failed to create list' });
  }
});

// ── GET /api/lists/:id ────────────────────────────────────────────────────────
router.get('/:id', authMiddleware, async (req, res) => {
  try {
    const list = await List.findById(req.params.id).lean();
    if (!list) return res.status(404).json({ error: 'List not found' });
    if (list.isPrivate && list.ownerId !== req.user.id) return res.status(403).json({ error: 'This list is private' });

    const memberSet = new Set(list.memberIds || []);
    const rawTweets = await Tweet.find({ authorId: { $in: [...memberSet] } }).sort({ createdAt: -1 }).lean();
    const authorMap = await buildAuthorMap(rawTweets);
    const quoteIds  = rawTweets.map((t) => t.quoteTweetId).filter(Boolean);
    const tweetMap  = await buildTweetMap(quoteIds);
    const tweets    = rawTweets.map((t) => enrichTweet(t, authorMap, tweetMap));

    res.json({ list: await formatList(list, req.user.id), tweets });
  } catch (error) {
    console.error('[lists:GET /:id]', error.message);
    res.status(500).json({ error: 'Failed to fetch list' });
  }
});

// ── POST /api/lists/:id/follow ────────────────────────────────────────────────
router.post('/:id/follow', authMiddleware, async (req, res) => {
  try {
    const list = await List.findById(req.params.id);
    if (!list) return res.status(404).json({ error: 'List not found' });
    if (list.isPrivate && list.ownerId !== req.user.id) return res.status(403).json({ error: 'This list is private' });

    const idx = (list.followerIds || []).indexOf(req.user.id);
    if (idx === -1) list.followerIds.push(req.user.id);
    else list.followerIds.splice(idx, 1);
    await list.save();

    res.json(await formatList(list.toObject(), req.user.id));
  } catch (error) {
    res.status(500).json({ error: 'Failed to toggle list follow' });
  }
});

// ── POST /api/lists/:id/pin ───────────────────────────────────────────────────
router.post('/:id/pin', authMiddleware, async (req, res) => {
  try {
    const list = await List.findById(req.params.id);
    if (!list) return res.status(404).json({ error: 'List not found' });

    const idx = (list.pinnedBy || []).indexOf(req.user.id);
    if (idx === -1) list.pinnedBy.push(req.user.id);
    else list.pinnedBy.splice(idx, 1);
    await list.save();

    res.json(await formatList(list.toObject(), req.user.id));
  } catch (error) {
    res.status(500).json({ error: 'Failed to toggle list pin' });
  }
});

// ── POST /api/lists/:id/members ───────────────────────────────────────────────
router.post('/:id/members', authMiddleware, async (req, res) => {
  try {
    const list = await List.findById(req.params.id);
    if (!list) return res.status(404).json({ error: 'List not found' });
    if (list.ownerId !== req.user.id) return res.status(403).json({ error: 'Only the list owner can manage members' });

    const targetQuery = normalizeUsername(req.body.username || '');
    const targetUser  = await User.findOne({
      $or: [{ _id: req.body.userId }, { username: { $regex: new RegExp(`^${targetQuery}$`, 'i') } }],
    }).lean();
    if (!targetUser) return res.status(404).json({ error: 'User not found' });

    const targetId = String(targetUser._id);
    const idx      = (list.memberIds || []).indexOf(targetId);
    let action = 'added';
    if (idx === -1) list.memberIds.push(targetId);
    else { list.memberIds.splice(idx, 1); action = 'removed'; }
    await list.save();

    res.json({ action, list: await formatList(list.toObject(), req.user.id) });
  } catch (error) {
    res.status(500).json({ error: 'Failed to manage list members' });
  }
});

// ── DELETE /api/lists/:id ─────────────────────────────────────────────────────
router.delete('/:id', authMiddleware, async (req, res) => {
  try {
    const list = await List.findById(req.params.id).lean();
    if (!list) return res.status(404).json({ error: 'List not found' });
    if (list.ownerId !== req.user.id) return res.status(403).json({ error: 'Only the list owner can delete this list' });

    await List.deleteOne({ _id: req.params.id });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete list' });
  }
});

module.exports = router;
