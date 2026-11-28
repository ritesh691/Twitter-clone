// A very small "database" that reads/writes a JSON file.
// This keeps the project dependency-free and easy to inspect,
// while behaving like a real data layer (readDB / writeDB).

const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, '../data/db.json');

function readDB() {
  const raw = fs.readFileSync(DB_PATH, 'utf-8');
  const db = JSON.parse(raw);
  db.users = Array.isArray(db.users) ? db.users : [];
  db.tweets = Array.isArray(db.tweets) ? db.tweets : [];
  db.notifications = Array.isArray(db.notifications) ? db.notifications : [];
  db.messages = Array.isArray(db.messages) ? db.messages : [];
  db.lists = Array.isArray(db.lists) ? db.lists : [];
  db.communities = Array.isArray(db.communities) ? db.communities : [];
  db.calls = Array.isArray(db.calls) ? db.calls : [];
  db.history = Array.isArray(db.history) ? db.history : [];
  db.users.forEach((user) => {
    user.followers = Array.isArray(user.followers) ? user.followers : [];
    user.following = Array.isArray(user.following) ? user.following : [];
    user.bookmarks = Array.isArray(user.bookmarks) ? user.bookmarks : [];
    user.isPrivate = Boolean(user.isPrivate);
    user.discoverable = user.discoverable !== false;
    user.allowDirectMessages = user.allowDirectMessages !== false;
    user.emailNotifications = user.emailNotifications !== false;
    user.qualityFilter = Boolean(user.qualityFilter);
    user.blockedUsers = Array.isArray(user.blockedUsers) ? user.blockedUsers : [];
    user.mutedUsers = Array.isArray(user.mutedUsers) ? user.mutedUsers : [];
  });
  db.tweets.forEach((tweet) => {
    tweet.likes = Array.isArray(tweet.likes) ? [...new Set(tweet.likes)] : [];
    tweet.reposts = Array.isArray(tweet.reposts) ? [...new Set(tweet.reposts)] : [];
    tweet.replies = Array.isArray(tweet.replies) ? tweet.replies : [];
    tweet.quoteTweetId = typeof tweet.quoteTweetId === 'string' ? tweet.quoteTweetId : null;
  });
  return db;
}

function writeDB(data) {
  fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2));
}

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
    likeCount: (tweet.likes || []).length,
    likes: tweet.likes || [],
    repostCount: (tweet.reposts || []).length,
    reposts: tweet.reposts || [],
    replyCount: (tweet.replies || []).length,
    communityId: tweet.communityId || null,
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

module.exports = { readDB, writeDB, enrichTweet };
