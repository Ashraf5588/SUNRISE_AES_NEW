const mongoose = require('mongoose');
const {
  classSchema,
  newsubjectSchema
} = require('../model/adminschema');
const { marksheetsetupschemaForAdmin } = require('../model/marksheetschema');
const ExamConfiguration = require('../model/examConfigurationSchema');

const StudentClass = mongoose.models.studentClass
  || mongoose.model('studentClass', classSchema, 'classlist');
const NewSubject = mongoose.models.newsubject
  || mongoose.model('newsubject', newsubjectSchema, 'newsubject');
const MarksheetSetup = mongoose.models.marksheetSetup
  || mongoose.model('marksheetSetup', marksheetsetupschemaForAdmin, 'marksheetSetup');

const EXAM_MODES = new Set(['THEORY_ONLY', 'THEORY_PRACTICAL']);
const HAMRO_SEROFERO_TYPES = new Set(['NORMAL', 'SAME_AS_MATH']);

const normalizeText = value => String(value || '').trim().toLowerCase();
const pairKey = (studentClass, subject) => `${normalizeText(studentClass)}\u0000${normalizeText(subject)}`;
let scopeIndexMigration;

async function ensureScopeIndex() {
  if (!scopeIndexMigration) {
    scopeIndexMigration = (async () => {
      const collectionName = ExamConfiguration.collection.collectionName;
      const collections = await mongoose.connection.db
        .listCollections({ name: collectionName }, { nameOnly: true })
        .toArray();
      if (!collections.length) await ExamConfiguration.createCollection();

      const indexes = await ExamConfiguration.collection.indexes();
      const legacyIndex = indexes.find(index => index.unique
        && Object.keys(index.key || {}).length === 1
        && index.key.organizationId === 1);
      if (legacyIndex) {
        try {
          await ExamConfiguration.collection.dropIndex(legacyIndex.name);
        } catch (error) {
          if (error.code !== 27 && error.codeName !== 'IndexNotFound') throw error;
        }
      }

      const hasScopeIndex = indexes.some(index => index.unique
        && index.key.organizationId === 1
        && index.key.academicYear === 1
        && index.key.terminal === 1
        && Object.keys(index.key).length === 3);
      if (!hasScopeIndex) {
        await ExamConfiguration.collection.createIndex(
          { organizationId: 1, academicYear: 1, terminal: 1 },
          { unique: true }
        );
      }
    })();
  }

  try {
    await scopeIndexMigration;
  } catch (error) {
    scopeIndexMigration = null;
    throw error;
  }
}

async function resolveOrganization(req) {
  const schoolSetup = await MarksheetSetup.findOne({
    schoolName: { $exists: true, $nin: ['', null] }
  }).sort({ academicYear: -1 }).select('schoolName').lean();
  const schoolName = String(schoolSetup?.schoolName || '').trim();
  const userOrganizationId = String(
    req.user?.organizationId || req.user?.organization_id || req.user?.orgId || ''
  ).trim();
  if (userOrganizationId) {
    return {
      organizationId: `organization:${userOrganizationId}`,
      organizationLabel: String(req.user?.organizationName || schoolName || userOrganizationId),
      schoolName
    };
  }

  if (schoolName) {
    return {
      organizationId: `school:${normalizeText(schoolName)}`,
      organizationLabel: schoolName,
      schoolName
    };
  }

  const databaseName = String(mongoose.connection.name || '').trim();
  if (databaseName) {
    return {
      organizationId: `database:${databaseName.toLowerCase()}`,
      organizationLabel: databaseName,
      schoolName: ''
    };
  }

  throw new Error('Cannot identify the organization for exam configuration.');
}

async function loadOrganizationSetups(organization) {
  const setups = await MarksheetSetup.find({
    academicYear: { $exists: true, $nin: ['', null] }
  }).select('schoolName academicYear terminals').lean();
  if (!organization.schoolName) return setups;
  return setups.filter(setup => normalizeText(setup.schoolName) === normalizeText(organization.schoolName));
}

