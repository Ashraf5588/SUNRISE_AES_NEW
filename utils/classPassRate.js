function summarizeStudentsPassingAllSubjects(rosterStudentKeys, subjectResults) {
  const roster = new Set((rosterStudentKeys || []).map(String).filter(Boolean));
  const resultsByStudent = new Map();

  (subjectResults || []).forEach(({ studentKey, passed }) => {
    const key = String(studentKey || '');
    if (!roster.has(key)) return;
    const result = resultsByStudent.get(key) || { count: 0, passed: true };
    result.count += 1;
    result.passed = result.passed && Boolean(passed);
    resultsByStudent.set(key, result);
  });

  const passedStudents = [...roster].filter(key => {
    const result = resultsByStudent.get(key);
    return result?.count > 0 && result.passed;
  }).length;

  return {
    totalStudents: roster.size,
    passedStudents,
    passPercent: roster.size ? (passedStudents / roster.size) * 100 : 0
  };
}

module.exports = { summarizeStudentsPassingAllSubjects };
