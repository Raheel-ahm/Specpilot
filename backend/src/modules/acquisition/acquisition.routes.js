// 7.3 Requirement Acquisition
const router = require('express').Router();
const ctrl = require('./acquisition.controller');

router.get('/', ctrl.index);

module.exports = router;
