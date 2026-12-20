import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { readFileSync } from 'node:fs';
const root = process.env.BENCH_URL;
if (root !== 'http://127.0.0.1:18080') throw new Error('Run via isolated benchmark runner');
const tokens = JSON.parse(readFileSync(process.env.BENCH_TOKENS,'utf8')).all;
const api = request(root);
const auth = i => 'Bearer '+tokens[i].token;
describe('API authorization and validation', () => {
  it('rejects anonymous feed and admin access',async()=>{
    await api.get('/api/posts/global').expect(401);
    await api.get('/api/admin/users').expect(401);
  });
  it('rejects non-admin account management',async()=>{
    await api.get('/api/admin/users').set('Authorization',auth(2)).expect(403);
  });
  it('allows verified authenticated student feed',async()=>{
    const res=await api.get('/api/posts/global?limit=5').set('Authorization',auth(2)).expect(200);
    expect(res.body.posts).toHaveLength(5);
    expect(res.body.posts.every(p=>p.visible&&p.status==='ready')).toBe(true);
  });
  it('isolates page sizes in warm cache',async()=>{
    for(const limit of [1,5,2,5]){
      const res=await api.get('/api/posts/global?page=1&limit='+limit).set('Authorization',auth(2)).expect(200);
      expect(res.body.posts).toHaveLength(limit);
      expect(res.body.pagination.limit).toBe(limit);
    }
  });
  it('rejects invalid pagination, profile, object ID and unsupported file',async()=>{
    await api.get('/api/posts/global?limit=51').set('Authorization',auth(2)).expect(400);
    await api.put('/api/auth/profile').set('Authorization',auth(2)).send({name:''}).expect(400);
    await api.get('/api/posts/no-id').set('Authorization',auth(2)).expect(400);
    await api.post('/api/posts/upload').set('Authorization',auth(2)).set('X-Forwarded-For','127.0.0.10').field('course','Btech CSE').field('semester','3').field('subject','Invalid').attach('files',Buffer.from('text'),{filename:'bad.txt',contentType:'text/plain'}).expect(400);
  });
  it('pending account cannot upload',async()=>{
    await api.post('/api/posts/upload').set('Authorization',auth(1)).set('X-Forwarded-For','127.0.0.11').expect(403);
  });
  it('rejects invalid admin filter',async()=>{
    await api.get('/api/admin/users?role=owner').set('Authorization',auth(0)).expect(400);
  });
  it('does not disclose an unpublished note to an unrelated student',async()=>{
    const id=(1000000).toString(16).padStart(24,'0');
    await api.get('/api/posts/'+id).set('Authorization',auth(2)).expect(404);
    await api.post('/api/posts/'+id+'/thanks').set('Authorization',auth(2)).expect(404);
  });
  it('rejects a malformed bearer token',async()=>{
    await api.get('/api/posts/global').set('Authorization','Bearer invalid-benchmark-token').expect(401);
  });
  it('rejects oversized multipart uploads',async()=>{
    await api.post('/api/posts/upload').set('Authorization',auth(2))
      .set('X-Forwarded-For','127.0.0.12')
      .field('course','Btech CSE').field('semester','3').field('subject','Oversized')
      .attach('files',Buffer.alloc(10*1024*1024+1),{filename:'oversized.pdf',contentType:'application/pdf'})
      .expect(400);
  });
  it('enforces the original route-level 10 uploads per minute limit',async()=>{
    const make=()=>api.post('/api/posts/upload').set('Authorization',auth(2)).set('X-Forwarded-For','127.0.0.13');
    for(let i=0;i<10;i++) await make().expect(400);
    await make().expect(429);
  });
  it('rejects a spoofed PNG and invalid notification pagination', async () => {
    await api.post('/api/posts/upload').set('Authorization',auth(2)).set('X-Forwarded-For','127.0.0.14')
      .field('course','Btech CSE').field('semester','3').field('subject','Spoofed')
      .attach('files',Buffer.from('not an image'),{filename:'fake.png',contentType:'image/png'}).expect(400);
    await api.get('/api/notifications?limit=500').set('Authorization',auth(2)).expect(400);
    await api.put('/api/notifications/not-an-id/read').set('Authorization',auth(2)).expect(400);
  });
  it('handles concurrent idempotent Thanks writes without lost counts', async () => {
    const response = await api.get('/api/posts/global?limit=1').set('Authorization',auth(2)).expect(200);
    const id = response.body.posts[0]._id;
    const route = '/api/posts/'+id+'/thanks';
    const users = [2,3,4,5,6];
    await Promise.all(users.map(i => api.delete(route).set('Authorization',auth(i)).expect(200)));
    const initial = (await api.get('/api/posts/'+id).set('Authorization',auth(2)).expect(200)).body.post;
    await Promise.all(users.flatMap(i => [api.put(route).set('Authorization',auth(i)).expect(200), api.put(route).set('Authorization',auth(i)).expect(200)]));
    const updated = (await api.get('/api/posts/'+id).set('Authorization',auth(2)).expect(200)).body.post;
    expect(updated.thanksCount).toBe(initial.thanksCount + users.length);
    expect(updated.thanksCount).toBe(updated.thanks.length);
    const cached = (await api.get('/api/posts/global?limit=1').set('Authorization',auth(2)).expect(200)).body.posts[0];
    expect(cached.thanksCount).toBe(updated.thanksCount);
    await Promise.all(users.map(i => api.delete(route).set('Authorization',auth(i)).expect(200)));
    const final = (await api.get('/api/posts/'+id).set('Authorization',auth(2)).expect(200)).body.post;
    expect(final.thanksCount).toBe(initial.thanksCount);
  });
  it('validates admin post pagination and completes the account lifecycle', async () => {
    const h = auth(0);
    await api.get('/api/admin/posts?limit=50&page=1').set('Authorization',h).expect(200);
    await api.get('/api/admin/posts?limit=100').set('Authorization',h).expect(400);
    const pending = (await api.get('/api/admin/users?status=pending').set('Authorization',h).expect(200)).body.users.find(u=>u.email===tokens[1].email);
    const route = '/api/admin/users/'+pending._id;
    await api.put(route+'/verify').set('Authorization',h).expect(200);
    await api.put(route+'/role').set('Authorization',h).send({role:'admin'}).expect(200);
    await api.get('/api/admin/users').set('Authorization',auth(1)).expect(200);
    await api.put(route+'/role').set('Authorization',h).send({role:'student'}).expect(200);
    await api.get('/api/admin/users').set('Authorization',auth(1)).expect(403);
    await api.put(route+'/ban').set('Authorization',h).expect(200);
    await api.get('/api/posts/global').set('Authorization',auth(1)).expect(403);
    await api.put(route+'/restore').set('Authorization',h).expect(200);
    await api.delete(route).set('Authorization',h).expect(200);
    await api.get('/api/posts/global').set('Authorization',auth(1)).expect(403);
  });
  it('seeds the fixed Btech CSE semester catalog and rejects unsupported registration choices', async () => {
    const catalog = (await api.get('/api/auth/semesters').expect(200)).body.semesters;
    expect(catalog).toEqual(Array.from({length:8},(_,i)=>({course:'Btech CSE',semester:String(i+1)})));
    await api.post('/api/auth/register').set('Authorization',auth(7)).send({name:'Student',course:'Other',semester:'1'}).expect(400);
    await api.post('/api/auth/register').set('Authorization',auth(7)).send({name:'Student',course:'Btech CSE',semester:'9'}).expect(400);
    const registered = await api.post('/api/auth/register').set('Authorization',auth(7)).send({name:'Student',course:'Btech CSE',semester:'8'}).expect(200);
    expect(registered.body.user.semester).toBe('8');
  });
  it('For You matches the authenticated course and semester; Global includes other semesters', async () => {
    const profile = (await api.get('/api/auth/me').set('Authorization',auth(2)).expect(200)).body.user;
    const personal = (await api.get('/api/posts/for-you?limit=20').set('Authorization',auth(2)).expect(200)).body.posts;
    expect(personal.length).toBeGreaterThan(0);
    expect(personal.every(p=>p.course===profile.course&&p.semester===profile.semester)).toBe(true);
    const global = (await api.get('/api/posts/global?limit=20').set('Authorization',auth(2)).expect(200)).body.posts;
    expect(global.some(p=>p.semester!==profile.semester)).toBe(true);
    const other = (await api.get('/api/posts/for-you?limit=20').set('Authorization',auth(3)).expect(200)).body.posts;
    expect(other.length).toBeGreaterThan(0);
    expect(other.every(p=>p.semester!==profile.semester)).toBe(true);
  });
  it('updates the leaderboard immediately after both giving and removing Thanks', async () => {
    const global = (await api.get('/api/posts/global?limit=50').set('Authorization',auth(2)).expect(200)).body.posts;
    const initial = (await api.get('/api/leaderboard').set('Authorization',auth(2)).expect(200)).body.leaderboard;
    const post = global.find(p=>initial.some(row=>row.user?._id===p.author?._id));
    expect(post).toBeTruthy();
    const route='/api/posts/'+post._id+'/thanks';
    await api.delete(route).set('Authorization',auth(2)).expect(200);
    const before = (await api.get('/api/leaderboard').set('Authorization',auth(2)).expect(200)).body.leaderboard.find(row=>row.user?._id===post.author._id);
    await api.put(route).set('Authorization',auth(2)).expect(200);
    const after = (await api.get('/api/leaderboard').set('Authorization',auth(2)).expect(200)).body.leaderboard.find(row=>row.user?._id===post.author._id);
    expect(after.thanksCount).toBe(before.thanksCount+1);
    await api.delete(route).set('Authorization',auth(2)).expect(200);
    const removed = (await api.get('/api/leaderboard').set('Authorization',auth(2)).expect(200)).body.leaderboard.find(row=>row.user?._id===post.author._id);
    expect(removed.thanksCount).toBe(before.thanksCount);
  });
});
