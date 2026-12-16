const express      = require('express');
const jwt          = require('jsonwebtoken');
const User         = require('../models/User');
const Tweet        = require('../models/Tweet');
const Notification = require('../models/Notification');
const { SECRET, authMiddleware } = require('../middleware/auth');
const { enrichTweet, buildAuthorMap, buildTweetMap } = require('../utils/db');

const router = express.Router();

// ── helpers ───────────────────────────────────────────────────────────────────

async function addNotification(userId, actorId, type, tweetId) {
  if (!userId || userId === actorId) return;
  try {
    await new Notification({
      _id: Date.now().toString(),
      userId,
      actorId,
      type,
      tweetId: tweetId || null,
      read: false,
      createdAt: new Date(),
    }).save();
  } catch (_) { /* non-critical */ }
}

async function enrichTweets(tweets) {
  if (!tweets || tweets.length === 0) return [];
  const authorMap = await buildAuthorMap(tweets);
  const quoteIds  = tweets.map((t) => t.quoteTweetId).filter(Boolean);
  const tweetMap  = await buildTweetMap(quoteIds);
  // For quoted tweets we also need their authors
  if (quoteIds.length > 0) {
    const quotedTweets = [...tweetMap.values()];
    const qAuthorMap   = await buildAuthorMap(quotedTweets);
    qAuthorMap.forEach((v, k) => authorMap.set(k, v));
  }
  return tweets.map((t) => enrichTweet(t, authorMap, tweetMap));
}

// ── GET /api/tweets ───────────────────────────────────────────────────────────
router.get('/', async (req, res) => {
  try {
    // Share links are always evaluated as a guest, including for the author.
    if (req.query.publicId !== undefined) {
      res.set('Cache-Control', 'no-store');
      const id = req.query.publicId;
      if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(id)) return res.status(400).json({ error: 'Invalid post ID' });
      const tweet = await Tweet.findById(id).lean();
      if (!tweet) return res.json([]);
      const author = await User.findById(tweet.authorId).select('username name avatarUrl isPrivate').lean();
      if (!author || author.isPrivate) return res.json([]);
      return res.json([{
        id, content: tweet.content, createdAt: tweet.createdAt,
        mediaUrl: tweet.mediaUrl, mediaType: tweet.mediaType,
        likeCount: tweet.likes?.length || 0, repostCount: tweet.reposts?.length || 0,
        replyCount: tweet.replies?.length || 0,
        author: { name: author.name, username: author.username, avatarUrl: author.avatarUrl },
      }]);
    }
    const query    = String(req.query.q || '').trim().toLowerCase();
    const feedType = String(req.query.type || 'for-you').trim().toLowerCase();

    let currentUserId = null;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      try { currentUserId = jwt.verify(authHeader.split(' ')[1], SECRET).id; } catch (_) {}
    }

    // Fetch current user for block/mute lists
    const currentUser = currentUserId ? await User.findById(currentUserId).select('blockedUsers mutedUsers following').lean() : null;
    const blockedByMe = new Set(currentUser ? currentUser.blockedUsers || [] : []);
    const mutedByMe   = new Set(currentUser ? currentUser.mutedUsers   || [] : []);

    // Users who have blocked the current user
    const blockersOfMe = currentUserId
      ? (await User.find({ blockedUsers: currentUserId }).select('_id').lean()).map((u) => String(u._id))
      : [];
    const blockedSet = new Set([...blockedByMe, ...blockersOfMe]);

    // Build query filter
    const filter = {};
    if (blockedSet.size > 0) filter.authorId = { $nin: [...blockedSet] };

    let rawTweets = await Tweet.find(filter).sort({ createdAt: -1 }).lean();

    // Filter muted authors
    if (mutedByMe.size > 0) rawTweets = rawTweets.filter((t) => !mutedByMe.has(t.authorId));

    // Guests cannot follow private accounts. Keep signed-in visibility rules intact.
    const privateAuthors = await User.find({ isPrivate: true }).select('_id followers').lean();
    const privateSet = new Map(privateAuthors.map(u => [String(u._id), new Set(u.followers || [])]));
    rawTweets = rawTweets.filter(t => {
      const followers = privateSet.get(t.authorId);
      return !followers || (currentUserId && (t.authorId === currentUserId || followers.has(currentUserId)));
    });

    // Following feed
    if (feedType === 'following') {
      if (!currentUserId) return res.status(401).json({ error: 'Please log in to view the following feed' });
      const followingSet = new Set(currentUser ? currentUser.following || [] : []);
      rawTweets = rawTweets.filter((t) => followingSet.has(t.authorId) || t.authorId === currentUserId);
    }

    // Text search
    if (query) {
      const authorMap = await buildAuthorMap(rawTweets);
      rawTweets = rawTweets.filter((t) => {
        const a = authorMap.get(t.authorId);
        return `${t.content} ${a?.name || ''} ${a?.username || ''}`.toLowerCase().includes(query);
      });
    }

    // A public quote must not embed the text of a protected post.
    if (privateSet.size) {
      const quoteIds = rawTweets.map(t => t.quoteTweetId).filter(Boolean);
      if (quoteIds.length) {
        const quotes = await Tweet.find({ _id: { $in: quoteIds } }).select('authorId').lean();
        const hidden = new Set(quotes.filter(q => {
          const followers = privateSet.get(q.authorId);
          return followers && !(currentUserId && (q.authorId === currentUserId || followers.has(currentUserId)));
        }).map(q => String(q._id)));
        for (const t of rawTweets) if (hidden.has(t.quoteTweetId)) t.quoteTweetId = null;
      }
    }
    // Pagination
    if (!req.query.page && !req.query.limit) {
      return res.json(await enrichTweets(rawTweets));
    }

    const page  = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 10));
    const start = (page - 1) * limit;
    const slice = rawTweets.slice(start, start + limit);

    res.json({
      tweets: await enrichTweets(slice),
      pagination: { page, limit, total: rawTweets.length, hasMore: start + slice.length < rawTweets.length },
    });
  } catch (error) {
    console.error('[tweets:GET /]', error.message);
    res.status(500).json({ error: 'Failed to fetch tweets' });
  }
});

