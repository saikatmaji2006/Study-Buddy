
import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import sharp from 'sharp';
import { validateProfile } from '../src/middleware/validate.js';
import Post from '../src/models/Post.js';
import { isImageSafe } from '../src/services/nsfw.service.js';

const validateUpdate = async (body) => {
  const req = { body };
  const result = { status: 200, accepted: false };
  const res = {
    status(code) {
      result.status = code;
      return this;
    },
    json(data) {
      result.data = data;
      return this;
    },
  };
  for (const middleware of validateProfile) {
    let continued = false;
    await middleware(req, res, () => { continued = true; });
    if (!continued) return result;
  }
  result.accepted = true;
  return result;
};

test('profile rejects blank or non-string names', async () => {
  assert.equal((await validateUpdate({ name: '   ' })).status, 400);
  assert.equal((await validateUpdate({ name: { text: 'Student' } })).status, 400);
});

test('profile accepts a valid partial update', async () => {
  const data = await validateUpdate({ name: 'Student', semester: '4' });
  assert.equal(data.accepted, true);
});

test('post retains academic year and session', () => {
  const post = new Post({
    author: new mongoose.Types.ObjectId(),
    section: 'CSE-A',
    course: 'Computer Science',
    subject: 'Algorithms',
    year: '2026',
    session: '2026-2027',
  });
  assert.equal(post.validateSync(), undefined);
  assert.equal(post.year, '2026');
  assert.equal(post.session, '2026-2027');
});

test('NSFW model classifies a benign image and rejects invalid image input', async () => {
  const image = await sharp({
    create: { width: 128, height: 128, channels: 3, background: '#ffffff' },
  }).png().toBuffer();
  const result = await isImageSafe(image);
  assert.equal(result.safe, true);
  assert.equal(result.predictions.length, 5);
  const invalid = await isImageSafe(Buffer.from('this is an invalid image'));
  assert.equal(invalid.safe, false);
  assert.ok(invalid.error);
});
