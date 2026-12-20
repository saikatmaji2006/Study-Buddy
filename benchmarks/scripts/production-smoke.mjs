import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { configure, guard, root, local, sleep } from './env.mjs';
configure();
guard();
const redis = JSON.parse(execFileSync('docker',['inspect','studybuddy-bench-redis'],{encoding:'utf8'}))[0];
if (!redis.State.Running || !redis.NetworkSettings.Ports['6379/tcp'].some(port=>port.HostIp==='127.0.0.1'&&port.HostPort==='16380')) throw Error('Dedicated Redis is required');
const env = {...process.env, NODE_ENV:'production', FRONTEND_URL:'https://studybuddy.example.test', RUN_UPLOAD_WORKER:'false', RUN_LEADERBOARD_CRON:'false'};
delete env.FIREBASE_AUTH_EMULATOR_HOST;
const ports = [18081,18082];
const children = [];
const report = {checks:[],errors:[]};
const request = (port,route) => fetch('http://127.0.0.1:'+port+route,{signal:AbortSignal.timeout(7000)});
async function wait(check,timeout=30000) {
  const end=Date.now()+timeout;
  while(Date.now()<end) {try {if(await check())return;} catch {} await sleep(250);}
  throw Error('Timeout');
}
try {
  for (const port of ports) {
    children.push(spawn(process.execPath,['src/server.js'],{cwd:path.join(root,'backend'),env:{...env,PORT:String(port)},stdio:'ignore',windowsHide:true}));
  }
  await wait(async()=> (await request(ports[0],'/api/ready')).ok && (await request(ports[1],'/api/ready')).ok);
  report.checks.push({test:'Both production-mode API replicas ready',passed:true});
  const statuses=[];
  for(let i=0;i<201;i++) {
    const result=await request(ports[i%2],'/api/posts/global');
    statuses.push(result.status);
    await result.body?.cancel();
  }
  report.checks.push({test:'Distributed rate limit across replicas',allowed:statuses.filter(s=>s===401).length,blocked:statuses.filter(s=>s===429).length,passed:statuses.slice(0,200).every(s=>s===401)&&statuses[200]===429});
  execFileSync('docker',['stop','studybuddy-bench-redis'],{stdio:'ignore'});
  await wait(async()=> (await request(ports[0],'/api/ready')).status===503);
  const blocked=await request(ports[0],'/api/posts/global');
  report.checks.push({test:'Redis outage readiness and fail-closed limiter',status:blocked.status,passed:blocked.status===503});
  execFileSync('docker',['start','studybuddy-bench-redis'],{stdio:'ignore'});
  await wait(async()=> (await request(ports[0],'/api/ready')).ok);
  const recovered=await request(ports[1],'/api/posts/global');
  report.checks.push({test:'Redis reconnect restores API',status:recovered.status,passed:[401,429].includes(recovered.status)});
} catch(error) {report.errors.push(error.message);}
finally {
  for (const child of children) child.kill();
  execFileSync('docker',['start','studybuddy-bench-redis'],{stdio:'ignore'});
  await fs.writeFile(path.join(root,'benchmarks','production-smoke-results.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report));
  if(report.errors.length||report.checks.some(check=>!check.passed))process.exitCode=1;
}
