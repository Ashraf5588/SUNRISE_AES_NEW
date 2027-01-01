const assert = require('node:assert/strict');
const test = require('node:test');
const { calculateFourFiveTotalPracticalMarks } = require('../utils/examMarks');

test('four/five total includes practical, attendance, participation, and manual terminal marks', () => {
  assert.equal(calculateFourFiveTotalPracticalMarks({
    practicalMarks: 34,
    attendanceMarks: 4,
    participationMarks: 0,
    terminalMarks: 10,
    manualTerminalMarksEntry: true
  }), 48);
});

test('four/five total includes attendance but ignores terminal marks outside manual mode', () => {
  assert.equal(calculateFourFiveTotalPracticalMarks({
    practicalMarks: 34.2,
    attendanceMarks: 4,
    participationMarks: 1,
    terminalMarks: 10,
    manualTerminalMarksEntry: false
  }), 40);
});
