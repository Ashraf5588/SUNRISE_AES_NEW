const assert = require('node:assert/strict');
const test = require('node:test');
const {
  calculateGradeCounterGP,
  resolveGradeCounterTerminal,
  shouldUseTheoryOnlyGrade
} = require('../utils/gradeCounter');

test('theory mode uses theory GP for every configured exam mode', () => {
  assert.equal(shouldUseTheoryOnlyGrade('theory', 'THEORY_PRACTICAL'), true);
  assert.equal(shouldUseTheoryOnlyGrade('theory', 'THEORY_ONLY'), true);
});

test('combined mode uses theory GP only for subjects configured theory-only', () => {
  assert.equal(shouldUseTheoryOnlyGrade('combined', 'THEORY_ONLY'), true);
  assert.equal(shouldUseTheoryOnlyGrade('combined', 'THEORY_PRACTICAL'), false);
});

test('practical-only mode overrides a subject theory-only configuration', () => {
  assert.equal(shouldUseTheoryOnlyGrade('practical', 'THEORY_ONLY'), false);
});

test('preprimary GP averages theory GP with all worksheet grade points', () => {
  const subject = {
    marksheetType: 'preprimary',
    examMode: 'THEORY_PRACTICAL',
    subject: 'English',
    theoryMarks: 3,
    worksheetGrades: ['A+', 'B']
  };
  assert.equal(calculateGradeCounterGP({ ...subject, calcMode: 'combined' }), 3.27);
  assert.equal(calculateGradeCounterGP({ ...subject, calcMode: 'theory' }), 3);
  assert.equal(calculateGradeCounterGP({ ...subject, calcMode: 'practical' }), 3.4);
});

test('primary GP weights theory percentage GP with average worksheet GP', () => {
  assert.equal(calculateGradeCounterGP({
    marksheetType: 'primary',
    calcMode: 'combined',
    examMode: 'THEORY_PRACTICAL',
    subject: 'English',
    theoryMarks: 80,
    theoryFullMarks: 100,
    theoryCredit: 2,
    practicalCredit: 1,
    worksheetGrades: ['A+', 'B']
  }), 3.53);
});

test('secondary GP weights theory and practical percentage GPs by credits', () => {
  assert.equal(calculateGradeCounterGP({
    marksheetType: 'secondary',
    calcMode: 'combined',
    examMode: 'THEORY_PRACTICAL',
    subject: 'Science',
    theoryMarks: 80,
    theoryFullMarks: 100,
    practicalMarks: 50,
    practicalFullMarks: 100,
    theoryCredit: 1,
    practicalCredit: 3
  }), 2.7);
});

test('theory-only and practical-only modes select only their respective GP', () => {
  const subject = {
    marksheetType: 'secondary',
    examMode: 'THEORY_PRACTICAL',
    subject: 'Science',
    theoryMarks: 80,
    theoryFullMarks: 100,
    practicalMarks: 50,
    practicalFullMarks: 100,
    theoryCredit: 1,
    practicalCredit: 1,
    worksheetGrades: []
  };
  assert.equal(calculateGradeCounterGP({ ...subject, calcMode: 'theory' }), 3.6);
  assert.equal(calculateGradeCounterGP({ ...subject, calcMode: 'practical' }), 2.4);
});

test('primary practical-only mode uses the average worksheet grade point', () => {
  assert.equal(calculateGradeCounterGP({
    marksheetType: 'primary',
    calcMode: 'practical',
    examMode: 'THEORY_PRACTICAL',
    subject: 'English',
    theoryMarks: 80,
    theoryFullMarks: 100,
    worksheetGrades: ['A+', 'B']
  }), 3.4);
});

test('grade counter defaults to FIRST and preserves explicit all-terminal selection', () => {
  const terminals = ['', 'SECOND', 'FIRST'];
  assert.equal(resolveGradeCounterTerminal('', false, terminals), 'FIRST');
  assert.equal(resolveGradeCounterTerminal('', true, terminals), '');
  assert.equal(resolveGradeCounterTerminal('SECOND', true, terminals), 'SECOND');
  assert.equal(resolveGradeCounterTerminal('UNKNOWN', true, terminals), 'FIRST');
});
