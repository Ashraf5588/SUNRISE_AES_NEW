const assert = require('node:assert/strict');
const test = require('node:test');
const {
  getSchoolAnalysisGrade,
  isStudentAbsentFromRecords
} = require('../utils/schoolAnalysis');

test('only explicitly absent zero-mark subjects make a student absent', () => {
  assert.equal(isStudentAbsentFromRecords([
    { status: 'ABSENT', theoryMarks: 0, practicalMarks: 0 },
    { status: 'ABSENT', theoryMarks: 0.000001, practicalMarks: 0 }
  ], { subjectHasPractical: () => true }), true);

  assert.equal(isStudentAbsentFromRecords([
    { status: 'PRESENT', theoryMarks: 0, practicalMarks: 0 }
  ]), false);
  assert.equal(isStudentAbsentFromRecords([
    { status: 'ABSENT', theoryMarks: 5, practicalMarks: 0 }
  ]), false);
});

test('school analysis grades use Grade Counter labels without D+', () => {
  assert.deepEqual(
    [4, 3.6, 3.2, 2.8, 2.4, 2, 1.6, 1.59].map(getSchoolAnalysisGrade),
    ['A+', 'A', 'B+', 'B', 'C+', 'C', 'D', 'NG']
  );
});
