function calculatePrimaryGpa(subjectResults) {
  let totalGradePoints = 0;
  let totalCredits = 0;

  subjectResults.forEach(subject => {
    if (subject.isAbsent) return;

    const theoryCredit = Number(subject.theoryCredit) || 0;
    const practicalCredit = Number(subject.practicalCredit) || 0;
    const subjectCredits = theoryCredit + practicalCredit;
    if (subjectCredits <= 0) return;

    totalGradePoints += (Number(subject.theoryGP) || 0) * theoryCredit
      + (Number(subject.practicalGP) || 0) * practicalCredit;
    totalCredits += subjectCredits;
  });

  return totalCredits > 0
    ? Math.round((totalGradePoints / totalCredits) * 100) / 100
    : 0;
}

module.exports = { calculatePrimaryGpa };
