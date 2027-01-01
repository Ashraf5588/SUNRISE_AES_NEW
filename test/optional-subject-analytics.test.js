const assert = require('assert');
const {
  getOptionalSubjectRoster,
  prepareOptionalSubjectRecords
} = require('../utils/optionalSubjectAnalytics');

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

const optionalSubjectConfig = {
  forClass: 'Ten',
  newsubject: 'OPT.MATH',
  subjectType: 'optional',
  theory: 100,
  passingMarks: 35
};
const preparedRecords = prepareOptionalSubjectRecords([
  {
    reg: 'REQUIRED-1',
    studentClass: 'Ten',
    section: 'KARNALI',
    subject: 'ENGLISH',
    academicYear: '2083',
    terminal: 'FIRST',
    theorymarks: 70
  },
  {
    reg: 'OPT-1',
    studentClass: '10',
    section: 'KARNALI',
    subject: 'OPT.MATH',
    academicYear: '2083',
    terminal: 'FIRST',
    theorymarks: 82
  },
  {
    reg: 'NOT-ASSIGNED',
    studentClass: 'Ten',
    section: 'KARNALI',
    subject: 'OPT.MATH',
    academicYear: '2083',
    terminal: 'FIRST',
    theorymarks: 95
  },
  {
    reg: 'OPT-2',
    studentClass: 'Ten',
    section: 'KARNALI',
    subject: 'OPT.MATH',
    academicYear: '2083',
    terminal: 'FIRST',
    theorymarks: 0.000001
  }
], [optionalSubjectConfig], [
  {
    reg: 'OPT-1',
    studentClass: 'Ten',
    section: 'KARNALI',
    academicYear: '2083',
    optionalSubjects: ['OPT.MATH']
  },
  {
    reg: 'OPT-2',
    studentClass: 'Ten',
    section: 'KARNALI',
    academicYear: '2083',
    optionalSubjects: ['OPT.MATH']
  },
  {
    reg: 'OPT-3',
    studentClass: 'Ten',
    section: 'KARNALI',
    academicYear: '2083',
    optionalSubjects: ['OPT.MATH']
  },
  {
    reg: 'OTHER-YEAR',
    studentClass: 'Ten',
    section: 'KARNALI',
    academicYear: '2082',
    optionalSubjects: ['OPT.MATH']
  }
]);

const preparedOptionalRecords = preparedRecords.filter(record => record.subject === 'OPT.MATH');
assert.deepStrictEqual(
  preparedOptionalRecords.map(record => record.reg).sort(),
  ['OPT-1', 'OPT-3']
);
assert.strictEqual(preparedOptionalRecords.find(record => record.reg === 'OPT-3').theorymarks, 0);
assert.strictEqual(preparedRecords.find(record => record.reg === 'REQUIRED-1').theorymarks, 70);

const missingOptionalRecord = prepareOptionalSubjectRecords([
  {
    reg: 'REQUIRED-ONLY',
    studentClass: 'Ten',
    section: 'KARNALI',
    subject: 'ENGLISH',
    academicYear: '2083',
    terminal: 'SECOND',
    theorymarks: 70
  }
], [optionalSubjectConfig], [{
  reg: 'ASSIGNED-NO-MARK',
  studentClass: 'Ten',
  section: 'KARNALI',
  academicYear: '2083',
  optionalSubjects: ['OPT.MATH']
}]);
assert.strictEqual(
  missingOptionalRecord.find(record => record.subject === 'OPT.MATH').theorymarks,
  0
);

console.log('Optional-subject roster analytics tests passed.');
