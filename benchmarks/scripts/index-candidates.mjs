import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { configure, guard, requireBackend, root, mongoUri } from './env.mjs';
import { seed } from './seed.mjs';
import { stats } from './mongo.mjs';
configure();guard();
const container=JSON.parse(execFileSync('docker',['inspect','studybuddy-bench-mongo'],{encoding:'utf8'}))[0];
if(!container.State.Running||!container.NetworkSettings.Ports['27017/tcp']?.some(p=>p.HostIp==='127.0.0.1'&&p.HostPort==='17018'))throw Error('Dedicated MongoDB benchmark container is required');
const mongoose=requireBackend('mongoose');
const Post=(await import('../../backend/src/models/Post.js')).default;
const candidates=[
 {type:'global',filter:{visible:true,status:'ready'},index:{visible:1,status:1,createdAt:-1,_id:-1},name:'bench_global_feed'},
 {type:'personal',filter:{course:'Btech CSE',semester:'3',visible:true,status:'ready'},index:{course:1,semester:1,visible:1,status:1,createdAt:-1,_id:-1},name:'bench_academic_feed'}
];
const rows=[];
try {
 await mongoose.connect(mongoUri,{maxPoolSize:10});
 await seed(100000,5000,[]);
 for(const c of candidates){
   // Existing schema indexes are untouched. Candidate exists only on the isolated DB.
   await Post.collection.createIndex(c.index,{name:c.name});
   for(let repeat=1;repeat<=3;repeat++){
     const query=()=>Post.collection.find(c.filter).sort({createdAt:-1,_id:-1}).limit(20).hint(c.name);
     const explanation=await query().explain('executionStats'), times=[];
     for(let i=0;i<10;i++){
       const start=performance.now();await query().toArray();times.push(performance.now()-start);
     }
     rows.push({type:c.type,repeat,index:c.index,docsExamined:explanation.executionStats.totalDocsExamined,
       keysExamined:explanation.executionStats.totalKeysExamined,returned:explanation.executionStats.nReturned,latencyMs:stats(times)});
   }
   await Post.collection.dropIndex(c.name);
 }
 console.log(JSON.stringify(rows.map(x=>({type:x.type,repeat:x.repeat,docsExamined:x.docsExamined,p50:x.latencyMs.p50}))));
}finally{
 await fs.writeFile(path.join(root,'benchmarks','candidate-index-results.json'),JSON.stringify(rows,null,2));
 await mongoose.disconnect();
}
