const mongoose = require('mongoose');

const communitySchema = new mongoose.Schema({
  _id:         { type: String, required: true },
  name:        { type: String, required: true, trim: true },
  topic:       { type: String, default: 'General' },
  description: { type: String, default: '' },
  adminId:     { type: String, default: null },
  memberIds:   { type: [String], default: [] },
  createdAt:   { type: Date, default: Date.now },
}, { _id: false, versionKey: false });

module.exports = mongoose.model('Community', communitySchema);
