// 7.2 AI Consultation
const router = require('express').Router();
const ctrl = require('./consultation.controller');

router.get('/', ctrl.index);

module.exports = router;
