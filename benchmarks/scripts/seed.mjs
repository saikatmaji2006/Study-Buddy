import { requireBackend, emulator, guard } from './env.mjs';
const mongoose = requireBackend('mongoose');
const oid = number => new mongoose.Types.ObjectId(number.toString(16).padStart(24,'0'));

export async function createIdentities(count=128) {
  guard();
  const identities = [];
  for (let start = 0; start < count; start += 16) {
    const batch = Array.from({length:Math.min(16,count-start)},(_,i)=>start+i);
    const items = await Promise.all(batch.map(async i => {
      const email = 'benchmark-' + i + '@example.test';
      const data = { email, password:'local-only-benchmark-password', returnSecureToken:true };
      const api = emulator + '/identitytoolkit.googleapis.com/v1/accounts:';
      let response = await fetch(api + 'signUp?key=bench-only', {method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
      if (!response.ok) response = await fetch(api + 'signInWithPassword?key=bench-only',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
      if (!response.ok) throw new Error('Emulator auth setup failed ' + response.status);
      const result = await response.json();
      return { token:result.idToken, uid:result.localId, email, index:i };
    }));
    identities.push(...items);
  }
  return identities;
}

export async function seed(postsCount, usersCount, identities) {
  guard();
  const User = (await import('../../backend/src/models/User.js')).default;
  const Post = (await import('../../backend/src/models/Post.js')).default;
  const models = [User, Post, ...(await Promise.all(['Thanks','Leaderboard','Notification','AdminAudit'].map(async n=>(await import('../../backend/src/models/'+n+'.js')).default)))];
  for (const model of models) await model.init();
  for (const model of models) await model.deleteMany({});
  const users = Array.from({length:usersCount},(_,i)=>({
    _id:oid(i+1), uid:identities[i]?.uid || 'synthetic-'+i,
    email:identities[i]?.email || 'synthetic-'+i+'@example.test',
    name:'Synthetic user '+i, role:i===0?'admin':'student',
    status:i===1?'pending':'verified', section:'S'+String(i%20).padStart(2,'0'), course:'Btech CSE',
    semester:String(i%8+1), year:String(Math.ceil((i%8+1)/2)), session:'2025-2026', thanksCount:0, bookmarks:[],
    createdAt:new Date('2025-01-01T00:00:00Z'), updatedAt:new Date('2025-01-01T00:00:00Z'), deletedAt:null
  }));
  await User.collection.insertMany(users,{ordered:true});
  const date=Date.parse('2025-01-01T00:00:00Z');
  for (let start=0;start<postsCount;start+=1000) {
    const batch=Array.from({length:Math.min(1000, postsCount-start)},(_,j)=>{
      const i=start+j, author=i%usersCount, votes=i%10;
      return {
        _id:oid(1000000+i), author:users[author]._id, section:users[author].section,
        course:'Btech CSE', semester:users[author].semester, year:users[author].year, session:'2025-2026',
        subject:['Algorithms','Databases','Networking','Operating Systems'][Math.floor(i/20)%4]+' '+i,
        teacher:'Instructor '+(i%40), description:'Synthetic academic notes '+i+' '+ 'StudyBuddy benchmark material. '.repeat(4),
        tags:['notes','synthetic'], files:[{_id:oid(2000000+i),filename:'note-'+i+'.pdf',mimetype:'application/pdf',size:4096,
          downloadUrl:'http://127.0.0.1:18080/synthetic/'+i, previewUrl:'http://127.0.0.1:18080/synthetic/'+i, safe:true}],
        visible:i%10!==0, status:'ready', flagged:false,
        thanksCount:votes, thanks:Array.from({length:votes},(_,k)=>users[(author+k+1)%usersCount]._id),
        createdAt:new Date(date+i*1000), updatedAt:new Date(date+i*1000)
      };
    });
    await Post.collection.insertMany(batch,{ordered:true});
  }
  return {posts:await Post.countDocuments(),users:await User.countDocuments(),visible:await Post.countDocuments({visible:true,status:'ready'}),semesters:8};
}