// ── POST /api/tweets ──────────────────────────────────────────────────────────
router.post('/', authMiddleware, async (req, res) => {
  try {
    const { content } = req.body;
    const mediaUrl  = typeof req.body.mediaUrl  === 'string' ? req.body.mediaUrl.trim()  : null;
    const mediaType = typeof req.body.mediaType === 'string' ? req.body.mediaType.trim() :
                      (mediaUrl && /\.(mp4|webm|mov)$/i.test(mediaUrl) ? 'video' : (mediaUrl ? 'image' : null));

    if ((!content || !content.trim()) && !mediaUrl) {
      return res.status(400).json({ error: 'Post must contain text or a media file' });
    }
    if (content && content.length > 280) {
      return res.status(400).json({ error: 'Tweet cannot exceed 280 characters' });
    }

    const quoteTweetId = typeof req.body.quoteTweetId === 'string' ? req.body.quoteTweetId : '';
    if (quoteTweetId) {
      const exists = await Tweet.exists({ _id: quoteTweetId });
      if (!exists) return res.status(404).json({ error: 'Quoted post not found' });
    }

    const id  = Date.now().toString();
    const doc = new Tweet({
      _id:          id,
      authorId:     req.user.id,
      content:      (content || '').trim(),
      mediaUrl:     mediaUrl || null,
      mediaType:    mediaType || null,
      likes:        [],
      reposts:      [],
      replies:      [],
      quoteTweetId: quoteTweetId || null,
      createdAt:    new Date(),
    });
    await doc.save();

    const authorMap = await buildAuthorMap([doc]);
    const tweetMap  = quoteTweetId ? await buildTweetMap([quoteTweetId]) : new Map();
    res.status(201).json(enrichTweet(doc, authorMap, tweetMap));
  } catch (error) {
    console.error('[tweets:POST /]', error.message);
    res.status(500).json({ error: 'Failed to create tweet' });
  }
});

// ── DELETE /api/tweets/:id ────────────────────────────────────────────────────
router.delete('/:id', authMiddleware, async (req, res) => {
  try {
    const tweet = await Tweet.findById(req.params.id).lean();
    if (!tweet) return res.status(404).json({ error: 'Tweet not found' });
    if (tweet.authorId !== req.user.id) return res.status(403).json({ error: 'You can only delete your own tweets' });

    await Tweet.deleteOne({ _id: req.params.id });
    // Remove from bookmarks, notifications, and clear quote refs in parallel
    await Promise.all([
      User.updateMany({ bookmarks: req.params.id }, { $pull: { bookmarks: req.params.id } }),
      Notification.deleteMany({ tweetId: req.params.id }),
      Tweet.updateMany({ quoteTweetId: req.params.id }, { $set: { quoteTweetId: null } }),
    ]);

    res.json({ success: true, id: req.params.id });
  } catch (error) {
    console.error('[tweets:DELETE /:id]', error.message);
    res.status(500).json({ error: 'Failed to delete tweet' });
  }
});

// ── POST /api/tweets/:id/like ─────────────────────────────────────────────────
router.post('/:id/like', authMiddleware, async (req, res) => {
  try {
    const tweet = await Tweet.findById(req.params.id);
    if (!tweet) return res.status(404).json({ error: 'Tweet not found' });

    const liked = tweet.likes.includes(req.user.id);
    if (!liked) {
      tweet.likes.push(req.user.id);
      await tweet.save();
      await addNotification(tweet.authorId, req.user.id, 'like', String(tweet._id));
    } else {
      tweet.likes = tweet.likes.filter((id) => id !== req.user.id);
      await tweet.save();
    }

    const authorMap = await buildAuthorMap([tweet]);
    res.json(enrichTweet(tweet, authorMap, new Map()));
  } catch (error) {
    console.error('[tweets:POST /:id/like]', error.message);
    res.status(500).json({ error: 'Failed to toggle like' });
  }
});

