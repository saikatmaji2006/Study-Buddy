import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { configure, guard, local, root, base, emulator, project, requireBackend, sleep } from './env.mjs';
import { createBenchmarkApp } from './app.mjs';
import { createIdentities, seed } from './seed.mjs';

configure();guard();
for(const [name,port] of [['studybuddy-bench-mongo','17018'],['studybuddy-bench-redis','16380']]){
  const c=JSON.parse(execFileSync('docker',['inspect',name],{encoding:'utf8'}))[0];
  if(!c.State.Running||!Object.values(c.NetworkSettings.Ports).flat().some(p=>p?.HostIp==='127.0.0.1'&&p.HostPort===port))throw Error('Dedicated benchmark service unavailable');
}
let ctx,server,auth,worker,queue;
const observations=[];
const output=path.join(root,'benchmarks','retry-results.json');
async function poll(fn,timeout=40000) {
  const end=Date.now()+timeout;
  while(Date.now()<end){const result=await fn();if(result)return result;await sleep(80)}
  throw Error('Retry timed out');
}
try{
  const config=path.join(local,'firebase.json');
  await fs.writeFile(config,JSON.stringify({emulators:{auth:{host:'127.0.0.1',port:19098},ui:{enabled:false},hub:{host:'127.0.0.1',port:19402},logging:{host:'127.0.0.1',port:19452}}}));
  auth=spawn(process.execPath,[path.join(root,'benchmarks','node_modules','firebase-tools','lib','bin','firebase.js'),'emulators:start','--only','auth','--project',project,'--config',config],{cwd:local,env:{...process.env,CI:'true'},stdio:'ignore',windowsHide:true});
  await poll(async()=>{try{await fetch(emulator+'/');return true}catch{return false}},45000);
  ctx=await createBenchmarkApp();server=ctx.app.listen(18080,'127.0.0.1');
  await new Promise((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject)});
  const identities=await createIdentities(4);await seed(1000,256,identities);await ctx.redis.flushdb();
  const Post=(await import('../../backend/src/models/Post.js')).default;
  const {getUploadQueue}=await import('../../backend/src/services/upload.service.js');
  const {processUpload}=await import('../../backend/src/workers/upload.worker.js');
  const {getBullMQConnection}=await import('../../backend/src/config/redis.js');
  const {loadModel,isImageSafe}=await import('../../backend/src/services/nsfw.service.js');
  const sharp=requireBackend('sharp'),{Worker}=requireBackend('bullmq');
  const png=await sharp({create:{width:128,height:128,channels:3,background:'#ffffff'}}).png().toBuffer();
  await loadModel();await isImageSafe(png);
  queue=getUploadQueue();await queue.obliterate({force:true});
  worker=new Worker('upload',processUpload,{connection:getBullMQConnection().connection,concurrency:2});
  await worker.waitUntilReady();
  for(let repeat=1;repeat<=3;repeat++){
    ctx.failStorageOnce();
    const form=new FormData();
    for(const [key,value] of Object.entries({course:'Btech CSE',semester:'3',subject:'Retry trial '+repeat,year:'2',session:'2025-2026'}))form.append(key,value);
    form.append('files', new Blob([png],{type:'image/png'}),'retry.png');
    const start=Date.now();
    const res=await fetch(base+'/api/posts/upload',{method:'POST',headers:{Authorization:'Bearer '+identities[2].token,'X-Forwarded-For':'10.12.0.'+repeat},body:form});
    const body=await res.json();
    let details;
    if(res.status===201){
      const item=await poll(async()=>{const post=await Post.findById(body.postId).lean(),job=await queue.getJob(body.postId);return post?.status==='ready'&&job?.finishedOn?{post,job}:null});
      const file=item.post.files[0];
      const original=await fs.readFile(ctx.storagePath(file.cloudinaryOriginalId));
      const preview=await fs.readFile(ctx.storagePath(file.cloudinaryPublicId));
      details={attemptsMade:item.job.attemptsMade,endToEndMs:item.job.finishedOn-start,valid:original.equals(png)&&(await sharp(preview).metadata()).format==='jpeg'&&file.size===png.length};
    }else details={status:res.status,valid:false};
    observations.push({test:'Transient storage failure and exponential retry',repeat,passed:details.valid&&details.attemptsMade===2,details});
    console.log(JSON.stringify(observations.at(-1)));
    await fs.writeFile(output,JSON.stringify(observations,null,2));
  }
}finally{
  if(worker)await worker.close();
  if(queue)await queue.close();
  if(server)await new Promise(r=>server.close(r));
  if(ctx)await ctx.close();
  if(auth)auth.kill();
  await fs.writeFile(output,JSON.stringify(observations,null,2));
}
