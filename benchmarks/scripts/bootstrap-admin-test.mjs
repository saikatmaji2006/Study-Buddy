import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { root, requireBackend } from './env.mjs';
const mongo=JSON.parse(execFileSync('docker',['inspect','studybuddy-bench-mongo'],{encoding:'utf8'}))[0];
if(!mongo.State.Running||!mongo.NetworkSettings.Ports['27017/tcp'].some(port=>port.HostIp==='127.0.0.1'&&port.HostPort==='17018'))throw Error('Dedicated MongoDB required');
const database='studybuddy_bootstrap_smoke';
const uri='mongodb://127.0.0.1:17018/'+database+'?directConnection=true';
const mongoose=requireBackend('mongoose');
const report={checks:[],errors:[]};
const uids=['bootstrap-fixture-1','bootstrap-fixture-2'];
let users;
try{
  await mongoose.connect(uri,{serverSelectionTimeoutMS:5000});
  users=mongoose.connection.db.collection('users');
  await users.deleteMany({uid:{$in:uids}});
  await users.insertMany([1,2].map(i=>({uid:'bootstrap-fixture-'+i,email:'bootstrap-'+i+'@example.test',name:'Synthetic student '+i,course:'Btech CSE',semester:'1',role:'student',status:'pending',deletedAt:null})));
  const run=i=>spawnSync(process.execPath,['scripts/bootstrap-admin.js','--database='+database,'--email=bootstrap-'+i+'@example.test'],{cwd:path.join(root,'backend'),env:{...process.env,MONGODB_URI:uri,NODE_ENV:'test'},encoding:'utf8',timeout:30000,windowsHide:true});
  const first=run(1);
  const admin=await users.findOne({uid:uids[0]});
  report.checks.push({test:'First registered administrator created',passed:first.status===0&&admin.role==='admin'&&admin.status==='verified'});
  const replay=run(1);
  report.checks.push({test:'First-admin bootstrap replay is idempotent',passed:replay.status===0});
  const second=run(2);
  const count=await users.countDocuments({role:'admin',status:'verified',deletedAt:null});
  report.checks.push({test:'Second bootstrap denied when administrator exists',activeAdmins:count,passed:second.status!==0&&count===1});
}catch(error){report.errors.push(error.message)}
finally{
  if(users)await users.deleteMany({uid:{$in:uids}});
  await mongoose.disconnect();
  await fs.writeFile(path.join(root,'benchmarks','bootstrap-admin-results.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report));
  if(report.errors.length||report.checks.length!==3||report.checks.some(check=>!check.passed))process.exitCode=1;
}
