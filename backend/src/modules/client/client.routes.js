// Client Portal Routes — Invitation Activation, Client Sign In & Protected Workspace
const router = require('express').Router();
const ctrl = require('./client.controller');
const { protect, clientOnly } = require('../../middleware/auth');
const { loginLimiter, registerLimiter, resetPasswordLimiter } = require('../../middleware/rateLimiters');
const {
  clientLoginValidation,
  clientChangePasswordValidation,
  handleValidationErrors,
} = require('./client.validation');

// Invitation verification & activation (NO public Client Sign Up)
router.get('/invitations/:token', ctrl.getInvitation);
router.post('/invitations/:token/activate', registerLimiter, ctrl.activateInvitation);

// Client authentication & protected profile
router.post('/auth/login', loginLimiter, clientLoginValidation, handleValidationErrors, ctrl.clientLogin);
router.get('/auth/me', protect, clientOnly, ctrl.clientMe);
router.post('/auth/logout', ctrl.clientLogout);
router.post(
  '/auth/change-password',
  protect,
  clientOnly,
  resetPasswordLimiter,
  clientChangePasswordValidation,
  handleValidationErrors,
  ctrl.clientChangePassword
);

module.exports = router;
