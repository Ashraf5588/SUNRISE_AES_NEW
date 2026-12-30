const assert = require('node:assert/strict');
const { calculatePreprimaryGpa } = require('../utils/preprimaryGpa');

const subjects = [
  { subject: 'ENGLISH', finalGP: 3.8 },
  { subject: 'NEPALI', finalGP: 3.13 },
  { subject: 'MATHEMATICS', finalGP: 3.8 },
  { subject: 'THEME', finalGP: 3.8 },
  { subject: 'HYGIENE', finalGP: 3.6 },
  { subject: 'ORAL', finalGP: 3.6 }
];

const subjectConfigs = [
  { newsubject: 'ENGLISH', theoryCreditHour: 0, practicalCreditHour: 4 },
  { newsubject: 'NEPALI', theoryCreditHour: 0, practicalCreditHour: 5 },
  { newsubject: 'MATHEMATICS', theoryCreditHour: 0, practicalCreditHour: 4 },
  { newsubject: 'THEME', theoryCreditHour: 0, practicalCreditHour: 4 },
  { newsubject: 'HYGIENE', theoryCreditHour: 0, practicalCreditHour: 3 },
  { newsubject: 'ORAL', theoryCreditHour: 0, practicalCreditHour: 3 }
];

assert.equal(calculatePreprimaryGpa(subjects, subjectConfigs), 3.6);

assert.equal(calculatePreprimaryGpa([
  ...subjects,
  { subject: 'UNCONFIGURED', finalGP: 4 }
], subjectConfigs), 3.6);

assert.equal(calculatePreprimaryGpa([
  ...subjects.map(subject => subject.subject === 'ENGLISH'
    ? { ...subject, finalGP: 0, isAbsent: true }
    : subject)
], subjectConfigs), 2.94);
