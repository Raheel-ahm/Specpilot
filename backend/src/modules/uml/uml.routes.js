// 7.8 UML Studio
const router = require('express').Router();
const ctrl = require('./uml.controller');

router.get('/', ctrl.index);

module.exports = router;
