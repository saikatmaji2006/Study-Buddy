import { performance } from 'node:perf_hooks';
import { guard } from './env.mjs';
export function stats(values) {
  const sorted=[...values].sort((a,b)=>a-b);
  const quantile=p=>sorted.length?sorted[Math.max(0,Math.ceil(p*sorted.length)-1)]:null;
  return {n:sorted.length,p50:quantile(.5),p95:quantile(.95),p99:quantile(.99),mean:sorted.length?sorted.reduce((a,b)=>a+b,0)/sorted.length:null,min:sorted[0]??null,max:sorted.at(-1)??null};
}
async function timed(fn,n) {
  const values=[];let result;
  for(let i=0;i<n;i++){const start=performance.now();result=await fn();values.push(performance.now()-start)}
  return {latencyMs:stats(values),resultCount:Array.isArray(result)?result.length:null};
}
const pipeline=[
  {$match:{visible:true,status:'ready'}},
  {$group:{_id:'$author',totalThanks:{$sum:'$thanksCount'},totalPosts:{$sum:1}}},
  {$lookup:{from:'users',localField:'_id',foreignField:'_id',as:'author'}},
  {$match:{'author.0':{$exists:true},'author.deletedAt':null}},
  {$sort:{totalThanks:-1,_id:1}},{$limit:50}
];
const summary=explain=>({docsExamined:explain.executionStats.totalDocsExamined,keysExamined:explain.executionStats.totalKeysExamined,
  returned:explain.executionStats.nReturned,serverMs:explain.executionStats.executionTimeMillis,
  winningPlan:explain.queryPlanner.winningPlan});
export async function databaseBench(ctx,size,repeats){
  guard();
  const Post=(await import('../../backend/src/models/Post.js')).default;
  const Leaderboard=(await import('../../backend/src/models/Leaderboard.js')).default;
  const {computeLeaderboard,getLeaderboard}=await import('../../backend/src/services/leaderboard.service.js');
  const filters={global:{visible:true,status:'ready'},personal:{course:'Btech CSE',semester:'3',visible:true,status:'ready'}};
  const output={size,indexes:await Post.collection.indexes(),queries:[],leaderboard:[]};
  for(let r=1;r<=repeats;r++){
    for(const [type,filter] of Object.entries(filters)){
      const find=()=>Post.collection.find(filter).sort({createdAt:-1,_id:-1}).limit(20);
      for(const mode of (r%2?['indexed','natural']:['natural','indexed'])){
        const query=()=>mode==='natural'?find().hint({$natural:1}):find();
        const explain=await query().explain('executionStats');
        const wall=await timed(()=>query().toArray(),10);
        output.queries.push({type,mode,repeat:r,...summary(explain),...wall});
      }
    }
    const computeStart=performance.now();await computeLeaderboard();const computeMs=performance.now()-computeStart;
    const onDemand=await timed(()=>Post.aggregate(pipeline).exec(),5);
    const snapshotDb=await timed(()=>Leaderboard.find().populate('user','name avatar course semester').sort({rank:1}).limit(50).lean(),10);
    await getLeaderboard(50);
    const snapshotRedis=await timed(()=>getLeaderboard(50),10);
    output.leaderboard.push({repeat:r,computeMs,onDemand,snapshotDb,snapshotRedis});
  }
  const explain=await Post.collection.aggregate(pipeline).explain('executionStats');
  output.leaderboardExplain=explain.stages?.map(stage=>({
    stage:Object.keys(stage)[0],nReturned:stage.nReturned,executionTimeMillisEstimate:stage.executionTimeMillisEstimate,
    cursorStats:stage.$cursor?.executionStats?{docsExamined:stage.$cursor.executionStats.totalDocsExamined,keysExamined:stage.$cursor.executionStats.totalKeysExamined}:undefined
  }))||explain.executionStats;
  return output;
}
