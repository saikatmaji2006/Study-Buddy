import multer from 'multer';
import path from 'path';
import fs from 'node:fs';
import sharp from 'sharp';
import { v4 as uuidv4 } from 'uuid';

const MAX_FILE_SIZE = parseInt(process.env.MAX_FILE_SIZE_MB || '10', 10) * 1024 * 1024;
const MAX_FILES = parseInt(process.env.MAX_FILES_PER_UPLOAD || '10', 10);

const ALLOWED_MIMES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
];

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const directory = path.resolve(process.env.UPLOAD_TMP_DIR || 'tmp');
    fs.mkdir(directory, { recursive: true }, error => cb(error, directory));
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${uuidv4()}${ext}`);
  },
});

const fileFilter = (req, file, cb) => {
  if (ALLOWED_MIMES.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error(`Invalid file type: ${file.mimetype}. Allowed: PDF, JPEG, PNG, WebP`), false);
  }
};

export const uploadMiddleware = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: MAX_FILE_SIZE,
    files: MAX_FILES,
    fields: 12,
    parts: MAX_FILES + 12,
    fieldSize: 8192,
    fieldNameSize: 100,
  },
});

export const handleMulterError = (err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: `File too large. Maximum size is ${process.env.MAX_FILE_SIZE_MB || 10}MB.` });
    }
    if (err.code === 'LIMIT_FILE_COUNT') {
      return res.status(400).json({ error: `Too many files. Maximum is ${MAX_FILES} files.` });
    }
    return res.status(400).json({ error: err.message });
  }
  if (err) {
    return res.status(400).json({ error: err.message });
  }
  next();
};

export default { uploadMiddleware, handleMulterError };

export const validateFileContent = async (filePath, mimetype) => {
  if (mimetype === 'application/pdf') {
    const file = await fs.promises.open(filePath, 'r');
    try {
      const header = Buffer.alloc(5);
      await file.read(header, 0, header.length, 0);
      if (header.toString() !== '%PDF-') throw new Error('Invalid PDF signature');
    } finally {
      await file.close();
    }
    return;
  }
  const expected = { 'image/jpeg': 'jpeg', 'image/png': 'png', 'image/webp': 'webp' }[mimetype];
  const image = sharp(filePath, { limitInputPixels: 40_000_000, failOn: 'error' });
  const metadata = await image.metadata();
  if (!expected || metadata.format !== expected || (metadata.pages || 1) !== 1) throw new Error('Invalid or animated image');
  await image.resize(224, 224, { fit: 'inside' }).toBuffer();
};

export const validateUploadedFiles = async (req, res, next) => {
  try {
    for (const file of req.files || []) await validateFileContent(file.path, file.mimetype);
    next();
  } catch {
    await Promise.allSettled((req.files || []).map(file => fs.promises.unlink(file.path)));
    res.status(400).json({ error: 'Invalid or unsupported file content' });
  }
};
