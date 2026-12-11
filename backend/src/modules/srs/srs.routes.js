// 7.7 SRS & RTM
const router = require('express').Router();
const ctrl = require('./srs.controller');

router.get('/', ctrl.index);

module.exports = router;
