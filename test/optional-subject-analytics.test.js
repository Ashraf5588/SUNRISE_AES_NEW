const assert = require('assert');
const { getOptionalSubjectRoster } = require('../utils/optionalSubjectAnalytics');

const assignedStudents = Array.from({ length: 18 }, (_, index) => ({
  reg: `OPT-${index + 1}`,
  studentClass: 'Ten',
  section: 'KARNALI',
  optionalSubjects: ['OPT.MATH']
}));
const assignments = [
  ...assignedStudents,
  {
    reg: 'OTHER-SUBJECT',
    studentClass: 'Ten',
    section: 'KARNALI',
    optionalSubjects: ['ENV.SCIENCE']
  },
  {
    reg: 'OTHER-SECTION',
    studentClass: 'Ten',
    section: 'BAGMATI',
    optionalSubjects: ['OPT.MATH']
  },
  {
    reg: 'OTHER-CLASS',
    studentClass: 'Nine',
    section: 'KARNALI',
    optionalSubjects: ['OPT.MATH']
  }
];

const roster = getOptionalSubjectRoster(assignments, {
  studentClass: '10',
  section: 'KARNALI',
  subjectName: 'opt.math'
});

assert.strictEqual(roster.length, 18);
assert.deepStrictEqual(
  new Set(roster.map(student => student.reg)),
  new Set(assignedStudents.map(student => student.reg))
);

console.log('Optional-subject roster analytics tests passed.');
