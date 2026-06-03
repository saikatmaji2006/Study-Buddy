import { body, param, query, validationResult } from 'express-validator';

export const handleValidation = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      error: 'Validation failed',
      details: errors.array().map((e) => ({ field: e.path, message: e.msg })),
    });
  }
  next();
};

export const validateUpload = [
  body('section').trim().notEmpty().withMessage('Section is required'),
  body('course').trim().notEmpty().withMessage('Course is required'),
  body('subject').trim().notEmpty().withMessage('Subject is required'),
  body('semester').optional().trim(),
  body('year').optional().trim(),
  body('session').optional().trim(),
  body('teacher').optional().trim(),
  body('description').optional().trim().isLength({ max: 2000 }).withMessage('Description max 2000 chars'),
  body('tags').optional(),
  handleValidation,
];

export const validateRegister = [
  body('name').trim().notEmpty().withMessage('Name is required').isLength({ max: 100 }),
  body('section').trim().notEmpty().withMessage('Section is required'),
  body('course').trim().notEmpty().withMessage('Course is required'),
  body('semester').optional().trim(),
  body('year').optional().trim(),
  body('session').optional().trim(),
  handleValidation,
];

export const validatePagination = [
  query('page').optional().isInt({ min: 1 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 50 }).toInt(),
  handleValidation,
];

export const validateObjectId = (paramName) => [
  param(paramName).isMongoId().withMessage(`Invalid ${paramName}`),
  handleValidation,
];

export default { handleValidation, validateUpload, validateRegister, validatePagination, validateObjectId };
