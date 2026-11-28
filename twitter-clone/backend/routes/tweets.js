const express = require('express');
const jwt = require('jsonwebtoken');
const { readDB, writeDB } = require('../utils/db');
const { SECRET, authMiddleware } = require('../middleware/auth');

const router = express.Router();

// GET /api/tweets  -> the public feed, newest first (supports type=following)
router.get('/', (req, res) => {
  const db = readDB();
  const query = String(req.query.q || '').trim().toLowerCase();
  const feedType = String(req.query.type || 'for-you').trim().toLowerCase();

  let currentUserId = null;
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    try {
      const payload = jwt.verify(authHeader.split(' ')[1], SECRET);
      currentUserId = payload.id;
    } catch {}
  }

  let currentUser = currentUserId ? db.users.find((u) => u.id === currentUserId) : null;
  const blockedUserIds = new Set([
    ...(currentUser ? currentUser.blockedUsers || [] : []),
    ...db.users.filter((u) => (u.blockedUsers || []).includes(currentUserId)).map((u) => u.id),
  ]);
  const mutedUserIds = new Set(currentUser ? currentUser.mutedUsers || [] : []);

  let allTweets = [...db.tweets]
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .filter((tweet) => {
      // Exclude blocked or muted authors
      if (blockedUserIds.has(tweet.authorId)) return false;
      if (mutedUserIds.has(tweet.authorId)) return false;

      // Exclude private accounts if viewer is not the author and not a follower
      const author = db.users.find((user) => user.id === tweet.authorId);
      if (author && author.isPrivate) {
        const isAuthor = currentUserId === author.id;
        const isFollower = Boolean(currentUserId && (author.followers || []).includes(currentUserId));
        if (!isAuthor && !isFollower) return false;
      }

      if (!query) return true;
      return `${tweet.content} ${author?.name || ''} ${author?.username || ''}`.toLowerCase().includes(query);
    });

  if (feedType === 'following') {
    if (!currentUserId) {
      return res.status(401).json({ error: 'Please log in to view the following feed' });
    }
    const followingSet = new Set(currentUser ? currentUser.following || [] : []);
    allTweets = allTweets.filter((tweet) => followingSet.has(tweet.authorId) || tweet.authorId === currentUserId);
  }

  if (!req.query.page && !req.query.limit) {
    return res.json(allTweets.map((tweet) => enrichTweet(tweet, db)));
  }

  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 10));
  const start = (page - 1) * limit;
  const tweets = allTweets.slice(start, start + limit).map((tweet) => enrichTweet(tweet, db));
  res.json({
    tweets,
    pagination: { page, limit, total: allTweets.length, hasMore: start + tweets.length < allTweets.length },
  });
});

// POST /api/tweets  -> create a tweet (auth required)
router.post('/', authMiddleware, (req, res) => {
  const { content } = req.body;
  const mediaUrl = typeof req.body.mediaUrl === 'string' ? req.body.mediaUrl.trim() : null;
  const mediaType = typeof req.body.mediaType === 'string' ? req.body.mediaType.trim() : (mediaUrl && (mediaUrl.endsWith('.mp4') || mediaUrl.endsWith('.webm') || mediaUrl.endsWith('.mov')) ? 'video' : (mediaUrl ? 'image' : null));

  if ((!content || !content.trim()) && !mediaUrl) {
    return res.status(400).json({ error: 'Post must contain text or a media file' });
  }
  if (content && content.length > 280) {
    return res.status(400).json({ error: 'Tweet cannot exceed 280 characters' });
  }

  const db = readDB();
  const quoteTweetId = typeof req.body.quoteTweetId === 'string' ? req.body.quoteTweetId : '';
  if (quoteTweetId && !db.tweets.some((tweet) => tweet.id === quoteTweetId)) {
    return res.status(404).json({ error: 'Quoted post not found' });
  }
  const newTweet = {
    id: Date.now().toString(),
    authorId: req.user.id,
    content: (content || '').trim(),
    mediaUrl: mediaUrl || null,
    mediaType: mediaType || null,
    likes: [],
    reposts: [],
    replies: [],
    quoteTweetId: quoteTweetId || null,
    createdAt: new Date().toISOString(),
  };

  db.tweets.push(newTweet);
  writeDB(db);

  res.status(201).json(enrichTweet(newTweet, db));
});

// DELETE /api/tweets/:id  -> delete a tweet (owner only)
router.delete('/:id', authMiddleware, (req, res) => {
  const db = readDB();
  const tweet = db.tweets.find((t) => t.id === req.params.id);

  if (!tweet) return res.status(404).json({ error: 'Tweet not found' });
  if (tweet.authorId !== req.user.id) {
    return res.status(403).json({ error: 'You can only delete your own tweets' });
  }

  db.tweets = db.tweets.filter((t) => t.id !== req.params.id);
  (db.users || []).forEach((user) => {
    if (Array.isArray(user.bookmarks)) {
      user.bookmarks = user.bookmarks.filter((bId) => bId !== req.params.id);
    }
  });
  db.notifications = (db.notifications || []).filter((n) => n.tweetId !== req.params.id);
  (db.tweets || []).forEach((t) => {
    if (t.quoteTweetId === req.params.id) t.quoteTweetId = null;
  });
  writeDB(db);

  res.json({ success: true, id: req.params.id });
});

