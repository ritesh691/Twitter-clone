// utils/db.js — Mongoose-based data helpers.
// readDB / writeDB are kept as no-ops so any old code that still imports them
// won't crash during the transition; routes should use Mongoose models directly.

const User  = require('../models/User');
const Tweet = require('../models/Tweet');

function readDB()  { return {}; }   // no-op — routes use Mongoose directly
function writeDB() { return; }      // no-op

/**
 * enrichTweet — attaches author info, counts, and quoted-tweet info to a
 * raw Mongoose tweet document (or plain object with _id).
 * Works synchronously when authorMap / tweetMap are pre-fetched.
 *
 * @param {Object} tweet     - raw tweet (Mongoose lean doc)
 * @param {Map}    authorMap - Map<userId, {id,username,name}>
 * @param {Map}    [tweetMap]- Map<tweetId, tweet> for quote lookups (optional)
 * @returns {Object}
 */
function enrichTweet(tweet, authorMap, tweetMap) {
  const id = String(tweet._id);
  const author = authorMap ? authorMap.get(tweet.authorId) : null;
  const quotedRaw  = tweetMap && tweet.quoteTweetId ? tweetMap.get(tweet.quoteTweetId) : null;
  const quotedAuthor = quotedRaw && authorMap ? authorMap.get(quotedRaw.authorId) : null;

  return {
    id,
    content:      tweet.content || '',
    mediaUrl:     tweet.mediaUrl  || null,
    mediaType:    tweet.mediaType || null,
    createdAt:    tweet.createdAt,
    likeCount:    (tweet.likes   || []).length,
    likes:        tweet.likes    || [],
    repostCount:  (tweet.reposts || []).length,
    reposts:      tweet.reposts  || [],
    replyCount:   (tweet.replies || []).length,
    communityId:  tweet.communityId  || null,
    quoteTweetId: tweet.quoteTweetId || null,
    quotedTweet: quotedRaw ? {
      id:        String(quotedRaw._id),
      content:   quotedRaw.content || '',
      mediaUrl:  quotedRaw.mediaUrl  || null,
      mediaType: quotedRaw.mediaType || null,
      createdAt: quotedRaw.createdAt,
      author: quotedAuthor
        ? { id: quotedAuthor.id, name: quotedAuthor.name, username: quotedAuthor.username, avatarUrl: quotedAuthor.avatarUrl || '' }
        : { id: quotedRaw.authorId, name: 'Unknown User', username: 'unknown' },
    } : null,
    author: author
      ? { id: author.id, username: author.username, name: author.name, avatarUrl: author.avatarUrl || '' }
      : { id: tweet.authorId, username: 'unknown', name: 'Unknown User' },
  };
}

/**
 * buildAuthorMap — given an array of lean tweet docs, fetches all required
 * users from MongoDB and returns a Map<userId, {id,username,name}>.
 */
async function buildAuthorMap(tweets) {
  const ids = [...new Set(tweets.map((t) => t.authorId))];
  if (ids.length === 0) return new Map();
  const users = await User.find({ _id: { $in: ids } }).select('_id username name avatarUrl').lean();
  const map = new Map();
  for (const u of users) map.set(String(u._id), { id: String(u._id), username: u.username, name: u.name, avatarUrl: u.avatarUrl || '' });
  return map;
}

/**
 * buildTweetMap — returns a Map<tweetId, tweet> for a list of tweet ids.
 */
async function buildTweetMap(ids) {
  if (!ids || ids.length === 0) return new Map();
  const tweets = await Tweet.find({ _id: { $in: ids } }).lean();
  const map = new Map();
  for (const t of tweets) map.set(String(t._id), t);
  return map;
}

module.exports = { readDB, writeDB, enrichTweet, buildAuthorMap, buildTweetMap };
