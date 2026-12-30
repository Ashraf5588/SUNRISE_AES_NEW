const normalize = value => String(value || '').trim().toLowerCase();

const getAllowedClassesForSubject = (user, subject) => {
  if (user?.role === 'ADMIN') return null;

  const normalizedSubject = normalize(subject);
  if (!normalizedSubject || !Array.isArray(user?.allowedSubjects)) return [];

  return [...new Set(user.allowedSubjects
    .filter(assignment => normalize(assignment.subject) === normalizedSubject)
    .map(assignment => String(assignment.studentClass || '').trim())
    .filter(Boolean))];
};

const filterClassRecordsForSubject = (user, subject, classRecords) => {
  const allowedClasses = getAllowedClassesForSubject(user, subject);
  if (allowedClasses === null) return classRecords;

  const allowed = new Set(allowedClasses.map(normalize));
  return classRecords.filter(classRecord => allowed.has(normalize(classRecord.studentClass)));
};

const canManageChapterGroup = (user, chapter) => {
  if (user?.role === 'ADMIN') return true;

  const allowedClasses = getAllowedClassesForSubject(user, chapter.subject);
  if (!allowedClasses || allowedClasses.length === 0 || !Array.isArray(chapter.forClass) || chapter.forClass.length === 0) {
    return false;
  }

  const allowed = new Set(allowedClasses.map(normalize));
  return chapter.forClass.every(studentClass => allowed.has(normalize(studentClass)));
};

const filterChapterGroupsForUser = (user, subject, chapterGroups) => {
  if (user?.role === 'ADMIN') {
    return chapterGroups.map(chapter => ({ ...chapter, canManage: true }));
  }

  const allowedClasses = getAllowedClassesForSubject(user, subject);
  if (!allowedClasses || allowedClasses.length === 0) return [];

  const allowed = new Set(allowedClasses.map(normalize));
  return chapterGroups.flatMap(chapter => {
    if (normalize(chapter.subject) !== normalize(subject)) return [];

    const originalClasses = Array.isArray(chapter.forClass) ? chapter.forClass : [];
    const visibleClasses = originalClasses.filter(studentClass => allowed.has(normalize(studentClass)));
    if (visibleClasses.length === 0) return [];

    return [{
      ...chapter,
      forClass: visibleClasses,
      canManage: canManageChapterGroup(user, chapter)
    }];
  });
};

module.exports = {
  canManageChapterGroup,
  filterChapterGroupsForUser,
  filterClassRecordsForSubject,
  getAllowedClassesForSubject
};
