// 7.4 spaCy NLP, Requirement Extraction, Ambiguity, Duplicates & Manager Review Routes
const router = require('express').Router();
const ctrl = require('./nlp.controller');
const { protect, engineerOnly } = require('../../middleware/auth');

router.use(protect, engineerOnly);

router.get('/', ctrl.index);
router.get('/health', ctrl.health);

// Start / check NLP jobs
router.post('/projects/:projectId/analyze', ctrl.analyzeProjectDocuments);
router.post('/projects/:projectId/documents/:fileId/analyze', ctrl.analyzeDocument);
router.get('/projects/:projectId/status', ctrl.getProjectNlpStatus);

// Project requirement candidates, ambiguity, duplicates & Manager review actions
router.get('/projects/:projectId/requirements', ctrl.listProjectRequirements);
router.post('/projects/:projectId/duplicates/recompute', ctrl.recomputeProjectDuplicates);
router.get('/projects/:projectId/requirements/:reqId', ctrl.getRequirementDetails);
router.get('/projects/:projectId/requirements/:reqId/ambiguity', ctrl.getRequirementAmbiguity);
router.get('/projects/:projectId/requirements/:reqId/duplicates', ctrl.getRequirementDuplicates);
router.patch('/projects/:projectId/requirements/:reqId/accept', ctrl.acceptRequirement);
router.patch('/projects/:projectId/requirements/:reqId/edit', ctrl.editRequirement);
router.patch('/projects/:projectId/requirements/:reqId/reject', ctrl.rejectRequirement);
router.patch('/projects/:projectId/requirements/:reqId/share', ctrl.toggleShareRequirement);

module.exports = router;
