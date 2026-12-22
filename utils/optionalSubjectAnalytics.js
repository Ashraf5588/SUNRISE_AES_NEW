const classAliases = {
  nursery: ['nursery'],
  lkg: ['lkg'],
  ukg: ['ukg'],
  one: ['one', '1'],
  two: ['two', '2'],
  three: ['three', '3'],
  four: ['four', '4'],
  five: ['five', '5'],
  six: ['six', '6'],
  seven: ['seven', '7'],
  eight: ['eight', '8'],
  nine: ['nine', '9'],
  ten: ['ten', '10']
};

function normalizeClassName(value) {
  const className = String(value || '').trim().toLowerCase().replace(/^(class|grade)\s+/, '');
  return Object.keys(classAliases).find(alias =>
    alias === className || classAliases[alias].includes(className)
  ) || className;
}

function normalizeValue(value) {
  return String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function getOptionalSubjectRoster(assignments, {
  studentClass,
  section,
  subjectName,
  allSections = false
}) {
  const targetClass = normalizeClassName(studentClass);
  const targetSection = normalizeValue(section);
  const targetSubject = normalizeValue(subjectName);
  const students = new Map();

  assignments.forEach(assignment => {
    if (normalizeClassName(assignment.studentClass) !== targetClass) return;
    if (!(assignment.optionalSubjects || []).some(name => normalizeValue(name) === targetSubject)) return;

    const assignmentSection = normalizeValue(assignment.section);
    if (!allSections && assignmentSection !== targetSection) return;

    const registrationNumber = String(assignment.reg || '').trim();
    if (!registrationNumber) return;
    students.set(JSON.stringify([assignmentSection, registrationNumber]), {
      reg: registrationNumber,
      section: String(assignment.section || '')
    });
  });

  return [...students.values()];
}

module.exports = { getOptionalSubjectRoster };
