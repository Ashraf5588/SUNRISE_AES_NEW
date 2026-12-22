function buildTeacherSubjectAssignmentIndex(teachers, normalizeClass, normalizeSubject) {
  const index = new Map();

  (teachers || []).forEach(teacher => {
    const teacherName = String(
      teacher.teacherName || teacher.displayName || teacher.name || teacher.username || ''
    ).trim();
    if (!teacherName) return;

    (teacher.allowedSubjects || []).forEach(assignment => {
      const classKey = normalizeClass(assignment.studentClass);
      const subjectKey = normalizeSubject(assignment.subject);
      if (!classKey || !subjectKey) return;

      const key = JSON.stringify([classKey, subjectKey]);
      if (!index.has(key)) index.set(key, { allSections: new Map(), sections: new Map() });
      const subjectTeachers = index.get(key);
      const nameKey = normalizeSubject(teacherName);
      subjectTeachers.allSections.set(nameKey, teacherName);

      const sectionKey = normalizeSubject(assignment.section);
      if (!subjectTeachers.sections.has(sectionKey)) {
        subjectTeachers.sections.set(sectionKey, new Map());
      }
      subjectTeachers.sections.get(sectionKey).set(nameKey, teacherName);
    });
  });

  return index;
}

function getTeacherNamesForSubject(index, {
  studentClass,
  subject,
  section,
  allSections,
  normalizeClass,
  normalizeSubject
}) {
  const key = JSON.stringify([normalizeClass(studentClass), normalizeSubject(subject)]);
  const subjectTeachers = index.get(key);
  if (!subjectTeachers) return [];

  const names = allSections
    ? subjectTeachers.allSections
    : subjectTeachers.sections.get(normalizeSubject(section));
  return names ? [...names.values()].sort((a, b) => a.localeCompare(b)) : [];
}

module.exports = {
  buildTeacherSubjectAssignmentIndex,
  getTeacherNamesForSubject
};
