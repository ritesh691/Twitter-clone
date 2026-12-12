const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  _id:                   { type: String, required: true },
  username:              { type: String, required: true, unique: true, trim: true },
  name:                  { type: String, required: true, trim: true },
  email:                 { type: String, required: true, unique: true, lowercase: true, trim: true },
  password:              { type: String, required: true },
  bio:                   { type: String, default: '' },
  avatarUrl:             { type: String, default: '' },
  followers:             { type: [String], default: [] },
  following:             { type: [String], default: [] },
  bookmarks:             { type: [String], default: [] },
  isPrivate:             { type: Boolean, default: false },
  discoverable:          { type: Boolean, default: true },
  allowDirectMessages:   { type: Boolean, default: true },
  emailNotifications:    { type: Boolean, default: true },
  qualityFilter:         { type: Boolean, default: false },
  blockedUsers:          { type: [String], default: [] },
  mutedUsers:            { type: [String], default: [] },
  createdAt:             { type: Date, default: Date.now },
}, { _id: false, versionKey: false });

module.exports = mongoose.model('User', userSchema);
