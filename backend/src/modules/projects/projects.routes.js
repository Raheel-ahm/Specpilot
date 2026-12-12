// Project Management, Client Invitations, Protected GridFS Files & Extraction Routes
const router = require('express').Router();
const ctrl = require('./projects.controller');
const filesCtrl = require('./projects.files.controller');
const { protect, engineerOnly } = require('../../middleware/auth');
const { uploadLimiter } = require('../../middleware/rateLimiters');
const {
  createProjectValidation,
  updateProjectValidation,
  handleValidationErrors,
} = require('./projects.validation');

router.use(protect);

// Manager-Only Project CRUD & Client Invitation Management
router.get('/', engineerOnly, ctrl.listProjects);
router.post('/', engineerOnly, createProjectValidation, handleValidationErrors, ctrl.createProjectAndInvite);
router.get('/:projectId', engineerOnly, ctrl.getProjectDetails);
router.patch(
  '/:projectId',
  engineerOnly,
  updateProjectValidation,
  handleValidationErrors,
  ctrl.updateProject
);
router.get('/:projectId/members', engineerOnly, ctrl.getProjectMembers);
router.get('/:projectId/activity', engineerOnly, ctrl.getProjectActivity);
router.post('/:projectId/invite/resend', engineerOnly, ctrl.resendInvitation);
router.post('/:projectId/invite/revoke', engineerOnly, ctrl.revokeInvitation);

// Project-Scoped Document & Image Storage + Extraction & OCR Coordination
router.get('/:projectId/files', filesCtrl.authorizeProjectMember, filesCtrl.listProjectFiles);
router.post(
  '/:projectId/files',
  uploadLimiter,
  filesCtrl.authorizeProjectMember,
  filesCtrl.parseFileUpload,
  filesCtrl.uploadProjectFiles
);
router.get(
  '/:projectId/files/:fileId/status',
  filesCtrl.authorizeProjectMember,
  filesCtrl.getFileProcessingStatus
);
router.get(
  '/:projectId/files/:fileId/extraction',
  engineerOnly,
  filesCtrl.authorizeProjectMember,
  filesCtrl.getFileExtraction
);
router.post(
  '/:projectId/files/:fileId/retry',
  filesCtrl.authorizeProjectMember,
  filesCtrl.retryFileProcessing
);
router.get(
  '/:projectId/files/:fileId/preview',
  filesCtrl.authorizeProjectMember,
  filesCtrl.previewProjectFile
);
router.get(
  '/:projectId/files/:fileId/download',
  filesCtrl.authorizeProjectMember,
  filesCtrl.downloadProjectFile
);
router.delete(
  '/:projectId/files/:fileId',
  filesCtrl.authorizeProjectMember,
  filesCtrl.deleteProjectFile
);

module.exports = router;
