import 'dotenv/config';
import mongoose from 'mongoose';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { scanUpload } from '../src/services/malware.service.js';
import Post from '../src/models/Post.js';
import connectDB from '../src/config/db.js';
import { cloudinary, initCloudinary } from '../src/config/cloudinary.js';

const apply = process.argv.includes('--apply');
const database = process.argv.find(arg => arg.startsWith('--database='))?.slice(11);
if (!database) throw new Error('Specify --database=<database name>');
if (apply && (!process.env.CLAMAV_HOST || !initCloudinary())) throw new Error('Cloudinary credentials and CLAMAV_HOST are required');
await connectDB();
const summary = {mode:apply?'apply':'dry-run',legacyFiles:0,eligible:0,migrated:0,missingAssets:0,infected:0,failures:0};
const validId = id => id && id.startsWith('notesshare/') && !id.includes('mock-cloudinary');
const protect = async id => {
  try {
    return await cloudinary.api.resource(id,{resource_type:'image',type:'authenticated'});
  } catch(error) {
    if ((error.http_code || error.error?.http_code) !== 404) throw error;
  }
  return cloudinary.uploader.rename(id,id,{resource_type:'image',type:'upload',to_type:'authenticated',overwrite:false,invalidate:true});
};
const scanOriginal = async asset => {
  const url = cloudinary.utils.private_download_url(asset.public_id,asset.format,{
    type:'authenticated',resource_type:'image',expires_at:Math.floor(Date.now()/1000)+300,attachment:false,
  });
  const response = await fetch(url,{signal:AbortSignal.timeout(30000)});
  if (!response.ok) throw new Error('Original download failed');
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const {done,value} = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 10*1024*1024) throw new Error('Legacy original exceeds malware scan limit');
      chunks.push(value);
    }
  } finally { await reader.cancel().catch(()=>{}); }
  const directory = await fs.mkdtemp(path.join(os.tmpdir(),'studybuddy-media-scan-'));
  const file = path.join(directory,'original');
  try {
    await fs.writeFile(file,Buffer.concat(chunks));
    return await scanUpload(file);
  } finally {
    await fs.unlink(file).catch(()=>{});
    await fs.rmdir(directory).catch(()=>{});
  }
};
try {
  if (mongoose.connection.name !== database) throw new Error('Connected database differs from requested database');
  for await (const post of Post.find({ 'files.0': { $exists: true } }).select('files').lean().cursor()) {
    for (const file of post.files) {
      if (file.deliveryType === 'authenticated' && file.malwareScannedAt) continue;
      summary.legacyFiles++;
      if (!validId(file.cloudinaryOriginalId) || !validId(file.cloudinaryPublicId)) {
        summary.missingAssets++;
        continue;
      }
      summary.eligible++;
      if (!apply) continue;
      try {
        const original = await protect(file.cloudinaryOriginalId);
        const preview = await protect(file.cloudinaryPublicId);
        if (!original.format || !preview.format) throw new Error('Incomplete Cloudinary metadata');
        const scan = await scanOriginal(original);
        if (!scan.scanned) throw new Error('Malware scan unavailable');
        if (scan.infected) summary.infected++;
        const unsigned = value => value.replace(/\/s--[^/]+--\//,'/');
        await Post.updateOne({ _id:post._id,'files._id':file._id },{$set:{
          'files.$.deliveryType':'authenticated',
          'files.$.malwareScannedAt':new Date(),
          'files.$.originalFormat':original.format,
          'files.$.previewFormat':preview.format,
          'files.$.downloadUrl':unsigned(original.secure_url),
          'files.$.previewUrl':unsigned(preview.secure_url),
          ...(scan.infected ? {visible:false,status:'failed',flagged:true,'files.$.safe':false} : {}),
        }});
        summary.migrated++;
      } catch(error) {
        summary.failures++;
        console.error('Media migration blocked for post',String(post._id),'status',error.http_code || error.code || 'unknown');
      }
    }
  }
  console.log(JSON.stringify(summary,null,2));
  if (apply && (summary.failures || summary.missingAssets || summary.infected)) process.exitCode=1;
} finally {
  await mongoose.disconnect();
}
