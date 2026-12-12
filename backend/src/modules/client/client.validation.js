const { body } = require('express-validator');
const {
  validatePasswordRules,
  handleValidationErrors,
} = require('../auth/auth.validation');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const clientLoginValidation = [
  body('email')
    .exists({ checkNull: true })
    .withMessage('Email address is required.')
    .isString()
    .trim()
    .notEmpty()
    .withMessage('Email address is required.')
    .matches(EMAIL_REGEX)
    .withMessage('Please enter a valid email address.')
    .normalizeEmail({ gmail_remove_dots: false }),
  body('password')
    .exists({ checkNull: true })
    .withMessage('Password is required.')
    .isString()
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

const clientChangePasswordValidation = [
  body('currentPassword')
    .exists({ checkNull: true })
    .withMessage('Current password is required.')
    .isString()
    .notEmpty()
    .withMessage('Current password is required.'),
  body('newPassword')
    .exists({ checkNull: true })
    .withMessage('New password is required.')
    .isString()
    .custom((value) => {
      const result = validatePasswordRules(value);
      if (!result.valid) throw new Error(result.errors[0]);
      return true;
    }),
  body('confirmPassword')
    .exists({ checkNull: true })
    .withMessage('Please confirm your new password.')
    .isString()
    .custom((value, { req }) => {
      if (value !== req.body.newPassword) {
        throw new Error('Passwords do not match.');
      }
      return true;
    }),
];

module.exports = {
  clientLoginValidation,
  clientChangePasswordValidation,
  validatePasswordRules,
  handleValidationErrors,
};
