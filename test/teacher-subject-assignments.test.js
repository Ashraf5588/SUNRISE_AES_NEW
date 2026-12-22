const assert = require('assert');
const {
  buildTeacherSubjectAssignmentIndex,
  getTeacherNamesForSubject
} = require('../utils/teacherSubjectAssignments');

const normalize = value => String(value || '').trim().toLowerCase();
const teachers = [
  {
    teacherName: 'Ram',
    allowedSubjects: [
      { studentClass: '3', section: 'Crimson', subject: 'Science' },
      { studentClass: 'Three', section: 'Crimson', subject: 'Science' }
    ]
  },
  {
    teacherName: 'Shyam',
    allowedSubjects: [
      { studentClass: 'Three', section: 'Lophophorus', subject: 'Science' }
    ]
  }
];
const index = buildTeacherSubjectAssignmentIndex(
  teachers,
  value => normalize(value).replace('3', 'three'),
  normalize
);

assert.deepStrictEqual(getTeacherNamesForSubject(index, {
  studentClass: 'Three',
  subject: 'SCIENCE',
  section: 'Crimson',
  allSections: false,
  normalizeClass: value => normalize(value).replace('3', 'three'),
  normalizeSubject: normalize
}), ['Ram']);
assert.deepStrictEqual(getTeacherNamesForSubject(index, {
  studentClass: 'Three',
  subject: 'Science',
  section: 'All Sections',
  allSections: true,
  normalizeClass: value => normalize(value).replace('3', 'three'),
  normalizeSubject: normalize
}), ['Ram', 'Shyam']);

console.log('Teacher subject-assignment tests passed.');
