import cloudinary from '../config/cloudinary.js';
import streamifier from 'streamifier';
import fs from 'fs';
import path from 'path';

/**
 * Upload the original file to Cloudinary for storage & download.
 * - PDFs: uploaded as resource_type 'raw' so they stay downloadable as-is.
 * - Images: uploaded as resource_type 'image'.
 */
export const uploadOriginal = async (filePath, publicId, mimetype = '') => {
  const cloudName = process.env.CLOUD_NAME;
  if (!cloudName || cloudName === 'your_cloud_name') {
    return {
      publicId: `mock-cloudinary-orig-${Date.now()}`,
      downloadUrl: `https://via.placeholder.com/800x600?text=${encodeURIComponent(publicId)}`,
    };
  }

  const isPDF = mimetype === 'application/pdf' || filePath.toLowerCase().endsWith('.pdf');

  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        // Upload both images and PDFs as 'image' so PDFs display inline in the browser
        resource_type: 'image',
        public_id: publicId,
        folder: 'notesshare/originals',
      },
      (error, result) => {
        if (error) return reject(error);
        resolve({
          publicId: result.public_id,
          downloadUrl: result.secure_url,
          resourceType: result.resource_type,
        });
      }
    );

    fs.createReadStream(filePath).pipe(uploadStream);
  });
};

/**
 * Upload a PDF/image to Cloudinary and generate a first-page thumbnail preview.
 *
 * For PDFs:
 *   - Upload as resource_type 'image' (Cloudinary treats PDFs as multi-page images)
 *   - Then build the preview URL with pg_1, w_800, f_jpg transformations
 *
 * For images:
 *   - Upload as resource_type 'image'
 *   - Build the preview URL with w_800, q_auto, f_jpg transformations
 */
export const uploadPreview = async (filePath, publicId, mimetype = '') => {
  const cloudName = process.env.CLOUD_NAME;
  if (!cloudName || cloudName === 'your_cloud_name') {
    return {
      publicId: `mock-cloudinary-${Date.now()}`,
      previewUrl: `https://via.placeholder.com/800x600?text=${encodeURIComponent(publicId)}`,
    };
  }

  const isPDF = mimetype === 'application/pdf' || filePath.toLowerCase().endsWith('.pdf');

  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        resource_type: 'image',
        public_id: publicId,
        folder: 'notesshare/previews',
        // Convert PDFs to JPG at upload time (automatically takes 1st page)
        format: isPDF ? 'jpg' : undefined,
      },
      (error, result) => {
        if (error) return reject(error);

        // Build the preview URL with dimension transformations
        const previewUrl = cloudinary.url(result.public_id, {
          width: 800,
          crop: 'limit',
          quality: 'auto',
          secure: true,
        });

        resolve({
          publicId: result.public_id,
          previewUrl,
        });
      }
    );

    fs.createReadStream(filePath).pipe(uploadStream);
  });
};

/**
 * Upload a buffer to Cloudinary (for generated preview images).
 */
export const uploadPreviewBuffer = async (buffer, publicId) => {
  const cloudName = process.env.CLOUD_NAME;
  if (!cloudName || cloudName === 'your_cloud_name') {
    return {
      publicId: `mock-cloudinary-${Date.now()}`,
      previewUrl: `https://via.placeholder.com/800x600?text=preview`,
    };
  }

  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        resource_type: 'image',
        public_id: publicId,
        folder: 'notesshare/previews',
      },
      (error, result) => {
        if (error) return reject(error);
        resolve({
          publicId: result.public_id,
          previewUrl: result.secure_url,
        });
      }
    );

    streamifier.createReadStream(buffer).pipe(uploadStream);
  });
};

/**
 * Delete a preview from Cloudinary.
 */
export const deletePreview = async (publicId) => {
  if (!publicId || publicId.startsWith('mock-cloudinary-')) return;

  try {
    await cloudinary.uploader.destroy(publicId);
  } catch (error) {
    console.error(`Cloudinary delete error for ${publicId}:`, error.message);
  }
};

/**
 * Delete an original file from Cloudinary.
 */
export const deleteOriginal = async (publicId, mimetype = '') => {
  if (!publicId || publicId.startsWith('mock-cloudinary-')) return;

  const isPDF = mimetype === 'application/pdf' || publicId.toLowerCase().endsWith('.pdf');

  try {
    // Both PDFs and images are now uploaded as 'image'
    await cloudinary.uploader.destroy(publicId, {
      resource_type: 'image',
    });
  } catch (error) {
    console.error(`Cloudinary original delete error for ${publicId}:`, error.message);
  }
};

/**
 * Get an optimized preview URL with transformations.
 */
export const getPreviewUrl = (publicId, options = {}) => {
  const { width = 800, height = 600, crop = 'limit' } = options;
  const cloudName = process.env.CLOUD_NAME;
  if (!cloudName || cloudName === 'your_cloud_name') {
    return `https://via.placeholder.com/${width}x${height}?text=preview`;
  }
  return cloudinary.url(publicId, {
    width,
    height,
    crop,
    quality: 'auto',
    format: 'jpg',
    secure: true,
  });
};

/**
 * Get a download URL for a Cloudinary resource.
 * Opens directly in the browser so users can view/download natively.
 */
export const getDownloadUrl = (secureUrl) => {
  if (!secureUrl) return '';
  return secureUrl;
};

export default {
  uploadOriginal,
  uploadPreview,
  uploadPreviewBuffer,
  deletePreview,
  deleteOriginal,
  getPreviewUrl,
  getDownloadUrl,
};
