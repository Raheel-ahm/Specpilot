// 7.9 Agile Stories
const router = require('express').Router();
const ctrl = require('./stories.controller');

router.get('/', ctrl.index);

module.exports = router;
