import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawn, execFileSync } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { configure, guard, root, local, base, emulator, project, requireBackend, sleep } from './env.mjs';
import { createBenchmarkApp } from './app.mjs';
import { createIdentities, seed } from './seed.mjs';
import { databaseBench } from './mongo.mjs';
import { queueBench } from './queue.mjs';

configure();
guard();
const sustainOnly = process.env.BENCH_PROFILE === 'sustain';
const productionQueue = process.env.BENCH_PROFILE === 'production-queue';
const queueOnly = productionQueue || process.env.BENCH_PROFILE === 'queue-repeat';
const coverageOnly = ['coverage', 'production', 'academic'].includes(process.env.BENCH_PROFILE);
const mixedOnly = process.env.BENCH_PROFILE === 'mixed';
const productionPerformance = process.env.BENCH_PROFILE === 'production-performance';
const resultPath = path.join(root,'benchmarks',process.env.BENCH_PROFILE === 'academic' ? 'academic-policy-results.json' : productionPerformance ? 'production-performance.json' : productionQueue ? 'production-queue-results.json' : sustainOnly ? 'sustain-results.json' : queueOnly ? 'queue-repeat-results.json' : coverageOnly ? (process.env.BENCH_PROFILE === 'production' ? 'production-tests.json' : 'coverage-run.json') : mixedOnly ? 'mixed-results.json' : 'results.json');
const options = {
  datasets: coverageOnly ? [[1000,256]] : sustainOnly || queueOnly || mixedOnly || productionPerformance ? [[100000,5000]] : [[1000,256],[10000,1000],[100000,5000]],
  repetitions: Number(process.env.BENCH_REPEATS || 3),
  seconds: Number(process.env.BENCH_SECONDS || (sustainOnly ? 30 : 8)),
  fixedVus: sustainOnly ? Number(process.env.BENCH_CONFIRM_VUS || 128) : 16,
  capacityVus: [32,64,128,256]
};
if (!Number.isInteger(options.repetitions) || options.repetitions < 3 || options.seconds < 5) throw Error('Use at least three repetitions and five seconds per run');
const k6 = process.env.BENCH_K6_EXE || (process.platform === 'win32' ? path.join(local,'k6-v0.54.0-windows-amd64','k6.exe') : 'k6');
const results = {
  startedAt:new Date().toISOString(), options,
  hardware:{platform:os.platform(),release:os.release(),cpu:os.cpus()[0]?.model,logicalCpus:os.cpus().length,totalMemoryBytes:os.totalmem()},
  versions:{node:process.version,k6:coverageOnly ? 'Not required for API tests' : execFileSync(k6,['version'],{encoding:'utf8'}).trim(),mongo:'',redis:'',packages:{}},
  datasets:[], load:[], mongo:[], queue:[], reliability:[], moderation:null, aborted:null
};
for(const name of ['express','mongoose','ioredis','bullmq','firebase-admin','cloudinary','nsfwjs','@tensorflow/tfjs','sharp','multer','express-rate-limit']){
  try{results.versions.packages[name]=requireBackend(name+'/package.json').version}catch{results.versions.packages[name]='see backend lockfile'}
}
const checkpoint = async () => { await fs.writeFile(resultPath,JSON.stringify(results,null,2)); };
function child(exe,args,env,cwd=root){
  return new Promise((resolve,reject)=>{
    const p=spawn(exe,args,{cwd,env:{...process.env,...env},stdio:['ignore','pipe','pipe'],windowsHide:true});
    let stdout='',stderr='';
    p.stdout.on('data',d=>{stdout+=d;});p.stderr.on('data',d=>{stderr+=d;});
    p.on('error',reject);p.on('close',code=>resolve({code,stdout,stderr}));
  });
}
function cpuSnapshot(){
  return os.cpus().reduce((tot,c)=>{for(const [key,value] of Object.entries(c.times)){tot.total+=value;if(key==='idle')tot.idle+=value}return tot},{total:0,idle:0});
}
function cleanContainerCheck(name,internal,external){
  const data=JSON.parse(execFileSync('docker',['inspect',name],{encoding:'utf8'}))[0];
  const ports=data.NetworkSettings.Ports[internal];
  if(!data.State.Running || !ports?.some(p=>p.HostIp==='127.0.0.1'&&p.HostPort===external)) throw Error('Dedicated benchmark container missing: '+name);
  return data.Image;
}
results.versions.mongoImage=cleanContainerCheck('studybuddy-bench-mongo','27017/tcp','17018');
results.versions.redisImage=cleanContainerCheck('studybuddy-bench-redis','6379/tcp','16380');
let firebase,server,ctx;
const tokenPath=path.join(local,'tokens.json');
async function startEmulator(){
  const config=path.join(local,'firebase.json');
  await fs.writeFile(config,JSON.stringify({emulators:{auth:{host:'127.0.0.1',port:19098},ui:{enabled:false},hub:{host:'127.0.0.1',port:19402},logging:{host:'127.0.0.1',port:19452}}}));
  const cli=path.join(root,'benchmarks','node_modules','firebase-tools','lib','bin','firebase.js');
  firebase=spawn(process.execPath,[cli,'emulators:start','--only','auth','--project',project,'--config',config],{cwd:local,env:{...process.env,CI:'true',FIREBASE_CLI_DISABLE_UPDATE_CHECK:'true'},stdio:['ignore','ignore','ignore'],windowsHide:true});
  for(let i=0;i<80;i++){try{await fetch(emulator+'/');return}catch{await sleep(500)}}
  throw Error('Firebase Auth emulator unavailable');
}
async function warm(token){
  const response = await fetch(base+'/api/posts/global?page=1&limit=20',{headers:{Authorization:'Bearer '+token}});
  if(!response.ok)throw Error('Warmup HTTP '+response.status);
  await response.arrayBuffer();
  const identities = JSON.parse(await fs.readFile(tokenPath,'utf8')).tokens;
  for(const user of identities.slice(0,8)){
    const personal = await fetch(base+'/api/posts/for-you?page=1&limit=20',{headers:{Authorization:'Bearer '+user.token}});
    if(!personal.ok)throw Error('Warmup HTTP '+personal.status);
    await personal.arrayBuffer();
  }
}
async function runLoad(dataset,vus,enabled,repeat,token,phase='cache'){
  ctx.disableCache(!enabled);
  await ctx.redis.flushdb();
  await warm(token);
  if(phase==='mixed'){
    for(const route of ['/api/posts/search?q=Algorithms&page=1&limit=20','/api/posts/my?page=1&limit=20','/api/leaderboard?limit=20','/api/notifications?page=1&limit=20','/api/posts/bookmarks?page=1&limit=20','/api/auth/me']){
      const response=await fetch(base+route,{headers:{Authorization:'Bearer '+token}});
      if(!response.ok)throw Error('Mixed warmup HTTP '+response.status);
      await response.arrayBuffer();
    }
  }
  ctx.resetMetrics();
  const file=path.join(local,`load-${dataset}-${vus}-${enabled?'on':'off'}-${repeat}-${phase}.json`);
  const start=performance.now(),cpu=process.cpuUsage(),host=cpuSnapshot();
  let maxRss=process.memoryUsage().rss, maxHeap=process.memoryUsage().heapUsed;
  const timer=setInterval(()=>{const m=process.memoryUsage();maxRss=Math.max(maxRss,m.rss);maxHeap=Math.max(maxHeap,m.heapUsed);},250);
  const result=await child(k6,['run','--quiet','--no-color',path.join(root,'benchmarks','scripts','load.js')],{
    BENCH_URL:base,BENCH_TOKENS:tokenPath,VUS:String(vus),DURATION:options.seconds+'s',RESULT_FILE:file,BENCH_WORKLOAD:phase==='mixed'?'mixed':'feed'
  });
  clearInterval(timer);
  const elapsed=performance.now()-start, usage=process.cpuUsage(cpu), endHost=cpuSnapshot();
  if(result.code!==0)throw Error('k6 failed '+result.stderr.slice(-1000));
  const raw=JSON.parse(await fs.readFile(file,'utf8'));
  const m=raw.metrics, latency=m.http_req_duration.values, checks=m.checks.values;
  const mongo=ctx.metrics(),requestCount=m.http_reqs.values.count;
  const dockerStats=await child('docker',['stats','--no-stream','--format','{{json .}}','studybuddy-bench-mongo','studybuddy-bench-redis'],{});
  const sample=dockerStats.stdout.trim().split(/\r?\n/).filter(Boolean).map(line=>{try{return JSON.parse(line)}catch{return line}});
  const run={
    dataset,vus,cacheEnabled:enabled,repeat,phase,seconds:options.seconds,
    requestCount,rps:m.http_reqs.values.rate,p50:latency['p(50)']??latency.med,p95:latency['p(95)'],p99:latency['p(99)'],
    errorRate:m.http_req_failed.values.rate,checkRate:checks.rate,
    metrics:mongo,mongoReadsPerRequest:mongo.mongoReads/requestCount,feedReadsPerRequest:mongo.feedReads/requestCount,
    cacheHitRatio:mongo.hits+mongo.misses?mongo.hits/(mongo.hits+mongo.misses):null,
    cpu:{apiCorePercent:(usage.user+usage.system)/1000/elapsed*100,hostPercent:100*(1-(endHost.idle-host.idle)/(endHost.total-host.total)),sampleIntervalMs:250},
    memory:{peakApiRssBytes:maxRss,peakApiHeapBytes:maxHeap,hostUsedBytes:os.totalmem()-os.freemem()},
    dockerStatsAfterRun:sample,testRunDurationMs:raw.state?.testRunDurationMs??elapsed
  };
  if(phase==='mixed'){
    run.routeLatency=Object.fromEntries(Object.entries(m).filter(([k])=>k.startsWith('route_')&&!k.startsWith('route_count_')).map(([k,v])=>[k,v.values]));
    run.routeCounts=Object.fromEntries(Object.entries(m).filter(([k])=>k.startsWith('route_count_')).map(([k,v])=>[k,v.values.count]));
  }
  results.load.push(run);await checkpoint();
  console.log('LOAD',dataset,vus,enabled?'cache':'no-cache',repeat,Math.round(run.rps)+' rps',run.p95.toFixed(1)+' ms',run.errorRate.toFixed(4));
}
try{
  await checkpoint();
  await startEmulator();
  ctx=await createBenchmarkApp();
  server=ctx.app.listen(18080,'127.0.0.1');
  await new Promise((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject)});
  const dbInfo=await ctx.mongoose.connection.db.command({buildInfo:1});results.versions.mongo=dbInfo.version;
  results.versions.redis=(await ctx.redis.info('server')).match(/redis_version:([^\r\n]+)/)?.[1];
  const identities=await createIdentities(128);
  await fs.writeFile(tokenPath,JSON.stringify({all:identities,tokens:identities.slice(2)}));
  for(const [size,users] of options.datasets){
    const start=performance.now();
    const dataset=await seed(size,users,identities);dataset.seedMs=performance.now()-start;
    results.datasets.push(dataset);console.log('SEEDED',JSON.stringify(dataset));await checkpoint();
    ctx.disableCache(false);
    if(coverageOnly)continue;
    if(mixedOnly){
      const {computeLeaderboard}=await import('../../backend/src/services/leaderboard.service.js');
      await computeLeaderboard();
      for(let repeat=1;repeat<=options.repetitions;repeat++) await runLoad(size,16,true,repeat,identities[2].token,'mixed');
      continue;
    }
    if(queueOnly){ await queueBench(ctx,identities,results,checkpoint,true); continue; }
    if(sustainOnly){
      for(let repeat=1;repeat<=options.repetitions;repeat++) await runLoad(size,options.fixedVus,true,repeat,identities[2].token,'sustain');
      continue;
    }
    results.mongo.push(await databaseBench(ctx,size,options.repetitions));await checkpoint();
    for(let repeat=1;repeat<=options.repetitions;repeat++){
      // Alternate order to reduce systematic warm-machine bias.
      for(const enabled of (repeat%2?[false,true]:[true,false])) await runLoad(size,options.fixedVus,enabled,repeat,identities[2].token);
    }
    if(size===100000&&!productionPerformance){
      for(const vus of options.capacityVus){
        for(let r=1;r<=options.repetitions;r++) await runLoad(size,vus,true,r,identities[2].token,'capacity');
        const current=results.load.filter(x=>x.phase==='capacity'&&x.vus===vus);
        if(current.some(x=>x.errorRate>=.01||x.p95>500))break;
      }
    }
  }
  if(!sustainOnly&&!queueOnly&&!mixedOnly&&!productionPerformance){
  console.log('Starting functional verification');
  const test=await child(process.execPath,[path.join(root,'benchmarks','node_modules','vitest','vitest.mjs'),'run','--config','vitest.config.js'],{BENCH_URL:base,BENCH_TOKENS:tokenPath},path.join(root,'benchmarks'));
  console.log(test.stdout.slice(-2500),test.stderr.slice(-700));
  try{results.automatedTests=JSON.parse(await fs.readFile(path.join(local,'vitest.json'),'utf8'));}catch{results.automatedTests={exitCode:test.code,output:test.stdout.slice(-3000)}}
  await checkpoint();
  if(test.code !== 0) process.exitCode = 1;
  if(!coverageOnly)await queueBench(ctx,identities,results,checkpoint);
  }
} catch(e){results.aborted=e.stack;console.error(e.stack);process.exitCode=1}
finally{
  results.finishedAt=new Date().toISOString();
  await checkpoint();
  if(server)await new Promise(r=>server.close(r));
  if(ctx)await ctx.close();
  if(firebase)firebase.kill();
  await fs.unlink(tokenPath).catch(()=>{});
}
