function isZeroMark(value) {
  const marks = Number(value);
  return !Number.isFinite(marks) || Math.abs(marks) < 0.00001;
}

function isStudentAbsentFromRecords(subjects, {
  isRelevantSubject = () => true,
  subjectHasPractical = () => false
} = {}) {
  const relevantSubjects = (subjects || []).filter(isRelevantSubject);
  return relevantSubjects.length > 0 && relevantSubjects.every(subject =>
    String(subject.status || '').trim().toUpperCase() === 'ABSENT'
    && isZeroMark(subject.theoryMarks)
    && (!subjectHasPractical(subject) || isZeroMark(subject.practicalMarks))
  );
}

function getSchoolAnalysisGrade(gradePoint) {
  const gp = Number(gradePoint);
  if (!Number.isFinite(gp)) return 'NG';
  if (gp >= 3.61) return 'A+';
  if (gp >= 3.21) return 'A';
  if (gp >= 2.81) return 'B+';
  if (gp >= 2.41) return 'B';
  if (gp >= 2.01) return 'C+';
  if (gp >= 1.61) return 'C';
  if (gp >= 1.6) return 'D';
  return 'NG';
}

module.exports = { getSchoolAnalysisGrade, isStudentAbsentFromRecords };
