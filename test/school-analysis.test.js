const assert = require('node:assert/strict');
const test = require('node:test');
const {
  getSchoolAnalysisGrade,
  isStudentAbsentFromRecords
} = require('../utils/schoolAnalysis');

test('an explicit zero-mark ABSENT in any relevant subject makes a student absent', () => {
  assert.equal(isStudentAbsentFromRecords([
    { status: 'ABSENT', theoryMarks: 0, practicalMarks: 0 },
    { status: 'PRESENT', theoryMarks: 40, practicalMarks: 0 }
  ], { subjectHasPractical: () => true }), true);

  assert.equal(isStudentAbsentFromRecords([
    { status: 'PRESENT', theoryMarks: 0, practicalMarks: 0 }
  ]), false);
  assert.equal(isStudentAbsentFromRecords([
    { status: 'ABSENT', theoryMarks: 5, practicalMarks: 0 }
  ]), false);
  assert.equal(isStudentAbsentFromRecords([
    { status: 'ABSENT', theoryMarks: 0.000001 }
  ]), true);
  assert.equal(isStudentAbsentFromRecords([
    { subject: 'Required', status: 'PRESENT', theoryMarks: 0 },
    { subject: 'Optional', status: 'ABSENT', theoryMarks: 0 }
  ], {
    isRelevantSubject: subject => subject.subject !== 'Optional'
  }), false);
});

test('school analysis grades use Grade Counter labels without D+', () => {
  assert.deepEqual(
    [4, 3.6, 3.2, 2.8, 2.4, 2, 1.6, 1.59].map(getSchoolAnalysisGrade),
    ['A+', 'A', 'B+', 'B', 'C+', 'C', 'D', 'NG']
  );
});
