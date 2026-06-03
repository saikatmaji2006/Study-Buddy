/**
 * NSFW Detection Service using nsfwjs + TensorFlow.js
 *
 * Note: @tensorflow/tfjs-node and nsfwjs must be installed separately:
 *   npm install @tensorflow/tfjs-node nsfwjs
 *
 * These are optional dependencies — if not installed, all images are marked as safe.
 * This avoids native binary build issues on systems without proper build tools.
 */

let model = null;
let tf = null;
let nsfw = null;
let initialized = false;
let available = false;

const NSFW_THRESHOLD = 0.5;

export const loadModel = async () => {
  if (initialized) return available;

  try {
    tf = (await import('@tensorflow/tfjs-node')).default;
    nsfw = (await import('nsfwjs')).default;
    model = await nsfw.load();
    available = true;
    console.log('NSFW model loaded successfully');
  } catch (error) {
    console.warn('NSFW detection unavailable:', error.message);
    console.warn('Install @tensorflow/tfjs-node and nsfwjs for content moderation.');
    available = false;
  }

  initialized = true;
  return available;
};

/**
 * Check if an image buffer is safe (SFW).
 * Returns { safe: boolean, predictions: array }
 */
export const isImageSafe = async (imageBuffer) => {
  if (!available || !model || !tf) {
    // If NSFW detection is not available, assume safe
    return { safe: true, predictions: [] };
  }

  try {
    const img = tf.node.decodeImage(imageBuffer, 3);
    const predictions = await model.classify(img);
    img.dispose();

    const unsafeClasses = ['Porn', 'Hentai', 'Sexy'];
    const isUnsafe = predictions.some(
      (p) => unsafeClasses.includes(p.className) && p.probability > NSFW_THRESHOLD
    );

    return {
      safe: !isUnsafe,
      predictions: predictions.map((p) => ({
        className: p.className,
        probability: Math.round(p.probability * 1000) / 1000,
      })),
    };
  } catch (error) {
    console.error('NSFW check error:', error.message);
    // On error, assume safe to avoid blocking uploads
    return { safe: true, predictions: [], error: error.message };
  }
};

export default { loadModel, isImageSafe };
