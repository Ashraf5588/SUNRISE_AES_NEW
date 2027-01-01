const assert = require('node:assert/strict');
const test = require('node:test');
const { calculateAttendanceMarks } = require('../utils/attendanceMarks');

test('attendance conversion uses the configured maximum with percentage tiers', () => {
  const base = { attendance: 90, workingDays: 100, subject: 'Science' };
  assert.equal(calculateAttendanceMarks({ ...base, convertedMarksValue: 4 }), 4);
  assert.equal(calculateAttendanceMarks({ ...base, attendance: 80, convertedMarksValue: 4 }), 3);
  assert.equal(calculateAttendanceMarks({ ...base, attendance: 70, convertedMarksValue: 4 }), 2);
  assert.equal(calculateAttendanceMarks({ ...base, attendance: 60, convertedMarksValue: 4 }), 1);
});

test('attendance conversion preserves fractional tiers for a two-mark maximum', () => {
  const base = { workingDays: 100, convertedMarksValue: 2 };
  assert.equal(calculateAttendanceMarks({ ...base, attendance: 90 }), 2);
  assert.equal(calculateAttendanceMarks({ ...base, attendance: 80 }), 1.5);
  assert.equal(calculateAttendanceMarks({ ...base, attendance: 70 }), 1);
  assert.equal(calculateAttendanceMarks({ ...base, attendance: 60 }), 0.5);
});

test('legacy attendance conversion still requires configured theory marks', () => {
  assert.equal(calculateAttendanceMarks({
    attendance: 100,
    workingDays: 100,
    subject: 'Science'
  }), 0);
});
