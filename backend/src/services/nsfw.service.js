import * as tf from '@tensorflow/tfjs';
import * as nsfw from 'nsfwjs';
import sharp from 'sharp';

let modelPromise;
const NSFW_THRESHOLD = 0.5;

export const loadModel = async () => {
  if (!modelPromise) {
    modelPromise = (async () => {
      await tf.setBackend('cpu');
      await tf.ready();
      const model = await nsfw.load();
      console.log('NSFW model loaded successfully');
      return model;
    })().catch(error => {
      console.error('NSFW model unavailable:', error.message);
      modelPromise = null;
      return null;
    });
  }
  return Boolean(await modelPromise);
};

export const isImageSafe = async (imageBuffer) => {
  let tensor;
  try {
    if (!await loadModel()) return { safe: false, predictions: [], error: 'Moderation unavailable' };
    const model = await modelPromise;
    const { data, info } = await sharp(imageBuffer, { limitInputPixels: 40_000_000 })
      .resize({ width: 224, height: 224, fit: 'fill' })
      .toColourspace('srgb').removeAlpha().raw().toBuffer({ resolveWithObject: true });
    tensor = tf.tensor3d(new Uint8Array(data), [info.height, info.width, info.channels]);
    const predictions = await model.classify(tensor);
    const unsafe = predictions.some(p =>
      ['Porn', 'Hentai', 'Sexy'].includes(p.className) && p.probability > NSFW_THRESHOLD
    );
    return { safe: !unsafe, predictions };
  } catch (error) {
    console.error('NSFW check error:', error.message);
    return { safe: false, predictions: [], error: 'Moderation failed' };
  } finally {
    tensor?.dispose();
  }
};

export default { loadModel, isImageSafe };
