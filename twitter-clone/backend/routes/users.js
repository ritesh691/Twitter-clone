const express      = require('express');
const User         = require('../models/User');
const Tweet        = require('../models/Tweet');
const Notification = require('../models/Notification');
const { authMiddleware } = require('../middleware/auth');
const { enrichTweet, buildAuthorMap, buildTweetMap } = require('../utils/db');

const router = express.Router();

function normalizeUsername(value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase();
}

function uniqueIds(ids) {
  return [...new Set((ids || []).map(String))];
}

async function enrichTweets(tweets) {
  if (!tweets || tweets.length === 0) return [];
  const authorMap = await buildAuthorMap(tweets);
  const quoteIds  = tweets.map((t) => t.quoteTweetId).filter(Boolean);
  const tweetMap  = await buildTweetMap(quoteIds);
  if (quoteIds.length > 0) {
    const qTweets    = [...tweetMap.values()];
    const qAuthorMap = await buildAuthorMap(qTweets);
    qAuthorMap.forEach((v, k) => authorMap.set(k, v));
  }
  return tweets.map((t) => enrichTweet(t, authorMap, tweetMap));
}

// ── PATCH /api/users/me ───────────────────────────────────────────────────────
router.patch('/me', authMiddleware, async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ error: 'User not found' });

    const name     = typeof req.body.name     === 'string' ? req.body.name.trim()     : user.name;
    const bio      = typeof req.body.bio      === 'string' ? req.body.bio.trim()      : user.bio || '';
    const rawUname = typeof req.body.username === 'string' ? req.body.username.trim() : user.username;
    const username = rawUname.replace(/^@/, '');
    const avatarUrl = typeof req.body.avatarUrl === 'string' ? req.body.avatarUrl.trim() : user.avatarUrl || '';

    if (name.length < 2 || name.length > 80) return res.status(400).json({ error: 'Name must be between 2 and 80 characters' });
    if (bio.length > 160) return res.status(400).json({ error: 'Bio cannot exceed 160 characters' });
    if (!/^([a-zA-Z0-9_.]){2,30}$/.test(username)) return res.status(400).json({ error: 'Username must be 2–30 characters using letters, numbers, underscores, or dots' });
    if (avatarUrl && (!/^https:\/\//i.test(avatarUrl) || avatarUrl.length > 2048)) return res.status(400).json({ error: 'Profile photo URL must be a valid HTTPS URL' });

    const duplicate = await User.findOne({
      _id: { $ne: req.user.id },
      username: { $regex: new RegExp(`^${normalizeUsername(username)}$`, 'i') },
    }).lean();
    if (duplicate) return res.status(409).json({ error: 'Username already taken' });

    user.name = name; user.username = username; user.bio = bio; user.avatarUrl = avatarUrl;
    await user.save();
    res.json({ id: String(user._id), name: user.name, username: user.username, bio: user.bio, avatarUrl: user.avatarUrl || '' });
  } catch (error) {
    console.error('[users:PATCH /me]', error.message);
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

// ── GET /api/users/me/following ───────────────────────────────────────────────
router.get('/me/following', authMiddleware, async (req, res) => {
  try {
    const actor = await User.findById(req.user.id).select('following').lean();
    if (!actor) return res.status(404).json({ error: 'User not found' });

    const followingIds = uniqueIds(actor.following);
    const users = await User.find({ _id: { $in: followingIds } })
      .select('_id username name')
      .lean();
    const usersById = new Map(users.map((user) => [String(user._id), user]));
    res.json(followingIds.flatMap((id) => {
      const user = usersById.get(id);
      return user ? [{ id, username: user.username, name: user.name }] : [];
    }));
  } catch (error) {
    console.error('[users:GET /me/following]', error.message);
    res.status(500).json({ error: 'Failed to fetch following list' });
  }
});

// ── GET /api/users/me/followers ────────────────────────────────────────────────
router.get('/me/followers', authMiddleware, async (req, res) => {
  try {
    const actor = await User.findById(req.user.id).select('followers').lean();
    if (!actor) return res.status(404).json({ error: 'User not found' });

    const followerIds = uniqueIds(actor.followers);
    const users = await User.find({ _id: { $in: followerIds } })
      .select('_id username name')
      .lean();
    const usersById = new Map(users.map((user) => [String(user._id), user]));
    res.json(followerIds.flatMap((id) => {
      const user = usersById.get(id);
      return user ? [{ id, username: user.username, name: user.name }] : [];
    }));
  } catch (error) {
    console.error('[users:GET /me/followers]', error.message);
    res.status(500).json({ error: 'Failed to fetch followers list' });
  }
});

// ── GET /api/users/me/privacy ─────────────────────────────────────────────────
router.get('/me/privacy', authMiddleware, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).lean();
    if (!user) return res.status(404).json({ error: 'User not found' });

    const mapUsers = async (ids) => {
      const users = await User.find({ _id: { $in: ids } }).select('_id username name').lean();
      const map = new Map(users.map((u) => [String(u._id), u]));
      return ids.map((id) => {
        const u = map.get(id);
        return u ? { id: String(u._id), username: u.username, name: u.name } : { id, username: 'user', name: 'User' };
      });
    };

    res.json({
      isPrivate:           Boolean(user.isPrivate),
      discoverable:        user.discoverable !== false,
      allowDirectMessages: user.allowDirectMessages !== false,
      emailNotifications:  user.emailNotifications !== false,
      qualityFilter:       Boolean(user.qualityFilter),
      blockedUsers: await mapUsers(user.blockedUsers || []),
      mutedUsers:   await mapUsers(user.mutedUsers   || []),
    });
  } catch (error) {
    console.error('[users:GET /me/privacy]', error.message);
    res.status(500).json({ error: 'Failed to fetch privacy settings' });
  }
});