// POST /api/tweets/:id/like  -> toggle like/unlike (auth required)
router.post('/:id/like', authMiddleware, (req, res) => {
  const db = readDB();
  const tweet = db.tweets.find((t) => t.id === req.params.id);

  if (!tweet) return res.status(404).json({ error: 'Tweet not found' });

  const liked = tweet.likes.includes(req.user.id);
  if (!liked) {
    tweet.likes.push(req.user.id);
    addNotification(db, tweet.authorId, req.user.id, 'like', tweet.id);
  } else {
    tweet.likes = tweet.likes.filter((userId) => userId !== req.user.id);
  }

  writeDB(db);
  res.json(enrichTweet(tweet, db));
});

router.get('/:id/replies', (req, res) => {
  const db = readDB();
  const tweet = db.tweets.find((item) => item.id === req.params.id);
  if (!tweet) return res.status(404).json({ error: 'Tweet not found' });
  const replies = (tweet.replies || []).map((reply) => enrichReply(reply, db));
  res.json(replies);
});

router.post('/:id/replies', authMiddleware, (req, res) => {
  const content = typeof req.body.content === 'string' ? req.body.content.trim() : '';
  if (!content) return res.status(400).json({ error: 'Reply cannot be empty' });
  if (content.length > 280) return res.status(400).json({ error: 'Reply cannot exceed 280 characters' });
  const db = readDB();
  const tweet = db.tweets.find((item) => item.id === req.params.id);
  if (!tweet) return res.status(404).json({ error: 'Tweet not found' });
  tweet.replies = tweet.replies || [];
  const reply = { id: Date.now().toString(), authorId: req.user.id, content, createdAt: new Date().toISOString() };
  tweet.replies.push(reply);
  addNotification(db, tweet.authorId, req.user.id, 'reply', tweet.id);
  writeDB(db);
  res.status(201).json(enrichReply(reply, db));
});

router.post('/:id/repost', authMiddleware, (req, res) => {
  const db = readDB();
  const tweet = db.tweets.find((item) => item.id === req.params.id);
  if (!tweet) return res.status(404).json({ error: 'Tweet not found' });
  tweet.reposts = tweet.reposts || [];
  const index = tweet.reposts.indexOf(req.user.id);
  const reposted = index === -1;
  if (reposted) {
    tweet.reposts.push(req.user.id);
    addNotification(db, tweet.authorId, req.user.id, 'repost', tweet.id);
  } else {
    tweet.reposts.splice(index, 1);
  }
  writeDB(db);
  res.json({ ...enrichTweet(tweet, db), reposted });
});

router.post('/:id/bookmark', authMiddleware, (req, res) => {
  const db = readDB();
  const tweet = db.tweets.find((item) => item.id === req.params.id);
  const user = db.users.find((item) => item.id === req.user.id);
  if (!tweet) return res.status(404).json({ error: 'Tweet not found' });
  if (!user) return res.status(401).json({ error: 'User not found' });
  user.bookmarks = user.bookmarks || [];
  const index = user.bookmarks.indexOf(tweet.id);
  const bookmarked = index === -1;
  if (bookmarked) user.bookmarks.push(tweet.id); else user.bookmarks.splice(index, 1);
  writeDB(db);
  res.json({ ...enrichTweet(tweet, db), bookmarked });
});

router.get('/bookmarks/list', authMiddleware, (req, res) => {
  const db = readDB();
  const user = db.users.find((item) => item.id === req.user.id);
  const ids = user?.bookmarks || [];
  const blockedIds = new Set([
    ...(user ? user.blockedUsers || [] : []),
    ...db.users.filter((u) => (u.blockedUsers || []).includes(req.user.id)).map((u) => u.id),
  ]);
  res.json(
    db.tweets
      .filter((tweet) => ids.includes(tweet.id) && !blockedIds.has(tweet.authorId))
      .map((tweet) => enrichTweet(tweet, db))
  );
});

// Attach author info + like count to a raw tweet record
function enrichTweet(tweet, db) {
  const author = db.users.find((u) => u.id === tweet.authorId);
  const quotedTweet = tweet.quoteTweetId ? db.tweets.find((item) => item.id === tweet.quoteTweetId) : null;
  const quotedAuthor = quotedTweet ? db.users.find((user) => user.id === quotedTweet.authorId) : null;
  return {
    id: tweet.id,
    content: tweet.content,
    mediaUrl: tweet.mediaUrl || null,
    mediaType: tweet.mediaType || null,
    createdAt: tweet.createdAt,
    likeCount: tweet.likes.length,
    likes: tweet.likes,
    repostCount: (tweet.reposts || []).length,
    reposts: tweet.reposts || [],
    replyCount: (tweet.replies || []).length,
    quoteTweetId: tweet.quoteTweetId || null,
    quotedTweet: quotedTweet ? {
      id: quotedTweet.id,
      content: quotedTweet.content,
      mediaUrl: quotedTweet.mediaUrl || null,
      mediaType: quotedTweet.mediaType || null,
      createdAt: quotedTweet.createdAt,
      author: quotedAuthor ? { id: quotedAuthor.id, name: quotedAuthor.name, username: quotedAuthor.username } : { id: quotedTweet.authorId, name: 'Unknown User', username: 'unknown' },
    } : null,
    author: author
      ? { id: author.id, username: author.username, name: author.name }
      : { id: tweet.authorId, username: 'unknown', name: 'Unknown User' },
  };
}

function enrichReply(reply, db) {
  const author = db.users.find((user) => user.id === reply.authorId);
  return { ...reply, author: author ? { id: author.id, name: author.name, username: author.username } : { id: reply.authorId, name: 'Unknown User', username: 'unknown' } };
}

function addNotification(db, userId, actorId, type, tweetId) {
  if (!userId || userId === actorId) return;
  db.notifications = db.notifications || [];
  db.notifications.push({ id: Date.now().toString(), userId, actorId, type, tweetId, read: false, createdAt: new Date().toISOString() });
}

module.exports = router;
