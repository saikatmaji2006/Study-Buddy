import mongoose from 'mongoose';

const thanksSchema = new mongoose.Schema(
  {
    post: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Post',
      required: true,
      index: true,
    },
    from: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

thanksSchema.index({ post: 1, from: 1 }, { unique: true });

const Thanks = mongoose.model('Thanks', thanksSchema);
export default Thanks;
