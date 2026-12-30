const assert = require('node:assert/strict');
const { calculatePrimaryGpa } = require('../utils/primaryGpa');

const subjects = [
  { theoryGP: 4, practicalGP: 3.6, theoryCredit: 2, practicalCredit: 1 },
  { theoryGP: 3.2, practicalGP: 2.8, theoryCredit: 1, practicalCredit: 2 }
];

assert.equal(calculatePrimaryGpa(subjects), 3.4);
assert.equal(calculatePrimaryGpa([
  { ...subjects[0], isAbsent: true },
  subjects[1]
]), 2.93);
assert.equal(calculatePrimaryGpa([
  ...subjects,
  { theoryGP: 4, practicalGP: 4, theoryCredit: 0, practicalCredit: 0 }
]), 3.4);
assert.equal(calculatePrimaryGpa([]), 0);
