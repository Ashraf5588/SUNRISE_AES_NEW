const assert = require('node:assert/strict');
const test = require('node:test');
const ExamConfiguration = require('../model/examConfigurationSchema');

test('exam configuration defaults optional toggles off and marks to zero', () => {
  const configuration = new ExamConfiguration({
    organizationId: 'school:test',
    academicYear: '2082',
    terminal: 'First'
  });

  assert.equal(configuration.collection.name, 'examConfigurations');
  assert.deepEqual(configuration.schema.indexes().find(([, options]) => options.unique)?.[0], {
    organizationId: 1,
    academicYear: 1,
    terminal: 1
  });
  assert.deepEqual(configuration.examAnalysis, []);
  assert.equal(configuration.cas.convertedMarksValue, 0);
  assert.equal(configuration.cas.attendanceMarksEnabled, false);
  assert.equal(configuration.cas.attendanceConvertedMarksValue, 0);
  assert.equal(configuration.cas.hamroSeroferoType, 'NORMAL');
  assert.equal(configuration.exam.manualTerminalMarksEntry, false);
});

test('exam configuration validates selected modes', () => {
  const configuration = new ExamConfiguration({
    organizationId: 'school:test',
    academicYear: '2082',
    terminal: 'First',
    examAnalysis: [{ studentClass: 'One', subject: 'Science', examMode: 'UNKNOWN' }]
  });

  assert.match(configuration.validateSync().message, /examMode/);
});

test('each organization configuration requires an academic year and terminal', () => {
  const configuration = new ExamConfiguration({ organizationId: 'school:test' });
  const error = configuration.validateSync();

  assert.match(error.message, /academicYear/);
  assert.match(error.message, /terminal/);
});
