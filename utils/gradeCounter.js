function shouldUseTheoryOnlyGrade(calcMode, examMode) {
  if (String(calcMode || '').toLowerCase() === 'theory') return true;
  return String(calcMode || 'combined').toLowerCase() !== 'practical'
    && String(examMode || '').toUpperCase() === 'THEORY_ONLY';
}

function resolveGradeCounterTerminal(requestedTerminal, hasTerminalQuery, terminalOptions) {
  const options = (terminalOptions || [])
    .map(value => String(value || '').trim())
    .filter(Boolean);
  const firstTerminal = options.find(value => value.toUpperCase() === 'FIRST')
    || options[0]
    || '';
  const requested = String(requestedTerminal || '').trim();

  if (!hasTerminalQuery) return firstTerminal;
  if (!requested) return '';
  return options.includes(requested) ? requested : firstTerminal;
}

const worksheetGradePoints = {
  'A+': 4,
  A: 3.6,
  'B+': 3.2,
  B: 2.8,
  'C+': 2.4,
  C: 2,
  D: 1.6,
  NG: 0
};

function getPercentageGradePoint(percentage, roundToHundredth = false) {
  const normalizedPercentage = roundToHundredth
    ? Math.round(percentage * 100) / 100
    : percentage;
  if (normalizedPercentage >= 90) return 4;
  if (normalizedPercentage >= 80) return 3.6;
  if (normalizedPercentage >= 70) return 3.2;
  if (normalizedPercentage >= 60) return 2.8;
  if (normalizedPercentage >= 50) return 2.4;
  if (normalizedPercentage >= 40) return 2;
  if (normalizedPercentage >= 35) return 1.6;
  return 0;
}

function getWorksheetGradePoint(grade) {
  return worksheetGradePoints[String(grade || '').trim().toUpperCase()] ?? 0;
}

function roundGradePoint(gradePoint) {
  return Math.round(gradePoint * 100) / 100;
}

function calculateGradeCounterGP({
  marksheetType,
  calcMode,
  examMode,
  subject,
  theoryMarks,
  theoryFullMarks,
  practicalMarks,
  practicalFullMarks,
  theoryCredit,
  practicalCredit,
  worksheetGrades
}) {
  const normalizedMarksheetType = String(marksheetType || 'secondary').toLowerCase();
  const worksheetPoints = Array.isArray(worksheetGrades)
    ? worksheetGrades.map(getWorksheetGradePoint)
    : [];
  const theoryGP = normalizedMarksheetType === 'preprimary'
    ? Number(theoryMarks) || 0
    : getPercentageGradePoint(
      Number(theoryFullMarks) > 0
        ? (Number(theoryMarks) / Number(theoryFullMarks)) * 100
        : 0,
      normalizedMarksheetType === 'secondary'
    );
  const practicalGP = ['preprimary', 'primary'].includes(normalizedMarksheetType)
    ? worksheetPoints.length
      ? worksheetPoints.reduce((sum, value) => sum + value, 0) / worksheetPoints.length
      : 0
    : getPercentageGradePoint(
      Number(practicalFullMarks) > 0
        ? (Number(practicalMarks) / Number(practicalFullMarks)) * 100
        : 0,
      normalizedMarksheetType === 'secondary'
    );

  if (shouldUseTheoryOnlyGrade(calcMode, examMode)) return theoryGP;
  if (String(calcMode || '').toLowerCase() === 'practical') return practicalGP;

  const noWorksheetSubjects = new Set(['ORAL', 'HYGIENE', 'HYGINE', 'ECA']);
  if (normalizedMarksheetType === 'preprimary') {
    if (noWorksheetSubjects.has(String(subject || '').trim().toUpperCase()) || !worksheetPoints.length) {
      return theoryGP;
    }
    return roundGradePoint(
      (theoryGP + worksheetPoints.reduce((sum, value) => sum + value, 0))
      / (worksheetPoints.length + 1)
    );
  }

  if (noWorksheetSubjects.has(String(subject || '').trim().toUpperCase())) return theoryGP;
  const theoryCredits = Number(theoryCredit) || 0;
  const practicalCredits = Number(practicalCredit) || 0;
  const totalCredits = theoryCredits + practicalCredits;
  return totalCredits > 0
    ? roundGradePoint((theoryGP * theoryCredits + practicalGP * practicalCredits) / totalCredits)
    : 0;
}

module.exports = {
  calculateGradeCounterGP,
  getPercentageGradePoint,
  getWorksheetGradePoint,
  resolveGradeCounterTerminal,
  shouldUseTheoryOnlyGrade
};
