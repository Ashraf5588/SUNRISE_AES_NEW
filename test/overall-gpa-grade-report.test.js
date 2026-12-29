const assert = require('assert');
const { calculateStudentGpaForMarksheetType } = require('../utils/overallGpaGradeReport');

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

console.log('Overall GPA grade report tests passed.');
