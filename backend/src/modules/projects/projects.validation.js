const { body } = require('express-validator');
const { handleValidationErrors } = require('../auth/auth.validation');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const createProjectValidation = [
  body('name')
    .exists({ checkNull: true })
    .withMessage('Project name is required.')
    .isString()
    .trim()
    .isLength({ min: 2, max: 150 })
    .withMessage('Project name must be between 2 and 150 characters.'),
  body('description')
    .exists({ checkNull: true })
    .withMessage('Project description is required.')
    .isString()
    .trim()
    .isLength({ min: 5, max: 1000 })
    .withMessage('Project description must be between 5 and 1000 characters.'),
  body('clientName')
    .exists({ checkNull: true })
    .withMessage('Client name is required.')
    .isString()
    .trim()
    .isLength({ min: 2, max: 100 })
    .withMessage('Client name must be between 2 and 100 characters.'),
  body('clientEmail')
    .exists({ checkNull: true })
    .withMessage('Client email address is required.')
    .isString()
    .trim()
    .matches(EMAIL_REGEX)
    .withMessage('Please enter a valid client email address.')
    .normalizeEmail({ gmail_remove_dots: false, gmail_remove_subaddress: false }),
];

const updateProjectValidation = [
  body('name')
    .optional()
    .isString()
    .trim()
    .isLength({ min: 2, max: 150 })
    .withMessage('Project name must be between 2 and 150 characters.'),
  body('description')
    .optional()
    .isString()
    .trim()
    .isLength({ min: 5, max: 1000 })
    .withMessage('Project description must be between 5 and 1000 characters.'),
  body('status')
    .optional()
    .isIn(['active', 'completed'])
    .withMessage('Project status must be either active or completed.'),
];

module.exports = {
  createProjectValidation,
  updateProjectValidation,
  handleValidationErrors,
};
