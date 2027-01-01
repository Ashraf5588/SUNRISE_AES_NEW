const { isComparisonAbsent } = require('./examComparisonAnalytics');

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

function prepareOptionalSubjectRecords(records, subjectConfigs, assignments) {
  const optionalConfigs = new Map();
  (subjectConfigs || []).forEach(config => {
    if (String(config.subjectType || '').trim().toLowerCase() !== 'optional') return;
    const classKey = normalizeClassName(config.forClass);
    const subjectKey = normalizeValue(config.newsubject || config.subject);
    if (classKey && subjectKey) optionalConfigs.set(JSON.stringify([classKey, subjectKey]), config);
  });
  if (!optionalConfigs.size) return records;

  const scopesByClass = new Map();
  const assignmentsByYear = new Map();
  (assignments || []).forEach(assignment => {
    const year = String(assignment.academicYear || '').trim();
    if (!assignmentsByYear.has(year)) assignmentsByYear.set(year, []);
    assignmentsByYear.get(year).push(assignment);
  });
  const optionalRecordsByStudent = new Map();
  const requiredRecords = [];
  (records || []).forEach(record => {
    const classKey = normalizeClassName(record.studentClass);
    const subjectKey = normalizeValue(record.subject);
    const configKey = JSON.stringify([classKey, subjectKey]);
    const academicYear = String(record.academicYear || '').trim();
    const terminal = String(record.terminal || '').trim();
    const section = String(record.section || '');
    if (!scopesByClass.has(classKey)) scopesByClass.set(classKey, new Map());
    scopesByClass.get(classKey).set(
      JSON.stringify([academicYear, terminal, normalizeValue(section)]),
      { academicYear, terminal, section }
    );
    if (!optionalConfigs.has(configKey)) {
      requiredRecords.push(record);
      return;
    }

    const registrationNumber = String(record.reg || '').trim();
    if (!registrationNumber) return;
    const recordKey = JSON.stringify([
      academicYear,
      terminal,
      classKey,
      normalizeValue(record.section),
      subjectKey,
      registrationNumber
    ]);
    const current = optionalRecordsByStudent.get(recordKey);
    const recordMarks = isComparisonAbsent(record) ? 0 : Number(record.theorymarks) || 0;
    const currentMarks = current && !isComparisonAbsent(current)
      ? Number(current.theorymarks) || 0
      : 0;
    if (!current || recordMarks > currentMarks) {
      optionalRecordsByStudent.set(recordKey, record);
    }
  });

  const assignedRecords = [];
  optionalConfigs.forEach((config, configKey) => {
    const [classKey, subjectKey] = JSON.parse(configKey);
    const classScopes = scopesByClass.get(classKey);
    if (!classScopes) return;

    classScopes.forEach(({ academicYear, terminal, section }) => {
      const yearAssignments = assignmentsByYear.get(academicYear) || [];
      const assignedStudents = getOptionalSubjectRoster(yearAssignments, {
        studentClass: config.forClass,
        section,
        subjectName: config.newsubject || config.subject,
        allSections: false
      });

      assignedStudents.forEach(student => {
        const registrationNumber = String(student.reg || '').trim();
        const recordKey = JSON.stringify([
          academicYear,
          terminal,
          classKey,
          normalizeValue(student.section),
          subjectKey,
          registrationNumber
        ]);
        const existingRecord = optionalRecordsByStudent.get(recordKey);
        if (existingRecord && isComparisonAbsent(existingRecord)) return;

        assignedRecords.push(existingRecord || {
          reg: registrationNumber,
          studentClass: config.forClass,
          section: student.section,
          subject: config.newsubject || config.subject,
          academicYear,
          terminal,
          theorymarks: 0,
          practicalmarks: 0,
          totalpracticalmarks: 0,
          theoryfullmarks: Number(config.theory) || 0,
          practicalfullmarks: Number(config.practical) || 0,
          passMarks: Number(config.passingMarks) || 0,
          worksheetGrades: []
        });
      });
    });
  });

  return [...requiredRecords, ...assignedRecords];
}

module.exports = { getOptionalSubjectRoster, prepareOptionalSubjectRecords };
