const normalizeSubject = value => String(value || '').trim().toUpperCase();

function calculatePreprimaryGpa(subjects, subjectConfigs) {
  const configBySubject = new Map(
    subjectConfigs.map(config => [
      normalizeSubject(config.newsubject || config.subject),
      config
    ])
  );
  let totalGradePoints = 0;
  let totalCredits = 0;

  subjects.forEach(subject => {
    const config = configBySubject.get(normalizeSubject(subject.subject));
    if (!config) return;

    const theoryCredit = Number(config.theoryCreditHour) || 0;
    const practicalCredit = Number(config.practicalCreditHour) || 0;
    totalCredits += theoryCredit + practicalCredit;
    if (!subject.isAbsent) {
      totalGradePoints += (Number(subject.finalGP) || 0) * practicalCredit;
    }
  });

  return totalCredits > 0
    ? Math.round((totalGradePoints / totalCredits) * 100) / 100
    : 0;
}

module.exports = { calculatePreprimaryGpa };
