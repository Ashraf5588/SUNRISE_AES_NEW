const assert = require('assert');
const {
  calculateStudentGpaForMarksheetType,
  hasExamMarkValue,
  isAbsent
} = require('../utils/overallGpaGradeReport');

const config = { theory: 50, practical: 50, theoryCreditHour: 2, practicalCreditHour: 1 };
const assertClose = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9);

const preprimary = calculateStudentGpaForMarksheetType('preprimary', [{
  record: { subject: 'Math', theorymarks: 3.2, worksheetGrades: ['A', 'B'] },
  config
}]);
assertClose(preprimary.gradePoints, 3.2);
assert.strictEqual(preprimary.credits, 3);
assert.strictEqual(preprimary.passed, true);

const primary = calculateStudentGpaForMarksheetType('primary', [{
  record: { subject: 'Math', theorymarks: 45, worksheetGrades: ['B+', 'A'] },
  config
}]);
assertClose(primary.gradePoints, 11.4);
assert.strictEqual(primary.credits, 3);
assert.strictEqual(primary.passed, true);

const secondary = calculateStudentGpaForMarksheetType('secondary', [{
  record: { subject: 'Math', theorymarks: 40, totalpracticalmarks: 35 },
  config
}]);
assertClose(secondary.gradePoints, 10.4);
assert.strictEqual(secondary.credits, 3);
assert.strictEqual(secondary.passed, true);

const absent = calculateStudentGpaForMarksheetType('secondary', [{
  record: { subject: 'Math', theorymarks: 0.000001, totalpracticalmarks: 35 },
  config
}]);
assert.strictEqual(absent.passed, false);
assert.strictEqual(absent.credits, 0);
assert.strictEqual(isAbsent({ theorymarks: 'AB' }), true);
assert.strictEqual(isAbsent({ status: 'Absent', theorymarks: 0 }), true);
assert.strictEqual(isAbsent({ status: 'present', theorymarks: 0 }), false);
assert.strictEqual(hasExamMarkValue({ theorymarks: 0 }), true);
assert.strictEqual(hasExamMarkValue({ theorymarks: '', worksheetGrades: [] }), false);
assert.strictEqual(hasExamMarkValue({ worksheetGrades: ['A'] }), true);

const theoryOnly = calculateStudentGpaForMarksheetType('secondary', [{
  record: { subject: 'Math', theorymarks: 80, totalpracticalmarks: 0 },
  config: { theory: 100, practical: 100, theoryCreditHour: 1, practicalCreditHour: 3 },
  examMode: 'THEORY_ONLY'
}]);
assertClose(theoryOnly.gradePoints, 3.6);
assert.strictEqual(theoryOnly.credits, 1);
assert.strictEqual(theoryOnly.passed, true);

const theoryOnlyPreprimary = calculateStudentGpaForMarksheetType('preprimary', [{
  record: { subject: 'Math', theorymarks: 2.5, worksheetGrades: ['NG'] },
  config: { theoryCreditHour: 2, practicalCreditHour: 1 },
  examMode: 'THEORY_ONLY'
}]);
assertClose(theoryOnlyPreprimary.gradePoints, 5);
assert.strictEqual(theoryOnlyPreprimary.credits, 2);
assert.strictEqual(theoryOnlyPreprimary.passed, true);

const configuredCombined = calculateStudentGpaForMarksheetType('secondary', [{
  record: { subject: 'Math', theorymarks: 80, totalpracticalmarks: 50 },
  config: { theory: 100, practical: 100, theoryCreditHour: 1, practicalCreditHour: 3 },
  examMode: 'THEORY_PRACTICAL'
}]);
assertClose(configuredCombined.gradePoints, 10.8);
assert.strictEqual(configuredCombined.credits, 4);
assert.strictEqual(configuredCombined.passed, true);

console.log('Overall GPA grade report tests passed.');
