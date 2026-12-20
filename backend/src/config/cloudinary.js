import { v2 as cloudinary } from 'cloudinary';

const initCloudinary = () => {
  const name = process.env.CLOUD_NAME;
  const key = process.env.CLOUD_KEY;
  const secret = process.env.CLOUD_SECRET;

  if (!name || name === 'your_cloud_name' || !key || !secret) {
    if (process.env.NODE_ENV === 'production') throw new Error('Cloudinary credentials are required in production');
    console.warn('Cloudinary: No valid credentials. Preview uploads will be mocked.');
    return false;
  }

  cloudinary.config({
    cloud_name: name,
    api_key: key,
    api_secret: secret,
    secure: true,
  });

  console.log('Cloudinary configured');
  return true;
};

export { cloudinary, initCloudinary };
export default cloudinary;
