import Semester from '../models/Semester.js';

export const DEFAULT_COURSE = 'Btech CSE';
export const canonicalCourse = course => /^b[.\s]*tech[.\s]*cse$/i.test(course || '') ? DEFAULT_COURSE : course;

let initialization;
export const seedSemesters = () => {
  if (!initialization) {
    initialization = (async () => {
      await Semester.init();
      await Semester.bulkWrite(Array.from({ length: 8 }, (_, index) => {
        const semester = String(index + 1);
        return { updateOne: { filter: { course: DEFAULT_COURSE, semester }, update: { $setOnInsert: { course: DEFAULT_COURSE, semester } }, upsert: true } };
      }));
    })().catch(error => { initialization = null; throw error; });
  }
  return initialization;
};

export const getSemesters = async () => {
  await seedSemesters();
  return Semester.find().select('course semester -_id').sort({ course: 1, semester: 1 }).lean();
};

export const validAcademicPair = async (course, semester) => {
  await seedSemesters();
  return Boolean(await Semester.exists({ course: canonicalCourse(course), semester: String(semester) }));
};