// ── PATCH /api/users/me/privacy ───────────────────────────────────────────────
router.patch('/me/privacy', authMiddleware, async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ error: 'User not found' });

    const boolFields = ['isPrivate', 'discoverable', 'allowDirectMessages', 'emailNotifications', 'qualityFilter'];
    boolFields.forEach((f) => { if (typeof req.body[f] === 'boolean') user[f] = req.body[f]; });
    await user.save();

    const mapUsers = async (ids) => {
      const users = await User.find({ _id: { $in: ids } }).select('_id username name').lean();
      const map = new Map(users.map((u) => [String(u._id), u]));
      return ids.map((id) => {
        const u = map.get(id);
        return u ? { id: String(u._id), username: u.username, name: u.name } : { id, username: 'user', name: 'User' };
      });
    };

    res.json({
      isPrivate:           Boolean(user.isPrivate),
      discoverable:        user.discoverable !== false,
      allowDirectMessages: user.allowDirectMessages !== false,
      emailNotifications:  user.emailNotifications !== false,
      qualityFilter:       Boolean(user.qualityFilter),
      blockedUsers: await mapUsers(user.blockedUsers || []),
      mutedUsers:   await mapUsers(user.mutedUsers   || []),
    });
  } catch (error) {
    console.error('[users:PATCH /me/privacy]', error.message);
    res.status(500).json({ error: 'Failed to update privacy settings' });
  }
});

