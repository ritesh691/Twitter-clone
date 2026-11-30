const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema({
  _id:       { type: String, required: true },
  userId:    { type: String, required: true, index: true },
  actorId:   { type: String, required: true },
  type:      { type: String, required: true },
  tweetId:   { type: String, default: null },
  read:      { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now, index: true },
}, { _id: false, versionKey: false });

module.exports = mongoose.model('Notification', notificationSchema);
