import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { configure, guard, root, local, base, emulator, project, requireBackend, mongoUri, redisUrl, sleep } from './env.mjs';
import { createBenchmarkApp } from './app.mjs';
import { createIdentities, seed } from './seed.mjs';

configure();guard();
for(const [name,port] of [['studybuddy-bench-mongo','17018'],['studybuddy-bench-redis','16380']]){
  const c=JSON.parse(execFileSync('docker',['inspect',name],{encoding:'utf8'}))[0];
  if(!c.State.Running||!Object.values(c.NetworkSettings.Ports).flat().some(p=>p?.HostIp==='127.0.0.1'&&p.HostPort===port))throw Error('Dedicated benchmark service unavailable');
}
const output={reliability:[],actualCloudinary:[],cleanup:[],errors:[]};
const out=path.join(root,'benchmarks',process.env.BENCH_PRODUCTION_RETEST === '1' ? 'production-extra-results.json' : 'extra-results.json');
const save=()=>fs.writeFile(out,JSON.stringify(output,null,2));
async function wait(fn,timeout=45000){const deadline=Date.now()+timeout;while(Date.now()<deadline){const value=await fn();if(value)return value;await sleep(80)}throw Error('Timed out')}
let emulatorChild,ctx,server,worker,queue,originalAdd;
const createdIds=new Set(),assetIds=new Set();
let cloudinary;
async function cleanupAssets(){
 if(!cloudinary)return;
 const Post=(await import('../../backend/src/models/Post.js')).default;
 for(const id of createdIds){
   const post=await Post.findById(id).lean();
   for(const f of post?.files||[])for(const asset of [f.cloudinaryOriginalId,f.cloudinaryPublicId])if(asset)assetIds.add(asset);
 }
 for(const id of assetIds){
   if(![...createdIds].some(postId=>id.includes('post_'+postId+'_')))throw Error('Unexpected test asset ID');
   try{
    const result=await cloudinary.uploader.destroy(id,{resource_type:'image',type:'authenticated',invalidate:true});
    let absent=false;
    try{await cloudinary.api.resource(id,{resource_type:'image',type:'authenticated'})}
    catch(e){absent=(e.http_code||e.error?.http_code)===404}
    output.cleanup.push({removed:result.result==='ok'||result.result==='not found',verifiedAbsent:absent});
   }catch(e){output.cleanup.push({removed:false,verifiedAbsent:false,error:e.http_code||e.error?.http_code||'cleanup failed'})}
 }
}
try{
 const config=path.join(local,'firebase.json');
 await fs.writeFile(config,JSON.stringify({emulators:{auth:{host:'127.0.0.1',port:19098},ui:{enabled:false},hub:{host:'127.0.0.1',port:19402},logging:{host:'127.0.0.1',port:19452}}}));
 emulatorChild=spawn(process.execPath,[path.join(root,'benchmarks','node_modules','firebase-tools','lib','bin','firebase.js'),'emulators:start','--only','auth','--project',project,'--config',config],{cwd:local,env:{...process.env,CI:'true',FIREBASE_CLI_DISABLE_UPDATE_CHECK:'true'},stdio:'ignore',windowsHide:true});
 await wait(async()=>{try{await fetch(emulator+'/');return true}catch{return false}},45000);
 ctx=await createBenchmarkApp();
 server=ctx.app.listen(18080,'127.0.0.1');await new Promise((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject)});
 const identities=await createIdentities(8);await seed(1000,256,identities);await ctx.redis.flushdb();
 const Post=(await import('../../backend/src/models/Post.js')).default;
 const User=(await import('../../backend/src/models/User.js')).default;
 const Thanks=(await import('../../backend/src/models/Thanks.js')).default;
 const {getUploadQueue,recoverUploads}=await import('../../backend/src/services/upload.service.js');
 const {processUpload,startUploadWorker}=await import('../../backend/src/workers/upload.worker.js');
 const {getBullMQConnection}=await import('../../backend/src/config/redis.js');
 const {Worker}=requireBackend('bullmq');
 const sharp=requireBackend('sharp');
 const png=await sharp({create:{width:128,height:128,channels:3,background:'#fff'}}).png().toBuffer();
 const author=await User.findOne({uid:identities[2].uid});
 const hdr=i=>({Authorization:'Bearer '+identities[i].token});
 for(let repeat=1;repeat<=3;repeat++){
   const post=await Post.create({author:author._id,course:'Btech CSE',semester:'3',subject:'Concurrent thanks '+repeat,status:'ready',visible:true,files:[]});
   const responses=await Promise.all([3,4,5,6,7].map(i=>fetch(base+'/api/posts/'+post._id+'/thanks',{method:'POST',headers:hdr(i)})));
   await Promise.all(responses.map(r=>r.arrayBuffer()));
   const fresh=await Post.findById(post._id).lean(),rows=await Thanks.countDocuments({post:post._id});
   output.reliability.push({test:'Concurrent distinct users giving Thanks',repeat,expected:5,actualCount:fresh.thanksCount,actualArray:fresh.thanks.length,actualRelations:rows,statuses:responses.map(r=>r.status),passed:fresh.thanksCount===5&&fresh.thanks.length===5&&rows===5});
 }
 queue=getUploadQueue();originalAdd=queue.add.bind(queue);await queue.obliterate({force:true});
 worker=startUploadWorker();await worker.waitUntilReady();
 const failure=await Post.create({author:author._id,course:'Btech CSE',semester:'3',subject:'Missing staged input fixture',files:[],status:'processing',visible:false});
 await originalAdd('process-upload',{postId:String(failure._id),userId:String(author._id),files:[{tempPath:path.join(local,'never-created-'+failure._id+'.png'),originalname:'missing.png',mimetype:'image/png',size:100}]},{jobId:String(failure._id),attempts:3,backoff:{type:'exponential',delay:5000}});
 const failed=await wait(async()=>{const p=await Post.findById(failure._id).lean();return p.status==='failed'&&p},40000);
 const job=await queue.getJob(String(failure._id));
 output.reliability.push({test:'Terminal missing-input worker failure',passed:failed.status==='failed'&&!failed.visible&&job.attemptsMade===3,attempts:job.attemptsMade,visible:failed.visible});
 if(process.env.BENCH_PRODUCTION_RETEST==='1'){
   const key='production-upload-recovery-'+Date.now();
   const submit=subject=>{
     const form=new FormData();
     for(const [field,value] of Object.entries({course:'Btech CSE',semester:'3',subject}))form.append(field,value);
     form.append('files',new Blob([png],{type:'image/png'}),'recovery.png');
     return fetch(base+'/api/posts/upload',{method:'POST',headers:{...hdr(2),'Idempotency-Key':key},body:form});
   };
   queue.add=async()=>{throw new Error('Injected unavailable queue producer')};
   const responses=await Promise.all([submit('Durable upload recovery'),submit('Durable upload recovery')]);
   const response=responses.find(r=>r.status===201);
   const replay=responses.find(r=>r.status===200);
   if(!response||!replay)throw Error('Duplicate upload did not return a single successful creation');
   const [body,replayed]=await Promise.all([response.json(),replay.json()]);
   const conflict=await submit('Changed content');
   await conflict.arrayBuffer();
   const rows=await Post.countDocuments({author:author._id,uploadRequestId:key});
   output.reliability.push({test:'Concurrent upload request idempotency',statuses:responses.map(r=>r.status),samePost:body.postId===replayed.postId,conflictStatus:conflict.status,persistedRows:rows,passed:body.postId===replayed.postId&&conflict.status===409&&rows===1});
   queue.add=originalAdd;
   const staged=await Post.findById(body.postId).select('+stagedFiles').lean();
   if(!staged?.stagedFiles?.length)throw Error('Durable staged input missing');
   const stagedPath=staged.stagedFiles[0].tempPath;
   await recoverUploads();
   await recoverUploads();
   const persisted=await wait(async()=>{const p=await Post.findById(body.postId).lean();return p?.status==='ready'&&p},45000);
   const file=persisted.files[0];
   const stored=await Promise.all([fs.stat(ctx.storagePath(file.cloudinaryOriginalId)),fs.stat(ctx.storagePath(file.cloudinaryPublicId))]);
   let stagingRemoved=false;
   await wait(async()=>{try{await fs.access(stagedPath);return false}catch{stagingRemoved=true;return true}});
   output.reliability.push({test:'Durable upload dispatch recovery and duplicate dispatch',httpStatus:response.status,files:stored.length,stagingRemoved,malwareScanned:!!file.malwareScannedAt,passed:response.status===201&&stored.every(f=>f.size>0)&&stagingRemoved&&(!process.env.CLAMAV_HOST||!!file.malwareScannedAt)});
   const AdminAudit=(await import('../../backend/src/models/AdminAudit.js')).default;
   const primary=await User.findOne({uid:identities[0].uid});
   const secondary=await User.findOne({uid:identities[3].uid});
   const change=async (actor,target,action,data)=>{
     const result=await fetch(base+'/api/admin/users/'+target+'/'+action,{method:'PUT',headers:{...hdr(actor),'content-type':'application/json'},body:JSON.stringify(data||{})});
     await result.arrayBuffer();
     return result.status;
   };
   if(await change(0,secondary._id,'role',{role:'admin'})!==200)throw Error('Admin promotion failed');
   const suspension=await Promise.all([change(0,secondary._id,'ban'),change(3,primary._id,'ban')]);
   const active=await User.countDocuments({role:'admin',status:'verified',deletedAt:null});
   const audit=await AdminAudit.find({action:'suspend'}).lean();
   output.reliability.push({test:'Concurrent admin suspension and persistent audit',statuses:suspension,activeAdmins:active,auditRecords:audit.length,passed:suspension.includes(200)&&suspension.includes(403)&&active===1&&audit.length===1&&audit[0].previousStatus==='verified'&&audit[0].currentStatus==='banned'});
   await save();
 }
 await worker.close();worker=null;await queue.obliterate({force:true});await save();

 if(process.env.BENCH_REAL_CLOUDINARY!=='1'){
   output.externalStatus='Skipped: set BENCH_REAL_CLOUDINARY=1 for low-volume provider comparison';await save();
 }else{
   let creds={CLOUD_NAME:process.env.BENCH_CLOUD_NAME,CLOUD_KEY:process.env.BENCH_CLOUD_KEY,CLOUD_SECRET:process.env.BENCH_CLOUD_SECRET};
   let credentialSource='explicit test account';
   if(!Object.values(creds).every(Boolean)&&process.env.BENCH_USE_CONFIGURED_CLOUDINARY==='1'){
     const configured=requireBackend('dotenv').parse(await fs.readFile(path.join(root,'backend','.env')));
     creds=Object.fromEntries(['CLOUD_NAME','CLOUD_KEY','CLOUD_SECRET'].map(k=>[k,configured[k]]));
     credentialSource='configured account, six synthetic test uploads';
   }
   if(!Object.values(creds).every(Boolean))throw Error('Dedicated or explicitly permitted Cloudinary credentials missing');
   cloudinary=ctx.activateCloudinary(creds);output.externalStatus=credentialSource;
   const timings=new Map();let serial=0;
   for(let repeat=1;repeat<=3;repeat++){
     for(const mode of (repeat%2?['sync','async']:['async','sync'])){
       if(worker){await worker.close();worker=null}
       queue.add=originalAdd;await queue.obliterate({force:true});
       process.env.BENCH_INLINE_UPLOAD=mode==='sync'?'1':'0';
       if(mode==='sync')queue.add=async(_name,data)=>{
         const started=Date.now();await processUpload({data,updateProgress:async()=>{}});
         timings.set(data.postId,{waitMs:0,executionMs:Date.now()-started,finishedOn:Date.now()});return {id:data.postId};
       };
       else {worker=new Worker('upload',processUpload,{connection:getBullMQConnection().connection,concurrency:2});await worker.waitUntilReady()}
       if(process.env.MONGODB_URI!==mongoUri||process.env.REDIS_URL!==redisUrl)throw Error('Nonlocal benchmark DB');
       const form=new FormData();
       for(const [k,v] of Object.entries({course:'Btech CSE',semester:'3',subject:'External benchmark '+mode+' '+repeat,year:'2',session:'2025-2026'}))form.append(k,v);
       form.append('files',new Blob([png],{type:'image/png'}),'external-bench.png');
       const started=Date.now(),t=performance.now();
       const response=await fetch(base+'/api/posts/upload',{method:'POST',headers:{...hdr(2),'X-Forwarded-For':'10.11.0.'+(++serial)},body:form});
       const payload=await response.json(),ackMs=performance.now()-t;
       if(!response.ok)throw Error('External upload HTTP '+response.status);
       const id=payload.postId;createdIds.add(id);
       const row=await wait(async()=>{const p=await Post.findById(id).lean();if(p?.status==='failed')throw Error('External worker failed');if(p?.status!=='ready')return false;if(mode==='async'){const j=await queue.getJob(id);if(!j?.finishedOn)return false;return {post:p,job:j}}return {post:p}},75000);
       const f=row.post.files[0];assetIds.add(f.cloudinaryOriginalId);assetIds.add(f.cloudinaryPublicId);
       const {signPostMedia}=await import('../../backend/src/services/cloudinary.service.js');
       const signedFile=signPostMedia(row.post).files[0];
       const original=await fetch(signedFile.downloadUrl,{signal:AbortSignal.timeout(15000)}),preview=await fetch(signedFile.previewUrl,{signal:AbortSignal.timeout(15000)});
       const originalBytes=Buffer.from(await original.arrayBuffer()),previewBytes=Buffer.from(await preview.arrayBuffer());
       const verified=original.ok&&preview.ok&&originalBytes.equals(png)&&Boolean((await sharp(previewBytes).metadata()).width)&&f.size===png.length&&row.post.year==='2';
       const times=mode==='async'?{waitMs:row.job.processedOn-row.job.timestamp,executionMs:row.job.finishedOn-row.job.processedOn,finishedOn:row.job.finishedOn}:timings.get(id);
       output.actualCloudinary.push({mode,repeat,ackMs,...times,endToEndMs:times.finishedOn-started,verified,files:1,id});
       console.log('EXTERNAL',mode,repeat,ackMs.toFixed(1),'ms',verified);await save();
     }
   }
 }
}catch(e){output.errors.push(e.message);console.error(e.message);process.exitCode=1}
finally{
 delete process.env.BENCH_INLINE_UPLOAD;
 if(worker)await worker.close().catch(()=>{});
 if(queue&&originalAdd)queue.add=originalAdd;
 await cleanupAssets().catch(e=>output.errors.push(e.message));
 if(queue)await queue.close().catch(()=>{});
 if(server)await new Promise(r=>server.close(r));
 if(ctx)await ctx.close();
 if(emulatorChild)emulatorChild.kill();
 await save();
 if(output.reliability.some(test=>!test.passed))process.exitCode=1;
 console.log('EXTRA',JSON.stringify({reliability:output.reliability,actual:output.actualCloudinary.length,cleanup:output.cleanup,errors:output.errors}));
}
