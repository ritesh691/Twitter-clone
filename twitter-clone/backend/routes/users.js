const express = require('express');
const { readDB, writeDB, enrichTweet } = require('../utils/db');
const { authMiddleware } = require('../middleware/auth');

const router = express.Router();

function normalizeUsername(value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase();
}

router.patch('/me', authMiddleware, (req, res) => {
  const db = readDB();
  const user = db.users.find((item) => item.id === req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  const name = typeof req.body.name === 'string' ? req.body.name.trim() : user.name;
  const bio = typeof req.body.bio === 'string' ? req.body.bio.trim() : user.bio || '';
  const requestedUsername = typeof req.body.username === 'string' ? req.body.username.trim() : user.username;
  const username = requestedUsername.replace(/^@/, '');
  if (name.length < 2 || name.length > 80) return res.status(400).json({ error: 'Name must be between 2 and 80 characters' });
  if (bio.length > 160) return res.status(400).json({ error: 'Bio cannot exceed 160 characters' });
  if (!/^([a-zA-Z0-9_.]){2,30}$/.test(username)) return res.status(400).json({ error: 'Username must be 2–30 characters using letters, numbers, underscores, or dots' });
  const duplicate = db.users.find((item) => item.id !== user.id && normalizeUsername(item.username) === normalizeUsername(username));
  if (duplicate) return res.status(409).json({ error: 'Username already taken' });
  user.name = name; user.username = username; user.bio = bio; writeDB(db);
  res.json({ id: user.id, name: user.name, username: user.username, bio: user.bio });
});

// GET /api/users/me/privacy -> Retrieve current user's privacy and safety settings
router.get('/me/privacy', authMiddleware, (req, res) => {
  const db = readDB();
  const user = db.users.find((item) => item.id === req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found' });

  const blockedUsers = (user.blockedUsers || []).map((id) => {
    const u = db.users.find((item) => item.id === id);
    return u ? { id: u.id, username: u.username, name: u.name } : { id, username: 'user', name: 'User' };
  });

  const mutedUsers = (user.mutedUsers || []).map((id) => {
    const u = db.users.find((item) => item.id === id);
    return u ? { id: u.id, username: u.username, name: u.name } : { id, username: 'user', name: 'User' };
  });

  res.json({
    isPrivate: Boolean(user.isPrivate),
    discoverable: user.discoverable !== false,
    allowDirectMessages: user.allowDirectMessages !== false,
    emailNotifications: user.emailNotifications !== false,
    qualityFilter: Boolean(user.qualityFilter),
    blockedUsers,
    mutedUsers,
  });
});

// PATCH /api/users/me/privacy -> Update current user's privacy and safety settings
router.patch('/me/privacy', authMiddleware, (req, res) => {
  const db = readDB();
  const user = db.users.find((item) => item.id === req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found' });

  if (typeof req.body.isPrivate === 'boolean') user.isPrivate = req.body.isPrivate;
  if (typeof req.body.discoverable === 'boolean') user.discoverable = req.body.discoverable;
  if (typeof req.body.allowDirectMessages === 'boolean') user.allowDirectMessages = req.body.allowDirectMessages;
  if (typeof req.body.emailNotifications === 'boolean') user.emailNotifications = req.body.emailNotifications;
  if (typeof req.body.qualityFilter === 'boolean') user.qualityFilter = req.body.qualityFilter;

  writeDB(db);

  const blockedUsers = (user.blockedUsers || []).map((id) => {
    const u = db.users.find((item) => item.id === id);
    return u ? { id: u.id, username: u.username, name: u.name } : { id, username: 'user', name: 'User' };
  });

  const mutedUsers = (user.mutedUsers || []).map((id) => {
    const u = db.users.find((item) => item.id === id);
    return u ? { id: u.id, username: u.username, name: u.name } : { id, username: 'user', name: 'User' };
  });

  res.json({
    isPrivate: Boolean(user.isPrivate),
    discoverable: user.discoverable !== false,
    allowDirectMessages: user.allowDirectMessages !== false,
    emailNotifications: user.emailNotifications !== false,
    qualityFilter: Boolean(user.qualityFilter),
    blockedUsers,
    mutedUsers,
  });
});

// GET /api/users -> List / search users respecting discoverability and blocks
router.get('/', authMiddleware, (req, res) => {
  const db = readDB();
  const query = String(req.query.q || '').trim().toLowerCase();
  const actor = db.users.find((user) => user.id === req.user.id);
  const actorBlocked = new Set(actor?.blockedUsers || []);

  const allUsers = db.users
    .filter((user) => {
      // Exclude if blocked in either direction
      if (actor && actorBlocked.has(user.id)) return false;
      if (actor && (user.blockedUsers || []).includes(actor.id)) return false;

      // Check discoverability
      if (actor && user.id !== actor.id && user.discoverable === false) {
        // Only discoverable if exact search match
        if (normalizeUsername(user.username) !== normalizeUsername(query)) {
          return false;
        }
      }

      if (!query) return true;
      return `${user.name} ${user.username} ${user.bio || ''}`.toLowerCase().includes(query);
    })
    .map((user) => ({
      id: user.id,
      name: user.name,
      username: user.username,
      bio: user.bio || '',
      followerCount: (user.followers || []).length,
      followingCount: (user.following || []).length,
      isFollowing: Boolean(actor && (actor.following || []).includes(user.id)),
      isPrivate: Boolean(user.isPrivate),
    }));

  if (!req.query.page && !req.query.limit) return res.json(allUsers);
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 10));
  const start = (page - 1) * limit;
  const users = allUsers.slice(start, start + limit);
  res.json({ users, pagination: { page, limit, total: allUsers.length, hasMore: start + users.length < allUsers.length } });
});

// POST /api/users/:username/follow
router.post('/:username/follow', authMiddleware, (req, res) => {
  const db = readDB();
  const targetParam = req.params.username;
  const target = db.users.find((user) => user.id === targetParam || normalizeUsername(user.username) === normalizeUsername(targetParam));
  const actor = db.users.find((user) => user.id === req.user.id);
  if (!target || !actor) return res.status(404).json({ error: 'User not found' });
  if (target.id === actor.id) return res.status(400).json({ error: 'You cannot follow yourself' });

  // Block check
  if ((actor.blockedUsers || []).includes(target.id) || (target.blockedUsers || []).includes(actor.id)) {
    return res.status(403).json({ error: 'Cannot follow a blocked user' });
  }

  target.followers = target.followers || [];
  actor.following = actor.following || [];

  const isCurrentlyFollowing = target.followers.includes(actor.id) || actor.following.includes(target.id);

  if (!isCurrentlyFollowing) {
    if (!target.followers.includes(actor.id)) target.followers.push(actor.id);
    if (!actor.following.includes(target.id)) actor.following.push(target.id);
    db.notifications = db.notifications || [];
    db.notifications.push({ id: Date.now().toString(), userId: target.id, actorId: actor.id, type: 'follow', read: false, createdAt: new Date().toISOString() });
    writeDB(db);
    return res.json({ following: true, followerCount: target.followers.length, followingCount: actor.following.length });
  }

  target.followers = target.followers.filter((id) => id !== actor.id);
  actor.following = actor.following.filter((id) => id !== target.id);
  writeDB(db);
  res.json({ following: false, followerCount: target.followers.length, followingCount: actor.following.length });
});

// POST /api/users/:username/block
router.post('/:username/block', authMiddleware, (req, res) => {
  const db = readDB();
  const targetParam = req.params.username;
  const target = db.users.find((u) => u.id === targetParam || normalizeUsername(u.username) === normalizeUsername(targetParam));
  const actor = db.users.find((u) => u.id === req.user.id);
  if (!target || !actor) return res.status(404).json({ error: 'User not found' });
  if (target.id === actor.id) return res.status(400).json({ error: 'You cannot block yourself' });

  actor.blockedUsers = actor.blockedUsers || [];
  if (!actor.blockedUsers.includes(target.id)) {
    actor.blockedUsers.push(target.id);
  }

  // Sever following relationships in both directions
  actor.following = (actor.following || []).filter((id) => id !== target.id);
  target.followers = (target.followers || []).filter((id) => id !== actor.id);
  target.following = (target.following || []).filter((id) => id !== actor.id);
  actor.followers = (actor.followers || []).filter((id) => id !== target.id);

  writeDB(db);
  res.json({ blocked: true, targetId: target.id, username: target.username });
});

// POST /api/users/:username/unblock
router.post('/:username/unblock', authMiddleware, (req, res) => {
  const db = readDB();
  const targetParam = req.params.username;
  const target = db.users.find((u) => u.id === targetParam || normalizeUsername(u.username) === normalizeUsername(targetParam));
  const actor = db.users.find((u) => u.id === req.user.id);
  if (!target || !actor) return res.status(404).json({ error: 'User not found' });

  actor.blockedUsers = (actor.blockedUsers || []).filter((id) => id !== target.id);
  writeDB(db);
  res.json({ blocked: false, targetId: target.id, username: target.username });
});

// POST /api/users/:username/mute
router.post('/:username/mute', authMiddleware, (req, res) => {
  const db = readDB();
  const targetParam = req.params.username;
  const target = db.users.find((u) => u.id === targetParam || normalizeUsername(u.username) === normalizeUsername(targetParam));
  const actor = db.users.find((u) => u.id === req.user.id);
  if (!target || !actor) return res.status(404).json({ error: 'User not found' });
  if (target.id === actor.id) return res.status(400).json({ error: 'You cannot mute yourself' });

  actor.mutedUsers = actor.mutedUsers || [];
  if (!actor.mutedUsers.includes(target.id)) {
    actor.mutedUsers.push(target.id);
  }
  writeDB(db);
  res.json({ muted: true, targetId: target.id, username: target.username });
});

// POST /api/users/:username/unmute
router.post('/:username/unmute', authMiddleware, (req, res) => {
  const db = readDB();
  const targetParam = req.params.username;
  const target = db.users.find((u) => u.id === targetParam || normalizeUsername(u.username) === normalizeUsername(targetParam));
  const actor = db.users.find((u) => u.id === req.user.id);
  if (!target || !actor) return res.status(404).json({ error: 'User not found' });

  actor.mutedUsers = (actor.mutedUsers || []).filter((id) => id !== target.id);
  writeDB(db);
  res.json({ muted: false, targetId: target.id, username: target.username });
});

// GET /api/users/me/notifications
router.get('/me/notifications', authMiddleware, (req, res) => {
  const db = readDB();
  const actorUser = db.users.find((u) => u.id === req.user.id);
  const mutedIds = new Set(actorUser?.mutedUsers || []);

  const notifications = (db.notifications || [])
    .filter((item) => item.userId === req.user.id && !mutedIds.has(item.actorId))
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .map((item) => {
      const actor = db.users.find((user) => user.id === item.actorId);
      const tweet = item.tweetId ? db.tweets.find((post) => post.id === item.tweetId) : null;
      return { ...item, actor: actor ? { id: actor.id, name: actor.name, username: actor.username } : null, tweet: tweet ? { id: tweet.id, content: tweet.content } : null };
    });
  res.json(notifications);
});

router.get('/me/notifications/unread-count', authMiddleware, (req, res) => {
  const db = readDB();
  const actorUser = db.users.find((u) => u.id === req.user.id);
  const mutedIds = new Set(actorUser?.mutedUsers || []);
  const unreadCount = (db.notifications || []).filter((item) => item.userId === req.user.id && !item.read && !mutedIds.has(item.actorId)).length;
  res.json({ unreadCount });
});

router.post('/me/notifications/read', authMiddleware, (req, res) => {
  const db = readDB();
  db.notifications = (db.notifications || []).map((item) => item.userId === req.user.id ? { ...item, read: true } : item);
  writeDB(db);
  res.json({ success: true });
});

// GET /api/users/:username -> public profile + that user's tweets (with privacy & block enforcement)
router.get('/:username', authMiddleware, (req, res) => {
  const db = readDB();
  const user = db.users.find(
    (u) => normalizeUsername(u.username) === normalizeUsername(req.params.username)
  );

  if (!user) return res.status(404).json({ error: 'User not found' });

  const actor = db.users.find((item) => item.id === req.user.id);
  const isOwnProfile = Boolean(actor && actor.id === user.id);
  const isBlockedByTarget = Boolean((user.blockedUsers || []).includes(req.user.id));
  const isBlockedByActor = Boolean((actor?.blockedUsers || []).includes(user.id));
  const isMutedByActor = Boolean((actor?.mutedUsers || []).includes(user.id));

  if (isBlockedByTarget) {
    return res.json({
      id: user.id,
      username: user.username,
      name: user.name,
      bio: '',
      isBlockedByTarget: true,
      isBlockedByActor: false,
      isMutedByActor: false,
      followerCount: 0,
      followingCount: 0,
      isFollowing: false,
      isPrivate: Boolean(user.isPrivate),
      isProtected: false,
      createdAt: user.createdAt,
      posts: [],
      replies: [],
      media: [],
      likes: [],
      tweets: [],
    });
  }

  const isFollowing = Boolean(actor && (actor.following || []).includes(user.id));
  const isPrivate = Boolean(user.isPrivate);
  const isProtected = isPrivate && !isOwnProfile && !isFollowing;

  let tweets = [];
  let replies = [];
  let likes = [];
  let media = [];

  if (!isProtected && !isBlockedByActor) {
    tweets = db.tweets
      .filter((t) => t.authorId === user.id)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .map((t) => enrichTweet(t, db));
    replies = db.tweets.flatMap((tweet) => (tweet.replies || []).filter((reply) => reply.authorId === user.id).map((reply) => ({ ...reply, tweetId: tweet.id, tweetContent: tweet.content })));
    likes = db.tweets.filter((tweet) => (tweet.likes || []).includes(user.id)).map((t) => enrichTweet(t, db));
    media = tweets.filter((t) => Boolean(t.mediaUrl));
  }

  res.json({
    id: user.id,
    username: user.username,
    name: user.name,
    bio: user.bio,
    followers: user.followers || [],
    following: user.following || [],
    followerCount: (user.followers || []).length,
    followingCount: (user.following || []).length,
    isFollowing,
    isPrivate,
    isProtected,
    isBlockedByActor,
    isBlockedByTarget: false,
    isMutedByActor,
    createdAt: user.createdAt,
    posts: tweets,
    replies,
    media,
    likes,
    tweets,
  });
});

module.exports = router;
