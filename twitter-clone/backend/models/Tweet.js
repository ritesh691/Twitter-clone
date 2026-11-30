const mongoose = require('mongoose');

const replySchema = new mongoose.Schema({
  id:        { type: String, required: true },
  authorId:  { type: String, required: true },
  content:   { type: String, required: true },
  createdAt: { type: Date, default: Date.now },
}, { _id: false, versionKey: false });

const tweetSchema = new mongoose.Schema({
  _id:          { type: String, required: true },
  authorId:     { type: String, required: true, index: true },
  content:      { type: String, default: '' },
  mediaUrl:     { type: String, default: null },
  mediaType:    { type: String, default: null },
  likes:        { type: [String], default: [] },
  reposts:      { type: [String], default: [] },
  replies:      { type: [replySchema], default: [] },
  quoteTweetId: { type: String, default: null },
  communityId:  { type: String, default: null, index: true },
  createdAt:    { type: Date, default: Date.now, index: true },
}, { _id: false, versionKey: false });

module.exports = mongoose.model('Tweet', tweetSchema);
