import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawnSync, execFileSync } from 'node:child_process';
import { configure, guard, root, local, requireBackend } from './env.mjs';

if (process.env.BENCH_USE_CONFIGURED_CLOUDINARY !== '1') throw Error('Explicit provider test opt-in required');
configure();
guard();
const mongo = JSON.parse(execFileSync('docker',['inspect','studybuddy-bench-mongo'],{encoding:'utf8'}))[0];
if (!mongo.NetworkSettings.Ports['27017/tcp'].some(p=>p.HostIp==='127.0.0.1'&&p.HostPort==='17018')) throw Error('Isolated MongoDB required');
const configured=requireBackend('dotenv').parse(await fs.readFile(path.join(root,'backend','.env')));
for(const key of ['CLOUD_NAME','CLOUD_KEY','CLOUD_SECRET']){
  if(!configured[key])throw Error('Missing Cloudinary credential');
  process.env[key]=configured[key];
}
const uri='mongodb://127.0.0.1:17018/studybuddy_media_migration?directConnection=true';
const env={...process.env,MONGODB_URI:uri,CLAMAV_HOST:'127.0.0.1',CLAMAV_PORT:'13310'};
const mongoose=requireBackend('mongoose');
const {cloudinary,initCloudinary}=await import('../../backend/src/config/cloudinary.js');
const {signPostMedia}=await import('../../backend/src/services/cloudinary.service.js');
const Post=(await import('../../backend/src/models/Post.js')).default;
const sharp=requireBackend('sharp');
const prefix='migration-test-'+randomUUID();
const file=path.join(local,prefix+'.png');
const report={checks:[],cleanup:[],errors:[]};
let post;
const assets=[];
try{
  initCloudinary();
  await mongoose.connect(uri,{serverSelectionTimeoutMS:5000});
  await fs.writeFile(file,await sharp({create:{width:64,height:64,channels:3,background:'#eeeeee'}}).png().toBuffer());
  for (const kind of ['original','preview']){
    const result=await cloudinary.uploader.upload(file,{resource_type:'image',type:'upload',folder:'notesshare/migration-test',public_id:prefix+'-'+kind});
    assets.push(result);
  }
  post=await Post.create({author:new mongoose.Types.ObjectId(),section:'TEST',course:'Test',subject:'Synthetic legacy media migration',status:'ready',visible:true,
    files:[{filename:'test.png',mimetype:'image/png',size:(await fs.stat(file)).size,cloudinaryOriginalId:assets[0].public_id,cloudinaryPublicId:assets[1].public_id,downloadUrl:assets[0].secure_url,previewUrl:assets[1].secure_url,safe:true}]});
  const before=await fetch(assets[0].secure_url,{signal:AbortSignal.timeout(15000)});
  await before.body?.cancel();
  report.checks.push({test:'Legacy synthetic asset publicly available before migration',status:before.status,passed:before.status===200});
  const run=spawnSync(process.execPath,['scripts/protect-legacy-media.js','--database=studybuddy_media_migration','--apply'],{cwd:path.join(root,'backend'),env,encoding:'utf8',timeout:120000,windowsHide:true});
  if(run.status!==0)throw Error('Legacy media migration process failed');
  const persisted=await Post.findById(post._id).lean();
  const data=persisted.files[0];
  const signed=signPostMedia(persisted).files[0];
  const original=await fetch(signed.downloadUrl,{signal:AbortSignal.timeout(15000)});
  const preview=await fetch(signed.previewUrl,{signal:AbortSignal.timeout(15000)});
  const unsigned=await fetch(data.downloadUrl,{signal:AbortSignal.timeout(15000)});
  const content=await original.arrayBuffer();await preview.body?.cancel();await unsigned.body?.cancel();
  report.checks.push({test:'Protected and scanned metadata persisted',deliveryType:data.deliveryType,malwareScanned:!!data.malwareScannedAt,passed:data.deliveryType==='authenticated'&&!!data.malwareScannedAt});
  report.checks.push({test:'Migrated original and preview require authorization',signedOriginal:original.status,signedPreview:preview.status,unsignedOriginal:unsigned.status,bytes:content.byteLength,passed:original.ok&&preview.ok&&!unsigned.ok&&content.byteLength>0});
}catch(error){report.errors.push(error.code||error.message)}
finally{
  if(post)await Post.deleteOne({_id:post._id});
  await mongoose.disconnect();
  await fs.unlink(file).catch(()=>{});
  for(const asset of assets){
    if(!asset.public_id.includes(prefix))throw Error('Unexpected test asset ID');
    for(const type of ['upload','authenticated']){
      try{
        await cloudinary.uploader.destroy(asset.public_id,{resource_type:'image',type,invalidate:true});
        let absent=false;
        try{await cloudinary.api.resource(asset.public_id,{resource_type:'image',type})}catch(error){absent=(error.http_code||error.error?.http_code)===404}
        report.cleanup.push({type,verifiedAbsent:absent});
      }catch(error){report.cleanup.push({type,verifiedAbsent:false,code:error.http_code||error.code||'cleanup failed'})}
    }
  }
  await fs.writeFile(path.join(root,'benchmarks','production-legacy-media-results.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report));
  if(report.errors.length||report.checks.length!==3||report.checks.some(c=>!c.passed)||report.cleanup.some(c=>!c.verifiedAbsent))process.exitCode=1;
}
