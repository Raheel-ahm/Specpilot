// 7.6 Review
const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  // TODO
}, { timestamps: true });

module.exports = mongoose.model('Review', schema);