// ── GET /api/tweets/:id/replies ───────────────────────────────────────────────
router.get('/:id/replies', async (req, res) => {
  try {
    const tweet = await Tweet.findById(req.params.id).lean();
    if (!tweet) return res.status(404).json({ error: 'Tweet not found' });

    const replies = tweet.replies || [];
    const authorIds = [...new Set(replies.map((r) => r.authorId))];
    const users = await User.find({ _id: { $in: authorIds } }).select('_id username name').lean();
    const userMap = new Map(users.map((u) => [String(u._id), u]));

    res.json(replies.map((reply) => {
      const author = userMap.get(reply.authorId);
      return {
        ...reply,
        author: author
          ? { id: String(author._id), name: author.name, username: author.username }
          : { id: reply.authorId, name: 'Unknown User', username: 'unknown' },
      };
    }));
  } catch (error) {
    console.error('[tweets:GET /:id/replies]', error.message);
    res.status(500).json({ error: 'Failed to fetch replies' });
  }
});

// ── POST /api/tweets/:id/replies ──────────────────────────────────────────────
router.post('/:id/replies', authMiddleware, async (req, res) => {
  try {
    const content = typeof req.body.content === 'string' ? req.body.content.trim() : '';
    if (!content) return res.status(400).json({ error: 'Reply cannot be empty' });
    if (content.length > 280) return res.status(400).json({ error: 'Reply cannot exceed 280 characters' });

    const tweet = await Tweet.findById(req.params.id);
    if (!tweet) return res.status(404).json({ error: 'Tweet not found' });

    const reply = { id: Date.now().toString(), authorId: req.user.id, content, createdAt: new Date() };
    tweet.replies.push(reply);
    await tweet.save();
    await addNotification(tweet.authorId, req.user.id, 'reply', String(tweet._id));

    const user = await User.findById(req.user.id).select('_id username name').lean();
    res.status(201).json({
      ...reply,
      author: user
        ? { id: String(user._id), name: user.name, username: user.username }
        : { id: req.user.id, name: 'Unknown User', username: 'unknown' },
    });
  } catch (error) {
    console.error('[tweets:POST /:id/replies]', error.message);
    res.status(500).json({ error: 'Failed to post reply' });
  }
});

// ── POST /api/tweets/:id/repost ───────────────────────────────────────────────
router.post('/:id/repost', authMiddleware, async (req, res) => {
  try {
    const tweet = await Tweet.findById(req.params.id);
    if (!tweet) return res.status(404).json({ error: 'Tweet not found' });

    const idx      = tweet.reposts.indexOf(req.user.id);
    const reposted = idx === -1;
    if (reposted) {
      tweet.reposts.push(req.user.id);
      await addNotification(tweet.authorId, req.user.id, 'repost', String(tweet._id));
    } else {
      tweet.reposts.splice(idx, 1);
    }
    await tweet.save();

    const authorMap = await buildAuthorMap([tweet]);
    res.json({ ...enrichTweet(tweet, authorMap, new Map()), reposted });
  } catch (error) {
    console.error('[tweets:POST /:id/repost]', error.message);
    res.status(500).json({ error: 'Failed to toggle repost' });
  }
});

// ── POST /api/tweets/:id/bookmark ────────────────────────────────────────────
router.post('/:id/bookmark', authMiddleware, async (req, res) => {
  try {
    const [tweet, user] = await Promise.all([
      Tweet.findById(req.params.id).lean(),
      User.findById(req.user.id),
    ]);
    if (!tweet) return res.status(404).json({ error: 'Tweet not found' });
    if (!user)  return res.status(401).json({ error: 'User not found' });

    const idx        = user.bookmarks.indexOf(String(tweet._id));
    const bookmarked = idx === -1;
    if (bookmarked) user.bookmarks.push(String(tweet._id));
    else user.bookmarks.splice(idx, 1);
    await user.save();

    const authorMap = await buildAuthorMap([tweet]);
    res.json({ ...enrichTweet(tweet, authorMap, new Map()), bookmarked });
  } catch (error) {
    console.error('[tweets:POST /:id/bookmark]', error.message);
    res.status(500).json({ error: 'Failed to toggle bookmark' });
  }
});

// ── GET /api/tweets/bookmarks/list ───────────────────────────────────────────
router.get('/bookmarks/list', authMiddleware, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('bookmarks blockedUsers').lean();
    const ids  = user?.bookmarks || [];
    if (ids.length === 0) return res.json([]);

    const blockedByMe  = new Set(user.blockedUsers || []);
    const blockersOfMe = (await User.find({ blockedUsers: req.user.id }).select('_id').lean()).map((u) => String(u._id));
    const blockedSet   = new Set([...blockedByMe, ...blockersOfMe]);

    const tweets = await Tweet.find({ _id: { $in: ids } }).lean();
    const visible = tweets.filter((t) => !blockedSet.has(t.authorId));
    res.json(await enrichTweets(visible));
  } catch (error) {
    console.error('[tweets:GET /bookmarks/list]', error.message);
    res.status(500).json({ error: 'Failed to fetch bookmarks' });
  }
});

module.exports = router;