// ── GET /api/users ────────────────────────────────────────────────────────────
router.get('/', authMiddleware, async (req, res) => {
  try {
    const query = String(req.query.q || '').trim().toLowerCase();
    const actor = await User.findById(req.user.id).lean();
    const actorBlocked = new Set(actor?.blockedUsers || []);

    let filter = {};
    if (actorBlocked.size > 0) filter._id = { $nin: [...actorBlocked] };

    const allUsersRaw = await User.find(filter)
      .select('_id username name bio avatarUrl followers following blockedUsers mutedUsers isPrivate discoverable')
      .lean();

    // Exclude users who have blocked the actor
    const visible = allUsersRaw.filter((u) => {
      if ((u.blockedUsers || []).includes(String(actor?._id))) return false;
      // Discoverability: non-discoverable only shown with exact username match
      if (actor && String(u._id) !== String(actor._id) && u.discoverable === false) {
        if (query && normalizeUsername(u.username) !== normalizeUsername(query)) return false;
        if (!query) return false;
      }
      if (!query) return true;
      return `${u.name} ${u.username} ${u.bio || ''}`.toLowerCase().includes(query);
    });

    const result = visible.map((u) => ({
      id: String(u._id),
      name: u.name,
      username: u.username,
      bio: u.bio || '',
      avatarUrl: u.avatarUrl || '',
      followerCount:  uniqueIds(u.followers).length,
      followingCount: uniqueIds(u.following).length,
      isFollowing: Boolean(actor && (actor.following || []).includes(String(u._id))),
      isPrivate: Boolean(u.isPrivate),
    }));

    if (!req.query.page && !req.query.limit) return res.json(result);
    const page  = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 10));
    const start = (page - 1) * limit;
    const users = result.slice(start, start + limit);
    res.json({ users, pagination: { page, limit, total: result.length, hasMore: start + users.length < result.length } });
  } catch (error) {
    console.error('[users:GET /]', error.message);
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

// ── POST /api/users/:username/follow ─────────────────────────────────────────
router.post('/:username/follow', authMiddleware, async (req, res) => {
  try {
    const param = req.params.username;
    const [target, actor] = await Promise.all([
      User.findOne({ $or: [{ _id: param }, { username: { $regex: new RegExp(`^${normalizeUsername(param)}$`, 'i') } }] }),
      User.findById(req.user.id),
    ]);
    if (!target || !actor) return res.status(404).json({ error: 'User not found' });
    if (String(target._id) === String(actor._id)) return res.status(400).json({ error: 'You cannot follow yourself' });

    if ((actor.blockedUsers || []).includes(String(target._id)) || (target.blockedUsers || []).includes(String(actor._id))) {
      return res.status(403).json({ error: 'Cannot follow a blocked user' });
    }

    const targetId = String(target._id);
    const actorId  = String(actor._id);
    const isFollowing = (actor.following || []).includes(targetId) ||
      (target.followers || []).includes(actorId);
    const shouldFollow = typeof req.body?.following === 'boolean'
      ? req.body.following
      : !isFollowing;

    if (shouldFollow) {
      await Promise.all([
        User.updateOne({ _id: targetId }, { $addToSet: { followers: actorId } }),
        User.updateOne({ _id: actorId  }, { $addToSet: { following: targetId } }),
      ]);
      if (!isFollowing) {
        await new Notification({
          _id: Date.now().toString(), userId: targetId, actorId, type: 'follow', read: false, createdAt: new Date(),
        }).save();
      }
      const updatedTarget = await User.findById(targetId).select('followers').lean();
      const updatedActor  = await User.findById(actorId).select('following').lean();
      return res.json({
        following: true,
        followerCount: uniqueIds(updatedTarget.followers).length,
        followingCount: uniqueIds(updatedActor.following).length,
      });
    }

    await Promise.all([
      User.updateOne({ _id: targetId }, { $pull: { followers: actorId } }),
      User.updateOne({ _id: actorId  }, { $pull: { following: targetId } }),
    ]);
    const updatedTarget = await User.findById(targetId).select('followers').lean();
    const updatedActor  = await User.findById(actorId).select('following').lean();
    res.json({
      following: false,
      followerCount: uniqueIds(updatedTarget.followers).length,
      followingCount: uniqueIds(updatedActor.following).length,
    });
  } catch (error) {
    console.error('[users:POST /:username/follow]', error.message);
    res.status(500).json({ error: 'Failed to toggle follow' });
  }
});

// ── POST /api/users/:username/block ──────────────────────────────────────────
router.post('/:username/block', authMiddleware, async (req, res) => {
  try {
    const param = req.params.username;
    const [target, actor] = await Promise.all([
      User.findOne({ $or: [{ _id: param }, { username: { $regex: new RegExp(`^${normalizeUsername(param)}$`, 'i') } }] }),
      User.findById(req.user.id),
    ]);
    if (!target || !actor) return res.status(404).json({ error: 'User not found' });
    if (String(target._id) === String(actor._id)) return res.status(400).json({ error: 'You cannot block yourself' });

    const targetId = String(target._id);
    const actorId  = String(actor._id);

    await Promise.all([
      User.updateOne({ _id: actorId  }, { $addToSet: { blockedUsers: targetId }, $pull: { following: targetId, followers: targetId } }),
      User.updateOne({ _id: targetId }, { $pull: { following: actorId, followers: actorId } }),
    ]);

    res.json({ blocked: true, targetId, username: target.username });
  } catch (error) {
    console.error('[users:POST /:username/block]', error.message);
    res.status(500).json({ error: 'Failed to block user' });
  }
});

// ── POST /api/users/:username/unblock ────────────────────────────────────────
router.post('/:username/unblock', authMiddleware, async (req, res) => {
  try {
    const param = req.params.username;
    const target = await User.findOne({ $or: [{ _id: param }, { username: { $regex: new RegExp(`^${normalizeUsername(param)}$`, 'i') } }] }).lean();
    if (!target) return res.status(404).json({ error: 'User not found' });

    await User.updateOne({ _id: req.user.id }, { $pull: { blockedUsers: String(target._id) } });
    res.json({ blocked: false, targetId: String(target._id), username: target.username });
  } catch (error) {
    console.error('[users:POST /:username/unblock]', error.message);
    res.status(500).json({ error: 'Failed to unblock user' });
  }
});

// ── POST /api/users/:username/mute ───────────────────────────────────────────
router.post('/:username/mute', authMiddleware, async (req, res) => {
  try {
    const param = req.params.username;
    const [target, actor] = await Promise.all([
      User.findOne({ $or: [{ _id: param }, { username: { $regex: new RegExp(`^${normalizeUsername(param)}$`, 'i') } }] }).lean(),
      User.findById(req.user.id).lean(),
    ]);
    if (!target || !actor) return res.status(404).json({ error: 'User not found' });
    if (String(target._id) === String(actor._id)) return res.status(400).json({ error: 'You cannot mute yourself' });

    await User.updateOne({ _id: req.user.id }, { $addToSet: { mutedUsers: String(target._id) } });
    res.json({ muted: true, targetId: String(target._id), username: target.username });
  } catch (error) {
    console.error('[users:POST /:username/mute]', error.message);
    res.status(500).json({ error: 'Failed to mute user' });
  }
});

// ── POST /api/users/:username/unmute ─────────────────────────────────────────
router.post('/:username/unmute', authMiddleware, async (req, res) => {
  try {
    const param  = req.params.username;
    const target = await User.findOne({ $or: [{ _id: param }, { username: { $regex: new RegExp(`^${normalizeUsername(param)}$`, 'i') } }] }).lean();
    if (!target) return res.status(404).json({ error: 'User not found' });

    await User.updateOne({ _id: req.user.id }, { $pull: { mutedUsers: String(target._id) } });
    res.json({ muted: false, targetId: String(target._id), username: target.username });
  } catch (error) {
    console.error('[users:POST /:username/unmute]', error.message);
    res.status(500).json({ error: 'Failed to unmute user' });
  }
});

// ── GET /api/users/me/notifications ──────────────────────────────────────────
router.get('/me/notifications', authMiddleware, async (req, res) => {
  try {
    const actorUser = await User.findById(req.user.id).select('mutedUsers').lean();
    const mutedIds  = new Set(actorUser?.mutedUsers || []);

    const notifications = await Notification.find({ userId: req.user.id })
      .sort({ createdAt: -1 }).lean();

    const actorIds  = [...new Set(notifications.map((n) => n.actorId))];
    const tweetIds  = [...new Set(notifications.map((n) => n.tweetId).filter(Boolean))];

    const [actors, tweets] = await Promise.all([
      User.find({ _id: { $in: actorIds } }).select('_id username name').lean(),
      Tweet.find({ _id: { $in: tweetIds } }).select('_id content').lean(),
    ]);

    const actorMap = new Map(actors.map((u) => [String(u._id), u]));
    const tweetMap = new Map(tweets.map((t) => [String(t._id), t]));

    const result = notifications
      .filter((n) => !mutedIds.has(n.actorId))
      .map((n) => {
        const actor = actorMap.get(n.actorId);
        const tweet = n.tweetId ? tweetMap.get(n.tweetId) : null;
        return {
          ...n,
          id: String(n._id),
          actor: actor ? { id: String(actor._id), name: actor.name, username: actor.username } : null,
          tweet: tweet ? { id: String(tweet._id), content: tweet.content } : null,
        };
      });

    res.json(result);
  } catch (error) {
    console.error('[users:GET /me/notifications]', error.message);
    res.status(500).json({ error: 'Failed to fetch notifications' });
  }
});

// ── GET /api/users/me/notifications/unread-count ─────────────────────────────
router.get('/me/notifications/unread-count', authMiddleware, async (req, res) => {
  try {
    const actorUser = await User.findById(req.user.id).select('mutedUsers').lean();
    const mutedIds  = actorUser?.mutedUsers || [];
    const unreadCount = await Notification.countDocuments({
      userId: req.user.id,
      read: false,
      actorId: { $nin: mutedIds },
    });
    res.json({ unreadCount });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch unread count' });
  }
});

// ── POST /api/users/me/notifications/read ────────────────────────────────────
router.post('/me/notifications/read', authMiddleware, async (req, res) => {
  try {
    await Notification.updateMany({ userId: req.user.id }, { $set: { read: true } });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to mark notifications read' });
  }
});

// ── GET /api/users/:username ──────────────────────────────────────────────────
router.get('/:username', authMiddleware, async (req, res) => {
  try {
    const user = await User.findOne({
      username: { $regex: new RegExp(`^${normalizeUsername(req.params.username)}$`, 'i') },
    }).lean();

    if (!user) return res.status(404).json({ error: 'User not found' });

    const actor       = await User.findById(req.user.id).lean();
    const userId      = String(user._id);
    const actorId     = String(actor?._id || '');
    const isOwnProfile       = actorId === userId;
    const isBlockedByTarget  = Boolean((user.blockedUsers  || []).includes(actorId));
    const isBlockedByActor   = Boolean((actor?.blockedUsers || []).includes(userId));
    const isMutedByActor     = Boolean((actor?.mutedUsers   || []).includes(userId));

    if (isBlockedByTarget) {
      return res.json({
        id: userId, username: user.username, name: user.name, bio: '', avatarUrl: user.avatarUrl || '',
        isBlockedByTarget: true, isBlockedByActor: false, isMutedByActor: false,
        followerCount: 0, followingCount: 0, isFollowing: false,
        isPrivate: Boolean(user.isPrivate), isProtected: false,
        createdAt: user.createdAt, posts: [], replies: [], media: [], likes: [], tweets: [],
      });
    }

    const isFollowing = Boolean(actor && (actor.following || []).includes(userId));
    const isPrivate   = Boolean(user.isPrivate);
    const isProtected = isPrivate && !isOwnProfile && !isFollowing;

    let tweets = [], replies = [], likes = [], media = [];

    if (!isProtected && !isBlockedByActor) {
      const rawTweets = await Tweet.find({ authorId: userId }).sort({ createdAt: -1 }).lean();
      tweets = await enrichTweets(rawTweets);

      const allTweets = await Tweet.find({ 'replies.authorId': userId }).lean();
      replies = allTweets.flatMap((t) =>
        (t.replies || []).filter((r) => r.authorId === userId)
          .map((r) => ({ ...r, tweetId: String(t._id), tweetContent: t.content }))
      );

      const likedTweets = await Tweet.find({ likes: userId }).lean();
      likes = await enrichTweets(likedTweets);

      media = tweets.filter((t) => Boolean(t.mediaUrl));
    }

    res.json({
      id: userId, username: user.username, name: user.name, bio: user.bio || '', avatarUrl: user.avatarUrl || '',
      followers: user.followers || [], following: user.following || [],
      followerCount: uniqueIds(user.followers).length,
      followingCount: uniqueIds(user.following).length,
      isFollowing, isPrivate, isProtected, isBlockedByActor, isBlockedByTarget: false, isMutedByActor,
      createdAt: user.createdAt, posts: tweets, replies, media, likes, tweets,
    });
  } catch (error) {
    console.error('[users:GET /:username]', error.message);
    res.status(500).json({ error: 'Failed to fetch user profile' });
  }
});

module.exports = router;
