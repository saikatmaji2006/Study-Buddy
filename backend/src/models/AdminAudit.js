import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  target: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  action: { type: String, enum: ['verify','unverify','suspend','restore','role','remove'], required: true },
  previousRole: String,
  previousStatus: String,
  currentRole: String,
  currentStatus: String,
}, { timestamps: true });
schema.index({ target: 1, createdAt: -1 });
schema.index({ actor: 1, createdAt: -1 });
export default mongoose.model('AdminAudit',schema);
