// Manager Project Creation & Client Invitation Routes (Engineer Only)
const router = require('express').Router();
const ctrl = require('./projects.controller');
const { protect, engineerOnly } = require('../../middleware/auth');
const { createProjectValidation, handleValidationErrors } = require('./projects.validation');

router.use(protect, engineerOnly);

router.get('/', ctrl.listProjects);
router.post('/', createProjectValidation, handleValidationErrors, ctrl.createProjectAndInvite);
router.post('/:projectId/invite/resend', ctrl.resendInvitation);

module.exports = router;
