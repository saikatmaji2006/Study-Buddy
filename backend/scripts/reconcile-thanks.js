import 'dotenv/config';
import mongoose from 'mongoose';
import Post from '../src/models/Post.js';
import User from '../src/models/User.js';
import Thanks from '../src/models/Thanks.js';
import connectDB from '../src/config/db.js';

const apply = process.argv.includes('--apply');
const expectedDatabase = process.argv.find(arg => arg.startsWith('--database='))?.slice(11);
if (!expectedDatabase) throw new Error('Specify --database=<database name>');
await connectDB();
try {
  if (mongoose.connection.name !== expectedDatabase) throw new Error('Connected database differs from requested database');
  const totals = new Map();
  const summary = { mode: apply ? 'apply' : 'dry-run', posts: 0, postCountMismatches: 0, relationMismatches: 0, userCountMismatches: 0, orphanRelations: 0 };
  for await (const post of Post.find().select('author thanks thanksCount').lean().cursor()) {
    summary.posts++;
    const unique = [...new Set((post.thanks || []).map(String))].sort();
    const relations = (await Thanks.find({ post: post._id }).select('from').lean()).map(row => String(row.from)).sort();
    const countMismatch = post.thanksCount !== unique.length || (post.thanks || []).length !== unique.length;
    const relationMismatch = JSON.stringify(unique) !== JSON.stringify(relations);
    if (countMismatch) summary.postCountMismatches++;
    if (relationMismatch) summary.relationMismatches++;
    totals.set(String(post.author), (totals.get(String(post.author)) || 0) + unique.length);
    if (apply && (countMismatch || relationMismatch)) {
      await mongoose.connection.transaction(async session => {
        await Post.updateOne({ _id: post._id }, { thanks: unique, thanksCount: unique.length }, { session });
        await Thanks.deleteMany({ post: post._id }, { session });
        if (unique.length) await Thanks.insertMany(unique.map(from => ({ post: post._id, from })), { session });
      });
    }
  }
  for await (const user of User.find().select('thanksCount').lean().cursor()) {
    const count = totals.get(String(user._id)) || 0;
    if (user.thanksCount !== count) {
      summary.userCountMismatches++;
      if (apply) await User.updateOne({ _id: user._id }, { thanksCount: count });
    }
  }
  const orphans = Thanks.aggregate([
    { $lookup: { from: 'posts', localField: 'post', foreignField: '_id', as: 'postRecord' } },
    { $match: { 'postRecord.0': { $exists: false } } }, { $project: { _id: 1 } },
  ]).cursor();
  for await (const row of orphans) {
    summary.orphanRelations++;
    if (apply) await Thanks.deleteOne({ _id: row._id });
  }
  console.log(JSON.stringify(summary, null, 2));
} finally {
  await mongoose.disconnect();
}