function getConfigurationScope(setups, requestedYear, requestedTerminal) {
  const academicYears = [...new Set(setups
    .map(setup => String(setup.academicYear || '').trim())
    .filter(Boolean))]
    .sort((a, b) => Number(b) - Number(a) || b.localeCompare(a));
  const requestedAcademicYear = String(requestedYear || '').trim();
  const academicYear = academicYears.includes(requestedAcademicYear)
    ? requestedAcademicYear
    : academicYears[0] || '';
  const yearSetups = setups.filter(setup => String(setup.academicYear || '').trim() === academicYear);
  const terminals = [...new Set(yearSetups.flatMap(setup => (setup.terminals || [])
    .map(item => String(item.name || item.terminal || '').trim())
    .filter(Boolean)))];
  const requestedTerminalName = String(requestedTerminal || '').trim();
  const terminal = terminals.includes(requestedTerminalName)
    ? requestedTerminalName
    : terminals[0] || '';

  return { academicYears, academicYear, terminals, terminal };
}

async function loadPageData(req) {
  await ensureScopeIndex();
  const organization = await resolveOrganization(req);
  const setups = await loadOrganizationSetups(organization);
  const scope = getConfigurationScope(setups, req.query.academicYear, req.query.terminal);
  const [classRecords, subjectRecords, scopedConfiguration] = await Promise.all([
    StudentClass.find({}).select('studentClass classorder').lean(),
    NewSubject.find({}).select('forClass subject newsubject practical displayorder').lean(),
    scope.academicYear && scope.terminal
      ? ExamConfiguration.findOne({
        organizationId: organization.organizationId,
        academicYear: scope.academicYear,
        terminal: scope.terminal
      }).lean()
      : Promise.resolve(null)
  ]);
  const legacyConfiguration = !scopedConfiguration && scope.academicYear && scope.terminal
    ? await ExamConfiguration.findOne({
      organizationId: organization.organizationId,
      academicYear: { $exists: false },
      terminal: { $exists: false }
    }).lean()
    : null;
  const savedConfiguration = scopedConfiguration || legacyConfiguration;
  const savedModes = new Map(
    (savedConfiguration?.examAnalysis || []).map(item => [
      pairKey(item.studentClass, item.subject),
      item.examMode
    ])
  );
  const classesByKey = new Map();

  classRecords.forEach(record => {
    const studentClass = String(record.studentClass || '').trim();
    const key = normalizeText(studentClass);
    if (!key || classesByKey.has(key)) return;
    classesByKey.set(key, {
      studentClass,
      classorder: Number(record.classorder) || 0,
      subjects: [],
      subjectKeys: new Set()
    });
  });

  subjectRecords
    .slice()
    .sort((a, b) => (Number(a.displayorder) || 0) - (Number(b.displayorder) || 0))
    .forEach(record => {
      const classItem = classesByKey.get(normalizeText(record.forClass));
      const subject = String(record.newsubject || record.subject || '').trim();
      const key = pairKey(record.forClass, subject);
      if (!classItem || !subject || classItem.subjectKeys.has(key)) return;
      classItem.subjectKeys.add(key);
      classItem.subjects.push({
        subject,
        examMode: savedModes.get(key)
          || (Number(record.practical) > 0 ? 'THEORY_PRACTICAL' : 'THEORY_ONLY')
      });
    });

  const classes = [...classesByKey.values()]
    .map(({ subjectKeys, ...classItem }) => classItem)
    .sort((a, b) => a.classorder - b.classorder
      || a.studentClass.localeCompare(b.studentClass, undefined, { numeric: true, sensitivity: 'base' }))
    .map(classItem => {
      const modes = new Set(classItem.subjects.map(item => item.examMode));
      return {
        ...classItem,
        bulkExamMode: modes.size === 1 ? classItem.subjects[0].examMode : ''
      };
    });

  return {
    ...organization,
    ...scope,
    classes,
    cas: {
      convertedMarksValue: savedConfiguration?.cas?.convertedMarksValue ?? 0,
      attendanceMarksEnabled: savedConfiguration?.cas?.attendanceMarksEnabled ?? false,
      attendanceConvertedMarksValue: savedConfiguration?.cas?.attendanceConvertedMarksValue ?? 0,
      hamroSeroferoType: savedConfiguration?.cas?.hamroSeroferoType || 'NORMAL'
    },
    exam: {
      manualTerminalMarksEntry: savedConfiguration?.exam?.manualTerminalMarksEntry ?? false
    }
  };
}

