import fs from 'node:fs/promises';
import path from 'node:path';
import https from 'node:https';
import { execFileSync, spawn } from 'node:child_process';
import { configure, guard, root, local, sleep } from './env.mjs';
configure();
guard();
const inspect = name => JSON.parse(execFileSync('docker',['inspect',name],{encoding:'utf8'}))[0];
const mongo = inspect('studybuddy-bench-mongo');
const redis = inspect('studybuddy-bench-redis');
for (const [container,port] of [[mongo,'17018'],[redis,'16380']]) {
  if (!container.State.Running || !Object.values(container.NetworkSettings.Ports).flat().some(p=>p?.HostIp==='127.0.0.1'&&p.HostPort===port)) throw Error('Dedicated benchmark services required');
}
const network=Object.keys(mongo.NetworkSettings.Networks).find(name=>redis.NetworkSettings.Networks[name]);
if (!network || !network.includes('benchmarks')) throw Error('Dedicated benchmark network required');
const project='studybuddy-deploy-smoke';
const report={checks:[],errors:[]};
const directory=await fs.mkdtemp(path.join(local,'deployment-smoke-'));
const config=path.join(directory,'compose.yml');
const secrets=path.join(directory,'backend.env');
const posix=value=>value.replaceAll('\\','/');
const env={...process.env,APP_DOMAIN:'localhost',VITE_FIREBASE_API_KEY:'demo-key',
  VITE_FIREBASE_AUTH_DOMAIN:'demo-studybuddy-benchmark.firebaseapp.com',VITE_FIREBASE_PROJECT_ID:'demo-studybuddy-benchmark',
  VITE_FIREBASE_STORAGE_BUCKET:'demo-studybuddy-benchmark.appspot.com',VITE_FIREBASE_MESSAGING_SENDER_ID:'123456789',VITE_FIREBASE_APP_ID:'1:123456789:web:demo'};
delete env.FIREBASE_AUTH_EMULATOR_HOST;
const backendEnv={
  NODE_ENV:'production',MONGODB_URI:'mongodb://studybuddy-bench-mongo:27017/studybuddy_deployment_smoke?directConnection=true',
  REDIS_URL:'redis://studybuddy-bench-redis:6379/9',FIREBASE_SERVICE_ACCOUNT_JSON:process.env.FIREBASE_SERVICE_ACCOUNT_JSON,
  CLOUD_NAME:'benchmark-local',CLOUD_KEY:'bench-only',CLOUD_SECRET:'bench-only',AUTO_APPROVE_SAFE_POSTS:'true',
};
await fs.writeFile(secrets,Object.entries(backendEnv).map(([key,value])=>key+'='+value).join('\n'));
const quote=value=>JSON.stringify(posix(value));
let yaml=await fs.readFile(path.join(root,'compose.production.yml'),'utf8');
yaml=yaml.replace('context: ./frontend','context: '+quote(path.join(root,'frontend')))
  .replaceAll('build: ./backend','build: '+quote(path.join(root,'backend')))
  .replaceAll('env_file: ./backend/.env','env_file: '+quote(secrets))
  .replace("'80:80'","'127.0.0.1:18081:80'").replace("'443:443'","'127.0.0.1:18443:443'")
  .replaceAll('    build: '+quote(path.join(root,'backend')),'    networks: [default, benchmark]\n    build: '+quote(path.join(root,'backend')));
yaml+='\nnetworks:\n  benchmark:\n    external: true\n    name: '+JSON.stringify(network)+'\n';
await fs.writeFile(config,yaml);
const compose=(args)=>new Promise((resolve,reject)=>{
  const child=spawn('docker',['compose','-p',project,'-f',config,...args],{env,stdio:'inherit',windowsHide:true});
  child.once('error',reject);
  child.once('close',code=>code===0?resolve():reject(Error('Compose command failed with exit '+code)));
});
function request(route){
  return new Promise((resolve,reject)=>{
    const req=https.get({hostname:'127.0.0.1',port:18443,servername:'localhost',headers:{Host:'localhost'},path:route,
      // Caddy uses its local development CA only for this isolated localhost test.
      rejectUnauthorized:false,timeout:10000},res=>{
      const chunks=[];res.on('data',part=>chunks.push(part));res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks).toString('utf8')}));
    });
    req.on('error',reject);req.on('timeout',()=>req.destroy(Error('Timeout')));
  });
}
try{
  await compose(['up','-d','--build','--wait','--wait-timeout','300']);
  let home;
  for(let i=0;i<30;i++){try{home=await request('/');if(home.status===200)break}catch{}await sleep(1000)}
  if(!home?.body)throw Error('Web gateway unavailable');
  report.checks.push({test:'HTTPS frontend',status:home.status,passed:home.status===200&&home.body.includes('id="root"')});
  const route=await request('/posts/synthetic-demo');
  report.checks.push({test:'SPA route fallback',status:route.status,passed:route.status===200&&route.body.includes('id="root"')});
  const asset=home.body.match(/src="(\/assets\/[^"]+)"/)?.[1];
  if(!asset)throw Error('Frontend asset missing');
  const assetResponse=await request(asset);
  report.checks.push({test:'Immutable frontend assets',status:assetResponse.status,passed:assetResponse.status===200&&assetResponse.headers['cache-control']?.includes('immutable')});
  const ready=await request('/api/ready');
  report.checks.push({test:'API readiness through HTTPS reverse proxy',status:ready.status,passed:ready.status===200&&JSON.parse(ready.body).status==='ready'});
  const catalog=await request('/api/auth/semesters');
  report.checks.push({test:'Seeded semester catalog through gateway',status:catalog.status,passed:catalog.status===200&&JSON.parse(catalog.body).semesters.length===8});
  const unauthorized=await request('/api/posts/global');
  report.checks.push({test:'Protected API rejects anonymous request',status:unauthorized.status,passed:unauthorized.status===401});
  const missing=await request('/api/nonexistent');
  report.checks.push({test:'API errors stay JSON',status:missing.status,passed:missing.status===404&&missing.headers['content-type'].includes('application/json')});
}catch(error){report.errors.push(error.message)}
finally{
  try{await compose(['down','--volumes'])}catch(error){report.errors.push(error.message)}
  await fs.unlink(secrets).catch(()=>{});
  await fs.unlink(config).catch(()=>{});
  await fs.rmdir(directory).catch(()=>{});
  await fs.writeFile(path.join(root,'benchmarks','deployment-smoke-results.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report));
  if(report.errors.length||report.checks.length!==7||report.checks.some(c=>!c.passed))process.exitCode=1;
}
