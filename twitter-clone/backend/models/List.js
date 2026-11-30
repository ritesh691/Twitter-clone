const mongoose = require('mongoose');

const listSchema = new mongoose.Schema({
  _id:         { type: String, required: true },
  name:        { type: String, required: true, trim: true },
  description: { type: String, default: '' },
  isPrivate:   { type: Boolean, default: false },
  ownerId:     { type: String, required: true, index: true },
  memberIds:   { type: [String], default: [] },
  followerIds: { type: [String], default: [] },
  pinnedBy:    { type: [String], default: [] },
  createdAt:   { type: Date, default: Date.now },
}, { _id: false, versionKey: false });

module.exports = mongoose.model('List', listSchema);
