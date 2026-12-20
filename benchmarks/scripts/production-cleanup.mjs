import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { configure, guard, root, local, requireBackend } from './env.mjs';
configure();
guard();
const mongoose=requireBackend('mongoose');
const {cleanupOrphanedUploads}=await import('../../backend/src/services/upload.service.js');
const Post=(await import('../../backend/src/models/Post.js')).default;
const directory=await fs.mkdtemp(path.join(local,'cleanup-test-'));
process.env.UPLOAD_TMP_DIR=directory;
const names=[randomUUID()+'.png',randomUUID()+'.png',randomUUID()+'.png'];
const files=names.map(name=>path.join(directory,name));
const result={checks:[],errors:[]};
let post;
try{
  await mongoose.connect(process.env.MONGODB_URI,{serverSelectionTimeoutMS:5000});
  for(const file of files)await fs.writeFile(file,'synthetic file');
  const old=new Date(Date.now()-25*60*60*1000);
  await fs.utimes(files[0],old,old);
  await fs.utimes(files[1],old,old);
  post=await Post.create({author:new mongoose.Types.ObjectId(),section:'TEST',course:'Test',subject:'Cleanup fixture',status:'processing',visible:false,
    stagedFiles:[{tempPath:files[1],originalname:'test.png',mimetype:'image/png',size:14}]});
  const removed=await cleanupOrphanedUploads();
  const exists=async file=>{try{await fs.access(file);return true}catch{return false}};
  result.checks.push({test:'Old unreferenced upload removed',removed,passed:removed===1&&!await exists(files[0])});
  result.checks.push({test:'Referenced staged upload preserved',passed:await exists(files[1])});
  result.checks.push({test:'Recent unreferenced upload preserved',passed:await exists(files[2])});
}catch(error){result.errors.push(error.message)}
finally{
  if(post)await Post.deleteOne({_id:post._id});
  await mongoose.disconnect();
  await Promise.allSettled(files.map(file=>fs.unlink(file)));
  await fs.rmdir(directory);
  await fs.writeFile(path.join(root,'benchmarks','production-cleanup-results.json'),JSON.stringify(result,null,2));
  console.log(JSON.stringify(result));
  if(result.errors.length||result.checks.some(c=>!c.passed))process.exitCode=1;
}
