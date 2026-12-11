// 7.5 Validation & Classification
const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  // TODO
}, { timestamps: true });

module.exports = mongoose.model('Validation', schema);
