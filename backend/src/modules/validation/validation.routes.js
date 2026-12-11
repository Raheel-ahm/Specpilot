// 7.5 Validation & Classification
const router = require('express').Router();
const ctrl = require('./validation.controller');

router.get('/', ctrl.index);

module.exports = router;
