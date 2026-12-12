// 7.3 Requirement Acquisition Routes
const router = require('express').Router();
const ctrl = require('./acquisition.controller');
const { protect, engineerOnly } = require('../../middleware/auth');

router.use(protect, engineerOnly);

router.get('/', ctrl.index);
router.get('/health', ctrl.health);

module.exports = router;
