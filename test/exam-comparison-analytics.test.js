const assert = require('assert');
const {
  hasPassedComparisonTheory,
  isComparisonAbsent,
  resolveComparisonPassMarks
} = require('../utils/examComparisonAnalytics');

const subjectConfig = { passingMarks: 14 };
assert.strictEqual(resolveComparisonPassMarks({ passMarks: 0 }, subjectConfig), 14);
assert.strictEqual(resolveComparisonPassMarks({ passMarks: '18' }, subjectConfig), 18);
assert.strictEqual(resolveComparisonPassMarks({ passMarks: 0 }, { passingMarks: 0 }), null);

assert.strictEqual(hasPassedComparisonTheory({ theorymarks: '13' }, 13, 14), false);
assert.strictEqual(hasPassedComparisonTheory({ theorymarks: '14' }, 14, 14), true);
assert.strictEqual(hasPassedComparisonTheory({ theorymarks: 0.000001 }, 0, 0), false);
assert.strictEqual(hasPassedComparisonTheory({ status: 'ABSENT', theorymarks: 20 }, 20, 14), false);
assert.strictEqual(isComparisonAbsent({ status: 'ABSENT', theorymarks: 20 }), true);
assert.strictEqual(isComparisonAbsent({ status: 'PRESENT', theorymarks: 0.000001 }), true);
assert.strictEqual(isComparisonAbsent({ status: 'PRESENT', theorymarks: 0 }), false);

console.log('Exam comparison analytics tests passed.');
