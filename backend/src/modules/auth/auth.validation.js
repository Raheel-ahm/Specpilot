const { body, validationResult } = require('express-validator');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function validatePasswordRules(password) {
  if (typeof password !== 'string') {
    return {
      valid: false,
      errors: ['Password is required.'],
      checks: {
        minLength: false,
        uppercase: false,
        lowercase: false,
        number: false,
        special: false,
        maxBytes: false,
      },
    };
  }

  const byteLength = Buffer.byteLength(password, 'utf8');
  const checks = {
    minLength: password.length >= 8,
    uppercase: /[A-Z]/.test(password),
    lowercase: /[a-z]/.test(password),
    number: /[0-9]/.test(password),
    special: /[^A-Za-z0-9]/.test(password),
    maxBytes: byteLength <= 72,
  };

  const errors = [];
  if (!checks.minLength) errors.push('Password must be at least 8 characters long.');
  if (!checks.uppercase) errors.push('Password must contain at least one uppercase letter.');
  if (!checks.lowercase) errors.push('Password must contain at least one lowercase letter.');
  if (!checks.number) errors.push('Password must contain at least one numeric digit.');
  if (!checks.special) errors.push('Password must contain at least one special character.');
  if (!checks.maxBytes) errors.push('Password must not exceed 72 bytes.');

  return {
    valid: errors.length === 0,
    errors,
    checks,
  };
}

function passwordValidator(fieldName = 'password') {
  return body(fieldName)
    .exists({ checkNull: true })
    .withMessage('Password is required.')
    .isString()
    .withMessage('Password must be a string.')
    .notEmpty()
    .withMessage('Password is required.')
    .custom((value) => {
      const result = validatePasswordRules(value);
      if (!result.valid) {
        throw new Error(result.errors[0]);
      }
      return true;
    });
}

function confirmPasswordValidator(passwordField = 'password', confirmField = 'confirmPassword') {
  return body(confirmField)
    .exists({ checkNull: true })
    .withMessage('Please confirm your password.')
    .isString()
    .withMessage('Confirm password must be a string.')
    .notEmpty()
    .withMessage('Please confirm your password.')
    .custom((value, { req }) => {
      if (value !== req.body[passwordField]) {
        throw new Error('Passwords do not match.');
      }
      return true;
    });
}

const registerValidation = [
  body('name')
    .exists({ checkNull: true })
    .withMessage('Full name is required.')
    .isString()
    .withMessage('Full name must be text.')
    .trim()
    .notEmpty()
    .withMessage('Full name is required.')
    .isLength({ min: 2, max: 100 })
    .withMessage('Full name must be between 2 and 100 characters.'),
  body('email')
    .exists({ checkNull: true })
    .withMessage('Email address is required.')
    .isString()
    .withMessage('Email address must be text.')
    .trim()
    .notEmpty()
    .withMessage('Email address is required.')
    .matches(EMAIL_REGEX)
    .withMessage('Please enter a valid email address.')
    .normalizeEmail({ gmail_remove_dots: false, gmail_remove_subaddress: false }),
  passwordValidator('password'),
  confirmPasswordValidator('password', 'confirmPassword'),
];

const loginValidation = [
  body('email')
    .exists({ checkNull: true })
    .withMessage('Email address is required.')
    .isString()
    .withMessage('Email address must be text.')
    .trim()
    .notEmpty()
    .withMessage('Email address is required.')
    .matches(EMAIL_REGEX)
    .withMessage('Please enter a valid email address.')
    .normalizeEmail({ gmail_remove_dots: false, gmail_remove_subaddress: false }),
  body('password')
    .exists({ checkNull: true })
    .withMessage('Password is required.')
    .isString()
    .withMessage('Password must be text.')
    .notEmpty()
    .withMessage('Password is required.')
    .custom((value) => {
      if (Buffer.byteLength(value, 'utf8') > 72) {
        throw new Error('Invalid email or password.');
      }
      return true;
    }),
  body('rememberMe').optional().isBoolean().withMessage('Remember Me must be a boolean.'),
];

const forgotPasswordValidation = [
  body('email')
    .exists({ checkNull: true })
    .withMessage('Email address is required.')
    .isString()
    .withMessage('Email address must be text.')
    .trim()
    .notEmpty()
    .withMessage('Email address is required.')
    .matches(EMAIL_REGEX)
    .withMessage('Please enter a valid email address.')
    .normalizeEmail({ gmail_remove_dots: false, gmail_remove_subaddress: false }),
];

const verifyOtpValidation = [
  body('email')
    .exists({ checkNull: true })
    .withMessage('Email address is required.')
    .isString()
    .trim()
    .notEmpty()
    .withMessage('Email address is required.')
    .matches(EMAIL_REGEX)
    .withMessage('Please enter a valid email address.')
    .normalizeEmail({ gmail_remove_dots: false, gmail_remove_subaddress: false }),
  body('otp')
    .exists({ checkNull: true })
    .withMessage('Verification code is required.')
    .isString()
    .withMessage('Verification code must be a 6-digit number.')
    .trim()
    .matches(/^\d{6}$/)
    .withMessage('Verification code must be a 6-digit numeric code.'),
];

const resendOtpValidation = forgotPasswordValidation;

const resetPasswordValidation = [
  passwordValidator('password'),
  confirmPasswordValidator('password', 'confirmPassword'),
];

const googleLinkValidation = [
  body('password')
    .exists({ checkNull: true })
    .withMessage('Your current SpecPilot password is required to link your Google account.')
    .isString()
    .withMessage('Password must be text.')
    .notEmpty()
    .withMessage('Your current SpecPilot password is required to link your Google account.')
    .custom((value) => {
      if (Buffer.byteLength(value, 'utf8') > 72) {
        throw new Error('Incorrect password.');
      }
      return true;
    }),
];

const googleIdTokenValidation = [
  body('idToken')
    .exists({ checkNull: true })
    .withMessage('Google credential token is required.')
    .isString()
    .withMessage('Google credential token must be a string.')
    .trim()
    .notEmpty()
    .withMessage('Google credential token is required.'),
];

function handleValidationErrors(req, res, next) {
  const result = validationResult(req);
  if (result.isEmpty()) return next();

  const errors = result.array({ onlyFirstError: true }).map((err) => ({
    field: err.path,
    message: err.msg,
  }));

  return res.status(400).json({
    success: false,
    code: 'VALIDATION_ERROR',
    message: errors[0]?.message || 'Please check your input and try again.',
    errors,
  });
}

module.exports = {
  validatePasswordRules,
  registerValidation,
  loginValidation,
  forgotPasswordValidation,
  verifyOtpValidation,
  resendOtpValidation,
  resetPasswordValidation,
  googleLinkValidation,
  googleIdTokenValidation,
  handleValidationErrors,
};
