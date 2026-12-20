import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { Writable } from 'node:stream';
import { createRequire } from 'node:module';
import { configure, guard, root, local, base, emulator, project, requireBackend, sleep } from './env.mjs';
import { createBenchmarkApp } from './app.mjs';
import { createIdentities, seed } from './seed.mjs';
configure(); guard();
for (const [name,port] of [['studybuddy-bench-mongo','17018'],['studybuddy-bench-redis','16380'],['studybuddy-bench-clamav','13310']]) {
  const container = JSON.parse(execFileSync('docker',['inspect',name],{encoding:'utf8'}))[0];
  if (!container.State.Running || !Object.values(container.NetworkSettings.Ports).flat().some(p=>p?.HostIp==='127.0.0.1'&&p.HostPort===port)) throw Error('Isolated test service required');
}
process.env.CLAMAV_HOST='127.0.0.1';
process.env.CLAMAV_PORT='13310';
delete process.env.AUTO_APPROVE_SAFE_POSTS;
const report={checks:[],errors:[]};
let firebase,ctx,server,queue;
async function wait(check,timeout=45000){
  const end=Date.now()+timeout;
  while(Date.now()<end){try{const value=await check();if(value)return value}catch{}await sleep(250)}
  throw Error('Timed out waiting for test service');
}
try {
  const config=path.join(local,'firebase.json');
  await fs.writeFile(config,JSON.stringify({emulators:{auth:{host:'127.0.0.1',port:19098},ui:{enabled:false},hub:{host:'127.0.0.1',port:19402},logging:{host:'127.0.0.1',port:19452}}}));
  firebase=spawn(process.execPath,[path.join(root,'benchmarks','node_modules','firebase-tools','lib','bin','firebase.js'),'emulators:start','--only','auth','--project',project,'--config',config],{cwd:local,env:{...process.env,CI:'true',FIREBASE_CLI_DISABLE_UPDATE_CHECK:'true'},stdio:'ignore',windowsHide:true});
  await wait(async()=>{await fetch(emulator+'/');return true});
  await wait(()=>execFileSync('docker',['inspect','studybuddy-bench-clamav','--format','{{.State.Health.Status}}'],{encoding:'utf8'}).trim()==='healthy',180000);
  ctx=await createBenchmarkApp();
  server=ctx.app.listen(18080,'127.0.0.1');
  await new Promise((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject)});
  const users=await createIdentities(4);
  await seed(1000,256,users);
  await ctx.redis.flushdb();
  const {getUploadQueue,closeUploadQueue}=await import('../../backend/src/services/upload.service.js');
  const {processUpload}=await import('../../backend/src/workers/upload.worker.js');
  const {cloudinary}=await import('../../backend/src/config/cloudinary.js');
  const Post=(await import('../../backend/src/models/Post.js')).default;
  const User=(await import('../../backend/src/models/User.js')).default;
  const sharp=requireBackend('sharp');
  const png=await sharp({create:{width:128,height:128,channels:3,background:'#fff'}}).png().toBuffer();
  const requireFrontend=createRequire(path.join(root,'frontend','package.json'));
  const {jsPDF}=requireFrontend('jspdf');
  const doc=new jsPDF();doc.text('Synthetic academic notes',10,10);
  const pdf=Buffer.from(doc.output('arraybuffer'));
  // Replace the storage vendor only. The real worker still validates, scans and persists the upload.
  cloudinary.uploader.upload_stream=(opts,callback)=>{
    const chunks=[];
    return new Writable({
      write(chunk,encoding,done){chunks.push(Buffer.from(chunk));done()},
      final(done){
        (async()=>{
          const bytes=Buffer.concat(chunks);
          const isPdf=bytes.subarray(0,5).toString()==='%PDF-';
          const preview=opts.folder.endsWith('/previews');
          const output=preview?await sharp(isPdf?png:bytes).jpeg().toBuffer():bytes;
          const id=opts.folder+'/'+opts.public_id;
          await fs.writeFile(ctx.storagePath(id),output);
          callback(null,{public_id:id,secure_url:base+'/fixture-media/'+encodeURIComponent(id),resource_type:'image',type:'authenticated',format:preview?'jpg':isPdf?'pdf':'png'});
        })().then(()=>done(),error=>{callback(error);done()});
      }
    });
  };
  queue=getUploadQueue();
  await queue.obliterate({force:true});
  const auth=index=>({Authorization:'Bearer '+users[index].token});
  const upload=async(index,label,bytes,mime,name)=>{
    const form=new FormData();
    for(const [key,value] of Object.entries({course:'Btech CSE',semester:'3',subject:label}))form.append(key,value);
    form.append('files',new Blob([bytes],{type:mime}),name);
    const response=await fetch(base+'/api/posts/upload',{method:'POST',headers:{...auth(index),'X-Forwarded-For':'127.0.0.'+(20+index)},body:form});
    return {status:response.status,body:await response.json()};
  };
  const denied=await upload(1,'Pending upload denied',png,'image/png','fixture.png');
  report.checks.push({test:'Unverified user cannot upload',status:denied.status,passed:denied.status===403});
  const image=await upload(2,'Direct image publication',png,'image/png','fixture.png');
  const document=await upload(2,'Direct PDF publication',pdf,'application/pdf','fixture.pdf');
  const revoked=await upload(3,'Verification revoked while processing',png,'image/png','fixture.png');
  if([image,document,revoked].some(item=>item.status!==201))throw Error('Verified upload rejected');
  await User.updateOne({uid:users[3].uid},{status:'pending'});
  // Exercise the production worker policy with the dedicated scanner and mocked media provider.
  process.env.NODE_ENV='production';
  for(const [name,item,expected] of [['Verified image',image,true],['Verified PDF',document,true],['Revoked user',revoked,false]]){
    const job=await queue.getJob(item.body.postId);
    if(!job)throw Error('Missing queued job');
    await processUpload(job);
    const row=await Post.findById(item.body.postId).lean();
    const scanned=row.files.every(file=>!!file.malwareScannedAt);
    report.checks.push({test:name,status:row.status,visible:row.visible,flagged:row.flagged,scanned,passed:row.status==='ready'&&row.visible===expected&&scanned});
  }
  process.env.NODE_ENV='test';
  const response=await fetch(base+'/api/posts/global?limit=50',{headers:auth(1)});
  const feed=await response.json();
  report.checks.push({test:'Unverified user can read both automatically published posts',status:response.status,passed:response.ok&&[image,document].every(item=>feed.posts.some(post=>post._id===item.body.postId))});
  const hidden=await fetch(base+'/api/posts/'+revoked.body.postId,{headers:auth(1)});
  report.checks.push({test:'Unverified user cannot read unpublished post',status:hidden.status,passed:hidden.status===404});
  await queue.obliterate({force:true});
  await closeUploadQueue();queue=null;
}catch(error){report.errors.push(error.message)}
finally{
  process.env.NODE_ENV='test';
  if(queue)await queue.close().catch(()=>{});
  if(server)await new Promise(resolve=>server.close(resolve));
  if(ctx)await ctx.close();
  if(firebase)firebase.kill();
  await fs.writeFile(path.join(root,'benchmarks','publishing-policy-results.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report));
  if(report.errors.length||report.checks.length!==6||report.checks.some(c=>!c.passed)) process.exitCode=1;
}
