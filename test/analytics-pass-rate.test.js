const assert = require('node:assert/strict');
const test = require('node:test');
const { summarizeStudentsPassingAllSubjects } = require('../utils/classPassRate');

test('class pass rate counts each student once after checking all subjects', () => {
  const summary = summarizeStudentsPassingAllSubjects(
    ['student-1', 'student-2', 'student-3'],
    [
      { studentKey: 'student-1', passed: true },
      { studentKey: 'student-1', passed: true },
      { studentKey: 'student-2', passed: true },
      { studentKey: 'student-2', passed: false }
    ]
  );

  assert.equal(summary.totalStudents, 3);
  assert.equal(summary.passedStudents, 1);
  assert.equal(Number(summary.passPercent.toFixed(2)), 33.33);
});

test('combined sections use combined unique student and pass counts', () => {
  const summary = summarizeStudentsPassingAllSubjects(
    ['section-a-student', 'section-b-student'],
    [
      { studentKey: 'section-a-student', passed: true },
      { studentKey: 'section-b-student', passed: false }
    ]
  );

  assert.deepEqual(summary, {
    totalStudents: 2,
    passedStudents: 1,
    passPercent: 50
  });
});