function formRows(value) {
  if (Array.isArray(value)) return value;
  if (value && typeof value === 'object') return Object.values(value);
  return [];
}

function parseNonnegativeNumber(value, label) {
  if (value === undefined || String(value).trim() === '') {
    const error = new Error(`${label} is required.`);
    error.statusCode = 400;
    throw error;
  }
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) {
    const error = new Error(`${label} must be a non-negative number.`);
    error.statusCode = 400;
    throw error;
  }
  return number;
}

function parseBoolean(value) {
  return value === true || ['on', 'true', '1'].includes(String(value || '').toLowerCase());
}

exports.getExamConfiguration = async (req, academicYear, terminal) => {
  const defaults = {
    hasConfiguration: false,
    examAnalysis: [],
    cas: {
      convertedMarksValue: 0,
      attendanceMarksEnabled: false,
      attendanceConvertedMarksValue: 0
    },
    exam: { manualTerminalMarksEntry: false }
  };
  const year = String(academicYear || '').trim();
  const terminalName = String(terminal || '').trim();
  if (!year || !terminalName) return defaults;

  const organization = await resolveOrganization(req);
  const configuration = await ExamConfiguration.findOne({
    organizationId: organization.organizationId,
    academicYear: year,
    terminal: terminalName
  }).select('examAnalysis cas exam').lean();
  if (configuration) return { ...configuration, hasConfiguration: true };

  const legacyConfiguration = await ExamConfiguration.findOne({
    organizationId: organization.organizationId,
    academicYear: { $exists: false },
    terminal: { $exists: false }
  }).select('examAnalysis cas exam').lean();
  return legacyConfiguration ? { ...legacyConfiguration, hasConfiguration: true } : defaults;
};

exports.getExamAnalysisConfigurations = async (req, scopes) => {
  const uniqueScopes = [...new Map((scopes || [])
    .map(scope => ({
      academicYear: String(scope?.academicYear || '').trim(),
      terminal: String(scope?.terminal || '').trim()
    }))
    .filter(scope => scope.academicYear && scope.terminal)
    .map(scope => [`${scope.academicYear}\u0000${scope.terminal}`, scope])).values()];
  if (!uniqueScopes.length) return new Map();

  const organization = await resolveOrganization(req);
  const scopeConditions = uniqueScopes.map(scope => ({
    academicYear: scope.academicYear,
    terminal: scope.terminal
  }));
  const [configurations, legacyConfiguration] = await Promise.all([
    ExamConfiguration.find({
      organizationId: organization.organizationId,
      $or: scopeConditions
    }).select('academicYear terminal examAnalysis').lean(),
    ExamConfiguration.findOne({
      organizationId: organization.organizationId,
      academicYear: { $exists: false },
      terminal: { $exists: false }
    }).select('examAnalysis').lean()
  ]);
  const configurationByScope = new Map(configurations.map(configuration => [
    `${configuration.academicYear}\u0000${configuration.terminal}`,
    configuration
  ]));

  return new Map(uniqueScopes.map(scope => {
    const key = `${scope.academicYear}\u0000${scope.terminal}`;
    return [key, configurationByScope.get(key) || legacyConfiguration || null];
  }));
};

exports.showExamConfiguration = async (req, res) => {
  try {
    const pageData = await loadPageData(req);
    return res.render('./exam/configurationPage', {
      ...pageData,
      saved: req.query.saved === 'true'
    });
  } catch (error) {
    console.error('Unable to load exam configuration:', error);
    return res.status(500).send('Unable to load exam configuration.');
  }
};

