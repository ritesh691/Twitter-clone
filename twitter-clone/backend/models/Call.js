const mongoose = require('mongoose');

const callSchema = new mongoose.Schema({
  _id:             { type: String, required: true },
  callerId:        { type: String, required: true, index: true },
  calleeId:        { type: String, required: true, index: true },
  type:            { type: String, default: 'audio' },
  status:          { type: String, default: 'active' },
  durationSeconds: { type: Number, default: 0 },
  createdAt:       { type: Date, default: Date.now },
}, { _id: false, versionKey: false });

module.exports = mongoose.model('Call', callSchema);
