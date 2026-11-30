const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema({
  _id:         { type: String, required: true },
  senderId:    { type: String, required: true, index: true },
  recipientId: { type: String, required: true, index: true },
  content:     { type: String, required: true },
  read:        { type: Boolean, default: false },
  createdAt:   { type: Date, default: Date.now, index: true },
}, { _id: false, versionKey: false });

module.exports = mongoose.model('Message', messageSchema);
