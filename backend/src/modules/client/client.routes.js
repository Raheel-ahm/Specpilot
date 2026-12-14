// Client Portal Routes — Invitation Activation, Client Auth, Password Recovery, Dashboard & Notifications
const router = require('express').Router();
const ctrl = require('./client.controller');
const { protect, clientOnly } = require('../../middleware/auth');
const {
  loginLimiter,
  registerLimiter,
  forgotPasswordLimiter,
  verifyOtpLimiter,
  resetPasswordLimiter,
} = require('../../middleware/rateLimiters');
const {
  clientLoginValidation,
  clientChangePasswordValidation,
  forgotPasswordValidation,
  verifyOtpValidation,
  resetPasswordValidation,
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

// Client OTP Password Recovery (Client accounts only)
router.post(
  '/auth/forgot-password',
  forgotPasswordLimiter,
  forgotPasswordValidation,
  handleValidationErrors,
  ctrl.clientForgotPassword
);
router.post(
  '/auth/resend-otp',
  forgotPasswordLimiter,
  forgotPasswordValidation,
  handleValidationErrors,
  ctrl.clientResendOtp
);
router.post(
  '/auth/verify-otp',
  verifyOtpLimiter,
  verifyOtpValidation,
  handleValidationErrors,
  ctrl.clientVerifyOtp
);
router.get('/auth/reset-session', ctrl.clientResetSessionStatus);
router.post(
  '/auth/reset-password',
  resetPasswordLimiter,
  resetPasswordValidation,
  handleValidationErrors,
  ctrl.clientResetPassword
);

// Client Project Summary & Read-Only Shared Requirements (Project-Level Authorization Enforced)
router.get('/projects/:projectId/summary', protect, clientOnly, ctrl.getClientProjectSummary);
router.post('/projects/:projectId/requirements/:candidateId/clarification', protect, clientOnly, ctrl.replyToClarification);
router.get('/projects/:projectId/requirements', protect, clientOnly, ctrl.listClientSharedRequirements);

// Client Notifications (Real MongoDB Events)
router.get('/notifications', protect, clientOnly, ctrl.listClientNotifications);
router.patch('/notifications/read-all', protect, clientOnly, ctrl.markAllNotificationsRead);
router.patch('/notifications/:notificationId/read', protect, clientOnly, ctrl.markNotificationRead);

module.exports = router;
