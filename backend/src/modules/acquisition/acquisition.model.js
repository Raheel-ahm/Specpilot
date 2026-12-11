// 7.3 Requirement Acquisition
const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  // TODO
}, { timestamps: true });

module.exports = mongoose.model('Acquisition', schema);
