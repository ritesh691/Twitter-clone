const mongoose = require('mongoose');

const historySchema = new mongoose.Schema({
  _id:       { type: String, required: true },
  userId:    { type: String, required: true, index: true },
  type:      { type: String, required: true },
  targetId:  { type: String, default: '' },
  title:     { type: String, required: true },
  subtitle:  { type: String, default: '' },
  visitedAt: { type: Date, default: Date.now, index: true },
}, { _id: false, versionKey: false });

module.exports = mongoose.model('History', historySchema);
