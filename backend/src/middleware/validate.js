import { body, param, query, validationResult } from 'express-validator';
import fs from 'node:fs/promises';

export const handleValidation = async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    await Promise.allSettled((req.files || []).map(file => fs.unlink(file.path)));
    return res.status(400).json({
      error: 'Validation failed',
      details: errors.array().map((e) => ({ field: e.path, message: e.msg })),
    });
  }
  next();
};

export const validateUpload = [
  ...['course', 'subject'].map(field => body(field).isString().bail().trim().notEmpty().isLength({ max: 150 })),
  body('semester').isString().bail().trim().notEmpty().isLength({ max: 100 }),
  ...['year', 'session', 'teacher'].map(field => body(field).optional().isString().bail().trim().isLength({ max: 150 })),
  body('description').optional().isString().bail().trim().isLength({ max: 2000 }),
  body('tags').optional().isString().bail().isLength({ max: 1000 }),
  handleValidation,
];

export const validateRegister = [
  body('name').isString().bail().trim().notEmpty().withMessage('Name is required').isLength({ max: 100 }),
  body('course').isString().bail().trim().notEmpty().withMessage('Course is required').isLength({ max: 100 }),
  body('semester').isString().bail().trim().notEmpty().isLength({ max: 100 }),
  body('year').optional().isString().bail().trim().isLength({ max: 100 }),
  body('session').optional().isString().bail().trim().isLength({ max: 100 }),
  handleValidation,
];

export const validateProfile = [
  body('name').optional().isString().bail().trim().notEmpty().isLength({ max: 100 }),
  body('course').optional().isString().bail().trim().notEmpty().isLength({ max: 100 }),
  body('semester').optional().isString().bail().trim().isLength({ max: 100 }),
  body('year').optional().isString().bail().trim().isLength({ max: 100 }),
  body('session').optional().isString().bail().trim().isLength({ max: 100 }),
  handleValidation,
];

export const validatePagination = [
  query('page').optional().isInt({ min: 1, max: 10000 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 50 }).toInt(),
  handleValidation,
];

export const validateObjectId = (paramName) => [
  param(paramName).isMongoId().withMessage(`Invalid ${paramName}`),
  handleValidation,
];

export default { handleValidation, validateUpload, validateRegister, validatePagination, validateObjectId };