exports.saveExamConfiguration = async (req, res) => {
  try {
    await ensureScopeIndex();
    const organization = await resolveOrganization(req);
    const setups = await loadOrganizationSetups(organization);
    const requestedAcademicYear = String(req.body?.academicYear || '').trim();
    const requestedTerminal = String(req.body?.terminal || '').trim();
    const scope = getConfigurationScope(setups, requestedAcademicYear, requestedTerminal);
    if (!requestedAcademicYear || requestedAcademicYear !== scope.academicYear
      || !requestedTerminal || requestedTerminal !== scope.terminal) {
      const error = new Error('Select a valid academic year and terminal.');
      error.statusCode = 400;
      throw error;
    }

    const [classRecords, subjectRecords] = await Promise.all([
      StudentClass.find({}).select('studentClass').lean(),
      NewSubject.find({}).select('forClass subject newsubject').lean()
    ]);
    const classKeys = new Set(classRecords.map(record => normalizeText(record.studentClass)).filter(Boolean));
    const allowedPairs = new Map();

    subjectRecords.forEach(record => {
      const studentClass = String(record.forClass || '').trim();
      const subject = String(record.newsubject || record.subject || '').trim();
      const key = pairKey(studentClass, subject);
      if (classKeys.has(normalizeText(studentClass)) && subject && !allowedPairs.has(key)) {
        allowedPairs.set(key, { studentClass, subject });
      }
    });

    const submittedRows = formRows(req.body?.examAnalysis);
    if (submittedRows.length !== allowedPairs.size) {
      const error = new Error('Submit an exam mode for every configured class and subject.');
      error.statusCode = 400;
      throw error;
    }

    const seenPairs = new Set();
    const examAnalysis = submittedRows.map(row => {
      const key = pairKey(row?.studentClass, row?.subject);
      const configuredPair = allowedPairs.get(key);
      const examMode = String(row?.examMode || '');
      if (!configuredPair || seenPairs.has(key) || !EXAM_MODES.has(examMode)) {
        const error = new Error('The exam analysis configuration contains an invalid class, subject, or mode.');
        error.statusCode = 400;
        throw error;
      }
      seenPairs.add(key);
      return { ...configuredPair, examMode };
    });

    const hamroSeroferoType = String(req.body?.hamroSeroferoType || '');
    if (!HAMRO_SEROFERO_TYPES.has(hamroSeroferoType)) {
      const error = new Error('Select a valid Hamro Serofero type.');
      error.statusCode = 400;
      throw error;
    }

    const scopedFilter = {
      organizationId: organization.organizationId,
      academicYear: scope.academicYear,
      terminal: scope.terminal
    };
    const [scopedConfiguration, legacyConfiguration] = await Promise.all([
      ExamConfiguration.findOne(scopedFilter).select('_id').lean(),
      ExamConfiguration.findOne({
        organizationId: organization.organizationId,
        academicYear: { $exists: false },
        terminal: { $exists: false }
      }).select('_id').lean()
    ]);

    await ExamConfiguration.findOneAndUpdate(
      scopedConfiguration
        ? scopedFilter
        : legacyConfiguration
          ? { _id: legacyConfiguration._id }
          : scopedFilter,
      {
        $set: {
          organizationId: organization.organizationId,
          academicYear: scope.academicYear,
          terminal: scope.terminal,
          examAnalysis,
          cas: {
            convertedMarksValue: parseNonnegativeNumber(req.body?.casConvertedMarksValue, 'CAS converted marks value'),
            attendanceMarksEnabled: parseBoolean(req.body?.attendanceMarksEnabled),
            attendanceConvertedMarksValue: parseNonnegativeNumber(req.body?.attendanceConvertedMarksValue, 'Attendance converted marks value'),
            hamroSeroferoType
          },
          exam: {
            manualTerminalMarksEntry: parseBoolean(req.body?.manualTerminalMarksEntry)
          }
        }
      },
      {
        upsert: !scopedConfiguration && !legacyConfiguration,
        new: true,
        runValidators: true,
        setDefaultsOnInsert: true
      }
    );
    if (legacyConfiguration && scopedConfiguration) {
      await ExamConfiguration.deleteOne({
        organizationId: organization.organizationId,
        academicYear: { $exists: false },
        terminal: { $exists: false }
      });
    }

    return res.redirect(`/admin/exam-configuration?academicYear=${encodeURIComponent(scope.academicYear)}&terminal=${encodeURIComponent(scope.terminal)}&saved=true`);
  } catch (error) {
    if (error.statusCode === 400) return res.status(400).send(error.message);
    console.error('Unable to save exam configuration:', error);
    return res.status(500).send('Unable to save exam configuration.');
  }
};
