import { performance } from 'node:perf_hooks';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import { guard, base, requireBackend, sleep } from './env.mjs';
import { stats } from './mongo.mjs';

async function waitFor(check,timeout=25000){
  const end=Date.now()+timeout;
  while(Date.now()<end){const result=await check();if(result)return result;await sleep(35)}
  throw Error('Timed out waiting for benchmark job');
}
export async function queueBench(ctx,identities,results,checkpoint,comparisonsOnly=false){
  guard();
  const Post=(await import('../../backend/src/models/Post.js')).default;
  const {getUploadQueue}=await import('../../backend/src/services/upload.service.js');
  const {processUpload,startUploadWorker}=await import('../../backend/src/workers/upload.worker.js');
  const {getBullMQConnection}=await import('../../backend/src/config/redis.js');
  const {Worker}=requireBackend('bullmq');
  const sharp=requireBackend('sharp');
  const png=await sharp({create:{width:128,height:128,channels:3,background:'#fff'}}).png().toBuffer();
  const {isImageSafe,loadModel}=await import('../../backend/src/services/nsfw.service.js');
  if(!await loadModel())throw Error('Moderation unavailable before queue benchmark');
  const warmPrediction=await isImageSafe(png);
  if(warmPrediction.error||!warmPrediction.predictions.length)throw Error('Moderation warmup failed');
  const queue=getUploadQueue();
  const originalAdd=queue.add.bind(queue);
  const processed=new Map();
  const headers={Authorization:'Bearer '+identities[2].token};
  let serial=0;
  let worker;
  async function upload(label){
    const form=new FormData();
    for(const [key,value] of Object.entries({course:'Btech CSE',semester:'3',subject:label,description:'Synthetic benchmark',year:'2',session:'2025-2026'}))form.append(key,value);
    form.append('files',new Blob([png],{type:'image/png'}),'benchmark.png');
    const launched=Date.now(),start=performance.now();
    const res=await fetch(base+'/api/posts/upload',{method:'POST',headers:{...headers,'X-Forwarded-For':'10.10.'+Math.floor(serial++/100)+'.'+(serial%100+1)},body:form});
    const payload=await res.json();
    if(res.status!==201)throw Error('Upload HTTP '+res.status+' '+payload.error);
    return {id:payload.postId,ackMs:performance.now()-start,launched};
  }
  async function verify(item,mode){
    const row=await waitFor(async()=>{
      const post=await Post.findById(item.id).lean();
      if(post?.status==='failed')throw Error('Persisted post failed');
      if(post?.status!=='ready')return null;
      if(mode==='async'){
        const job=await queue.getJob(item.id);
        if(!job?.finishedOn)return null;
        return {post,job};
      }
      return {post};
    },75000);
    const file=row.post.files[0];
    const original=await fs.readFile(ctx.storagePath(file.cloudinaryOriginalId));
    const preview=await fs.readFile(ctx.storagePath(file.cloudinaryPublicId));
    const previewMeta=await sharp(preview).metadata();
    const valid=original.equals(png)&&previewMeta.format==='jpeg'&&file.size===png.length&&row.post.year==='2'&&row.post.session==='2025-2026';
    if(!valid)throw Error('Stored bytes or metadata invalid');
    const timing=mode==='async'?{waitMs:row.job.processedOn-row.job.timestamp,executionMs:row.job.finishedOn-row.job.processedOn,finishedOn:row.job.finishedOn,attemptsMade:row.job.attemptsMade}:processed.get(item.id);
    return {...item,valid,mode,files:1,...timing,endToEndMs:timing.finishedOn-item.launched};
  }
  async function reset(){
    if(worker){await worker.close();worker=null}
    queue.add=originalAdd;await queue.obliterate({force:true});processed.clear();
  }
  try{
    // Normal benchmark-only worker uses the original job processor and same concurrency.
    // The 5/min production limiter is measured separately.
    for(let repeat=1;repeat<=3;repeat++){
      for(const mode of (repeat%2?['sync','async']:['async','sync'])){
        await reset();
        process.env.BENCH_INLINE_UPLOAD = mode==='sync' ? '1' : '0';
        if(mode==='sync')queue.add=async (_name,data)=>{
          const started=Date.now();
          await processUpload({data,updateProgress:async()=>{}});
          const finishedOn=Date.now();
          processed.set(data.postId,{waitMs:0,executionMs:finishedOn-started,finishedOn,attemptsMade:1});
          return {id:data.postId};
        };
        else worker=new Worker('upload',processUpload,{connection:getBullMQConnection().connection,concurrency:2});
        if(worker)await worker.waitUntilReady();
        const batchStart=performance.now(),samples=[];
        for(let i=0;i<3;i++){
          const pair=await Promise.all([upload('bench-'+mode+'-'+repeat+'-'+i+'a'),upload('bench-'+mode+'-'+repeat+'-'+i+'b')]);
          samples.push(...await Promise.all(pair.map(item=>verify(item,mode))));
        }
        const elapsed=performance.now()-batchStart;
        const run={mode,repeat,external:'local storage adapter',malwareScanner:process.env.CLAMAV_HOST?'configured ClamAV':'disabled for isolated comparison',jobs:6,successfulJobs:samples.length,successfulFiles:samples.filter(s=>s.valid).length,
          ackMs:stats(samples.map(s=>s.ackMs)),waitMs:stats(samples.map(s=>s.waitMs)),executionMs:stats(samples.map(s=>s.executionMs)),
          endToEndMs:stats(samples.map(s=>s.endToEndMs)),wallMs:elapsed,jobsPerMinute:samples.length/elapsed*60000,samples};
        results.queue.push(run);console.log('QUEUE',mode,repeat,'ack',run.ackMs.p50.toFixed(1),'ms');await checkpoint();
      }
    }
    delete process.env.BENCH_INLINE_UPLOAD;
    if(comparisonsOnly)return;
    await reset();
    worker=new Worker('upload',processUpload,{connection:getBullMQConnection().connection,concurrency:2});
    await worker.waitUntilReady();
    ctx.failStorageOnce();
    const retry=await upload('retry-synthetic');
    const recovered=await verify(retry,'async');
    results.reliability.push({test:'Transient storage failure and exponential retry',passed:recovered.valid&&recovered.attemptsMade===2,details:recovered});
    const existing=await queue.getJob(retry.id);
    await originalAdd('process-upload',existing.data,{jobId:retry.id});
    const reopened=await queue.getJob(retry.id);
    results.reliability.push({test:'Duplicate BullMQ job ID',passed:reopened.id===existing.id&&await Post.countDocuments({_id:retry.id})===1,details:{state:await reopened.getState(),attemptsMade:reopened.attemptsMade}});
    await checkpoint();
    await reset();
    // Verify implementation rate limiter using the genuine factory.
    worker=startUploadWorker();await worker.waitUntilReady();
    const burstStart=Date.now(),items=await Promise.all(Array.from({length:6},(_,i)=>upload('rate-limited-'+i)));
    const samples=await Promise.all(items.map(item=>verify(item,'async')));
    results.productionWorkerLimiter={max:5,durationMs:60000,concurrency:2,jobs:6,successful:samples.length,
      elapsedMs:Date.now()-burstStart,queueWaitMs:stats(samples.map(s=>s.waitMs)),samples};
    await checkpoint();
    await reset();
    // Ordinary user actions verify read-after-write invalidation on a fresh synthetic post.
    const target=samples[0].id;
    const postBefore=await Post.findById(target).lean();
    const feed=async()=>{
      const r=await fetch(base+'/api/posts/global?page=1&limit=50',{headers});return (await r.json()).posts?.find(p=>p._id===target);
    };
    await feed();
    const thanks=await fetch(base+'/api/posts/'+target+'/thanks',{method:'POST',headers});
    const after=await feed();
    const afterDb=await Post.findById(target).lean();
    const remove=await fetch(base+'/api/posts/'+target+'/thanks',{method:'POST',headers});
    const removed=await feed(),removedDb=await Post.findById(target).lean();
    results.reliability.push({test:'Cache invalidation after Thanks and removal',passed:thanks.ok&&remove.ok&&after?.thanksCount===afterDb.thanksCount&&removed?.thanksCount===removedDb.thanksCount&&removedDb.thanksCount===postBefore.thanksCount});
    // Temporary outage of the dedicated Redis container only.
    const outStart=performance.now();
    execFileSync('docker',['stop','-t','0','studybuddy-bench-redis'],{stdio:'ignore'});
    try{
      const start=performance.now(),r=await fetch(base+'/api/posts/global?page=1&limit=20',{headers,signal:AbortSignal.timeout(15000)});
      const payload=await r.json();
      results.reliability.push({test:'Feed fallback during Redis outage',passed:r.ok&&Array.isArray(payload.posts),status:r.status,latencyMs:performance.now()-start});
    }catch(error){results.reliability.push({test:'Feed fallback during Redis outage',passed:false,error:error.message})}
    finally{execFileSync('docker',['start','studybuddy-bench-redis'],{stdio:'ignore'})}
    const recoveredRedis=await waitFor(async()=>{try{return await ctx.redis.ping()==='PONG'}catch{return false}},20000);
    results.reliability.push({test:'Redis reconnect',passed:recoveredRedis,elapsedMs:performance.now()-outStart});
    await checkpoint();
  }finally{
    delete process.env.BENCH_INLINE_UPLOAD;
    if(worker)await worker.close();
    queue.add=originalAdd;
    await queue.close();
  }
}
