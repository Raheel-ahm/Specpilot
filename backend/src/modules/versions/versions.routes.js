// 7.11 Version Control
const router = require('express').Router();
const ctrl = require('./versions.controller');

router.get('/', ctrl.index);

module.exports = router;
