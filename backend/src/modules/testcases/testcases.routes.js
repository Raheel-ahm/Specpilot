// 7.10 Test Cases
const router = require('express').Router();
const ctrl = require('./testcases.controller');

router.get('/', ctrl.index);

module.exports = router;
