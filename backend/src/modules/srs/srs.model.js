// 7.7 SRS & RTM
const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  // TODO
}, { timestamps: true });

module.exports = mongoose.model('Srs', schema);
