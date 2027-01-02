const getGradePointFromPercentage = (percentage, roundToHundredth = false) => {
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
};

const getWorksheetGradePoint = grade => ({
  'A+': 4,
  A: 3.6,
  'B+': 3.2,
  B: 2.8,
  'C+': 2.4,
  C: 2,
  D: 1.6,
  NG: 0
}[String(grade || '').trim()] ?? 0);

const isAbsent = record => {
  const theoryMark = String(record.theorymarks ?? '').trim().toLowerCase();
  return ['ab', 'absent', '0.000001'].includes(theoryMark)
    || String(record.status || '').trim().toUpperCase() === 'ABSENT';
};

const hasExamMarkValue = record =>
  [record.theorymarks, record.practicalmarks, record.totalpracticalmarks]
    .some(value => value !== null && value !== undefined && String(value).trim() !== '')
  || (Array.isArray(record.worksheetGrades)
    && record.worksheetGrades.some(grade => String(grade || '').trim()));

function calculateStudentGpaForMarksheetType(marksheetType, subjects) {
  let gradePoints = 0;
  let credits = 0;
  let passed = true;

  subjects.forEach(({ record, config, examMode }) => {
    const theoryCredit = Number(config.theoryCreditHour) || 0;
    const practicalCredit = Number(config.practicalCreditHour) || 0;
    const totalCredit = theoryCredit + practicalCredit;
    const theoryOnly = String(examMode || '').trim().toUpperCase() === 'THEORY_ONLY';
    const grades = Array.isArray(record.worksheetGrades) ? record.worksheetGrades : [];
    const theoryFull = Number(config.theory ?? record.theoryfullmarks) || 0;
    const practicalFull = Number(config.practical ?? record.practicalfullmarks) || 0;
    const theoryMarks = Number(record.theorymarks) || 0;
    const practicalMarks = Number(record.totalpracticalmarks ?? record.practicalmarks) || 0;
    const theoryGradePoint = marksheetType === 'preprimary'
      ? theoryMarks
      : getGradePointFromPercentage(theoryFull > 0 ? theoryMarks / theoryFull * 100 : 0, marksheetType === 'secondary');

    if (isAbsent(record)) {
      passed = false;
      if (marksheetType === 'preprimary') credits += theoryOnly ? theoryCredit : totalCredit;
      return;
    }

    let finalGradePoint = theoryGradePoint;
    if (theoryOnly) {
      gradePoints += theoryGradePoint * theoryCredit;
      credits += theoryCredit;
    } else if (marksheetType === 'preprimary') {
      const noWorksheetSubjects = ['ORAL', 'HYGIENE', 'HYGINE', 'ECA'];
      const worksheetPoints = noWorksheetSubjects.includes(String(record.subject || '').trim().toUpperCase())
        ? []
        : grades.map(getWorksheetGradePoint);
      finalGradePoint = worksheetPoints.length
        ? (theoryGradePoint + worksheetPoints.reduce((sum, value) => sum + value, 0)) / (worksheetPoints.length + 1)
        : theoryGradePoint;
      finalGradePoint = Math.round(finalGradePoint * 100) / 100;
      gradePoints += finalGradePoint * practicalCredit;
      credits += totalCredit;
    } else {
      const practicalGradePoint = marksheetType === 'primary'
        ? grades.length
          ? grades.map(getWorksheetGradePoint).reduce((sum, value) => sum + value, 0) / grades.length
          : 0
        : getGradePointFromPercentage(practicalFull > 0 ? practicalMarks / practicalFull * 100 : 0, true);
      finalGradePoint = totalCredit > 0
        ? (theoryGradePoint * theoryCredit + practicalGradePoint * practicalCredit) / totalCredit
        : 0;
      finalGradePoint = Math.round(finalGradePoint * 100) / 100;
      gradePoints += theoryGradePoint * theoryCredit + practicalGradePoint * practicalCredit;
      credits += totalCredit;
    }

    if (finalGradePoint < 1.6) passed = false;
  });

  return { hasSubjects: subjects.length > 0, passed, gradePoints, credits };
}

module.exports = { calculateStudentGpaForMarksheetType, hasExamMarkValue, isAbsent };
