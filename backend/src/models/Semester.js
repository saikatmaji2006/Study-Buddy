import mongoose from 'mongoose';

const semesterSchema = new mongoose.Schema({
  course: { type: String, required: true, trim: true },
  semester: { type: String, required: true, enum: ['1','2','3','4','5','6','7','8'] },
}, { timestamps: true });
semesterSchema.index({ course: 1, semester: 1 }, { unique: true });

export default mongoose.model('Semester', semesterSchema);
