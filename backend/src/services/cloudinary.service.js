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
  if (!cloudName || cloudName === 'your_cloud_name' || !process.env.CLOUD_KEY || !process.env.CLOUD_SECRET) {
    if (process.env.NODE_ENV === 'production') throw new Error('Cloudinary is unavailable');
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
        type: 'authenticated',
        overwrite: true,
        public_id: publicId,
        folder: 'notesshare/originals',
      },
      (error, result) => {
        if (error) return reject(error);
        resolve({
          publicId: result.public_id,
          downloadUrl: result.secure_url,
          resourceType: result.resource_type,
          deliveryType: result.type,
          format: result.format,
        });
      }
    );

    const input = fs.createReadStream(filePath);
    input.once('error', reject);
    input.pipe(uploadStream);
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
  if (!cloudName || cloudName === 'your_cloud_name' || !process.env.CLOUD_KEY || !process.env.CLOUD_SECRET) {
    if (process.env.NODE_ENV === 'production') throw new Error('Cloudinary is unavailable');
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
        type: 'authenticated',
        overwrite: true,
        public_id: publicId,
        folder: 'notesshare/previews',
        // Convert PDFs to JPG at upload time (automatically takes 1st page)
        format: 'jpg',
        transformation: [{ width: 800, crop: 'limit', page: 1 }],
      },
      (error, result) => {
        if (error) return reject(error);

        resolve({
          publicId: result.public_id,
          previewUrl: result.secure_url,
          deliveryType: result.type,
          format: result.format,
        });
      }
    );

    const input = fs.createReadStream(filePath);
    input.once('error', reject);
    input.pipe(uploadStream);
  });
};

/**
 * Upload a buffer to Cloudinary (for generated preview images).
 */
export const uploadPreviewBuffer = async (buffer, publicId) => {
  const cloudName = process.env.CLOUD_NAME;
  if (!cloudName || cloudName === 'your_cloud_name' || !process.env.CLOUD_KEY || !process.env.CLOUD_SECRET) {
    if (process.env.NODE_ENV === 'production') throw new Error('Cloudinary is unavailable');
    return {
      publicId: `mock-cloudinary-${Date.now()}`,
      previewUrl: `https://via.placeholder.com/800x600?text=preview`,
    };
  }

  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        resource_type: 'image',
        type: 'authenticated',
        overwrite: true,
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
export const deletePreview = async (publicId, deliveryType = 'upload') => {
  if (!publicId || publicId.startsWith('mock-cloudinary-')) return;

  try {
    await cloudinary.uploader.destroy(publicId, { type: deliveryType, invalidate: true });
  } catch (error) {
    console.error(`Cloudinary delete error for ${publicId}:`, error.message);
    throw error;
  }
};

/**
 * Delete an original file from Cloudinary.
 */
export const deleteOriginal = async (publicId, deliveryType = 'upload') => {
  if (!publicId || publicId.startsWith('mock-cloudinary-')) return;


  try {
    // Both PDFs and images are now uploaded as 'image'
    await cloudinary.uploader.destroy(publicId, {
      resource_type: 'image',
      type: deliveryType,
      invalidate: true,
    });
  } catch (error) {
    console.error(`Cloudinary original delete error for ${publicId}:`, error.message);
    throw error;
  }
};

/**
 * Get an optimized preview URL with transformations.
 */
export const getPreviewUrl = (publicId, options = {}) => {
  const { width = 800, height = 600, crop = 'limit' } = options;
  const cloudName = process.env.CLOUD_NAME;
  if (!cloudName || cloudName === 'your_cloud_name' || !process.env.CLOUD_KEY || !process.env.CLOUD_SECRET) {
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

export const signPostMedia = post => {
  if (!post?.files) return post;
  const data = typeof post.toObject === 'function' ? post.toObject() : post;
  const expires_at = Math.floor(Date.now() / 1000) + 900;
  const signed = (id, format) => id && format ? cloudinary.utils.private_download_url(id, format, {
    resource_type: 'image', type: 'authenticated', expires_at, attachment: false,
  }) : '';
  return { ...data, files: data.files.map(file => {
    if ((data.status && data.status !== 'ready') || (process.env.NODE_ENV === 'production' && (file.deliveryType !== 'authenticated' || !file.malwareScannedAt))) {
      const { cloudinaryOriginalId, cloudinaryPublicId, ...metadata } = file;
      return { ...metadata, downloadUrl: '', previewUrl: '' };
    }
    if (file.deliveryType !== 'authenticated') return file;
    const { cloudinaryOriginalId, cloudinaryPublicId, ...metadata } = file;
    return { ...metadata,
      downloadUrl: signed(cloudinaryOriginalId, file.originalFormat),
      previewUrl: signed(cloudinaryPublicId, file.previewFormat),
    };
  }) };

};

export const serializePostMedia = (req, res, next) => {
  const json = res.json.bind(res);
  res.json = body => {
    if (body?.post || Array.isArray(body?.posts)) {
      res.set('Cache-Control', 'private, no-store');
      body = { ...body };
      if (body.post) body.post = signPostMedia(body.post);
      if (body.posts) body.posts = body.posts.map(signPostMedia);
    }
    return json(body);
  };
  next();
};
