// 7.6 Review
const router = require('express').Router();
const ctrl = require('./review.controller');

router.get('/', ctrl.index);

module.exports = router;
