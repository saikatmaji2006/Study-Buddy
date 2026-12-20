import 'dotenv/config';
import mongoose from 'mongoose';
import connectDB from '../src/config/db.js';
import User from '../src/models/User.js';

const database = process.argv.find(arg => arg.startsWith('--database='))?.slice(11);
const email = process.argv.find(arg => arg.startsWith('--email='))?.slice(8).trim().toLowerCase();
if (!database || !email) throw new Error('Usage: node scripts/bootstrap-admin.js --database=<name> --email=<registered email>');

await connectDB();
try {
  if (mongoose.connection.name !== database) throw new Error('Connected database differs from the requested database');
  const locks = mongoose.connection.collection('administrationlocks');
  try {
    await locks.updateOne({ _id: 'first-admin' }, { $setOnInsert: { revision: 0 } }, { upsert: true });
  } catch (error) { if (error.code !== 11000) throw error; }

  await mongoose.connection.transaction(async session => {
    await locks.updateOne({ _id: 'first-admin' }, { $inc: { revision: 1 } }, { session });
    const account = await User.findOne({ email, deletedAt: null, status: { $ne: 'banned' } }).session(session);
    if (!account || !account.course || !account.semester) throw new Error('Sign in and complete the academic profile first');
    const currentAdmin = await User.findOne({ role: 'admin', status: 'verified', deletedAt: null }).session(session);
    if (currentAdmin) {
      if (currentAdmin._id.equals(account._id)) return;
      throw new Error('An active administrator already exists; use the admin dashboard');
    }
    await User.updateOne({ _id: account._id }, { $set: { role: 'admin', status: 'verified' }, $unset: { statusBeforeBan: '' } }, { session });
  });
  console.log('Administrator access is configured for the selected account.');
} finally {
  await mongoose.disconnect();
}
