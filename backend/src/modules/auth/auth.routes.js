// 7.1 Authentication
const router = require('express').Router();
const ctrl = require('./auth.controller');

router.get('/', ctrl.index);

module.exports = router;
