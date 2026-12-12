// 7.1 Authentication, Google OAuth 2.0/OIDC & Secure Password Recovery (Manager/Engineer)
const router = require('express').Router();
const ctrl = require('./auth.controller');
const { protect, engineerOnly } = require('../../middleware/auth');
const {
  registerLimiter,
  loginLimiter,
  forgotPasswordLimiter,
  verifyOtpLimiter,
  resetPasswordLimiter,
  googleAuthLimiter,
} = require('../../middleware/rateLimiters');
const {
  registerValidation,
  loginValidation,
  forgotPasswordValidation,
  verifyOtpValidation,
  resendOtpValidation,
  resetPasswordValidation,
  googleLinkValidation,
  googleIdTokenValidation,
  handleValidationErrors,
} = require('./auth.validation');

router.get('/csrf-token', ctrl.getCsrfToken);
router.get('/session', protect, ctrl.me);
router.post('/register', registerLimiter, registerValidation, handleValidationErrors, ctrl.register);
router.post('/login', loginLimiter, loginValidation, handleValidationErrors, ctrl.login);
router.get('/me', protect, engineerOnly, ctrl.me);
router.post('/logout', ctrl.logout);

// Google OAuth 2.0 / OIDC (Manager Portal Only)
router.get('/google/start', googleAuthLimiter, ctrl.googleStart);
router.get('/google/callback', googleAuthLimiter, ctrl.googleCallback);
router.post(
  '/google/verify',
  googleAuthLimiter,
  googleIdTokenValidation,
  handleValidationErrors,
  ctrl.googleVerifyToken
);
router.get('/google/link-session', ctrl.getGoogleLinkSession);
router.post(
  '/google/link',
  googleAuthLimiter,
  googleLinkValidation,
  handleValidationErrors,
  ctrl.confirmGoogleLink
);
router.post('/google/link/cancel', ctrl.cancelGoogleLink);

// Password Recovery (Email + 6-digit OTP)
router.post(
  '/forgot-password',
  forgotPasswordLimiter,
  forgotPasswordValidation,
  handleValidationErrors,
  ctrl.forgotPassword
);
router.post(
  '/verify-otp',
  verifyOtpLimiter,
  verifyOtpValidation,
  handleValidationErrors,
  ctrl.verifyOtp
);
router.post(
  '/resend-otp',
  forgotPasswordLimiter,
  resendOtpValidation,
  handleValidationErrors,
  ctrl.resendOtp
);
router.get('/reset-session', ctrl.checkResetSession);
router.post(
  '/reset-password',
  resetPasswordLimiter,
  resetPasswordValidation,
  handleValidationErrors,
  ctrl.resetPassword
);

module.exports = router;
