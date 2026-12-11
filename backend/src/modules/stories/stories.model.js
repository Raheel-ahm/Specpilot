// 7.9 Agile Stories
const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  // TODO
}, { timestamps: true });

module.exports = mongoose.model('Stories', schema);
