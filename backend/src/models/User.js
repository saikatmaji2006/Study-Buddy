import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    uid: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    avatar: {
      type: String,
      default: '',
    },
    role: {
      type: String,
      enum: ['student', 'admin'],
      default: 'student',
    },
    status: {
      type: String,
      enum: ['pending', 'verified', 'banned'],
      default: 'pending',
    },
    statusBeforeBan: {
      type: String,
      enum: ['pending', 'verified'],
    },
    deletedAt: {
      type: Date,
      default: null,
      index: true,
    },
    course: {
      type: String,
      trim: true,
      default: '',
    },
    semester: {
      type: String,
      trim: true,
      default: '',
    },
    year: {
      type: String,
      trim: true,
      default: '',
    },
    session: {
      type: String,
      trim: true,
      default: '',
    },
    bookmarks: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Post',
    }],
    thanksCount: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
  }
);

userSchema.index({ course: 1, semester: 1 });
userSchema.index({ role: 1, status: 1 });

const User = mongoose.model('User', userSchema);
export default User;
