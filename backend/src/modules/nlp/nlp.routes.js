// 7.4 NLP Engine
const router = require('express').Router();
const ctrl = require('./nlp.controller');

router.get('/', ctrl.index);

module.exports = router;
