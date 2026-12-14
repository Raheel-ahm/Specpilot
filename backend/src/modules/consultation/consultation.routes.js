// 7.2 AI Consultation
const router = require('express').Router();
const ctrl = require('./consultation.controller');

const { protect, clientOnly } = require('../../middleware/auth');

router.get('/', protect, clientOnly, ctrl.history);
router.post('/message', protect, clientOnly, ctrl.message);

module.exports = router;
