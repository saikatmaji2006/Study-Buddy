import mongoose from 'mongoose';

const fileSubSchema = new mongoose.Schema(
  {
    cloudinaryOriginalId: {
      type: String,
      default: '',
    },
    downloadUrl: {
      type: String,
      default: '',
    },
    cloudinaryPublicId: {
      type: String,
      default: '',
    },
    previewUrl: {
      type: String,
      default: '',
    },
    filename: {
      type: String,
      required: true,
    },
    mimetype: {
      type: String,
      required: true,
    },
    size: {
      type: Number,
      required: true,
      min: 0,
    },
    deliveryType: { type: String, enum: ['upload', 'authenticated'], default: 'upload' },
    malwareScannedAt: { type: Date, default: null },
    originalFormat: { type: String, default: '' },
    previewFormat: { type: String, default: '' },
    safe: {
      type: Boolean,
      default: false,
    },
  },
  { _id: true }
);

const postSchema = new mongoose.Schema(
  {
    author: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    course: {
      type: String,
      required: true,
      trim: true,
    },
    semester: {
      type: String,
      default: '',
      trim: true,
    },
    year: {
      type: String,
      default: '',
      trim: true,
    },
    session: {
      type: String,
      default: '',
      trim: true,
    },
    subject: {
      type: String,
      required: true,
      trim: true,
    },
    teacher: {
      type: String,
      default: '',
      trim: true,
    },
    description: {
      type: String,
      default: '',
      trim: true,
      maxlength: 2000,
    },
    tags: {
      type: [String],
      default: [],
    },
    files: {
      type: [fileSubSchema],
      default: [],
      validate: {
        validator(val) {
          return val.length <= 10;
        },
        message: 'A post can have at most 10 files.',
      },
    },
    stagedFiles: { type: [mongoose.Schema.Types.Mixed], default: undefined, select: false },
    uploadRequestId: { type: String, select: false },
    uploadFingerprint: { type: String, select: false },
    visible: {
      type: Boolean,
      default: false,
    },
    flagged: {
      type: Boolean,
      default: false,
    },
    thanks: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
    ],
    thanksCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    status: {
      type: String,
      enum: ['processing', 'ready', 'failed'],
      default: 'processing',
    },
  },
  {
    timestamps: true,
  }
);

postSchema.index({ createdAt: -1 });
postSchema.index({ visible: 1, status: 1, createdAt: -1, _id: -1 });
postSchema.index({ course: 1, semester: 1, visible: 1, status: 1, createdAt: -1, _id: -1 });
postSchema.index({ author: 1, createdAt: -1, _id: -1 });
postSchema.index({ status: 1, createdAt: 1 });
postSchema.index({ 'stagedFiles.tempPath': 1 }, { sparse: true });
postSchema.index({ author: 1, uploadRequestId: 1 }, { unique: true, partialFilterExpression: { uploadRequestId: { $type: 'string' } } });
postSchema.index({ tags: 1 });

const Post = mongoose.model('Post', postSchema);
export default Post;
