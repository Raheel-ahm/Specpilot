// 7.2 AI Consultation
const mongoose = require('mongoose');

const turn = new mongoose.Schema({
  role: { type: String, enum: ['user', 'assistant'], required: true },
  text: { type: String, required: true, maxlength: 2000 },
  timestamp: { type: Date, default: Date.now },
}, { _id: false });

const schema = new mongoose.Schema({
  projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
  clientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  mode: { type: String, enum: ['chat', 'voice'], default: 'chat' },
  status: { type: String, enum: ['in_progress', 'completed', 'approved'], default: 'in_progress' },
  messages: [turn],
  outlineDocId: String,
}, { timestamps: true, optimisticConcurrency: true });

schema.index({ clientId: 1, projectId: 1, mode: 1, updatedAt: -1 });
module.exports = mongoose.model('Consultation', schema, 'consultationtranscripts');
