const path = require("path");
const multer  = require('multer')
const fs= require("fs");
const express = require("express");
const bs = require("../utils/bikramSambat");
const app = express();
const mongoose = require("mongoose");
const TotalAttendance = mongoose.models.attendanceTotal || require("../model/totalattendanceSchema");
const bodyParser = require("body-parser");
const { rootDir } = require("../utils/path");
const {
  getOptionalSubjectRoster,
  prepareOptionalSubjectRecords
} = require("../utils/optionalSubjectAnalytics");
const {
  hasPassedComparisonTheory,
  isComparisonAbsent,
  resolveComparisonPassMarks
} = require("../utils/examComparisonAnalytics");
const { isTerminalResultPublished } = require("../utils/terminalResultPublishing");
const {
  buildTeacherSubjectAssignmentIndex,
  getTeacherNamesForSubject
} = require("../utils/teacherSubjectAssignments");
const { studentSchema } = require("../model/schema");
const { studentrecordschema } = require("../model/adminschema");
const { optionalSubStudentSchema } = require("../model/optionalsubstudentschema");
const {
  calculateStudentGpaForMarksheetType,
  hasExamMarkValue,
  isAbsent: isAbsentGpaRecord
} = require("../utils/overallGpaGradeReport");
const { calculatePreprimaryGpa } = require("../utils/preprimaryGpa");
const { calculatePrimaryGpa } = require("../utils/primaryGpa");
const {
  calculateGradeCounterGP,
  resolveGradeCounterTerminal
} = require("../utils/gradeCounter");
const {
  getSchoolAnalysisGrade,
  isStudentAbsentFromRecords
} = require("../utils/schoolAnalysis");
const { summarizeStudentsPassingAllSubjects } = require("../utils/classPassRate");
const { classSchema, subjectSchema,terminalSchema,newsubjectSchema } = require("../model/adminschema");
const {examSchema}= require("../model/examschema");
const { name } = require("ejs");
const subjectlist = mongoose.model("subjectlist", subjectSchema, "subjectlist");
const studentClass = mongoose.model("studentClass", classSchema, "classlist");
const studentClassModel = mongoose.model("studentClass", classSchema, "classlist");
const studentRecord = mongoose.model("studentRecord", studentrecordschema, "studentrecord");

const bcrypt = require("bcrypt");
const {holiday} = require('../model/holidayschema')
const terminal = mongoose.model("terminal", terminalSchema, "terminal");
const terminalModel = mongoose.model("terminal", terminalSchema, "terminal");
const { marksheetsetupschemaForAdmin ,routineSchema} = require("../model/marksheetschema");
const teacherSchema = require("../model/admin").teacherSchema;
const { onlineAttendanceSchema } = require("../model/onlineattendanceschema");
const { fail } = require("assert");
const routineModel = mongoose.model("routine", routineSchema, "routine");
const marksheetSetup = mongoose.model("marksheetSetup", marksheetsetupschemaForAdmin, "marksheetSetup");
const Portfolio = require("../model/portfolio");
const HealthRecord = require("../model/nurseschema");
const onlineAttendance = mongoose.model("onlineAttendance", onlineAttendanceSchema, "onlineAttendance");
app.set("view engine", "ejs");
app.set("view", path.join(rootDir, "views"));
const newsubject = mongoose.model("newsubject", newsubjectSchema, "newsubject");
const examConfigurationController = require("./examConfigurationController");
const usermodel = mongoose.model("users", teacherSchema, "users");
const OptionalSubStudent = mongoose.models.optionalSubStudent
  || mongoose.model("optionalSubStudent", optionalSubStudentSchema, "optionalstudents");
const normalizeSubjectName = (value) => String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
const buildSubjectMarksMap = (subjects) => new Map(
  subjects.map((item) => [normalizeSubjectName(item.newsubject || item.subject), item])
    .filter(([name]) => name)
);
const applyConfiguredSubjectMarks = (subject, subjectMarksMap) => {
  const config = subjectMarksMap.get(normalizeSubjectName(subject.subject));
  if (!config) return subject;

  const configuredValues = {};
  if (config.theory !== undefined && config.theory !== null && Number.isFinite(Number(config.theory))) {
    configuredValues.theoryfullmarks = Number(config.theory);
  }
  if (config.practical !== undefined && config.practical !== null && Number.isFinite(Number(config.practical))) {
    configuredValues.practicalfullmarks = Number(config.practical);
  }
  if (config.passingMarks !== undefined && config.passingMarks !== null && Number.isFinite(Number(config.passingMarks))) {
    configuredValues.passMarks = Number(config.passingMarks);
  }
  return { ...subject, ...configuredValues };
};
const applyConfiguredSubjectMarksToStudents = (students, subjectMarksMap) => {
  students.forEach((student) => {
    student.subjects = (student.subjects || []).map((subject) =>
      applyConfiguredSubjectMarks(subject, subjectMarksMap)
    );
  });
};
const applyOptionalSubjectAssignments = (students, optionalSubjectNames, assignments) => {
  const optionalNameSet = new Set(optionalSubjectNames.map(normalizeSubjectName));
  const assignmentMap = new Map(assignments.map((item) => [
    String(item.reg || '').trim(),
    (item.optionalSubjects || []).map(normalizeSubjectName)
  ]));

  students.forEach((student) => {
    const reg = String(student._id || student.reg || '').trim();
    const assignedNames = assignmentMap.get(reg) || [];
    const selectedOptionalSubjects = optionalSubjectNames.filter((name) =>
      assignedNames.includes(normalizeSubjectName(name))
    );
    const selectedOptionalNameSet = new Set(selectedOptionalSubjects.map(normalizeSubjectName));
    student.selectedOptionalSubjects = selectedOptionalSubjects;
    student.selectedOptionalSubject = selectedOptionalSubjects[0] || '';
    student.optionalSubjectNames = optionalSubjectNames;
    student.subjects = (student.subjects || []).filter((subject) =>
      !optionalNameSet.has(normalizeSubjectName(subject.subject))
      || !assignmentMap.has(reg)
      || selectedOptionalNameSet.has(normalizeSubjectName(subject.subject))
    );
  });
};
const getSlipModel = () => {
 
  if (mongoose.models[`exam_marks`]) {
    return mongoose.models[`exam_marks`];
  }
  return mongoose.model(`exam_marks`, examSchema, `exam_marks`);
};

const MARKSHEET_VIEW_BY_TYPE = {
  preprimary: './exam/preprimarypr',
  primary: './exam/primarytheorypr',
  secondary: './exam/generatemarksheettheorypr'
};
const LEDGER_VIEW_BY_TYPE = {
  preprimary: './exam/ledgerpreprimary',
  primary: './exam/ledgerprimary',
  cas: './exam/ledgerfourfive',
  secondary: './exam/ledger',
  withgpa: './exam/ledgerwithgpa'
};

const issuedNepaliDate = String(bs.ADToBS(new Date()) || '').trim() || new Date().toLocaleDateString('en-GB');

const BS_MONTH_NAMES = {
  1: 'Baisakh',
  2: 'Jestha',
  3: 'Ashadh',
  4: 'Shrawan',
  5: 'Bhadra',
  6: 'Ashwin',
  7: 'Kartik',
  8: 'Mangsir',
  9: 'Poush',
  10: 'Magh',
  11: 'Falgun',
  12: 'Chaitra'
};

const NEPALI_MONTHS = {
  Baisakh: { maxDays: 31 },
  Jestha: { maxDays: 31 },
  Ashadh: { maxDays: 32 },
  Shrawan: { maxDays: 31 },
  Bhadra: { maxDays: 31 },
  Ashwin: { maxDays: 31 },
  Kartik: { maxDays: 30 },
  Mangsir: { maxDays: 29 },
  Poush: { maxDays: 30 },
  Magh: { maxDays: 29 },
  Falgun: { maxDays: 30 },
  Chaitra: { maxDays: 30 }
};

function normalizeText(value) {
  if (!value) return '';
  return String(value).trim().toLowerCase();
}

function getBsMonthNumber(monthName) {
  const normalized = normalizeText(monthName);
  for (const [key, value] of Object.entries(BS_MONTH_NAMES)) {
    if (normalizeText(value) === normalized) {
      return Number.parseInt(key, 10);
    }
  }
  return null;
}

function getBsMonthLength(monthName) {
  return NEPALI_MONTHS[monthName]?.maxDays || 32;
}

function getCanonicalMonthName(monthName) {
  if (!monthName) return '';
  const normalized = normalizeText(monthName);
  for (const [, value] of Object.entries(BS_MONTH_NAMES)) {
    if (normalizeText(value) === normalized) {
      return value;
    }
  }
  return String(monthName).trim();
}

function getStatusIsAbsent(status) {
  if (!status) return false;
  const normalized = normalizeText(status);
  return ['absent', 'ab', 'a', 'false'].includes(normalized);
}

function parseBsDate(bsDateString) {
  if (!bsDateString) return null;
  const parts = String(bsDateString).split('-').map((part) => Number.parseInt(part, 10));
  if (parts.length !== 3 || parts.some((part) => !Number.isFinite(part))) {
    return null;
  }
  return { year: parts[0], month: parts[1], day: parts[2] };
}

function getCurrentBSDate() {
  try {
    if (typeof bs.ADToBS === 'function') {
      const result = bs.ADToBS(new Date());
      const parsed = parseBsDate(result);
      if (parsed) return parsed;
    }
    if (typeof bs.toBS === 'function') {
      const result = bs.toBS(new Date());
      const parsed = parseBsDate(result);
      if (parsed) return parsed;
    }
  } catch (err) {
    console.error('Error converting current date to BS:', err);
  }
  return { year: 2083, month: 2, day: 15 };
}

async function getManualAttendanceData(studentClass, section, academicYear, terminal) {
  const rows = await TotalAttendance.find({
    studentClass: String(studentClass || '').trim(),
    section: String(section || '').trim().toUpperCase(),
    academicYear: String(academicYear || '').trim(),
    terminal: String(terminal || '').trim().toUpperCase(),
  }).select('reg presentDays totalDays').lean();

  return rows
    .filter((row) => String(row?.reg || '').trim())
    .map((row) => ({
      reg: String(row.reg).trim(),
      attendance: Number(row.presentDays) || 0,
      totalWorkingDaysUptoToday: Number(row.totalDays) || 0,
      terminal: String(terminal || '').trim(),
    }));
}

async function getAttendanceDataFromApi(studentClass, section, academicYear, terminal) {
  const normalizedAcademicYear = String(academicYear || '').trim();
  const marksheetSetupDoc = await marksheetSetup.findOne({ academicYear: normalizedAcademicYear }).lean();
  const terminalData = marksheetSetupDoc?.terminals?.find((item) => normalizeText(item.name) === normalizeText(terminal));
  const attendanceStart = parseBsDate(terminalData?.attendancestartdate);
  const attendanceEnd = parseBsDate(terminalData?.attendanceenddate);
  const getDateKey = (date) => date.year * 10000 + date.month * 100 + date.day;
  const isValidAttendanceDate = (date) => date &&
    date.year === Number(normalizedAcademicYear) &&
    Boolean(NEPALI_MONTHS[BS_MONTH_NAMES[date.month]]) &&
    date.day >= 1 && date.day <= getBsMonthLength(BS_MONTH_NAMES[date.month]);

  if (!terminalData || !isValidAttendanceDate(attendanceStart) || !isValidAttendanceDate(attendanceEnd) || getDateKey(attendanceStart) > getDateKey(attendanceEnd)) {
    return [];
  }

  const attendanceStartKey = getDateKey(attendanceStart);
  const attendanceEndKey = getDateKey(attendanceEnd);
  const totalWorkingDays = Math.max(Number(terminalData.workingDays) || 0, 0);

  const holidayDoc = await holiday.findOne({ academicYear: normalizedAcademicYear }).lean();
  const holidayMonthMap = new Map(
    Array.isArray(holidayDoc?.month)
      ? holidayDoc.month.map((monthItem) => [
          getCanonicalMonthName(monthItem?.monthName),
          Array.isArray(monthItem?.holidayDays)
            ? monthItem.holidayDays.map((dayValue) => Number(dayValue))
            : []
        ])
      : []
  );

  const onlineAttendanceDocs = await onlineAttendance
    .find({
      studentClass: String(studentClass).trim(),
      section: String(section).trim(),
      academicYear: normalizedAcademicYear
    })
    .lean();

  return onlineAttendanceDocs.map((onlineDoc) => {
    const reg = String(onlineDoc?.reg || '').trim();
    const attendanceEntries = Array.isArray(onlineDoc?.attendance) ? onlineDoc.attendance : [];
    const absentDayKeys = new Set();

    attendanceEntries.forEach((entry) => {
      const entryAcademicYear = String(entry?.academicYear || '').trim();
      if (entryAcademicYear !== normalizedAcademicYear) return;

      const entryMonthName = String(entry?.month || '').trim();
      const entryMonthNumber = getBsMonthNumber(entryMonthName);
      if (!entryMonthNumber) return;

      const entryDay = Number.parseInt(entry?.day, 10);
      if (!Number.isFinite(entryDay) || entryDay < 1 || entryDay > getBsMonthLength(BS_MONTH_NAMES[entryMonthNumber])) return;
      const entryDateKey = Number(entryAcademicYear) * 10000 + entryMonthNumber * 100 + entryDay;
      if (entryDateKey < attendanceStartKey || entryDateKey > attendanceEndKey) return;

      const holidayDaysForMonth = holidayMonthMap.get(getCanonicalMonthName(entryMonthName)) || [];
      if (holidayDaysForMonth.includes(entryDay)) return;

      if (getStatusIsAbsent(entry?.status)) {
        const canonicalMonthName = getCanonicalMonthName(entryMonthName);
        absentDayKeys.add(`${canonicalMonthName}-${entryDay}`);
      }
    });

    const absentDays = absentDayKeys.size;
    const presentDays = Math.max(totalWorkingDays - absentDays, 0);

    return {
      reg,
      roll: onlineDoc?.roll || '',
      name: onlineDoc?.name || '',
      gender: onlineDoc?.gender || '',
      attendance: presentDays,
      totalWorkingDaysUptoToday: totalWorkingDays,
      terminal: terminalData.name,
      attendanceStartDate: terminalData.attendancestartdate,
      attendanceEndDate: terminalData.attendanceenddate,
      holidayDaysInAcademicYear: (holidayDoc?.month || []).reduce(
        (count, monthItem) => count + (Array.isArray(monthItem?.holidayDays) ? monthItem.holidayDays.length : 0),
        0
      ),
      absentDays,
      currentMonth: BS_MONTH_NAMES[attendanceEnd.month] || '',
      currentDay: attendanceEnd.day,
      currentAcademicYear: normalizedAcademicYear
    };
  });
}


exports.examManagement = async (req, res, next) => {
  try {
    res.render("./exam/examdashboard", { 
      currentPage: "exammanagement",
      user: req.user
    });
  }catch (error) {
    console.error("Error loading exam management page:", error);
    res.status(500).send("Internal Server Error");
  }
}
exports.formatChoose = async (req, res, next) => {
  try {
    res.render("./exam/formatchoose", {
      currentPage: "exammanagement",
      user: req.user
    });
  } catch (error) {
    console.error("Error loading format choose page:", error);
    res.status(500).send("Internal Server Error");
  }
}
exports.generateMarksheet = async (req, res, next) => {
  try {
    const { studentClass, section, terminal, academicYear, format } = req.query;
    const studentClassdata = await studentClassModel.find({}).lean();
    const allTerminals = await terminalModel.find({}).lean();
    const matchingTerminals = allTerminals.filter((item) =>
      String(item.terminal || '').trim().toLowerCase() === String(terminal || '').trim().toLowerCase()
    );
    const selectedTerminal = matchingTerminals.find((item) =>
      String(item.terminalType || '').trim().toUpperCase() === 'TEST'
    ) || matchingTerminals[0];
    const isSelectedTerminalTest = String(selectedTerminal?.terminalType || '').trim().toUpperCase() === 'TEST';
    const isTestFormat = String(format || '').trim().toLowerCase() === 'test';
    const testTerminals = allTerminals.filter((item) => String(item.terminalType || '').trim().toUpperCase() === 'TEST');
    const terminals = isTestFormat ? testTerminals : allTerminals;
    const marksheetSetups = await marksheetSetup.find({}).lean();
    const user = req.user;

    if (isTestFormat && (!studentClass || !section || !terminal || !academicYear)) {
      return res.render('./exam/generatemarksheetTest', {
        currentPage: 'exammanagement',
        studentClassdata,
        terminals,
        studentWisedata: [],
        studentClass: studentClass || '',
        section: section || '',
        terminal: terminal || '',
        academicYear: academicYear || String(marksheetSetups[0]?.academicYear || ''),
        creditHourData: [],
        marksheetSetups,
        testFullMarks: 0,
        testPassMarks: 0,
        user
      });
    }

    let testFullMarks = 0;
    let testPassMarks = 0;
    if (isTestFormat) {
      const selectedTestTerminal = testTerminals.find((item) => String(item.terminal) === String(terminal));
      if (!selectedTestTerminal) return res.status(400).send('Choose a terminal whose type is TEST.');
      testFullMarks = Number(selectedTestTerminal.fullMarks);
      testPassMarks = Number(selectedTestTerminal.passMarks) || 9;
      if (!Number.isFinite(testFullMarks) || testFullMarks <= 0) {
        return res.status(400).send('The selected TEST terminal must have valid full marks.');
      }
    }

    creditHourData = await newsubject.find({ forClass: studentClass }).lean();
    const subjectMarksMap = buildSubjectMarksMap(creditHourData);
    console.log("credit hour data", creditHourData);

    const model = getSlipModel();

    const studentWisedata = await model.aggregate([
      {
        $match: {
          terminal: terminal,
          academicYear: academicYear,
          studentClass: studentClass,
          section: section
        },
      },
      {
        $setWindowFields: {
          partitionBy: "$subject",
          output: {
            highestMarks: { $max: "$theorymarks" }
          }
        }
      },
      {
        $group: {
          _id: "$reg",
          name: { $max: "$name" },
          roll: { $max: "$roll" },
          terminal: { $first: "$terminal" },
          subjects: {
            $push: {
              subject: "$subject",
              status: "$status",
              attendance: "$attendance",
              theorymarks: "$theorymarks",
              practicalmarks: "$practicalmarks",
              theoryfullmarks: "$theoryfullmarks",
              passMarks: "$passMarks",
              practicalfullmarks: "$practicalfullmarks",
              creditHour: "$creditHour",
              totalpracticalmarks: "$totalpracticalmarks",
              worksheetGrades: "$worksheetGrades",
              highestmarks: "$highestMarks",
              terminalmarks: "$terminalmarks"
            }
          }
        }
      },
      {
        $sort: { roll: 1 }
      },
    ]);

    if (!isSelectedTerminalTest) {
      applyConfiguredSubjectMarksToStudents(studentWisedata, subjectMarksMap);
    }

    const [optionalSubjectRecords, optionalAssignments] = await Promise.all([
      newsubject.find({ forClass: studentClass, subjectType: 'optional' })
        .select('newsubject')
        .lean(),
      OptionalSubStudent.find({ studentClass, section, academicYear })
        .select('reg optionalSubjects')
        .lean()
    ]);
    const optionalSubjectNames = [...new Set(optionalSubjectRecords
      .map((item) => String(item.newsubject || '').trim())
      .filter(Boolean))];
    applyOptionalSubjectAssignments(studentWisedata, optionalSubjectNames, optionalAssignments);

    const classSetup = await studentClassModel.findOne({
      studentClass: { $regex: `^${String(studentClass || '').trim()}$`, $options: 'i' }
    }).select('attendanceSource marksheetType').lean();
    const configuredMarksheetType = MARKSHEET_VIEW_BY_TYPE[classSetup?.marksheetType] ? classSetup.marksheetType : 'auto';
    const attendanceData = classSetup?.attendanceSource === 'manual'
      ? await getManualAttendanceData(studentClass, section, academicYear, terminal)
      : await getAttendanceDataFromApi(studentClass, section, academicYear, terminal);
    const attendanceMap = new Map(attendanceData.map(item => [String(item.reg).trim(), item]));
    const selectedYearSetup = marksheetSetups.find((setup) => String(setup.academicYear) === String(academicYear));
    const selectedTerminalSetup = selectedYearSetup?.terminals?.find(
      (item) => normalizeText(item.name) === normalizeText(terminal)
    );
    const terminalWorkingDays = Math.max(Number(selectedTerminalSetup?.workingDays) || 0, 0);
    const attendanceWorkingDays = terminalWorkingDays;

    studentWisedata.forEach((student) => {
      const reg = String(student._id || '').trim();
      const record = attendanceMap.get(reg);
      const rawAttendanceValue = classSetup?.attendanceSource === 'manual'
        ? (record?.attendance ?? 0)
        : (record?.attendance ?? (student.subjects?.[0]?.attendance ?? 0));
      const attendanceValue = Math.min(Math.max(Number(rawAttendanceValue) || 0, 0), attendanceWorkingDays);
      student.subjects = student.subjects.map((sub) => ({ ...sub, attendance: attendanceValue }));
    });

    // Use if-else if-else structure to prevent multiple renders
    if (isTestFormat) {
      return res.render('./exam/generatemarksheetTest', {
        currentPage: 'exammanagement',
        studentClassdata,
        terminals,
        format,
        studentWisedata,
        studentClass,
        section,
        terminal,
        academicYear,
        creditHourData,
        marksheetSetups,
        testFullMarks,
        testPassMarks,
        user
      });
    } else if (format == "practicalonly") {
      if (studentClass < 1 || studentClass.toLowerCase() === "nursery" || studentClass.toLowerCase() === "playgroup" || studentClass.toLowerCase() === "lkg" || studentClass.toLowerCase() === "ukg") {
        return res.render("./exam/preprimarypr", {
          currentPage: "exammanagement",
          studentClassdata: studentClassdata,
          terminals,
          format,
          studentWisedata,
          studentClass,
          section,
          terminal,
          academicYear,
          creditHourData,
          marksheetSetups,
          user: req.user
        });
      } else {
        return res.render("./exam/generatemarksheetpronly", {
          currentPage: "exammanagement",
          studentClassdata: studentClassdata,
          terminals,
          format,
          studentWisedata,
          studentClass,
          section,
          terminal,
          academicYear,
          creditHourData,
          marksheetSetups,
        });
      }
    } else if (format == "internalexternal") {
      return res.render("./exam/generatemarksheetinternalexternal", {
        currentPage: "exammanagement",
        studentClassdata: studentClassdata,
        terminals,
        format,
        user: req.user,
        marksheetSetups,
        studentClass,
        section,
        academicYear,
        terminal,
        studentWisedata,
        creditHourData,
        attendanceWorkingDays,
      });
    } else if (format == "theoryonly") {
      return res.render("./exam/generatemarksheettheoryonly", {
        currentPage: "exammanagement",
        studentClassdata: studentClassdata,
        terminals,
        format,
        studentWisedata,
        studentClass,
        section,
        terminal,
        academicYear,
        creditHourData,
        marksheetSetups,
        issuedNepaliDate,
        user: req.user
      });
    } else if (format == "cdcterminal") {
      if (studentClass < 1 || studentClass.toLowerCase() === "nursery" || studentClass.toLowerCase() === "playgroup" || studentClass.toLowerCase() === "lkg" || studentClass.toLowerCase() === "ukg" || studentClass.toLowerCase() === "one" || studentClass.toLowerCase() === "two" || studentClass.toLowerCase() === "three") {
        return res.render("./exam/generatemarksheetcdcterminalprimary", {
          currentPage: "exammanagement",
          studentClassdata: studentClassdata,
          terminals,
          format,
          studentWisedata,
          studentClass,
          section,
          terminal,
          academicYear,
          creditHourData,
          marksheetSetups,
          user: req.user
        });
      } else {
        return res.render("./exam/generatemarksheetcdcterminal", {
          currentPage: "exammanagement",
          studentClassdata: studentClassdata,
          terminals,
          format,
          studentWisedata,
          studentClass,
          section,
          terminal,
          academicYear,
          creditHourData,
          marksheetSetups,
          user: req.user
        });
      }
    } else {
      const normalizedStudentClass = String(studentClass || '').trim().toLowerCase();
      const automaticView = ['nursery', 'playgroup', 'lkg', 'ukg'].includes(normalizedStudentClass)
        ? MARKSHEET_VIEW_BY_TYPE.preprimary
        : Number(studentClass) >= 1 && Number(studentClass) <= 3
          || ['one', 'two', 'three', 'i', 'ii', 'iii'].includes(normalizedStudentClass)
          ? MARKSHEET_VIEW_BY_TYPE.primary
          : MARKSHEET_VIEW_BY_TYPE.secondary;
      return res.render(MARKSHEET_VIEW_BY_TYPE[configuredMarksheetType] || automaticView, {
        currentPage: "exammanagement",
        studentClassdata: studentClassdata,
        terminals,
        format,
        studentWisedata,
        studentClass: studentClass,
        section,
        terminal,
        academicYear,
        creditHourData,
        marksheetSetups,
        issuedNepaliDate,
        user: req.user
      });
    }
  } catch (error) {
    console.error("Error loading generate marksheet page:", error);
    return res.status(500).send("Internal Server Error");
  }
}

exports.overallGpaGrade = async (req, res) => {
  try {
    const normalize = value => String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const validMarksheetTypes = new Set(['preprimary', 'primary', 'secondary']);
    const marksheetSetups = await marksheetSetup.find({}).select('academicYear terminals.name').lean();
    const classRecords = await studentClassModel.find({})
      .select('studentClass section classorder marksheetType')
      .sort({ classorder: 1, studentClass: 1, section: 1 })
      .lean();
    const terminalRecords = await terminalModel.find({}).select('terminal').lean();
    const academicYears = [...new Set(marksheetSetups
      .map(setup => String(setup.academicYear || '').trim())
      .filter(Boolean))]
      .sort((a, b) => b.localeCompare(a, undefined, { numeric: true, sensitivity: 'base' }));
    const terminals = [...new Set(terminalRecords
      .map(item => String(item.terminal || '').trim())
      .filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
    const academicYear = String(req.query.academicYear || academicYears[0] || '').trim();
    const academicYearSetup = marksheetSetups.find(setup => String(setup.academicYear || '').trim() === academicYear);
    const configuredTerminals = [...new Set((academicYearSetup?.terminals || [])
      .map(item => String(item.name || '').trim())
      .filter(Boolean))];
    const terminal = String(req.query.terminal || '').trim()
      || String(academicYearSetup?.terminals?.[0]?.name || terminals[0] || '').trim();
    const requestedCalculationMode = String(req.query.calculationMode || '').trim().toLowerCase();
    const calculationMode = requestedCalculationMode === 'theory' ? 'theory' : 'theory_practical';

    const classGroups = new Map();
    classRecords.forEach(record => {
      const className = String(record.studentClass || '').trim();
      const classKey = normalize(className);
      if (!className || !classKey) return;
      let group = classGroups.get(classKey);
      if (!group) {
        group = {
          studentClass: className,
          classKey,
          classorder: Number(record.classorder) || 0,
          configuredMarksheetType: String(record.marksheetType || 'auto').trim().toLowerCase(),
          sections: new Map()
        };
        classGroups.set(classKey, group);
      } else if (group.configuredMarksheetType === 'auto'
        && validMarksheetTypes.has(String(record.marksheetType || '').trim().toLowerCase())) {
        group.configuredMarksheetType = String(record.marksheetType).trim().toLowerCase();
      }
      const section = String(record.section || '').trim() || 'No Section';
      group.sections.set(normalize(section), section);
    });

    const resolveMarksheetType = group => {
      if (validMarksheetTypes.has(group.configuredMarksheetType)) return group.configuredMarksheetType;
      const className = normalize(group.studentClass);
      if (['nursery', 'playgroup', 'lkg', 'ukg'].includes(className)) return 'preprimary';
      if (['1', 'one', 'i', '2', 'two', 'ii', '3', 'three', 'iii'].includes(className)) return 'primary';
      return 'secondary';
    };
    const classList = [...classGroups.values()]
      .sort((a, b) => a.classorder - b.classorder
        || a.studentClass.localeCompare(b.studentClass, undefined, { numeric: true, sensitivity: 'base' }))
      .map(group => ({
        ...group,
        marksheetType: resolveMarksheetType(group),
        sections: [...group.sections.values()]
          .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))
          .map(section => ({ section, stats: { students: 0, passed: 0, gradePoints: 0, credits: 0 } }))
      }));
    const selectedClassQuery = req.query.selectedClasses;
    const hasClassSelection = req.query.classSelectionSubmitted === '1'
      || selectedClassQuery !== undefined;
    const selectedClassValues = selectedClassQuery === undefined
      ? []
      : Array.isArray(selectedClassQuery) ? selectedClassQuery : [selectedClassQuery];
    const selectedClassKeys = hasClassSelection
      ? new Set(selectedClassValues.map(normalize))
      : new Set(classList.map(group => group.classKey));
    const reportClassList = classList.filter(group => selectedClassKeys.has(group.classKey));
    const rosterRecords = reportClassList.length
      ? await studentRecord.find({
        $or: reportClassList.flatMap(group => group.sections.map(section => ({
          studentClass: group.studentClass,
          section: section.section === 'No Section' ? { $in: ['', 'No Section', null] } : section.section
        })))
      }).select('reg name roll studentClass section status').lean()
      : [];

    const recordsByTerminal = new Map();
    let subjectConfigs = [];
    let optionalAssignments = [];
    const examAnalysisByTerminal = new Map();
    if (academicYear && terminal) {
      const ExamMark = await getSlipModel();
      const terminalNamesToLoad = [...new Set([...configuredTerminals, terminal])];
      const [examRecords, configuredSubjects, assignments, configurationsByScope] = await Promise.all([
        ExamMark.find({ academicYear, terminal: { $in: terminalNamesToLoad } })
          .select('reg name roll studentClass section subject terminal status theorymarks practicalmarks totalpracticalmarks theoryfullmarks practicalfullmarks worksheetGrades')
          .lean(),
        newsubject.find({})
          .select('forClass newsubject subjectType theory practical theoryCreditHour practicalCreditHour')
          .lean(),
        OptionalSubStudent.find({ academicYear })
          .select('reg studentClass section optionalSubjects')
          .lean(),
        examConfigurationController.getExamAnalysisConfigurations(req, terminalNamesToLoad
          .map(terminalName => ({ academicYear, terminal: terminalName })))
      ]);
      subjectConfigs = configuredSubjects;
      optionalAssignments = assignments;
      terminalNamesToLoad.forEach(terminalName => {
        recordsByTerminal.set(terminalName, examRecords.filter(record => String(record.terminal || '') === terminalName));
        examAnalysisByTerminal.set(
          terminalName,
          configurationsByScope.get(`${academicYear}\u0000${terminalName}`)?.examAnalysis || []
        );
      });
    }

    const subjectConfigMap = new Map();
    const optionalSubjectNames = new Set();
    subjectConfigs.forEach(config => {
      const classKey = normalize(config.forClass);
      const subjectKey = normalizeSubjectName(config.newsubject);
      if (!classKey || !subjectKey) return;
      subjectConfigMap.set(`${classKey}|${subjectKey}`, config);
      if (String(config.subjectType || '').trim().toLowerCase() === 'optional') {
        optionalSubjectNames.add(`${classKey}|${subjectKey}`);
      }
    });
    const optionalAssignmentMap = new Map(optionalAssignments.map(item => [
      `${normalize(item.studentClass)}|${normalize(String(item.section || '').trim() || 'No Section')}|${String(item.reg || '').trim()}`,
      new Set((item.optionalSubjects || []).map(normalizeSubjectName))
    ]));
    const reportSectionKeys = new Set(reportClassList.flatMap(group => group.sections.map(section =>
      `${group.classKey}|${normalize(section.section)}`
    )));
    const formatPercent = (stats) => stats.students ? (stats.passed / stats.students * 100).toFixed(1) : '';
    const formatGpa = (stats) => stats.credits ? (stats.gradePoints / stats.credits).toFixed(2) : '';
    const emptyStats = () => ({ students: 0, passed: 0, gradePoints: 0, credits: 0 });
    const calculateTerminalStats = (terminalRecords, terminalExamAnalysis) => {
      const examModeBySubject = new Map();
      terminalExamAnalysis.forEach(item => {
        const classKey = normalize(item.studentClass);
        const subjectKey = normalizeSubjectName(item.subject);
        if (classKey && subjectKey) {
          examModeBySubject.set(
            `${classKey}|${subjectKey}`,
            String(item.examMode || '').trim().toUpperCase()
          );
        }
      });

      const studentsBySection = new Map();
      terminalRecords.forEach(record => {
        const sectionKey = `${normalize(record.studentClass)}|${normalize(String(record.section || '').trim() || 'No Section')}`;
        const studentKey = String(record.reg || `${record.name || ''}|${record.roll || ''}`).trim();
        const subjectKey = normalizeSubjectName(record.subject);
        if (!reportSectionKeys.has(sectionKey) || !studentKey || !subjectKey) return;
        if (!studentsBySection.has(sectionKey)) studentsBySection.set(sectionKey, new Map());
        const students = studentsBySection.get(sectionKey);
        if (!students.has(studentKey)) {
          students.set(studentKey, { studentKey, reg: String(record.reg || '').trim(), subjects: new Map() });
        }
        const student = students.get(studentKey);
        if (!student.subjects.has(subjectKey)) student.subjects.set(subjectKey, record);
      });

      const sectionStatsByKey = new Map();
      const evaluatedStudentKeys = new Set();
      const absentStudentKeys = new Set();
      const classStats = new Map();
      const allStats = emptyStats();
      reportClassList.forEach(group => {
        const classKey = group.classKey;
        const groupStats = emptyStats();
        group.sections.forEach(section => {
          const sectionKey = `${classKey}|${normalize(section.section)}`;
          const sectionStats = emptyStats();
          const students = studentsBySection.get(sectionKey) || new Map();
          students.forEach(student => {
            const assignmentKey = `${classKey}|${normalize(section.section)}|${student.reg}`;
            const selectedOptional = optionalAssignmentMap.get(assignmentKey);
            const includedSubjects = [];
            student.subjects.forEach((record, subjectKey) => {
              const optionalKey = `${classKey}|${subjectKey}`;
              if (optionalSubjectNames.has(optionalKey)
                && (!selectedOptional || !selectedOptional.has(subjectKey))) return;
              const config = subjectConfigMap.get(optionalKey) || {};
              const configuredExamMode = examModeBySubject.get(optionalKey)
                || (Number(config.practical) > 0 ? 'THEORY_PRACTICAL' : 'THEORY_ONLY');
              const examMode = calculationMode === 'theory' ? 'THEORY_ONLY' : configuredExamMode;
              includedSubjects.push({ record, config, examMode });
            });
            const studentResult = calculateStudentGpaForMarksheetType(group.marksheetType, includedSubjects);
            if (!studentResult.hasSubjects) return;
            const evaluatedStudentKey = `${sectionKey}|${student.studentKey}`;
            evaluatedStudentKeys.add(evaluatedStudentKey);
            if (includedSubjects.some(subject => isAbsentGpaRecord(subject.record))) {
              absentStudentKeys.add(evaluatedStudentKey);
            }
            sectionStats.students += 1;
            if (studentResult.passed) sectionStats.passed += 1;
            sectionStats.gradePoints += studentResult.gradePoints;
            sectionStats.credits += studentResult.credits;
            groupStats.students += 1;
            if (studentResult.passed) groupStats.passed += 1;
            groupStats.gradePoints += studentResult.gradePoints;
            groupStats.credits += studentResult.credits;
          });
          sectionStatsByKey.set(sectionKey, sectionStats);
          allStats.students += sectionStats.students;
          allStats.passed += sectionStats.passed;
          allStats.gradePoints += sectionStats.gradePoints;
          allStats.credits += sectionStats.credits;
        });
        classStats.set(classKey, groupStats);
      });
      return { sectionStatsByKey, evaluatedStudentKeys, absentStudentKeys, classStats, allStats };
    };
    const selectedTerminalStats = calculateTerminalStats(
      recordsByTerminal.get(terminal) || [],
      examAnalysisByTerminal.get(terminal) || []
    );
    const { evaluatedStudentKeys, absentStudentKeys, classStats, allStats } = selectedTerminalStats;
    reportClassList.forEach(group => group.sections.forEach(section => {
      section.stats = selectedTerminalStats.sectionStatsByKey.get(
        `${group.classKey}|${normalize(section.section)}`
      ) || emptyStats();
    }));
    const terminalComparisons = configuredTerminals.map(terminalName => {
      const terminalRecords = recordsByTerminal.get(terminalName) || [];
      if (!terminalRecords.some(hasExamMarkValue)) return null;
      const terminalStats = terminalName === terminal
        ? selectedTerminalStats
        : calculateTerminalStats(
          terminalRecords,
          examAnalysisByTerminal.get(terminalName) || []
        );
      const passPercent = formatPercent(terminalStats.allStats);
      return passPercent ? { terminal: terminalName, passPercent } : null;
    }).filter(Boolean);
    const activeRoster = rosterRecords.filter(student => normalize(student.status) !== 'inactive');
    const rosterKeys = new Set(activeRoster.map(student => {
      const sectionKey = `${normalize(student.studentClass)}|${normalize(String(student.section || '').trim() || 'No Section')}`;
      const studentKey = String(student.reg || `${student.name || ''}|${student.roll || ''}`).trim();
      return `${sectionKey}|${studentKey}`;
    }));
    const passRateGroups = [
      { label: 'ECD (Nursery, LKG, UKG)', classNames: new Set(['nursery', 'nur', 'lkg', 'ukg']) },
      { label: 'One-Three Pass%', classNames: new Set(['1', 'one', 'i', '2', 'two', 'ii', '3', 'three', 'iii']) },
      { label: 'Four-Seven Pass%', classNames: new Set(['4', 'four', 'iv', '5', 'five', 'v', '6', 'six', 'vi', '7', 'seven', 'vii']) },
      { label: 'Eight-Ten Pass%', classNames: new Set(['8', 'eight', 'viii', '9', 'nine', 'ix', '10', 'ten', 'x']) }
    ].map(group => {
      const stats = { students: 0, passed: 0 };
      reportClassList.forEach(classGroup => {
        if (!group.classNames.has(normalize(classGroup.studentClass))) return;
        const classResult = classStats.get(classGroup.classKey);
        if (!classResult) return;
        stats.students += classResult.students;
        stats.passed += classResult.passed;
      });
      return { label: group.label, passPercent: formatPercent(stats) };
    });
    res.render('./exam/overallgpagrade', {
      classList,
      reportClassList,
      selectedClassKeys,
      calculationMode,
      classStats,
      academicYears,
      terminals,
      academicYear,
      terminal,
      overall: {
        passPercent: formatPercent(allStats),
        gpa: formatGpa(allStats),
        totalStudents: rosterKeys.size,
        absentStudents: [...rosterKeys].filter(key =>
          !evaluatedStudentKeys.has(key) || absentStudentKeys.has(key)
        ).length
      },
      passRateGroups,
      terminalComparisons,
      formatPercent,
      formatGpa
    });
  } catch (error) {
    console.error('Error loading overall GPA grade report:', error);
    res.status(500).send('Unable to load overall GPA grade report');
  }
};

exports.generateMarksheetStudent = async (req, res, next) => {
  try {
   const {section,terminal,academicYear,format,reg} = req.query;
   const studentClass = req.query.studentClass || 'nursery';

   if(!reg)
   {
    return res.send("<center><h2>Please Provide Registration Number.</h2></center> <br> <center><a href='/myresult?studentClass="+studentClass+"&section="+section+"&terminal="+terminal+"&academicYear="+academicYear+"' style=\"border:2px solid gray;text-decoration:none;padding:10px 20px;background-color:orange;\">Go Back</a></center>");
   }
  
    const studentClassdata = await studentClassModel.find({}).lean();
    const terminals = await terminalModel.find({}).lean();
    const creditHourData = await newsubject.find({ forClass: studentClass }).lean();
    const subjectMarksMap = buildSubjectMarksMap(creditHourData);
    const matchingTerminals = terminals.filter((item) =>
      String(item.terminal || '').trim().toLowerCase() === String(terminal || '').trim().toLowerCase()
    );
    const selectedTerminal = matchingTerminals.find((item) =>
      String(item.terminalType || '').trim().toUpperCase() === 'TEST'
    ) || matchingTerminals[0];
    const isSelectedTerminalTest = String(selectedTerminal?.terminalType || '').trim().toUpperCase() === 'TEST';
       const marksheetSetups = await marksheetSetup.find({}).lean();
    const classSetup = await studentClassModel.findOne({
      studentClass: { $regex: `^${String(studentClass || '').trim()}$`, $options: 'i' }
    }).select('marksheetType').lean();
    const configuredMarksheetView = MARKSHEET_VIEW_BY_TYPE[classSetup?.marksheetType];
  
   
    const user = req.user;

    const model = getSlipModel();

  
  const studentWisedata = await model.aggregate([
  {
    $match: {
      terminal: terminal, academicYear:academicYear, studentClass: studentClass, section: section,reg:reg  // ← filter by terminal
    },
  },
  {
    $setWindowFields:{
      partitionBy: "$subject",
      output:{
        highestMarks: {$max:"$theorymarks"}
      }
    }
  },
  
  {
    $group: {
      _id: "$reg",
      name: { $first: "$name" },
      roll: { $first: "$roll" },
      terminal: { $first: "$terminal" }, 
       attendance: {
        $max: {
          $cond: [
            { $eq: ["$subject", "NEPALI"] },
            "$attendance",
            null
          ]
        }
      },// optional
      subjects: {
        $push: {
          subject: "$subject",
          attendance: "$attendance",
          theorymarks: "$theorymarks",
          practicalmarks: "$totalpracticalmarks",
          theoryfullmarks: "$theoryfullmarks",
          passMarks: "$passMarks",
          practicalfullmarks: "$practicalfullmarks",
          creditHour: "$creditHour",
          worksheetGrades: "$worksheetGrades",
          highestmarks: "$highestMarks"
         
        }
      }
    }
  },
  {
    $sort: { roll: 1 }  // optional: sort students by roll
  },

])

  if (!isSelectedTerminalTest) {
    applyConfiguredSubjectMarksToStudents(studentWisedata, subjectMarksMap);
  }

  const [optionalSubjectRecords, optionalAssignments] = await Promise.all([
    newsubject.find({ forClass: studentClass, subjectType: 'optional' })
      .select('newsubject')
      .lean(),
    OptionalSubStudent.find({ studentClass, section, academicYear })
      .select('reg optionalSubjects')
      .lean()
  ]);
  const optionalSubjectNames = [...new Set(optionalSubjectRecords
    .map((item) => String(item.newsubject || '').trim())
    .filter(Boolean))];
  applyOptionalSubjectAssignments(studentWisedata, optionalSubjectNames, optionalAssignments);


   if(format==="theorypractical")
   {
    const renderData = {
      currentPage: "exammanagement",
      studentClassdata,
      terminals,
      format,
      studentWisedata,
      studentClass,
      section,
      terminal,
      academicYear,
      creditHourData,
      marksheetSetups,
      user: req.user
    };
    if (configuredMarksheetView) return res.render(configuredMarksheetView, renderData);

    const normalizedStudentClass = String(studentClass || '').trim().toLowerCase();
    if (Number(studentClass) >= 1 && Number(studentClass) <= 3
      || ['one', 'two', 'three'].includes(normalizedStudentClass)) {
      return res.render("./exam/primarytheorypr", renderData);
    }
    if (['nursery', 'playgroup', 'lkg', 'ukg'].includes(normalizedStudentClass)) {
      return res.render("./exam/preprimarypr", renderData);
    }
    if (['four', 'five', '4', '5'].includes(normalizedStudentClass)) {
      return res.render("./exam/marksheetfourfive", renderData);
    }
    return res.render("./exam/generatemarksheettheorypr", renderData);
  }
  

  else if(format=="practicalonly")
  {
    res.render("./exam/generatemarksheetpronly", {
      currentPage: "exammanagement",
           studentClassdata:studentClassdata,
            terminals,
            format,
            studentWisedata,
            studentClass,
            section,
            terminal,
            academicYear,
            creditHourData,
            marksheetSetups,
    });
  } 
  else if(format=="internalexternal")
  {
    res.render("./exam/generatemarksheetinternalexternal", {
      currentPage: "exammanagement",
      studentClassdata:studentClassdata,
      terminals,
      format,
      user: req.user
    });
  }
  else if(format=="theoryonly")
   {
    res.render("./exam/generatemarksheettheoryonly", {
      currentPage: "exammanagement",

            studentClassdata:studentClassdata,
            terminals,
            format,
            studentWisedata,
            studentClass,
            section,
            terminal,
            academicYear,
            creditHourData,
            marksheetSetups,
            issuedNepaliDate,
           
      user: req.user
    });
  }
  }
  catch (error) {
    console.error("Error loading generate marksheet page:", error);
    res.status(500).send("Internal Server Error");
  }
}

exports.marksheetSetup = async (req, res, next) => {
  try {
    res.render("./exam/marksheetsetup", {
      currentPage: "exammanagement",
      user: req.user
    });
  }
    catch (error) {
    console.error("Error loading marksheet setup page:", error);
    res.status(500).send("Internal Server Error");
  }
}

exports.saveMarksheetSetup = async (req, res) => {
  try {
    const total = req.body.totalTerminals;
    const terminals = [];

    for (let i = 1; i <= total; i++) {
      const name = req.body[`name${i}`];
      const workingDays = req.body[`workingDays${i}`];
      const resultpublishdate = req.body[`resultpublishdate${i}`];
      const attendancestartdate = req.body[`attendancestartdate${i}`];
      const attendanceenddate = req.body[`attendanceenddate${i}`];

      if (name && workingDays && resultpublishdate && attendancestartdate && attendanceenddate) {
        terminals.push({
          name,
          workingDays: Number(workingDays),
          resultpublishdate,
          attendancestartdate,
          attendanceenddate
        });
      }
    }

    // Check if we're updating an existing setup
    if (req.query.edit === 'true' && req.query.id) {
      // Update existing setup
      await marksheetSetup.findByIdAndUpdate(req.query.id, {
        schoolName: req.body.schoolName,
        address: req.body.address,
        phone: req.body.phone,
        email: req.body.email,
        website: req.body.website,
        academicYear: req.body.academicYear,
        totalTerminals: total,
        terminals
      });
    } else {
      // Create new setup
      await marksheetSetup.create({
        schoolName: req.body.schoolName,
        address: req.body.address,
        phone: req.body.phone,
        email: req.body.email,
        website: req.body.website,
        academicYear: req.body.academicYear,
        totalTerminals: total,
        terminals
      });
    }

    res.redirect('/marksheetsetup');
  } catch (err) {
    console.error(err);
    res.status(500).send("Error saving marksheet setup");
  }
};
exports.deletemarksheetSetup = async (req, res) => {
  try {
    const { id } = req.params;
    await marksheetSetup.findByIdAndDelete(id);
    res.redirect('/marksheetsetup');
  } catch (err) {
    console.error("Error deleting marksheet setup:", err);
    res.status(500).send("Error deleting marksheet setup: " + err.message);
  }
};

exports.admitCard = async (req, res, next) => {
  try {
    const {studentClass,section,terminal,academicYear} = req.query;

    const studentClassdata = await studentClassModel.find({}).lean();
       const marksheetSetups = await marksheetSetup.find({}).lean();
       const studentRecords = await studentRecord.find({ studentClass: studentClass}).lean();
       const examRoutines = await routineModel.find({ studentClass: studentClass, terminal: terminal}).lean();
       console.log("Exam Routines:", examRoutines);
    res.render("./exam/admitcard", {
      currentPage: "exammanagement",
      studentClassdata:studentClassdata,
      marksheetSetups,
      studentRecords,
      user: req.user,
      examRoutines,
      terminal,academicYear,studentClass,section
    });
  
  } catch (error) {
    console.error("Error loading admit card page:", error);
    res.status(500).send("Internal Server Error");
  }
}

exports.examRoutine = async (req, res, next) => {
  try {
    const {studentClass,section,academicYear,terminal} = req.query;
    const studentClassdata = await studentClassModel.find({}).lean();
    const subjectData = await newsubject.find({}).lean();
       const marksheetSetups = await marksheetSetup.find({}).lean();
       const examRoutines = await routineModel.find();
         res.render("./exam/examroutine", {
      currentPage: "exammanagement",
      studentClassdata,
      marksheetSetups,
      user: req.user,
      academicYear,studentClass,section,
      subjectData,
      terminal,
      examRoutines,
      editing:false,
    });
       
  } catch (error) {
    console.error("Error loading exam routine page:", error);
    res.status(500).send("Internal Server Error");
  } 

}
exports.routineTerminalChoose = async (req, res, next) => {
  try {
    const marksheetSetups = await marksheetSetup.find({}).lean();
    res.render("./exam/routineterminalchoose", {  
      currentPage: "exammanagement",
      user: req.user,
      marksheetSetups
    });
  } catch (error) {
    console.error("Error loading routine terminal choose page:", error);
    res.status(500).send("Internal Server Error");
  }
}
exports.saveExamRoutine = async (req, res, next) => {
  try {
    const { studentClass, section, academicYear, terminal,routineId,editing } = req.query;
    if(routineId && editing==="true")
    {
      await routineModel.findByIdAndUpdate(routineId, req.body);
      return res.redirect(`/examroutine?studentClass=${studentClass}&academicYear=${academicYear}&terminal=${terminal}`);
    }
    else
    {

    
    await routineModel.create(req.body);
    res.redirect(`/examroutine?studentClass=${req.body.studentClass}&academicYear=${req.body.academicYear}&terminal=${req.body.terminal}`);
    }
  } catch (error) {
    console.error("Error saving exam routine:", error);
    res.status(500).send("Internal Server Error");
  }
}
exports.analytics = async (req, res, next) => {
  try{

    const {terminal,studentClass,section,academicYear,subject} = req.query;
    const sectionMode = req.query.sectionMode === 'with-section' || (req.query.sectionMode === undefined && section && section !== 'all')
      ? 'with-section'
      : 'all';
    const [studentClassdata, marksheetSetups, subjects] = await Promise.all([
      studentClassModel.find({}).select('studentClass section classorder').sort({ classorder: 1, studentClass: 1, section: 1 }).lean(),
      marksheetSetup.find({}).select('academicYear terminals.name').lean(),
      newsubject.find({}).select('newsubject forClass subjectType passingMarks').lean()
    ]);
    const availableClassNames = [...new Set(studentClassdata
      .map(item => String(item.studentClass || '').trim())
      .filter(Boolean))];
    const hasClassSelection = req.query.classSelectionApplied === '1' || req.query.studentClasses !== undefined;
    const requestedClassValues = Array.isArray(req.query.studentClasses)
      ? req.query.studentClasses.map(value => String(value).trim())
      : req.query.studentClasses ? [String(req.query.studentClasses).trim()] : [];
    const selectedClasses = hasClassSelection
      ? availableClassNames.filter(className => requestedClassValues.includes(className))
      : studentClass ? [String(studentClass)] : availableClassNames;
    const availableTerminalNames = (marksheetSetups[0]?.terminals || []).map(item => String(item.name));
    const hasTerminalSelection = req.query.comparisonTerminals !== undefined;
    const requestedTerminalValues = Array.isArray(req.query.comparisonTerminals)
      ? req.query.comparisonTerminals.map(String)
      : req.query.comparisonTerminals ? [String(req.query.comparisonTerminals)] : [];
    const defaultComparisonTerminal = availableTerminalNames.find(name => name.toUpperCase() === 'FIRST')
      || availableTerminalNames[0];
    const selectedComparisonTerminals = hasTerminalSelection
      ? availableTerminalNames.filter(name => requestedTerminalValues.includes(name))
      : terminal ? [String(terminal)] : defaultComparisonTerminal ? [defaultComparisonTerminal] : [];
    const availableAnalyticsColumns = ['subject', 'total', 'pass', 'passPercent', 'fail', 'failPercent', 'average'];
    const hasColumnSelection = req.query.columnSelectionApplied === '1' || req.query.visibleColumns !== undefined;
    const requestedColumnValues = Array.isArray(req.query.visibleColumns)
      ? req.query.visibleColumns.map(String)
      : req.query.visibleColumns ? [String(req.query.visibleColumns)] : [];
    const selectedColumns = hasColumnSelection
      ? availableAnalyticsColumns.filter(columnName => requestedColumnValues.includes(columnName))
      : availableAnalyticsColumns;
    const hasAnalyticsFilters = Boolean(String(academicYear || '').trim());

    if (!hasAnalyticsFilters) {
      return res.render("./exam/analytics", {
        currentPage: "exammanagement",
        user: req.user,
        academicYear: 'All Years',
        studentClassdata,
        marksheetSetups,
        subjects,
        failpersectionlookup: {},
        combinationsofFailStudentAccrossTerminals: [],
        comparisonData: [],
        comparisonTerminals: [],
        selectedComparisonTerminals,
        selectedColumns,
        selectedClasses,
        sectionMode,
        selectedClassFilter: '',
        selectedSection: '',
        selectedSubject: 'all',
        selectedAcademicYear: '',
        hasAnalyticsFilters: false
      });
    }

    const model = getSlipModel();
    const matchStage = {};
    if (academicYear) {
      matchStage.academicYear = academicYear;
    }
    if (terminal) {
      matchStage.terminal = terminal;
    } else if (hasTerminalSelection) {
      matchStage.terminal = { $in: selectedComparisonTerminals };
    }
    const classAliases = {
      nursery: ['Nursery', 'nursery'], lkg: ['LKG', 'lkg'], ukg: ['UKG', 'ukg'],
      one: ['One', 'one', '1'], two: ['Two', 'two', '2'], three: ['Three', 'three', '3'],
      four: ['Four', 'four', '4'], five: ['Five', 'five', '5'], six: ['Six', 'six', '6'],
      seven: ['Seven', 'seven', '7'], eight: ['Eight', 'eight', '8'], nine: ['Nine', 'nine', '9'], ten: ['Ten', 'ten', '10']
    };
    const comparisonClassKey = (value) => {
      const key = String(value || '').trim().toLowerCase().replace(/^(class|grade)\s+/, '');
      return Object.keys(classAliases).find(alias =>
        alias === key || classAliases[alias].some(name => String(name).toLowerCase() === key)
      ) || key;
    };
    const selectedClassValues = [...new Set(selectedClasses.flatMap(className => {
      const classKey = comparisonClassKey(className);
      return classAliases[classKey] || [className];
    }))];
    if (hasClassSelection || studentClass) {
      matchStage.studentClass = { $in: selectedClassValues };
    }
    if (sectionMode === 'with-section' && section && section !== 'all') {
      matchStage.section = section;
    }
    const optionalAssignmentQuery = { academicYear: String(academicYear) };
    if(subject)
    {
      matchStage.subject= subject;
    }

    // Determine present students across all relevant subjects for each report scope.
    const activeStudentScope = { ...matchStage };
    delete activeStudentScope.subject;
    const [scopedExamMarks, optionalAssignments] = await Promise.all([
      model.find(activeStudentScope)
        .select('_id reg name roll studentClass section terminal academicYear subject theorymarks passMarks status')
        .lean(),
      OptionalSubStudent.find(optionalAssignmentQuery)
        .select('reg studentClass section optionalSubjects')
        .lean()
    ]);
    const getComparableTheoryMarks = (record) => {
      const theoryMarks = Number(record?.theorymarks);
      return Number.isFinite(theoryMarks)
        && Math.abs(theoryMarks - 0.000001) >= 0.0000001
        ? theoryMarks
        : 0;
    };
    const optionalSubjectsByClass = new Map();
    const optionalSubjectsByName = new Map();
    subjects.forEach(config => {
      const subjectName = String(config.newsubject || '').trim();
      if (!subjectName || String(config.subjectType || '').toLowerCase() !== 'optional') return;
      const classKey = comparisonClassKey(config.forClass);
      const subjectKey = normalizeSubjectName(subjectName);
      const subjectConfig = {
        name: subjectName,
        passingMarks: Number(config.passingMarks)
      };
      if (!optionalSubjectsByClass.has(classKey)) optionalSubjectsByClass.set(classKey, new Map());
      optionalSubjectsByClass.get(classKey).set(subjectKey, subjectConfig);
      if (!optionalSubjectsByName.has(subjectKey)) optionalSubjectsByName.set(subjectKey, subjectConfig);
    });
    optionalAssignments.forEach(assignment => {
      const classKey = comparisonClassKey(assignment.studentClass);
      const assignedSubjects = new Set((assignment.optionalSubjects || []).map(normalizeSubjectName));
      for (const subjectKey of assignedSubjects) {
        const subjectConfig = optionalSubjectsByClass.get(classKey)?.get(subjectKey)
          || optionalSubjectsByName.get(subjectKey);
        if (!subjectConfig) continue;
        if (!optionalSubjectsByClass.has(classKey)) optionalSubjectsByClass.set(classKey, new Map());
        if (!optionalSubjectsByClass.get(classKey).has(subjectKey)) {
          optionalSubjectsByClass.get(classKey).set(subjectKey, subjectConfig);
        }
      }
    });
    const optionalAssignmentsByStudent = new Map();
    optionalAssignments.forEach(assignment => {
      const registrationNumber = String(assignment.reg || '').trim();
      if (!registrationNumber) return;
      const assignmentKey = JSON.stringify([
        comparisonClassKey(assignment.studentClass),
        normalizeSubjectName(assignment.section),
        registrationNumber
      ]);
      optionalAssignmentsByStudent.set(
        assignmentKey,
        new Set((assignment.optionalSubjects || []).map(normalizeSubjectName))
      );
    });
    const uniqueExamMarks = [...scopedExamMarks.reduce((recordsByStudentSubject, record) => {
      const studentKey = String(record.reg ?? '').trim()
        || `${String(record.name ?? '').trim()}-${String(record.roll ?? '').trim()}`;
      const recordKey = [
        studentKey,
        String(record.studentClass ?? '').trim().toLowerCase(),
        String(record.section ?? '').trim().toLowerCase(),
        String(record.terminal ?? '').trim().toLowerCase(),
        String(record.academicYear ?? '').trim(),
        String(record.subject ?? '').trim().toLowerCase()
      ].join('|');
      const currentRecord = recordsByStudentSubject.get(recordKey);

      if (!currentRecord
        || isComparisonAbsent(record)
        || (!isComparisonAbsent(currentRecord)
          && getComparableTheoryMarks(record) > getComparableTheoryMarks(currentRecord))) {
        recordsByStudentSubject.set(recordKey, record);
      }
      return recordsByStudentSubject;
    }, new Map()).values()];
    const studentScopeKey = student => JSON.stringify([
      String(student.academicYear || '').trim(),
      String(student.terminal || '').trim(),
      comparisonClassKey(student.studentClass),
      normalizeSubjectName(student.section),
      String(student.reg || '').trim()
    ]);
    const studentStatesByScope = new Map();
    uniqueExamMarks.forEach(record => {
      const registrationNumber = String(record.reg || '').trim();
      if (!registrationNumber) return;
      const classKey = comparisonClassKey(record.studentClass);
      const subjectKey = normalizeSubjectName(record.subject);
      const assignmentKey = JSON.stringify([
        classKey,
        normalizeSubjectName(record.section),
        registrationNumber
      ]);
      const assignedSubjects = optionalAssignmentsByStudent.get(assignmentKey);
      if (optionalSubjectsByClass.get(classKey)?.has(subjectKey)
        && !assignedSubjects?.has(subjectKey)) return;

      const key = studentScopeKey(record);
      const state = studentStatesByScope.get(key) || {
        student: {
          reg: registrationNumber,
          studentClass: String(record.studentClass || '').trim(),
          section: String(record.section || '').trim(),
          academicYear: String(record.academicYear || '').trim(),
          terminal: String(record.terminal || '').trim()
        },
        hasRelevantSubject: false,
        isAbsent: false
      };
      state.hasRelevantSubject = true;
      if (isComparisonAbsent(record)) state.isAbsent = true;
      studentStatesByScope.set(key, state);
    });
    const presentStudentStates = [...studentStatesByScope.entries()]
      .filter(([, state]) => state.hasRelevantSubject && !state.isAbsent);
    const activeStudentKeys = presentStudentStates.map(([, state]) => state.student);
    const presentStudentScopeKeys = new Set(presentStudentStates.map(([key]) => key));
    const activeRecordIds = uniqueExamMarks
      .filter(record => presentStudentScopeKeys.has(studentScopeKey(record)))
      .map(record => record._id);
    matchStage._id = { $in: activeRecordIds };

    const comparisonSubjectConfigs = new Map();
    subjects.forEach(config => {
      const configKey = JSON.stringify([
        comparisonClassKey(config.forClass),
        normalizeSubjectName(config.newsubject)
      ]);
      const currentConfig = comparisonSubjectConfigs.get(configKey);
      if (!currentConfig || !(Number(currentConfig.passingMarks) > 0)) {
        comparisonSubjectConfigs.set(configKey, config);
      }
    });

    const activeRecordIdSet = new Set(activeRecordIds.map(String));
    const comparisonGroupsBySubject = new Map();
    const subjectsMissingPassMarks = new Set();
    uniqueExamMarks.forEach(record => {
      if (!activeRecordIdSet.has(String(record._id))) return;
      if (subject && String(record.subject ?? '') !== String(subject)) return;
      if (isComparisonAbsent(record)) return;

      const configKey = JSON.stringify([
        comparisonClassKey(record.studentClass),
        normalizeSubjectName(record.subject)
      ]);
      const subjectConfig = comparisonSubjectConfigs.get(configKey);
      const passMarks = resolveComparisonPassMarks(record, subjectConfig);
      const theoryMarks = getComparableTheoryMarks(record);
      const key = JSON.stringify([
        record.subject,
        record.terminal,
        record.academicYear,
        record.studentClass,
        record.section
      ]);
      let group = comparisonGroupsBySubject.get(key);
      if (!group) {
        group = {
          _id: {
            subject: record.subject,
            terminal: record.terminal,
            academicYear: record.academicYear,
            studentClass: record.studentClass,
            section: record.section
          },
          totalStudents: 0,
          passtheory: 0,
          avgMarks: 0
        };
        comparisonGroupsBySubject.set(key, group);
      }

      group.totalStudents += 1;
      group.avgMarks += theoryMarks;
      if (passMarks === null) {
        subjectsMissingPassMarks.add(`${record.studentClass} / ${record.subject}`);
      } else if (hasPassedComparisonTheory(record, theoryMarks, passMarks)) {
        group.passtheory += 1;
      }
    });
    const terminalComparison = [...comparisonGroupsBySubject.values()].map(group => ({
      ...group,
      failtheory: group.totalStudents - group.passtheory,
      avgMarks: group.totalStudents ? group.avgMarks / group.totalStudents : 0
    }));
    if (subjectsMissingPassMarks.size) {
      console.warn(
        '[analytics] No positive theory pass mark found for:',
        [...subjectsMissingPassMarks].join(', ')
      );
    }

    const [
      failcountpersection,
      combinationsofFailStudentAccrossTerminals
    ] = await Promise.all([
      model.aggregate([
        { $match: matchStage },
        {
          $group: {
            _id: { studentClass: "$studentClass", section: "$section", terminal: "$terminal", academicYear: "$academicYear", reg: "$reg" },
            section: { $first: "$section" },
            studentClass: { $first: "$studentClass" },
            name: { $first: "$name" },
            subjects: {
              $push: {
                subject: "$subject",
                theorymarks: "$theorymarks",
                practicalmarks: "$practicalmarks",
                passMarks: "$passMarks"
              }
            }
          }
        },
        {
          $addFields: {
            failedSubjects: {
              $filter: {
                input: "$subjects",
                as: "sub",
                cond: { $lt: ["$$sub.theorymarks", "$$sub.passMarks"] }
              }
            },
            failCount: {
              $size: {
                $filter: {
                  input: "$subjects",
                  as: "sub",
                  cond: { $lt: ["$$sub.theorymarks", "$$sub.passMarks"] }
                }
              }
            }
          }
        },
        { $match: { failCount: { $gt: 0 } } },
        {
          $group: {
            _id: { failCount: "$failCount", studentClass: "$studentClass", section: "$section", terminal: "$terminal", academicYear: "$academicYear" },
            section: { $first: "$section" },
            studentClass: { $first: "$studentClass" },
            name: { $push: { name: "$name", failedSubjects: "$failedSubjects" } },
            totalFailCount: { $sum: 1 }
          }
        },
        { $sort: { "_id.studentClass": 1, "_id.section": 1, "_id.failCount": 1 } }
      ]).exec(),
      model.aggregate([
        { $match: matchStage },
        {
          $group: {
            _id: {
              reg: "$reg",
              name: "$name",
              subject: "$subject",
              studentClass: "$studentClass",
              section: "$section"
            },
            terminalsFailed: {
              $push: {
                $cond: [
                  { $lt: ["$theorymarks", "$passMarks"] },
                  "$terminal",
                  "$$REMOVE"
                ]
              }
            }
          }
        }
      ]).exec()
    ]);

//  count fail no per section
const failpersectionlookup = {};
failcountpersection.forEach((item)=>{
  const key = `${item._id.studentClass}-${item._id.section}`
   if (!failpersectionlookup[key]) {
    failpersectionlookup[key] = [];
  }

  failpersectionlookup[key].push(item);

});

 
    const comparisonClassOrder = {
      nursery: 0, lkg: 1, ukg: 2, one: 3, two: 4, three: 5, four: 6,
      five: 7, six: 8, seven: 9, eight: 10, nine: 11, ten: 12,
      '1': 3, '2': 4, '3': 5, '4': 6, '5': 7, '6': 8, '7': 9, '8': 10, '9': 11, '10': 12
    };
    const comparisonClassName = (value) => {
      const key = String(value || '').trim().toLowerCase();
      const names = { nursery: 'Nursery', lkg: 'LKG', ukg: 'UKG', one: 'One', two: 'Two', three: 'Three', four: 'Four', five: 'Five', six: 'Six', seven: 'Seven', eight: 'Eight', nine: 'Nine', ten: 'Ten' };
      return names[key] || names[Object.keys(names).find(name => comparisonClassOrder[name] === comparisonClassOrder[key])] || value;
    };
    const requiredSubjectsByClass = new Map();
    const addRequiredSubject = (classKey, subjectName) => {
      const subjectKey = normalizeSubjectName(subjectName);
      if (!classKey || !subjectKey) return;
      if (!requiredSubjectsByClass.has(classKey)) requiredSubjectsByClass.set(classKey, new Map());
      if (!requiredSubjectsByClass.get(classKey).has(subjectKey)) {
        requiredSubjectsByClass.get(classKey).set(subjectKey, String(subjectName).trim());
      }
    };
    subjects.forEach(config => {
      if (String(config.subjectType || '').toLowerCase() === 'optional') return;
      addRequiredSubject(comparisonClassKey(config.forClass), config.newsubject);
    });
    uniqueExamMarks.forEach(record => {
      const classKey = comparisonClassKey(record.studentClass);
      const subjectKey = normalizeSubjectName(record.subject);
      if (optionalSubjectsByClass.get(classKey)?.has(subjectKey)) return;
      addRequiredSubject(classKey, record.subject);
    });
    const optionalMarksByTerminalClassSectionSubjectStudent = new Map();
    uniqueExamMarks.forEach(record => {
      const registrationNumber = String(record.reg || '').trim();
      if (!registrationNumber) return;
      const recordKey = JSON.stringify([
        String(record.terminal || '').trim(),
        comparisonClassKey(record.studentClass),
        normalizeSubjectName(record.section),
        normalizeSubjectName(record.subject),
        registrationNumber
      ]);
      optionalMarksByTerminalClassSectionSubjectStudent.set(recordKey, record);
    });
    const comparisonGroups = new Map();
    const comparisonTerminals = new Set();
    terminalComparison.forEach((item) => {
      const rawClass = String(item._id.studentClass || '').trim();
      const classKey = comparisonClassKey(rawClass);
      const displayClass = comparisonClassName(rawClass);
      const groupSection = sectionMode === 'with-section' ? String(item._id.section || 'Unassigned') : 'All Sections';
      const groupKey = `${item._id.academicYear}||${classKey}||${groupSection}`;
      if (!comparisonGroups.has(groupKey)) {
        comparisonGroups.set(groupKey, { academicYear: item._id.academicYear, classKey, className: displayClass, section: groupSection, terminals: {}, subjects: new Set() });
      }
      const group = comparisonGroups.get(groupKey);
      const terminalName = String(item._id.terminal || 'Unknown');
      comparisonTerminals.add(terminalName);
      group.subjects.add(item._id.subject);
      if (!group.terminals[terminalName]) group.terminals[terminalName] = {};
      const current = group.terminals[terminalName][item._id.subject] || { totalStudents: 0, pass: 0, fail: 0, avgWeighted: 0 };
      current.totalStudents += Number(item.totalStudents || 0);
      current.pass += Number(item.passtheory || 0);
      current.fail += Number(item.failtheory || 0);
      current.avgWeighted += Number(item.avgMarks || 0) * Number(item.totalStudents || 0);
      group.terminals[terminalName][item._id.subject] = current;
    });
    comparisonGroups.forEach(group => {
      const classKey = comparisonClassKey(group.classKey);
      const subjectConfigs = optionalSubjectsByClass.get(classKey);
      if (!subjectConfigs) return;

      subjectConfigs.forEach((config, subjectKey) => {
        const assignedStudents = getOptionalSubjectRoster(optionalAssignments, {
          studentClass: classKey,
          section: group.section,
          subjectName: config.name,
          allSections: group.section === 'All Sections'
        });
        if (!assignedStudents.length) return;

        group.subjects.add(config.name);
        Object.entries(group.terminals).forEach(([terminalName, terminalSubjects]) => {
          let pass = 0;
          let totalStudents = 0;
          let totalMarks = 0;
          assignedStudents.forEach(student => {
            const studentSection = normalizeSubjectName(student.section);
            const recordKey = JSON.stringify([
              terminalName,
              classKey,
              studentSection,
              subjectKey,
              student.reg
            ]);
            const record = optionalMarksByTerminalClassSectionSubjectStudent.get(recordKey);
            if (!presentStudentScopeKeys.has(studentScopeKey({
              reg: student.reg,
              studentClass: classKey,
              section: student.section,
              academicYear: group.academicYear,
              terminal: terminalName === 'Unknown' ? '' : terminalName
            }))) return;
            totalStudents += 1;
            const marks = record ? getComparableTheoryMarks(record) : 0;
            const passMarks = resolveComparisonPassMarks(record, config);
            if (record && passMarks !== null && hasPassedComparisonTheory(record, marks, passMarks)) pass++;
            totalMarks += marks;
          });
          terminalSubjects[config.name] = {
            totalStudents,
            pass,
            passPercent: totalStudents ? (pass / totalStudents) * 100 : 0,
            fail: totalStudents - pass,
            failPercent: totalStudents ? ((totalStudents - pass) / totalStudents) * 100 : 0,
            avgWeighted: totalMarks
          };
        });
      });
    });
    comparisonGroups.forEach(group => {
      const classKey = comparisonClassKey(group.classKey);
      const groupRoster = activeStudentKeys.filter(student =>
        comparisonClassKey(student.studentClass) === classKey
        && String(student.academicYear || '').trim() === String(group.academicYear || '').trim()
        && (group.section === 'All Sections'
          || normalizeSubjectName(student.section || 'Unassigned') === normalizeSubjectName(group.section))
      );
      const requiredSubjectKeys = new Set(requiredSubjectsByClass.get(classKey)?.keys() || []);

      Object.keys(group.terminals).forEach(terminalName => {
        const terminalRoster = groupRoster.filter(student =>
          String(student.terminal || 'Unknown') === terminalName
        );
        const subjectResults = [];
        const selectedSubjectKey = subject ? normalizeSubjectName(subject) : '';
        const roster = terminalRoster.filter(student => {
          if (!selectedSubjectKey) return true;
          const studentKey = JSON.stringify([
            classKey,
            normalizeSubjectName(student.section),
            String(student.reg || '').trim()
          ]);
          const assignedOptionalSubjects = optionalAssignmentsByStudent.get(studentKey);
          const isOptionalSubject = optionalSubjectsByClass.get(classKey)?.has(selectedSubjectKey);
          return !isOptionalSubject || assignedOptionalSubjects?.has(selectedSubjectKey);
        });

        roster.forEach(student => {
          const registrationNumber = String(student.reg || '').trim();
          const studentAssignmentKey = JSON.stringify([
            classKey,
            normalizeSubjectName(student.section),
            registrationNumber
          ]);
          const expectedSubjectKeys = new Set(requiredSubjectKeys);
          (optionalAssignmentsByStudent.get(studentAssignmentKey) || []).forEach(subjectKey => {
            if (optionalSubjectsByClass.get(classKey)?.has(subjectKey)) {
              expectedSubjectKeys.add(subjectKey);
            }
          });
          if (selectedSubjectKey) {
            expectedSubjectKeys.clear();
            if (roster.length && (requiredSubjectKeys.has(selectedSubjectKey)
              || optionalAssignmentsByStudent.get(studentAssignmentKey)?.has(selectedSubjectKey))) {
              expectedSubjectKeys.add(selectedSubjectKey);
            }
          }

          expectedSubjectKeys.forEach(subjectKey => {
            const recordKey = JSON.stringify([
              terminalName,
              classKey,
              normalizeSubjectName(student.section),
              subjectKey,
              registrationNumber
            ]);
            const record = optionalMarksByTerminalClassSectionSubjectStudent.get(recordKey);
            const subjectConfig = comparisonSubjectConfigs.get(JSON.stringify([classKey, subjectKey]))
              || optionalSubjectsByClass.get(classKey)?.get(subjectKey)
              || optionalSubjectsByName.get(subjectKey);
            const passMarks = resolveComparisonPassMarks(record, subjectConfig);
            const marks = record ? getComparableTheoryMarks(record) : 0;
            subjectResults.push({
              studentKey: registrationNumber,
              passed: Boolean(record && passMarks !== null
                && hasPassedComparisonTheory(record, marks, passMarks))
            });
          });
        });

        if (!group.overallPassByTerminal) group.overallPassByTerminal = {};
        group.overallPassByTerminal[terminalName] = summarizeStudentsPassingAllSubjects(
          roster.map(student => student.reg),
          subjectResults
        );
      });
    });
    const comparisonData = [...comparisonGroups.values()]
      .map(group => ({
        ...group,
        subjects: [...group.subjects].sort((a, b) => String(a).localeCompare(String(b))),
        terminals: Object.fromEntries(Object.entries(group.terminals).map(([terminalName, subjectMap]) => [terminalName, Object.fromEntries(Object.entries(subjectMap).map(([subjectName, value]) => [subjectName, { totalStudents: value.totalStudents, pass: value.pass, passPercent: value.totalStudents ? (value.pass / value.totalStudents) * 100 : 0, fail: value.fail, failPercent: value.totalStudents ? (value.fail / value.totalStudents) * 100 : 0, avg: value.totalStudents ? value.avgWeighted / value.totalStudents : 0 }]))]))
      }))
      .sort((a, b) => (comparisonClassOrder[a.classKey] ?? 999) - (comparisonClassOrder[b.classKey] ?? 999) || String(a.section).localeCompare(String(b.section)));
    const sortedComparisonTerminals = [...comparisonTerminals].sort((a, b) => ({ FIRST: 1, SECOND: 2, THIRD: 3, FOURTH: 4, FINAL: 5 }[a] || 99) - ({ FIRST: 1, SECOND: 2, THIRD: 3, FOURTH: 4, FINAL: 5 }[b] || 99) || a.localeCompare(b));
    const teacherUsers = comparisonData.length
      ? await usermodel.find({ role: 'TEACHER', active: { $ne: false } })
        .select('teacherName displayName name username allowedSubjects')
        .lean()
      : [];
    const teacherAssignmentIndex = buildTeacherSubjectAssignmentIndex(
      teacherUsers,
      comparisonClassKey,
      normalizeSubjectName
    );
    const comparisonDataWithTeachers = comparisonData.map(group => ({
      ...group,
      subjectTeachers: Object.fromEntries(group.subjects.map(subjectName => [
        subjectName,
        getTeacherNamesForSubject(teacherAssignmentIndex, {
          studentClass: group.classKey,
          subject: subjectName,
          section: group.section,
          allSections: sectionMode !== 'with-section',
          normalizeClass: comparisonClassKey,
          normalizeSubject: normalizeSubjectName
        })
      ]))
    }));

    res.render("./exam/analytics", {
      currentPage: "exammanagement",
      user: req.user,
      academicYear: academicYear || 'All Years',
      studentClassdata,
      marksheetSetups,
      subjects,
      failpersectionlookup,
      combinationsofFailStudentAccrossTerminals,
      comparisonData: comparisonDataWithTeachers,
      comparisonTerminals: sortedComparisonTerminals,
      selectedComparisonTerminals,
      selectedColumns,
      selectedClasses,
      sectionMode,
      selectedClassFilter: studentClass || '',
      selectedSection: section || '',
      selectedSubject: subject || 'all',
      selectedAcademicYear: academicYear || '',
      hasAnalyticsFilters: true
    });
  

}catch(err)
  {
    res.status(500).send("Internal Server Error");
    console.error("Error loading analytics page:", err);
  }

};
exports.editRoutine = async (req, res, next) => {

  try{
const {editing,routineId,terminal,academicYear,subject} = req.query;
  const routineData = await routineModel.findById(routineId).lean();
  console.log("Routine Data to Edit:", routineData);
  const studentClassdata = await studentClassModel.find({}).lean();
    const subjectData = await newsubject.find({}).lean();
       const marksheetSetups = await marksheetSetup.find({}).lean();
       const examRoutines = await routineModel.find();
    res.render("./exam/examroutine", {
      currentPage: "exammanagement",
      user: req.user,
      editing,
      routineData,
      terminal,
      academicYear,
      studentClassdata,
      marksheetSetups,
      subjectData,
      examRoutines,
      subject,

    });
  }catch(err)
  {
    res.status(500).send("Internal Server Error");
    console.error("Error loading edit routine page:", err);

  }
}
exports.deleteRoutine = async (req, res, next) => {

  try{
const {routineId,terminal,academicYear} = req.query;
  await routineModel.findByIdAndDelete(routineId);
  res.redirect(`/examroutine?studentClass=&academicYear=${academicYear}&terminal=${terminal}`);
  }catch(err)
  {
    res.status(500).send("Internal Server Error");
    console.error("Error deleting routine:", err);
  }
}

exports.ledger = async (req, res, next) => {
  try {
    const { studentClass, section, academicYear, terminal } = req.query;
    const ledgerType = req.query.ledgerType === 'teacherwise' ? 'teacherwise' : 'classwise';
    const normalizedClass = studentClass ? studentClass.toString().toUpperCase().trim() : '';
    const isPrePrimary = ['UKG', 'LKG', 'NURSERY'].includes(normalizedClass);
    const primaryClasses = ['1', 'ONE', 'I', '2', 'TWO', 'II', '3', 'THREE', 'III'];
    const isPrimary = primaryClasses.includes(normalizedClass);
    const isCASClass = ['4', 'FOUR', '5', 'FIVE'].includes(normalizedClass);
   const studentClassdata = await studentClassModel
  .find({})
  .sort({ classorder: 1 })
  .lean();
    const classSetup = await studentClassModel.findOne({
      studentClass: { $regex: `^${String(studentClass || '').trim()}$`, $options: 'i' }
    }).select('ledgerType').lean();
    const marksheetSetups = await marksheetSetup.find({}).lean();
    const terminals = await terminalModel.find({}).lean();
    const matchingTerminals = terminals.filter((item) =>
      String(item.terminal || '').trim().toLowerCase() === String(terminal || '').trim().toLowerCase()
    );
    const selectedTerminal = matchingTerminals.find((item) =>
      String(item.terminalType || '').trim().toUpperCase() === 'TEST'
    ) || matchingTerminals[0];
    const isTestTerminal = String(selectedTerminal?.terminalType || '').trim().toUpperCase() === 'TEST';
    const requestedLedgerView = String(req.query.view || req.query.ledgerType || '').trim().toLowerCase();
    const isTheoryOnlyView = !isTestTerminal && requestedLedgerView === 'theoryonly';
    const gradeViewType = ['theorygrade', 'theorypracticalgrade'].includes(requestedLedgerView)
      ? requestedLedgerView
      : '';
    const testFullMarks = Number(selectedTerminal?.fullMarks ?? 50);
    const testPassMarks = Number(selectedTerminal?.passMarks ?? 9);

    if (ledgerType === 'teacherwise') {
      const normalize = (value) => String(value || '').trim().toLowerCase();
      const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const teachers = await usermodel.find({ role: 'TEACHER', active: { $ne: false } })
        .select('teacherName displayName name username allowedSubjects')
        .lean();
      const teacherRecords = teachers.map((teacher) => {
        const groups = new Map();
        (teacher.allowedSubjects || []).forEach((allowed) => {
          const subjectName = String(allowed.subject || '').trim();
          const className = String(allowed.studentClass || '').trim();
          const sectionName = String(allowed.section || '').trim();
          if (!subjectName || !className || !sectionName) return;
          const key = `${normalize(className)}|${normalize(sectionName)}`;
          if (!groups.has(key)) {
            groups.set(key, { studentClass: className, section: sectionName, subjects: [] });
          }
          const group = groups.get(key);
          if (!group.subjects.some((item) => normalize(item) === normalize(subjectName))) {
            group.subjects.push(subjectName);
          }
        });
        return {
          teacherName: String(teacher.teacherName || teacher.displayName || teacher.name || teacher.username || 'Teacher').trim(),
          groups: [...groups.values()]
        };
      });

      const allClassNames = [...new Set(teacherRecords.flatMap((teacher) =>
        teacher.groups.map((group) => group.studentClass)
      ))];
      const subjectConfigs = allClassNames.length
        ? await newsubject.find({ forClass: { $in: allClassNames } })
          .select('newsubject forClass theory theoryCreditHour practical practicalCreditHour passingMarks')
          .lean()
        : [];
      const classSections = new Map();
      const markQueries = [];

      teacherRecords.forEach((teacher) => teacher.groups.forEach((group) => {
        const key = `${normalize(group.studentClass)}|${normalize(group.section)}`;
        if (!classSections.has(key)) classSections.set(key, group);
        group.subjects = group.subjects.map((name) => {
          const config = subjectConfigs.find((item) =>
            normalize(item.forClass) === normalize(group.studentClass)
            && normalize(item.newsubject) === normalize(name)
          );
          return {
            name,
            config: config || {},
            key: `${key}|${normalize(name)}`
          };
        });
        group.subjects.forEach((item) => {
          markQueries.push({
            studentClass: { $regex: `^${escapeRegex(group.studentClass)}$`, $options: 'i' },
            section: { $regex: `^${escapeRegex(group.section)}$`, $options: 'i' },
            subject: { $regex: `^${escapeRegex(item.name)}$`, $options: 'i' }
          });
        });
      }));

      const [rosters, markRecords] = await Promise.all([
        Promise.all([...classSections.values()].map(async (group) => ({
          key: `${normalize(group.studentClass)}|${normalize(group.section)}`,
          students: await studentRecord.find({
            studentClass: group.studentClass,
            section: group.section
          }).select('reg name roll').lean()
        }))),
        markQueries.length && terminal && academicYear
          ? getSlipModel().find({
            terminal,
            academicYear,
            $or: markQueries
          }).select('studentClass section subject reg name roll theorymarks practicalmarks totalpracticalmarks theoryfullmarks practicalfullmarks totalmarks status worksheetGrades').lean()
          : Promise.resolve([])
      ]);
      const rosterMap = new Map(rosters.map((item) => [item.key, item.students]));
      const markMap = new Map();
      markRecords.forEach((record) => {
        const key = `${normalize(record.studentClass)}|${normalize(record.section)}|${normalize(record.subject)}`;
        if (!markMap.has(key)) markMap.set(key, new Map());
        const studentKey = String(record.reg || `${record.name || ''}|${record.roll || ''}`).trim();
        if (!studentKey) return;
        const recordsByStudent = markMap.get(key);
        const existing = recordsByStudent.get(studentKey);
        if (existing && ['4', 'four', '5', 'five'].includes(normalize(record.studentClass))) {
          const maximum = (field) => Math.max(Number(existing[field]) || 0, Number(record[field]) || 0);
          recordsByStudent.set(studentKey, {
            ...existing,
            theorymarks: maximum('theorymarks'),
            practicalmarks: maximum('practicalmarks'),
            totalpracticalmarks: maximum('practicalmarks'),
            theoryfullmarks: maximum('theoryfullmarks'),
            practicalfullmarks: maximum('practicalfullmarks'),
            passMarks: maximum('passMarks')
          });
        } else {
          recordsByStudent.set(studentKey, record);
        }
      });
      const getGP = (percent) => {
        if (percent >= 90) return 4.0;
        if (percent >= 80) return 3.6;
        if (percent >= 70) return 3.2;
        if (percent >= 60) return 2.8;
        if (percent >= 50) return 2.4;
        if (percent >= 40) return 2.0;
        if (percent >= 35) return 1.6;
        return 0.0;
      };
      const worksheetGP = (grade) => ({
        'A+': 4.0, A: 3.6, 'B+': 3.2, B: 2.8, 'C+': 2.4, C: 2.0, D: 1.6, NG: 0
      }[String(grade || '').trim()] ?? 0);
      const isAbsent = (value) => ['ab', 'absent', '0.000001'].includes(String(value ?? '').trim().toLowerCase());
      const noWorksheetSubjects = new Set(['HYGIENE', 'ORAL', 'ECA']);
      const calculateSubjectGP = (record, group, subject) => {
        const normalizedClass = normalize(group.studentClass).toUpperCase();
        const isPrePrimary = ['UKG', 'LKG', 'NURSERY'].includes(normalizedClass);
        const isPrimary = ['1', 'ONE', 'I', '2', 'TWO', 'II', '3', 'THREE', 'III'].includes(normalizedClass);
        const rawTheory = Number(record.theorymarks) || 0;
        const theoryFull = isTestTerminal
          ? testFullMarks
          : Number(subject.config.theory ?? record.theoryfullmarks) || 0;
        const practicalFull = isTestTerminal
          ? Number(record.practicalfullmarks) || 0
          : Number(subject.config.practical ?? record.practicalfullmarks) || 0;
        const practicalMarks = Number(record.totalpracticalmarks ?? record.practicalmarks) || 0;
        const isAb = isAbsent(record.theorymarks) || String(record.status || '').toLowerCase() === 'absent';
        const grades = Array.isArray(record.worksheetGrades) ? record.worksheetGrades : [];
        const theoryGP = isPrePrimary
          ? (isAb ? 0 : rawTheory)
          : getGP(theoryFull > 0 ? (rawTheory / theoryFull) * 100 : 0);
        const practicalGP = isPrimary && grades.length
          ? grades.reduce((sum, grade) => sum + worksheetGP(grade), 0) / grades.length
          : getGP(practicalFull > 0 ? (practicalMarks / practicalFull) * 100 : 0);

        if (isAb) return 0;
        if (isPrePrimary) {
          const subjectName = subject.name.toUpperCase();
          // if (noWorksheetSubjects.has(subjectName) || (normalizedClass === 'LKG' && subjectName === 'THEME')) {
          //   return theoryGP;
          // }
           if (noWorksheetSubjects.has(subjectName) ) {
            return theoryGP;
          }
          return grades.length
            ? (theoryGP + grades.reduce((sum, grade) => sum + worksheetGP(grade), 0)) / (grades.length + 1)
            : theoryGP;
        }
        if (isPrimary && noWorksheetSubjects.has(subject.name.toUpperCase())) return theoryGP;

        const theoryCredit = Number(subject.config.theoryCreditHour) || 0;
        const practicalCredit = Number(subject.config.practicalCreditHour) || 0;
        const totalCredit = theoryCredit + practicalCredit;
        return totalCredit
          ? ((theoryGP * theoryCredit) + (practicalGP * practicalCredit)) / totalCredit
          : (theoryGP + practicalGP) / 2;
      };

      teacherRecords.forEach((teacher) => teacher.groups.forEach((group) => {
        const studentsByKey = new Map();
        const groupKey = `${normalize(group.studentClass)}|${normalize(group.section)}`;
        (rosterMap.get(groupKey) || []).forEach((student) => {
          const key = String(student.reg || `${student.name || ''}|${student.roll || ''}`).trim();
          if (key) studentsByKey.set(key, student);
        });
        group.subjects.forEach((subject) => {
          const records = markMap.get(subject.key) || new Map();
          records.forEach((record, key) => {
            if (!studentsByKey.has(key)) {
              studentsByKey.set(key, { reg: record.reg, name: record.name, roll: record.roll });
            }
          });
        });
        const students = [...studentsByKey.entries()].map(([key, student]) => ({
          ...student,
          sortRoll: Number.parseInt(student.roll, 10) || Number.MAX_SAFE_INTEGER,
          marksBySubject: Object.fromEntries(group.subjects.map((subject) => {
            const record = (markMap.get(subject.key) || new Map()).get(key);
            if (!record) return [subject.name, null];
            const theoryMarks = Number(record.theorymarks) || 0;
            const practicalMarks = Number(record.totalpracticalmarks ?? record.practicalmarks) || 0;
            return [subject.name, {
              theoryMarks,
              practicalMarks,
              totalMarks: Number(record.totalmarks ?? (theoryMarks + practicalMarks)),
              passMarks: isTestTerminal
                ? testPassMarks
                : Number(subject.config.passingMarks ?? record.passMarks) || 0,
              gp: calculateSubjectGP(record, group, subject)
            }];
          }))
        })).sort((a, b) => a.sortRoll - b.sortRoll || String(a.name || '').localeCompare(String(b.name || '')));
        group.students = students;
      }));

      return res.render('./exam/teacherwiseledger', {
        fullUrl: req.protocol + '://' + req.get('host') + req.originalUrl,
        currentPage: 'exammanagement',
        user: req.user,
        studentClassdata,
        marksheetSetups,
        terminals,
        academicYear,
        terminal,
        ledgerType,
        teacherLedgers: teacherRecords.filter((teacher) => teacher.groups.length > 0)
      });
    }

    const classSubjectRecords = await newsubject.find({ forClass: studentClass })
      .select('newsubject forClass displayorder subjectType theory practical passingMarks theoryCreditHour practicalCreditHour')
      .lean();
    classSubjectRecords.sort((a, b) => {
      const orderA = a.displayorder === null || a.displayorder === undefined
        ? Number.MAX_SAFE_INTEGER
        : Number(a.displayorder);
      const orderB = b.displayorder === null || b.displayorder === undefined
        ? Number.MAX_SAFE_INTEGER
        : Number(b.displayorder);
      return orderA - orderB || String(a.newsubject || '').localeCompare(String(b.newsubject || ''));
    });
    const classSubjects = [...new Set(
      classSubjectRecords.map((item) => String(item.newsubject || '').trim()).filter(Boolean)
    )];
    const subjectMarksMap = buildSubjectMarksMap(classSubjectRecords);
    const optionalSubjectNames = [...new Set(
      classSubjectRecords
        .filter((item) => String(item.subjectType || '').toLowerCase() === 'optional')
        .map((item) => String(item.newsubject || '').trim())
        .filter(Boolean)
    )];
    const configuredLedgerType = LEDGER_VIEW_BY_TYPE[classSetup?.ledgerType] ? classSetup.ledgerType : 'auto';
    const ledgerView = gradeViewType
      ? './exam/gradeledger'
      : isTestTerminal
      ? './exam/testLedger'
      : isTheoryOnlyView
      ? './exam/ledgertheoryonly'
      : LEDGER_VIEW_BY_TYPE[configuredLedgerType]
      || (isPrePrimary
        ? LEDGER_VIEW_BY_TYPE.preprimary
        : isPrimary
          ? LEDGER_VIEW_BY_TYPE.primary
          : isCASClass
            ? LEDGER_VIEW_BY_TYPE.cas
            : LEDGER_VIEW_BY_TYPE.secondary);

    const model = getSlipModel();
    
    // Check if data exists
    const dataExists = await model.findOne({
      terminal: terminal,
      academicYear: academicYear,
      studentClass: studentClass,
      section: section
    }).lean();

    if (!dataExists) {
      return res.render(ledgerView, {
        fullUrl: req.protocol + '://' + req.get('host') + req.originalUrl,
        currentPage: "exammanagement",
        studentClassdata,
        user: req.user,
        academicYear,
        studentClass,
        section,
        terminal,
        terminals,
        marksheetSetups,
        classSubjects,
        optionalSubjectNames,
        ledgerData: [],
        ledgerAnalysisLookup: {},
        noData: true,
        isPrePrimary,
        ledgerType,
        view: requestedLedgerView,
        gradeViewType
      });
    }

    // Subjects that should NOT have worksheets
    const NO_WORKSHEET_SUBJECTS = ['HYGIENE', 'ORAL', 'ECA'];
    // if (studentClass && studentClass.toUpperCase() === 'LKG') {
    //   NO_WORKSHEET_SUBJECTS.push('THEME');
    // }
    let ledgerData = [];

    // Helper function to get GP from percentage
    function getGP(percent) {
      let gp = 0;
      if (percent >= 90) gp = 4.0;
      else if (percent >= 80) gp = 3.6;
      else if (percent >= 70) gp = 3.2;
      else if (percent >= 60) gp = 2.8;
      else if (percent >= 50) gp = 2.4;
      else if (percent >= 40) gp = 2.0;
      else if (percent >= 35) gp = 1.6;
      else gp = 0.0;
      return gp;
    }

    // Helper function to get GP from worksheet grade
    function getWorksheetGP(grade) {
      if (!grade) return 0;
      if (grade === 'Ab' || grade === '0.000001') return 0;
      const gradeMap = {
        'A+': 4.0,
        'A': 3.6,
        'B+': 3.2,
        'B': 2.8,
        'C+': 2.4,
        'C': 2.0,
        'D': 1.6,
        'NG': 0.0
      };
      return gradeMap[grade] || 0;
    }

    // Helper function to get grade from GP
    function getGrade(gp) {
      if (gp === 4.0) return "A+";
      if (gp >= 3.6) return "A";
      if (gp >= 3.2) return "B+";
      if (gp >= 2.8) return "B";
      if (gp >= 2.4) return "C+";
      if (gp >= 2.0) return "C";
      if (gp >= 1.6) return "D";
      return "NG";
    }

    // Helper function to check if subject should have worksheets
    function shouldHaveWorksheets(subjectName) {
      return !NO_WORKSHEET_SUBJECTS.includes(subjectName.toUpperCase());
    }

    // Helper function to check if value is Ab (sentinel 0.000001)
    function isAbValue(value) {
      if (value === null || value === undefined) return false;
      if (value === 0.000001 || value === '0.000001') return true;
      if (typeof value === 'number') {
        const epsilon = 0.0000001;
        if (Math.abs(value - 0.000001) < epsilon) return true;
      }
      if (typeof value === 'string') {
        const cleanValue = value.trim().toLowerCase();
        if (cleanValue === '0.000001' || cleanValue === 'ab' || cleanValue === 'absent') {
          return true;
        }
      }
      return false;
    }

    // ============================================
    // PRE-PRIMARY LEDGER (UKG, LKG, NURSERY)
    // ============================================
    if (isPrePrimary && !isTestTerminal) {
      console.log("=== Processing PRE-PRIMARY LEDGER ===");

      const rawData = await model.find({
        terminal: terminal,
        academicYear: academicYear,
        studentClass: studentClass,
        section: section
      }).lean();

      console.log(`Found ${rawData.length} raw records`);

      const studentMap = new Map();
      
      rawData.forEach(record => {
        const reg = record.reg;
        if (!studentMap.has(reg)) {
          studentMap.set(reg, {
            _id: reg,
            reg: reg,
            name: record.name,
            roll: record.roll,
            rollNumber: parseInt(record.roll) || 0,
            gender: record.gender,
            attendance: 0,
            subjects: [],
            rawSubjects: {}
          });
        }
        
        const student = studentMap.get(reg);
        student.subjects.push(applyConfiguredSubjectMarks({
          subject: record.subject,
          theorymarks: record.theorymarks,
          practicalmarks: record.practicalmarks,
          theoryfullmarks: record.theoryfullmarks,
          practicalfullmarks: record.practicalfullmarks,
          passMarks: record.passMarks,
          worksheetGrades: record.worksheetGrades || [],
          totalWorksheet: record.totalWorksheet || 0,
          attendance: record.attendance || 0
        }, subjectMarksMap));
        
        student.rawSubjects[record.subject] = {
          theorymarks: record.theorymarks,
          worksheetGrades: record.worksheetGrades || [],
          totalWorksheet: record.totalWorksheet || 0,
          attendance: record.attendance || 0
        };
      });

      ledgerData = Array.from(studentMap.values()).map(student => {
        const subjectMap = {};

        // Get attendance from NEPALI subject
        let attendanceFromNepali = 0;
        const nepaliSubject = student.subjects.find(sub => sub.subject.toUpperCase() === 'NEPALI');
        if (nepaliSubject && nepaliSubject.attendance !== undefined && nepaliSubject.attendance !== null) {
          attendanceFromNepali = nepaliSubject.attendance;
        } else {
          const anySubject = student.subjects.find(sub => sub.attendance !== undefined && sub.attendance !== null);
          if (anySubject) {
            attendanceFromNepali = anySubject.attendance;
          }
        }

        student.subjects.forEach(subject => {
          const subjectName = subject.subject;
          const rawTheoryMarks = subject.theorymarks;
          const worksheetGrades = subject.worksheetGrades || [];
          const totalWorksheet = subject.totalWorksheet || worksheetGrades.length;
          
          const hasWorksheets = shouldHaveWorksheets(subjectName);
          const isAb = isAbValue(rawTheoryMarks);
          
          let theoryGP = 0;
          let finalGP = 0;
          let practicalGP = 0;
          let totalWorksheetGP = 0;
          let worksheetCount = 0;
          
          if (!hasWorksheets) {
            if (isAb) {
              finalGP = 0;
              theoryGP = 0;
            } else {
              theoryGP = Number(rawTheoryMarks) || 0;
              finalGP = theoryGP;
            }
          } else {
            if (isAb) {
              theoryGP = 0;
            } else {
              theoryGP = Number(rawTheoryMarks) || 0;
            }
            
            if (worksheetGrades && worksheetGrades.length > 0) {
              worksheetGrades.forEach(grade => {
                const gp = getWorksheetGP(grade);
                totalWorksheetGP += gp;
                worksheetCount++;
              });
            }
            
            if (worksheetCount > 0) {
              finalGP = (theoryGP + totalWorksheetGP) / (worksheetCount + 1);
            } else {
              finalGP = theoryGP;
            }
            
            practicalGP = worksheetCount > 0 ? (totalWorksheetGP / worksheetCount) : 0;
          }
          
          const roundedFinalGP = Math.round(finalGP * 100) / 100;
          
          let theoryDisplay = '-';
          if (isAb) {
            theoryDisplay = 'Ab';
          } else {
            const gp = theoryGP;
            if (gp >= 3.61 && gp <= 4.0) theoryDisplay = 'A+';
            else if (gp >= 3.21 && gp <= 3.60) theoryDisplay = 'A';
            else if (gp >= 2.81 && gp <= 3.20) theoryDisplay = 'B+';
            else if (gp >= 2.41 && gp <= 2.80) theoryDisplay = 'B';
            else if (gp >= 2.01 && gp <= 2.40) theoryDisplay = 'C+';
            else if (gp >= 1.61 && gp <= 2.00) theoryDisplay = 'C';
            else if (gp === 1.6) theoryDisplay = 'D';
            else theoryDisplay = 'NG';
          }

          subjectMap[subjectName] = {
            theoryGP: rawTheoryMarks,
            theoryGPDisplay: isAb ? 'Ab' : theoryDisplay,
            theoryGPValue: theoryGP,
            practicalGP: practicalGP,
            finalGP: roundedFinalGP,
            worksheetGrades: hasWorksheets ? worksheetGrades : [],
            totalWorksheet: hasWorksheets ? totalWorksheet : 0,
            passMarks: subject.passMarks,
            hasWorksheets: hasWorksheets,
            isAb: isAb,
            worksheetCount: worksheetCount,
            totalWorksheetGP: totalWorksheetGP || 0,
            theoryDisplay: theoryDisplay,
            attendance: subject.attendance || 0
          };

        });

        const gpa = calculatePreprimaryGpa(
          Object.entries(subjectMap).map(([subject, value]) => ({
            subject,
            finalGP: value.finalGP,
            isAbsent: value.isAb
          })),
          classSubjectRecords
        );

        return {
          _id: student._id,
          name: student.name,
          roll: student.roll,
          rollNumber: student.rollNumber,
          gender: student.gender,
          attendance: attendanceFromNepali,
          subjects: student.subjects,
          subjectMap: subjectMap,
          rawSubjects: student.rawSubjects,
          gpa: gpa,
          rank: 0
        };
      });

      // Calculate ranks based on GPA
      const sortedStudents = [...ledgerData].sort((a, b) => b.gpa - a.gpa);
      let currentRank = 1;
      let previousGPA = null;
      let rankCounter = 1;

      sortedStudents.forEach((student) => {
        if (previousGPA !== null && student.gpa < previousGPA) {
          currentRank = rankCounter;
        }
        student.rank = currentRank;
        previousGPA = student.gpa;
        rankCounter++;
      });

      ledgerData.sort((a, b) => a.rollNumber - b.rollNumber);
    } 
    // ============================================
    // PRIMARY LEDGER (Classes 1-3)
    // ============================================
    else if (isPrimary && !isTestTerminal) {
      console.log("=== Processing PRIMARY LEDGER (Classes 1-3) ===");
      
      const creditHourMap = {};
      const normalizeLedgerKey = (value) => String(value ?? '').trim().toUpperCase();
      classSubjectRecords.forEach(item => {
        const key = `${normalizeLedgerKey(item.newsubject)}_${normalizeLedgerKey(item.forClass)}`;
        creditHourMap[key] = {
          theoryCredit: item.theoryCreditHour || 0,
          practicalCredit: item.practicalCreditHour || 0,
          passMarks: item.passingMarks,
          forClass: item.forClass
        };
      });

      const rawData = await model.aggregate([
        {
          $match: {
            terminal: terminal,
            academicYear: academicYear,
            studentClass: studentClass,
            section: section
          },
        },
        {
          $addFields: {
            rollNumber: { $toInt: "$roll" }
          }
        },
        {
          $group: {
            _id: "$reg",
            name: { $first: "$name" },
            roll: { $first: "$roll" },
            rollNumber: { $first: "$rollNumber" },
            gender: { $first: "$gender" },
            attendance: {
              $first: {
                $cond: [
                  { $eq: ["$subject", "NEPALI"] },
                  "$attendance",
                  null
                ]
              }
            },
            subjects: {
              $push: {
                subject: "$subject",
                theorymarks: "$theorymarks",
                practicalmarks: "$practicalmarks",
                theoryfullmarks: "$theoryfullmarks",
                practicalfullmarks: "$practicalfullmarks",
                passMarks: "$passMarks",
                worksheetGrades: "$worksheetGrades",
                totalWorksheet: "$totalWorksheet",
                attendance: "$attendance"
              }
            }
          }
        },
        { $sort: { rollNumber: 1 } }
      ]);

      ledgerData = rawData.map((student) => {
        student.subjects = student.subjects.map((subject) =>
          applyConfiguredSubjectMarks(subject, subjectMarksMap)
        );
        const subjectMap = {};
        const gpaSubjectResults = [];

        // Get attendance from NEPALI subject (fallback if aggregation didn't get it)
        let attendance = student.attendance || 0;
        if (!attendance) {
          const nepaliSubject = student.subjects.find(sub => sub.subject.toUpperCase() === 'NEPALI');
          if (nepaliSubject && nepaliSubject.attendance) {
            attendance = nepaliSubject.attendance;
          }
        }

        student.subjects.forEach((subject) => {
          const subjectName = subject.subject;
          const theoryMarks = subject.theorymarks || 0;
          const theoryFullMarks = Number(subject.theoryfullmarks) || 50;
          const practicalMarks = subject.practicalmarks || 0;
          const worksheetGrades = subject.worksheetGrades || [];
          const totalWorksheet = subject.totalWorksheet || worksheetGrades.length;

          const hasWorksheets = shouldHaveWorksheets(subjectName);
          const isAb = isAbValue(theoryMarks);

          const theoryPercentage = theoryFullMarks > 0 ? (theoryMarks / theoryFullMarks) * 100 : 0;
          const theoryGP = isAb ? 0 : getGP(theoryPercentage);
          let practicalGP = 0;
          let totalWorksheetGP = 0;
          let worksheetCount = 0;

          if (!isAb && worksheetGrades.length > 0) {
            worksheetGrades.forEach((grade) => {
              const gp = getWorksheetGP(grade);
              totalWorksheetGP += gp;
              worksheetCount++;
            });
          }

          practicalGP = worksheetCount > 0 ? totalWorksheetGP / worksheetCount : 0;

          const compositeKey = `${normalizeLedgerKey(subjectName)}_${normalizeLedgerKey(studentClass)}`;
          const credits = creditHourMap[compositeKey] || { theoryCredit: 0, practicalCredit: 0 };
          const theoryCredit = Number(credits.theoryCredit) || 0;
          const practicalCredit = Number(credits.practicalCredit) || 0;
          const totalCredit = theoryCredit + practicalCredit;
          const finalGP = isAb || totalCredit <= 0
            ? 0
            : ((theoryGP * theoryCredit) + (practicalGP * practicalCredit)) / totalCredit;
          const roundedFinalGP = Math.round(finalGP * 100) / 100;

          let theoryDisplay = '-';
          if (isAb) {
            theoryDisplay = 'Ab';
          } else {
            const gp = theoryGP;
            if (gp >=3.61 && gp <= 4.0) theoryDisplay = 'A+';
            else if (gp >= 3.21 && gp <= 3.60) theoryDisplay = 'A';
            else if (gp >= 2.81 && gp <= 3.20) theoryDisplay = 'B+';
            else if (gp >= 2.41 && gp <= 2.80) theoryDisplay = 'B';
            else if (gp >= 2.01 && gp <= 2.40) theoryDisplay = 'C+';
            else if (gp >= 1.61 && gp <= 2.00) theoryDisplay = 'C';
            else if (gp == 1.60  ) theoryDisplay = 'D';
            else theoryDisplay = 'NG';
          }

          subjectMap[subjectName] = {
            theoryGP: isAb ? 0.000001 : Math.round(theoryGP * 100) / 100,
            theoryGPDisplay: theoryDisplay,
            theoryGPValue: theoryGP,
            isAb: isAb,
            practicalGP: Math.round(practicalGP * 100) / 100,
            finalGP: roundedFinalGP,
            theoryMarks: theoryMarks,
            passMarks: credits.passMarks ?? subject.passMarks,
            practicalMarks: practicalMarks,
            worksheetGrades: hasWorksheets ? worksheetGrades : [],
            totalWorksheet: hasWorksheets ? totalWorksheet : 0,
            theoryPercentage: Math.round((theoryFullMarks > 0 ? (theoryMarks / theoryFullMarks) * 100 : 0) * 100) / 100,
            practicalPercentage: Math.round(practicalGP * 25 * 100) / 100,
            hasWorksheets: hasWorksheets,
            worksheetCount: worksheetCount || 0,
            totalWorksheetGP: totalWorksheetGP || 0,
            theoryDisplay: theoryDisplay,
            theoryCredit: theoryCredit,
            practicalCredit: practicalCredit,
            totalCredit: totalCredit,
            attendance: subject.attendance || 0
          };

          gpaSubjectResults.push({ theoryGP, practicalGP, theoryCredit, practicalCredit, isAbsent: isAb });
        });

        const gpa = calculatePrimaryGpa(gpaSubjectResults);

        return {
          _id: student._id,
          name: student.name,
          roll: student.roll,
          rollNumber: student.rollNumber,
          gender: student.gender,
          attendance: attendance,
          subjects: student.subjects,
          subjectMap: subjectMap,
          gpa: gpa,
          rank: 0
        };
      });

      // Calculate ranks based on GPA
      const sortedStudents = [...ledgerData].sort((a, b) => b.gpa - a.gpa);
      let currentRank = 1;
      let previousGPA = null;
      let rankCounter = 1;

      sortedStudents.forEach((student) => {
        if (previousGPA !== null && student.gpa < previousGPA) {
          currentRank = rankCounter;
        }
        student.rank = currentRank;
        previousGPA = student.gpa;
        rankCounter++;
      });

      ledgerData.sort((a, b) => a.rollNumber - b.rollNumber);
    } 
    // ============================================
    // REGULAR LEDGER (Classes 4+)
    // ============================================
    else {
      console.log("=== Processing REGULAR LEDGER (Classes 4+) ===");
      const creditHourData = await newsubject.find({ forClass: studentClass }).lean();
      const creditHourMap = new Map(creditHourData.map((item) => [
        String(item.newsubject || '').trim().toUpperCase(),
        item
      ]));
      const rosterRecords = await studentRecord.find({ studentClass, section })
        .select('reg name roll')
        .lean();
      const rosterByReg = new Map(rosterRecords.map((record) => [
        String(record.reg || '').trim(),
        { name: String(record.name || '').trim(), roll: record.roll }
      ]).filter(([reg]) => reg));
      
      ledgerData = await model.aggregate([
        {
          $match: {
            terminal: terminal,
            academicYear: academicYear,
            studentClass: studentClass,
            section: section
          },
        },
        {
          $addFields: {
            rollNumber: { $toInt: "$roll" }
          }
        },
        {
          $group: {
            _id: "$reg",
            name: { $first: "$name" },
            roll: { $first: "$roll" },
            rollNumber: { $first: "$rollNumber" },
            gender: { $first: "$gender" },
            attendance: { $first: "$attendance" },
            subjects: {
              $push: {
                subject: "$subject",
                status: "$status",
                theorymarks: { $ifNull: ["$theorymarks", 0] },
                practicalmarks: { $ifNull: ["$practicalmarks", 0] },
                theoryfullmarks: isTestTerminal
                  ? { $literal: testFullMarks }
                  : { $ifNull: ["$theoryfullmarks", 0] },
                practicalfullmarks: { $ifNull: ["$practicalfullmarks", 0] },
                totalpracticalmarks: { $ifNull: ["$totalpracticalmarks", { $ifNull: ["$practicalmarks", 0] }] },
                passMarks: isTestTerminal
                  ? { $literal: testPassMarks }
                  : { $ifNull: ["$passMarks", 0] },
                terminalmarks: { $ifNull: ["$terminalmarks", 0] },
                totalmarks: {
                  $add: [
                    { $ifNull: ["$theorymarks", 0] },
                    { $ifNull: ["$totalpracticalmarks", { $ifNull: ["$practicalmarks", 0] }] }
                  ]
                },
              }
            }
          }
        },
        {
          $addFields: {
            failcount: {
              $size: {
                $filter: {
                  input: "$subjects",
                  as: "sub",
                  cond: { $lt: ["$$sub.theorymarks", "$$sub.passMarks"] }
                }
              }
            },
            totalTh: {
              $reduce: {
                input: "$subjects",
                initialValue: 0,
                in: { $add: ["$$value", "$$this.theorymarks"] }
              }
            },
            totalPr: {
              $reduce: {
                input: "$subjects",
                initialValue: 0,
                in: { $add: ["$$value", "$$this.totalpracticalmarks"] }
              }
            },
            totalTheoryFullMarks: {
              $reduce: {
                input: "$subjects",
                initialValue: 0,
                in: { $add: ["$$value", "$$this.theoryfullmarks"] }
              }
            },
            theorypercentage: {
              $cond: {
                if: {
                  $eq: [
                    {
                      $reduce: {
                        input: "$subjects",
                        initialValue: 0,
                        in: { $add: ["$$value", "$$this.theoryfullmarks"] }
                      }
                    },
                    0
                  ]
                },
                then: 0,
                else: {
                  $multiply: [
                    {
                      $divide: [
                        {
                          $reduce: {
                            input: "$subjects",
                            initialValue: 0,
                            in: { $add: ["$$value", "$$this.theorymarks"] }
                          }
                        },
                        {
                          $reduce: {
                            input: "$subjects",
                            initialValue: 0,
                            in: { $add: ["$$value", "$$this.theoryfullmarks"] }
                          }
                        }
                      ]
                    },
                    100
                  ]
                }
              }
            }
          }
        },
        {
          $setWindowFields: {
            sortBy: { totalTh: -1 },
            output: {
              rank: {
                $rank: {}
              }
            }
          }
        },
        { $sort: { rollNumber: 1 } }
      ]);

      // Process regular data - set hasWorksheets flag and preserve Ab values
      ledgerData.forEach((student) => {
        if (!isTestTerminal) {
          student.subjects = student.subjects.map((subject) =>
            applyConfiguredSubjectMarks(subject, subjectMarksMap)
          );
          student.failcount = student.subjects.filter((subject) =>
            Number(subject.theorymarks) < Number(subject.passMarks)
          ).length;
        }

        const rosterRecord = rosterByReg.get(String(student._id || '').trim());
        if (!String(student.name || '').trim()) {
          student.name = rosterRecord?.name || student.name;
        }
        if (!String(student.roll ?? '').trim() && rosterRecord?.roll != null) {
          student.roll = rosterRecord.roll;
        }
        student.rollNumber = Number.parseInt(student.roll, 10) || 0;

        if (isCASClass) {
          const subjectsByName = new Map();
          student.subjects.forEach((subject) => {
            const subjectKey = String(subject.subject || '').trim().toUpperCase();
            const existing = subjectsByName.get(subjectKey);
            if (!existing) {
              subjectsByName.set(subjectKey, { ...subject });
              return;
            }

            existing.theorymarks = Math.max(Number(existing.theorymarks) || 0, Number(subject.theorymarks) || 0);
            existing.practicalmarks = Math.max(Number(existing.practicalmarks) || 0, Number(subject.practicalmarks) || 0);
            existing.theoryfullmarks = Math.max(Number(existing.theoryfullmarks) || 0, Number(subject.theoryfullmarks) || 0);
            existing.practicalfullmarks = Math.max(Number(existing.practicalfullmarks) || 0, Number(subject.practicalfullmarks) || 0);
            existing.passMarks = Math.max(Number(existing.passMarks) || 0, Number(subject.passMarks) || 0);
            existing.totalpracticalmarks = existing.practicalmarks;
          });

          student.subjects = [...subjectsByName.values()];
          student.totalTh = student.subjects.reduce((total, subject) => total + (Number(subject.theorymarks) || 0), 0);
          student.totalPr = student.subjects.reduce((total, subject) => total + (Number(subject.practicalmarks) || 0), 0);
          student.totalTheoryFullMarks = student.subjects.reduce((total, subject) => total + (Number(subject.theoryfullmarks) || 0), 0);
          student.theorypercentage = student.totalTheoryFullMarks > 0
            ? (student.totalTh / student.totalTheoryFullMarks) * 100
            : 0;
          student.failcount = student.subjects.filter((subject) =>
            Number(subject.theorymarks) < Number(subject.passMarks)
          ).length;
        }

        if (isTestTerminal) {
          student.subjects.forEach((subject) => {
            subject.theoryfullmarks = testFullMarks;
            subject.passMarks = testPassMarks;
          });
          student.failcount = student.subjects.filter((subject) =>
            Number(subject.theorymarks) < testPassMarks
          ).length;
          student.totalTheoryFullMarks = student.subjects.length * testFullMarks;
          student.theorypercentage = student.totalTheoryFullMarks > 0
            ? (student.totalTh / student.totalTheoryFullMarks) * 100
            : 0;
        }

        let lookupmap = {};
        if (student.subjects) {
          student.subjects.forEach((sub) => {
            const hasWorksheets = shouldHaveWorksheets(sub.subject);
              const isAb = normalizeText(sub.status) === 'absent' || isAbValue(sub.theorymarks);
            lookupmap[sub.subject] = {
              ...sub,
              hasWorksheets: hasWorksheets,
              worksheetGrades: hasWorksheets ? (sub.worksheetGrades || []) : [],
              isAb: isAb,
              theoryGP: isAb ? 0.000001 : sub.theorymarks,
              theoryDisplay: isAb ? 'Ab' : sub.theorymarks
            };
          });
        }
        student.subjectMap = lookupmap;

        let weightedGradePoints = 0;
        let totalCreditHours = 0;
        student.subjects.forEach((subject) => {
          const subjectKey = String(subject.subject || '').trim().toUpperCase();
          const credits = creditHourMap.get(subjectKey) || {};
          const theoryCredit = Number(credits.theoryCreditHour) || 0;
          const practicalCredit = Number(credits.practicalCreditHour) || 0;
          const subjectCredits = theoryCredit + practicalCredit;
          const theoryMarks = Number(subject.theorymarks) || 0;
          const practicalMarks = Number(subject.totalpracticalmarks ?? subject.practicalmarks) || 0;
          const theoryFullMarks = Number(subject.theoryfullmarks) || 0;
          const practicalFullMarks = Number(subject.practicalfullmarks) || 0;
          const theoryPercentage = theoryFullMarks > 0 ? (theoryMarks / theoryFullMarks) * 100 : 0;
          const practicalPercentage = practicalFullMarks > 0 ? (practicalMarks / practicalFullMarks) * 100 : 0;
          const theoryGP = getGP(theoryPercentage);
          const practicalGP = getGP(practicalPercentage);
          const isAbsent = normalizeText(subject.status) === 'absent' || isAbValue(subject.theorymarks);
          const finalGP = isAbsent ? 0 : subjectCredits > 0
            ? ((theoryGP * theoryCredit) + (practicalGP * practicalCredit)) / subjectCredits
            : (theoryGP + practicalGP) / 2;
          const roundedFinalGP = Math.round(finalGP * 100) / 100;

          subject.finalGP = roundedFinalGP;
          if (student.subjectMap[subject.subject]) {
            student.subjectMap[subject.subject].finalGP = roundedFinalGP;
          }

          if (isAbsent) return;
          if (subjectCredits > 0) {
            weightedGradePoints += (theoryGP * theoryCredit) + (practicalGP * practicalCredit);
            totalCreditHours += subjectCredits;
          } else {
            weightedGradePoints += roundedFinalGP;
            totalCreditHours += 1;
          }
        });
        student.gpa = totalCreditHours > 0
          ? Math.round((weightedGradePoints / totalCreditHours) * 100) / 100
          : 0;
      });
      ledgerData.sort((a, b) => a.rollNumber - b.rollNumber);
    }

    if (optionalSubjectNames.length && ledgerData.length) {
      const optionalAssignments = await OptionalSubStudent.find({
        studentClass,
        section,
        academicYear
      }).select('reg optionalSubjects').lean();
      applyOptionalSubjectAssignments(ledgerData, optionalSubjectNames, optionalAssignments);

      const optionalSubjectKeys = new Set(optionalSubjectNames.map(normalizeSubjectName));
      ledgerData.forEach((student) => {
        const keptSubjects = new Set((student.subjects || []).map((item) => normalizeSubjectName(item.subject)));
        Object.keys(student.subjectMap || {}).forEach((subjectName) => {
          if (optionalSubjectKeys.has(normalizeSubjectName(subjectName))
            && !keptSubjects.has(normalizeSubjectName(subjectName))) {
            delete student.subjectMap[subjectName];
          }
        });
        student.totalTh = (student.subjects || []).reduce((total, subject) =>
          total + (Number(subject.theorymarks) || 0), 0);
        student.totalPr = (student.subjects || []).reduce((total, subject) =>
          total + (Number(subject.totalpracticalmarks ?? subject.practicalmarks) || 0), 0);
        student.totalTheoryFullMarks = (student.subjects || []).reduce((total, subject) =>
          total + (Number(subject.theoryfullmarks) || 0), 0);
        student.theorypercentage = student.totalTheoryFullMarks > 0
          ? (student.totalTh / student.totalTheoryFullMarks) * 100
          : 0;
        student.failcount = (student.subjects || []).filter((subject) =>
          Number(subject.theorymarks) < Number(subject.passMarks)
        ).length;

        let weightedGP = 0;
        let creditTotal = 0;
        Object.values(student.subjectMap || {}).forEach((subject) => {
          if (subject.isAb) return;
          const gradePoint = Number(subject.finalGP) || 0;
          const credits = Number(subject.totalCredit) || 0;
          if (credits > 0) {
            weightedGP += gradePoint * credits;
            creditTotal += credits;
          } else {
            weightedGP += gradePoint;
            creditTotal += 1;
          }
        });
        student.gpa = creditTotal > 0 ? Math.round((weightedGP / creditTotal) * 100) / 100 : 0;
      });

      [...ledgerData].sort((a, b) => Number(b.gpa) - Number(a.gpa)).forEach((student, index, sorted) => {
        student.rank = index > 0 && Number(student.gpa) === Number(sorted[index - 1].gpa)
          ? sorted[index - 1].rank
          : index + 1;
      });
    }

    ledgerData.forEach((student) => {
      const subjects = Array.isArray(student.subjects) ? student.subjects : [];
      student.totalTh = subjects.reduce((total, subject) =>
        total + (Number(subject.theorymarks ?? subject.theoryMarks) || 0), 0);
      student.totalPr = subjects.reduce((total, subject) =>
        total + (Number(subject.totalpracticalmarks ?? subject.practicalmarks ?? subject.practicalMarks) || 0), 0);
      student.totalTheoryFullMarks = subjects.reduce((total, subject) =>
        total + (Number(subject.theoryfullmarks ?? subject.theoryFullMarks) || 0), 0);
      student.theorypercentage = student.totalTheoryFullMarks > 0
        ? (student.totalTh / student.totalTheoryFullMarks) * 100
        : 0;
      student.failcount = subjects.filter((subject) => {
        const subjectResult = student.subjectMap?.[subject.subject];
        const subjectGP = Number(subject.finalGP ?? subjectResult?.finalGP);
        return Number.isFinite(subjectGP) && subjectGP < 1.6;
      }).length;
    });

    // ============================================
    // CALCULATE ANALYSIS DATA
    // ============================================
    console.log("\n=== Calculating Analysis Data ===");
    let ledgerAnalysis = [];
    if (ledgerData.length > 0) {
      const uniqueSubjects = new Set();
      ledgerData.forEach(student => {
        if (student.subjects) {
          student.subjects.forEach(sub => {
            uniqueSubjects.add(sub.subject);
          });
        }
      });

      const subjectAnalysisPromises = Array.from(uniqueSubjects).map(async (subject) => {
        const matchQuery = {
          terminal: terminal,
          academicYear: academicYear,
          studentClass: studentClass,
          section: section,
          subject: subject
        };
        const configuredPassMarks = subjectMarksMap.get(normalizeSubjectName(subject))?.passingMarks;

        const result = await model.aggregate([
          { $match: matchQuery },
          {
            $set: {
              passMarks: isTestTerminal
                ? { $literal: testPassMarks }
                : configuredPassMarks !== undefined && configuredPassMarks !== null
                  ? { $literal: Number(configuredPassMarks) }
                  : "$passMarks"
            }
          },
          {
            $group: {
              _id: null,
              highestMarks: { $max: "$theorymarks" },
              lowestMarks: { $min: "$theorymarks" },
              avgMarks: { $avg: "$theorymarks" },
              maleavg: {
                $avg: {
                  $cond: [
                    { $eq: ["$gender", "Male"] },
                    "$theorymarks",
                    null
                  ]
                }
              },
              femaleavg: {
                $avg: {
                  $cond: [
                    { $eq: ["$gender", "Female"] },
                    "$theorymarks",
                    null
                  ]
                }
              },
              failCount: {
                $sum: {
                  $cond: [{ $lt: ["$theorymarks", "$passMarks"] }, 1, 0]
                }
              },
              totalStudents: { $sum: 1 },
              passCount: {
                $sum: {
                  $cond: [{ $gte: ["$theorymarks", "$passMarks"] }, 1, 0]
                }
              }
            }
          },
          {
            $project: {
              _id: 0,
              subject: subject,
              highestMarks: { $ifNull: ["$highestMarks", 0] },
              lowestMarks: { $ifNull: ["$lowestMarks", 0] },
              avgMarks: { $ifNull: ["$avgMarks", 0] },
              maleavg: { $ifNull: ["$maleavg", 0] },
              femaleavg: { $ifNull: ["$femaleavg", 0] },
              failCount: { $ifNull: ["$failCount", 0] },
              totalStudents: { $ifNull: ["$totalStudents", 0] },
              passCount: { $ifNull: ["$passCount", 0] }
            }
          }
        ]);

        return result[0] || {
          subject: subject,
          highestMarks: 0,
          lowestMarks: 0,
          avgMarks: 0,
          maleavg: 0,
          femaleavg: 0,
          failCount: 0,
          totalStudents: 0,
          passCount: 0
        };
      });

      ledgerAnalysis = await Promise.all(subjectAnalysisPromises);
    }

    const ledgerAnalysisLookup = {};
    ledgerAnalysis.forEach((item) => {
      if (item && item.subject) {
        ledgerAnalysisLookup[item.subject] = item;
      }
    });
    optionalSubjectNames.forEach((subjectName) => {
      const values = ledgerData.flatMap((student) => (student.subjects || [])
        .filter((subject) => normalizeSubjectName(subject.subject) === normalizeSubjectName(subjectName))
        .map((subject) => ({
          marks: Number(subject.theorymarks) || 0,
          gender: String(student.gender || '').toLowerCase(),
          passMarks: Number(subject.passMarks) || 0
        })));
      const average = (items) => items.length
        ? items.reduce((total, item) => total + item.marks, 0) / items.length
        : 0;
      const maleValues = values.filter((item) => item.gender === 'male');
      const femaleValues = values.filter((item) => item.gender === 'female');
      const failCount = values.filter((item) => item.marks < item.passMarks).length;
      ledgerAnalysisLookup[subjectName] = {
        highestMarks: values.length ? Math.max(...values.map((item) => item.marks)) : 0,
        lowestMarks: values.length ? Math.min(...values.map((item) => item.marks)) : 0,
        avgMarks: average(values),
        maleavg: average(maleValues),
        femaleavg: average(femaleValues),
        failCount,
        passCount: values.length - failCount,
        totalStudents: values.length
      };
    });

    if (isTheoryOnlyView || gradeViewType === 'theorygrade') {
      ledgerData.forEach((student) => {
        const subjectEntries = Object.entries(student.subjectMap || {}).map(([subjectName, subjectData]) => {
          const config = subjectMarksMap.get(normalizeSubjectName(subjectName)) || {};
          const rawMarks = subjectData.theorymarks ?? subjectData.theoryMarks ?? subjectData.theoryGP ?? 0;
          const isAbsent = subjectData.isAb || isAbValue(rawMarks);
          const theoryMarks = Number(rawMarks) || 0;
          const configuredFullMarks = Number(isTestTerminal
            ? subjectData.theoryfullmarks ?? subjectData.theoryFullMarks
            : config.theory ?? subjectData.theoryfullmarks ?? subjectData.theoryFullMarks);
          const theoryFullMarks = Number.isFinite(configuredFullMarks) && configuredFullMarks > 0
            ? configuredFullMarks
            : 100;
          const storedTheoryGP = Number(subjectData.theoryGPValue);
          const theoryGP = isAbsent
            ? 0
            : (isPrePrimary || isPrimary) && Number.isFinite(storedTheoryGP)
              ? storedTheoryGP
              : getGP((theoryMarks / theoryFullMarks) * 100);
          const theoryCredit = Number(config.theoryCreditHour ?? subjectData.theoryCreditHour ?? subjectData.theoryCredit) || 0;
          const subjectGP = theoryCredit > 0
            ? (theoryGP * theoryCredit) / theoryCredit
            : theoryGP;
          const passMarks = Number(config.passingMarks ?? subjectData.passMarks);

          student.subjectMap[subjectName] = {
            ...subjectData,
            theoryMarks,
            theoryFullMarks,
            theoryGP,
            theoryGPValue: theoryGP,
            theoryCredit,
            passMarks: Number.isFinite(passMarks) ? passMarks : subjectData.passMarks,
            finalGP: subjectGP,
            isAb: isAbsent
          };

          return {
            subjectGP,
            theoryCredit,
            theoryMarks,
            passMarks,
            hasPassMarks: Number.isFinite(passMarks)
          };
        });
        const totalTheoryCredits = subjectEntries.reduce((total, entry) =>
          total + (entry.theoryCredit > 0 ? entry.theoryCredit : 0), 0);
        const weightedTheoryGP = subjectEntries.reduce((total, entry) =>
          total + (entry.theoryCredit > 0 ? entry.subjectGP * entry.theoryCredit : 0), 0);
        student.gpa = totalTheoryCredits > 0
          ? Math.round((weightedTheoryGP / totalTheoryCredits) * 100) / 100
          : subjectEntries.length
            ? Math.round((subjectEntries.reduce((total, entry) => total + entry.subjectGP, 0) / subjectEntries.length) * 100) / 100
            : 0;
        student.failcount = subjectEntries.filter((entry) =>
          entry.hasPassMarks
            ? entry.theoryMarks < entry.passMarks
            : entry.subjectGP < 1.6
        ).length;
      });

      [...ledgerData].sort((a, b) => Number(b.gpa) - Number(a.gpa)).forEach((student, index, sorted) => {
        student.rank = index > 0 && Number(student.gpa) === Number(sorted[index - 1].gpa)
          ? sorted[index - 1].rank
          : index + 1;
      });
    }

    if (gradeViewType) {
      ledgerData.forEach((student) => {
        Object.entries(student.subjectMap || {}).forEach(([subjectName, subjectData]) => {
          const config = subjectMarksMap.get(normalizeSubjectName(subjectName)) || {};
          const rawTheoryMarks = subjectData.theorymarks
            ?? subjectData.theoryMarks
            ?? subjectData.theoryGP
            ?? 0;
          const isAbsent = subjectData.isAb === true
            || normalizeText(subjectData.status) === 'absent'
            || isAbValue(rawTheoryMarks);
          const theoryFullMarks = Number(isTestTerminal
            ? subjectData.theoryfullmarks ?? subjectData.theoryFullMarks
            : config.theory ?? subjectData.theoryfullmarks ?? subjectData.theoryFullMarks);
          const theoryGP = Number.isFinite(Number(subjectData.theoryGPValue))
            ? Number(subjectData.theoryGPValue)
            : Number.isFinite(Number(subjectData.theoryGP)) && (
              subjectData.theoryGPDisplay !== undefined
              || subjectData.theoryGPValue !== undefined
            )
              ? Number(subjectData.theoryGP)
              : theoryFullMarks > 0
                ? getGP((Number(rawTheoryMarks) / theoryFullMarks) * 100)
                : 0;
          const practicalFullMarks = Number(config.practical
            ?? subjectData.practicalfullmarks
            ?? subjectData.practicalFullMarks);
          const practicalMarks = Number(subjectData.totalpracticalmarks
            ?? subjectData.practicalmarks
            ?? subjectData.practicalMarks) || 0;
          const hasWorksheetGrades = Array.isArray(subjectData.worksheetGrades)
            && subjectData.worksheetGrades.length > 0;
          const hasPracticalComponent = Number(subjectData.practicalCredit ?? config.practicalCreditHour) > 0
            || practicalFullMarks > 0
            || subjectData.hasWorksheets === true
            || Number(subjectData.worksheetCount) > 0
            || hasWorksheetGrades;
          const practicalGP = Number.isFinite(Number(subjectData.practicalGP))
            ? Number(subjectData.practicalGP)
            : practicalFullMarks > 0
              ? getGP((practicalMarks / practicalFullMarks) * 100)
              : 0;
          const finalGP = Number(subjectData.finalGP ?? subjectData.theoryGP);
          subjectData.gradeTheoryGP = isAbsent ? null : theoryGP;
          subjectData.gradeTheory = isAbsent ? 'Ab' : getGrade(theoryGP);
          subjectData.gradePracticalGP = isAbsent || !hasPracticalComponent ? null : practicalGP;
          subjectData.gradePractical = isAbsent
            ? 'Ab'
            : hasPracticalComponent ? getGrade(practicalGP) : '-';
          subjectData.gradeFinal = isAbsent ? 'Ab' : getGrade(Number.isFinite(finalGP) ? finalGP : 0);
        });
        student.gradeFinal = getGrade(Number(student.gpa) || 0);
      });
    }

    return res.render(ledgerView, {
      fullUrl: req.protocol + '://' + req.get('host') + req.originalUrl,
      currentPage: "exammanagement",
      studentClassdata,
      user: req.user,
      academicYear,
      studentClass,
      section,
      terminal,
      terminals,
      marksheetSetups,
      classSubjects,
      optionalSubjectNames,
      ledgerData,
      ledgerAnalysisLookup,
      noData: ledgerData.length === 0,
      ledgerType,
      view: requestedLedgerView,
      gradeViewType,
      isPrePrimary,
      isPrimary,
      getGP,
      getGrade,
      NO_WORKSHEET_SUBJECTS
    });
    
  } catch (err) {
    console.error("Error loading ledger page:", err);
    res.status(500).send("Internal Server Error: " + err.message);
  }
};
exports.myResult = async (req, res, next) => {
 try
 {
  const studentClassdata = await studentClass.find({}).lean();
   const marksheetSetups = await marksheetSetup.find({}).lean();
  
  res.render("./exam/myresult",{studentClassdata,marksheetSetups})
 } catch(err)
 {
    res.status(500).send("Internal Server Error" + err);
    console.error("Error loading my result page:", err);
 }
}

exports.formatChooseStudent = async (req, res, next) => {
  try {
    const {studentClass,section,terminal,academicYear,reg} = req.query;
    res.render("./exam/formatchoosestudent", {
      currentPage: "exammanagement",
      user: req.user,
      studentClass,
      section,
      terminal,
      academicYear,
      reg,
    });
  } catch (error) {
    console.error("Error loading format choose page:", error);
    res.status(500).send("Internal Server Error");
  }
}
exports.studentPortfolio = async (req, res, next) => {
  try {
    const {studentClass,section,terminal,academicYear: requestedAcademicYear,reg} = req.query;
    const user = req.user;
    const allClassData = await studentClassModel.find({})
      .sort({ classorder: 1, studentClass: 1, section: 1 })
      .lean();

    const normalize = (value) => String(value || '').trim().toLowerCase();
    const studentClassdata = user && user.role !== 'ADMIN'
      ? allClassData.filter((item) =>
          (user.allowedSubjects || []).some((allowed) =>
            normalize(allowed.studentClass) === normalize(item.studentClass)
            && normalize(allowed.section) === normalize(item.section)
          )
        )
      : allClassData;
    
    
       const marksheetSetups = await marksheetSetup.find({}).lean().sort({ academicYear: -1 });
       const currentAcademicYear = String(marksheetSetups[0]?.academicYear || bs.ADToBS(new Date()) || new Date().getFullYear()).slice(0, 4);
       const academicYear = String(requestedAcademicYear || currentAcademicYear).trim();
       const currentNepaliDate = String(bs.ADToBS(new Date()) || '').slice(0, 10);
       if (!/^\d{4}-\d{2}-\d{2}$/.test(currentNepaliDate)) {
         throw new Error('Unable to determine the current Nepali date for portfolio result publishing.');
       }
       const resultPublishDates = new Map();
       marksheetSetups.forEach(setup => {
         const setupYear = String(setup.academicYear || '').trim();
         (setup.terminals || []).forEach(terminalSetup => {
           const terminalKey = normalizeTerminalKey(terminalSetup.name);
           if (!setupYear || !terminalKey) return;
           resultPublishDates.set(`${setupYear}::${terminalKey}`, String(terminalSetup.resultpublishdate || '').trim());
         });
       });
       const model = getSlipModel();
       const rosterFilter = { studentClass, section };
       if (reg) {
         rosterFilter.reg = String(reg);
       }

       const roster = await studentRecord.find(rosterFilter).lean().sort({ roll: 1 });
       const rosterByReg = roster.reduce((acc, item) => {
         if (item && item.reg) {
           acc[item.reg] = item;
         }
         return acc;
       }, {});
       const aggregatedStudentWiseData = await model.aggregate([
          {
            $match: {
              studentClass: studentClass,
              section: section,
              ...(reg ? { reg: String(reg) } : {})
            }
          },
          { $sort: { roll: 1 } },
          {
            $group: {
              _id: { reg: "$reg", academicYear: "$academicYear", terminal: "$terminal", subject: "$subject" },
              reg: { $first: "$reg" },
              name: { $first: "$name" },
              roll: { $first: "$roll" },
              studentClass: { $first: "$studentClass" },
              section: { $first: "$section" },
              theorymarks: { $first: "$theorymarks" },
              practicalmarks: { $first: "$practicalmarks" },
              totalmarks: { $first: { $add: ["$theorymarks", "$practicalmarks"] } },
              theoryfullmarks: { $first: "$theoryfullmarks" },
              passMarks: { $first: "$passMarks" },
              terminal: { $first: "$terminal" }
            }
          },
          { $sort: { "roll": 1, "_id.subject": 1, "_id.terminal": 1 } }
        ]);
       const studentWisedata = aggregatedStudentWiseData.filter(record => {
         const setupKey = `${String(record._id.academicYear || '').trim()}::${normalizeTerminalKey(record._id.terminal)}`;
         const resultPublishDate = resultPublishDates.get(setupKey);
         if (resultPublishDate && (!/^\d{4}-\d{2}-\d{2}$/.test(resultPublishDate) || !bs.BSToAD(resultPublishDate))) {
           console.error(`Invalid Nepali result publish date for ${record._id.academicYear} ${record._id.terminal}: ${resultPublishDate}`);
         }
         const isPublished = isTerminalResultPublished(currentNepaliDate, resultPublishDate);
         return isPublished;
       });
const subjectMarkSettings = await newsubject.find({ forClass: studentClass })
  .select('newsubject subject theory total passingMarks')
  .lean();
const subjectMarkSettingsByName = subjectMarkSettings.reduce((acc, item) => {
  const subjectName = normalize(item.newsubject || item.subject);
  if (subjectName) {
    acc[subjectName] = item;
  }
  return acc;
}, {});
const studentWisedatastructured = {};

for (const student of roster) {
  const reg = student.reg;
  if (!reg) continue;
  studentWisedatastructured[reg] = {
    reg,
    name: student.name || '- ',
    roll: student.roll || '',
    studentClass: student.studentClass || studentClass,
    section: student.section || section,
    records: {}
  };
}

for (const student of studentWisedata) {
  const reg = student.reg;
  const name = student.name;
  const roll = student.roll;
  const academicYear = student._id.academicYear;
  const studentClass = student.studentClass;
  const section = student.section;
  const subject = student._id.subject;
  const terminal = student._id.terminal;
  const subjectSettings = subjectMarkSettingsByName[normalize(subject)];

  if (!studentWisedatastructured[reg]) {
    studentWisedatastructured[reg] = {
      reg,
      name,
      roll,
      studentClass,
      section,
      records: {}
    };
  }

  if (!studentWisedatastructured[reg].records[academicYear]) {
    studentWisedatastructured[reg].records[academicYear] = {};
  }

  if (!studentWisedatastructured[reg].records[academicYear][subject]) {
    studentWisedatastructured[reg].records[academicYear][subject] = {};
  }

  studentWisedatastructured[reg].records[academicYear][subject][terminal] = {
    theory: student.theorymarks,
    practical: student.practicalmarks,
    total: student.totalmarks,
    theoryFullMarks: subjectSettings?.theory ?? student.theoryfullmarks,
    fullMarks: subjectSettings?.total,
    passMarks: subjectSettings?.passingMarks ?? student.passMarks
  };
}

       const portfolioRegs = Object.keys(studentWisedatastructured);
       const portfolioDocs = portfolioRegs.length
         ? await Portfolio.find({ reg: { $in: portfolioRegs } }).lean()
         : [];
       const viewerIsAdmin = user && String(user.role || '').toUpperCase() === 'ADMIN';
       const viewerIdentities = new Set(
         [user && user.teacherName, user && user.username]
           .map((value) => String(value || '').trim().toLowerCase())
           .filter(Boolean)
       );
       const canViewComplaint = (complaint) =>
         viewerIsAdmin ||
         viewerIdentities.has(String(complaint && complaint.by || '').trim().toLowerCase());

       const portfolioByReg = portfolioDocs.reduce((acc, doc) => {
         if (doc && doc.reg) {
           doc.complaints = Array.isArray(doc.complaints)
             ? doc.complaints.map((complaint) => ({
               ...complaint,
               nepaliDate: complaint.nepaliDate || (complaint.date ? String(bs.ADToBS(new Date(complaint.date)) || '') : '')
             })).filter(canViewComplaint)
             : [];
           acc[doc.reg] = doc;
         }
         return acc;
       }, {});
       const complaintsByReg = Object.entries(portfolioByReg).reduce((acc, [portfolioReg, portfolio]) => {
         acc[portfolioReg] = Array.isArray(portfolio.complaints) ? portfolio.complaints : [];
         return acc;
       }, {});
       const parentMeetingsByReg = Object.entries(portfolioByReg).reduce((acc, [portfolioReg, portfolio]) => {
         acc[portfolioReg] = Array.isArray(portfolio.parentMeetings) ? portfolio.parentMeetings : [];
         return acc;
       }, {});

       const healthRecords = portfolioRegs.length
         ? await HealthRecord.find({ reg: { $in: portfolioRegs } }).lean().sort({ createdAt: -1 })
         : [];
       const healthRecordsByReg = healthRecords.reduce((acc, item) => {
         const key = item && item.reg ? String(item.reg) : '';
         if (!key) {
           return acc;
         }

         if (!acc[key]) {
           acc[key] = [];
         }

         acc[key].push(item);
         return acc;
       }, {});


      
       const attendanceDocs = portfolioRegs.length
         ? await onlineAttendance.find({ reg: { $in: portfolioRegs } }).lean()
         : [];
       const callLogsByReg = attendanceDocs.reduce((acc, doc) => {
         const regKey = doc && doc.reg ? String(doc.reg) : '';
         if (!regKey) {
           return acc;
         }

         const entries = Array.isArray(doc.attendance) ? doc.attendance : [];
         const logs = entries
           .filter((entry) => entry && (entry.callReason || entry.parentResponse || entry.callLoggedAt))
           .map((entry) => ({
             academicYear: String(entry.academicYear || ''),
             month: String(entry.month || ''),
             day: String(entry.day || ''),
             callReason: String(entry.callReason || ''),
             parentResponse: String(entry.parentResponse || ''),
             callBy: String(entry.callBy || ''),
             callLoggedAt: entry.callLoggedAt ? new Date(entry.callLoggedAt) : null
           }))
           .sort((a, b) => {
             const timeA = a.callLoggedAt ? a.callLoggedAt.getTime() : 0;
             const timeB = b.callLoggedAt ? b.callLoggedAt.getTime() : 0;
             return timeB - timeA;
           });

         if (logs.length > 0) {
           acc[regKey] = logs;
         }

         return acc;
       }, {});

       const isAbsentStatus = (value) => {
         const normalized = String(value || '').trim().toLowerCase();
         return normalized === 'absent' || normalized === 'a' || normalized === 'false';
       };

       const absentSummaryByReg = attendanceDocs.reduce((acc, doc) => {
         const regKey = doc && doc.reg ? String(doc.reg) : '';
         if (!regKey) {
           return acc;
         }

         const entries = Array.isArray(doc.attendance) ? doc.attendance : [];
         const monthCounts = {};
         const reasons = [];
         let totalAbsent = 0;

         entries.forEach((entry) => {
           if (!entry || !isAbsentStatus(entry.status)) {
             return;
           }

           totalAbsent += 1;
           const monthLabel = String(entry.month || 'Unknown');
           monthCounts[monthLabel] = (monthCounts[monthLabel] || 0) + 1;

           const reasonText = String(entry.reason || '').trim();
           if (reasonText) {
             const dateLabel = [entry.academicYear, entry.month, entry.day]
               .filter(Boolean)
               .join(' ');
             reasons.push({
               date: dateLabel || '-',
               reason: reasonText
             });
           }
         });

         acc[regKey] = {
           totalAbsent,
           monthCounts,
           reasons
         };
         return acc;
       }, {});

       res.render("./exam/studentportfolio", {
      currentPage: "exammanagement",
      studentClassdata,
      studentClass: studentClass || '',
      section: section || '',
      terminal,
      academicYear,
      reg,
      studentWisedatastructured,
      marksheetSetups,
        portfolioByReg,
        complaintsByReg,
        parentMeetingsByReg,
        rosterByReg,
        healthRecordsByReg,
        callLogsByReg,
      absentSummaryByReg,
    });
  }
  catch (error) {
    console.error("Error loading student portfolio page:", error);
    res.status(500).send("Internal Server Error");
  }
}

exports.printPortfolio = async (req, res) => {
  try {
    const user = req.user || {};
    const normalize = (value) => String(value || '').trim().toLowerCase();
    const allClassData = await studentClassModel.find({}).lean().sort({ studentClass: 1, section: 1 });
    const studentClassdata = String(user.role || '').toUpperCase() !== 'ADMIN'
      ? allClassData.filter((item) => (user.allowedSubjects || []).some((allowed) =>
          normalize(allowed.studentClass) === normalize(item.studentClass) &&
          normalize(allowed.section) === normalize(item.section)
        ))
      : allClassData;
    const setupYears = await marksheetSetup.find({}, { academicYear: 1, _id: 0 }).lean();
    const academicYears = [...new Set(setupYears.map((item) => String(item.academicYear || '').trim()).filter(Boolean))]
      .sort((a, b) => Number(b) - Number(a));
    const currentAcademicYear = academicYears[0] || '';
    const classSection = String(req.query.classSection || '').trim();
    const classSectionParts = classSection.split('-');
    const selectedClass = String(req.query.studentClass || classSectionParts[0] || '').trim();
    const selectedSection = String(req.query.section || classSectionParts.slice(1).join('-') || '').trim();
    const academicYear = String(req.query.academicYear || currentAcademicYear).trim();
    const nameQuery = String(req.query.name || '').trim();
    const selectedReg = String(req.query.reg || '').trim();
    const viewerIsAdmin = String(user.role || '').toUpperCase() === 'ADMIN';
    const viewerIdentities = new Set([user.teacherName, user.username].map(normalize).filter(Boolean));
    const classAllowed = viewerIsAdmin || studentClassdata.some((item) =>
      normalize(item.studentClass) === normalize(selectedClass) &&
      normalize(item.section) === normalize(selectedSection)
    );
    const allStudents = await studentRecord.find({}).lean();
    const selectedStudent = selectedReg
      ? allStudents.find((student) => String(student.reg || '') === selectedReg)
      : null;
    const roster = selectedStudent
      ? [selectedStudent]
      : selectedClass && selectedSection && classAllowed
        ? allStudents.filter((student) =>
            normalize(student.studentClass) === normalize(selectedClass) &&
            normalize(student.section) === normalize(selectedSection)
          )
        : nameQuery
          ? allStudents.filter((student) => normalize(student.name).includes(normalize(nameQuery)))
          : [];
    const regs = roster.map((item) => item.reg).filter(Boolean);
    const [portfolioDocs, healthRecords, attendanceDocs] = regs.length
      ? await Promise.all([
          Portfolio.find({ reg: { $in: regs } }).lean(),
          HealthRecord.find({ reg: { $in: regs } }).lean().sort({ createdAt: -1 }),
          onlineAttendance.find({ reg: { $in: regs } }).lean()
        ])
      : [[], [], []];
    const portfoliosByReg = Object.fromEntries(portfolioDocs.map((item) => [String(item.reg), item]));
    const healthByReg = healthRecords.reduce((acc, item) => {
      const key = String(item.reg || '');
      if (key) (acc[key] ||= []).push(item);
      return acc;
    }, {});
    const attendanceByReg = Object.fromEntries(attendanceDocs.map((item) => [String(item.reg), item]));
    const nepaliDate = (value) => {
      if (!value) return '';
      const converted = bs.ADToBS(new Date(value));
      return converted ? String(converted) : '';
    };
    const entryDate = (item) =>
      String(item.nepaliDate || '').trim() ||
      ([item.academicYear, item.month, item.day].filter(Boolean).join('-')) ||
      nepaliDate(item.date || item.createdAt || item.callLoggedAt);
    const reportStudents = roster
      .filter((student) => !nameQuery || normalize(student.name).includes(normalize(nameQuery)))
      .sort((a, b) => {
        const rollA = Number.parseInt(String(a.roll || '').replace(/[^\d-]/g, ''), 10);
        const rollB = Number.parseInt(String(b.roll || '').replace(/[^\d-]/g, ''), 10);
        if (Number.isNaN(rollA) && Number.isNaN(rollB)) return String(a.roll || '').localeCompare(String(b.roll || ''));
        if (Number.isNaN(rollA)) return 1;
        if (Number.isNaN(rollB)) return -1;
        return rollA - rollB;
      })
      .map((student) => {
        const portfolio = portfoliosByReg[String(student.reg)] || {};
        const attendance = attendanceByReg[String(student.reg)] || {};
        const entries = Array.isArray(attendance.attendance) ? attendance.attendance : [];
        return {
          reg: String(student.reg || ''),
          roll: student.roll || '',
          name: student.name || '',
          studentClass: student.studentClass || '',
          section: student.section || '',
          complaints: (Array.isArray(portfolio.complaints) ? portfolio.complaints : [])
            .filter((item) => viewerIsAdmin || viewerIdentities.has(normalize(item && item.by))),
          healthVisits: (healthByReg[String(student.reg)] || []).map((item) => ({
            date: entryDate(item),
            text: [item.diagnosis || item.reason, item.treatment].filter(Boolean).join(' - ') || '-'
          })),
          absences: entries.filter((item) => ['absent', 'a', 'false'].includes(normalize(item && item.status)))
            .map((item) => ({ date: entryDate(item), text: item.reason || 'Absent' })),
          callLogs: entries.filter((item) => item && (item.callReason || item.parentResponse || item.callLoggedAt))
            .map((item) => ({
              date: entryDate(item),
              by: item.callBy || item.by || '',
              reason: item.callReason || '-',
              response: item.parentResponse || '-'
            })),
          participations: (Array.isArray(portfolio.participations) ? portfolio.participations : [])
            .filter((item) => !academicYear || String(item.year || '') === academicYear)
            .map((item) => ({
              date: entryDate(item),
              text: [item.event, item.position].filter(Boolean).join(' - ') || '-'
            })),
          awards: (Array.isArray(portfolio.awards) ? portfolio.awards : [])
            .filter((item) => !academicYear || String(item.year || '') === academicYear)
            .map((item) => ({
              date: entryDate(item),
              text: [item.event, item.position].filter(Boolean).join(' - ') || '-'
            }))
        };
      });
    res.render('./exam/printportfolio', {
      currentPage: 'exammanagement',
      studentClassdata, academicYears, currentAcademicYear, academicYear,
      selectedClass, selectedSection, classSection, nameQuery,
      selectedReg,
      nameSuggestions: allStudents
        .filter((student) => student.name && student.reg)
        .map((student) => ({
          name: student.name,
          reg: String(student.reg),
          classSection: `${student.studentClass || ''}-${student.section || ''}`
        })),
      reportStudents
    });
  } catch (error) {
    console.error('Error loading print portfolio page:', error);
    res.status(500).send('Internal Server Error');
  }
};

exports.eventScholarshipReport = async (req, res) => {
  try {
    const { studentClass = '', section = '', academicYear = '' } = req.query;
    const allClassData = await studentClassModel.find({}).lean().sort({ studentClass: 1, section: 1 });
    const classSections = allClassData.map((item) => ({
      studentClass: item.studentClass,
      section: item.section
    }));

    const selectedClass = String(studentClass).trim();
    const selectedSection = String(section).trim();
    const selectedYear = String(academicYear).trim();
    const portfolioFilter = {};
    if (selectedClass) portfolioFilter.studentClass = selectedClass;
    if (selectedSection) portfolioFilter.section = selectedSection;

    const portfolios = selectedClass && selectedSection
      ? await Portfolio.find(portfolioFilter).lean().sort({ name: 1 })
      : [];
    const currentNepaliYear = Number(String(bs.ADToBS(new Date()) || '').split('-')[0]) || new Date().getFullYear() + 57;
    const yearMatches = (item) => {
      if (!selectedYear) return true;
      const nepaliDate = String(item && item.nepaliDate || '').trim()
        || (item && item.date ? String(bs.ADToBS(new Date(item.date)) || '').trim() : '');
      return String(item && item.year || '').trim() === selectedYear
        || nepaliDate.startsWith(`${selectedYear}-`)
        || nepaliDate === selectedYear;
    };

    const reportStudents = portfolios.map((portfolio) => ({
      reg: portfolio.reg,
      name: portfolio.name || '',
      studentClass: portfolio.studentClass || selectedClass,
      section: portfolio.section || selectedSection,
      participations: (portfolio.participations || []).filter(yearMatches),
      awards: (portfolio.awards || []).filter(yearMatches),
      scholarships: (portfolio.scholarships || []).filter(yearMatches)
    })).filter((student) => student.participations.length || student.awards.length || student.scholarships.length);

    res.render('./admin/portfolio/eventscholarship', {
      currentPage: 'portfolio',
      classSections,
      reportStudents,
      selectedClass,
      selectedSection,
      selectedYear,
      reportYears: Array.from({ length: 5 }, (_, index) => currentNepaliYear - index)
    });
  } catch (error) {
    console.error('Error loading event scholarship report:', error);
    res.status(500).send('Internal Server Error');
  }
};

exports.addComplaint = async (req, res) => {
  try {
    const reg = String(req.body && req.body.reg ? req.body.reg : '').trim();
    const reason = String(req.body && req.body.complaint ? req.body.complaint : '').trim();
    const rawImages = req.body && req.body.images;
    const imageUrls = (Array.isArray(rawImages) ? rawImages : [rawImages])
      .filter((item) => typeof item === 'string')
      .map((item) => item.trim())
      .filter(Boolean);
    const teacherName = req.user && (req.user.teacherName || req.user.username)
      ? String(req.user.teacherName || req.user.username).trim()
      : '';

    if (!reg || !reason) {
      return res.status(400).json({ success: false, message: 'Reg and complaint are required.' });
    }

    await Portfolio.updateOne(
      { reg },
      {
        $push: {
          complaints: {
            by: teacherName,
            date: new Date(),
            nepaliDate: String(bs.ADToBS(new Date()) || ''),
            reason,
            imageUrls
          }
        }
      },
      { upsert: true }
    );

    return res.json({ success: true });
  } catch (error) {
    console.error('Error saving complaint:', error);
    return res.status(500).json({ success: false, message: 'Failed to save complaint.' });
  }
};

exports.addParentMeeting = async (req, res) => {
  try {
    const reg = String(req.body && req.body.reg || '').trim();
    const nepaliDate = String(req.body && req.body.nepaliDate || '').trim();
    const visitingReason = String(req.body && req.body.visitingReason || '').trim();
    const parentComplaint = String(req.body && req.body.parentComplaint || '').trim();
    const schoolResponse = String(req.body && req.body.schoolResponse || '').trim();
    if (!reg || !nepaliDate || !visitingReason || !parentComplaint || !schoolResponse) {
      return res.status(400).json({ success: false, message: 'All parent meeting fields are required.' });
    }

    const student = await studentRecord.findOne({ reg }).lean();
    if (!student) {
      return res.status(404).json({ success: false, message: 'Student not found.' });
    }

    await Portfolio.updateOne(
      { reg },
      {
        $setOnInsert: {
          reg,
          name: student.name || '',
          studentClass: student.studentClass || '',
          section: student.section || ''
        },
        $push: {
          parentMeetings: {
            nepaliDate,
            visitingReason,
            parentComplaint,
            schoolResponse,
            by: req.user && (req.user.teacherName || req.user.username)
              ? String(req.user.teacherName || req.user.username).trim()
              : '',
            createdAt: new Date()
          }
        }
      },
      { upsert: true }
    );
    return res.json({ success: true });
  } catch (error) {
    console.error('Error saving parent meeting:', error);
    return res.status(500).json({ success: false, message: 'Failed to save parent meeting.' });
  }
};

exports.addPortfolioAchievement = async (req, res) => {
  try {
    const body = req.body || {};
    const reg = String(body.reg || '').trim();
    const type = String(body.type || '').trim().toLowerCase();
    const allowedTypes = {
      participation: {
        field: 'participations',
        required: ['event'],
        values: ['date', 'nepaliDate', 'event', 'position']
      },
      award: {
        field: 'awards',
        required: ['event'],
        values: ['date', 'nepaliDate', 'event', 'position']
      },
      scholarship: {
        field: 'scholarships',
        required: ['amount', 'reason', 'year'],
        values: ['date', 'nepaliDate', 'amount', 'reason', 'year']
      }
    };
    const config = allowedTypes[type];

    if (!reg || !config) {
      return res.status(400).json({ success: false, message: 'Valid registration number and portfolio type are required.' });
    }

    const entry = {};
    config.values.forEach((field) => {
      if (field === 'date') {
        if (body.date) {
          const date = new Date(body.date);
          if (Number.isNaN(date.getTime())) {
            return;
          }
          entry.date = date;
        }
        return;
      }
      entry[field] = String(body[field] || '').trim();
    });

    const missing = config.required.filter((field) => !entry[field]);
    if (missing.length) {
      return res.status(400).json({ success: false, message: `${missing.join(', ')} is required.` });
    }

    const roster = await studentRecord.findOne({ reg }).lean();
    const portfolioValues = {
      name: String(body.name || (roster && roster.name) || '').trim(),
      studentClass: String(body.studentClass || (roster && roster.studentClass) || '').trim(),
      section: String(body.section || (roster && roster.section) || '').trim()
    };

    await Portfolio.updateOne(
      { reg },
      {
        $setOnInsert: { reg, ...portfolioValues },
        $push: { [config.field]: entry }
      },
      { upsert: true }
    );

    return res.json({ success: true });
  } catch (error) {
    console.error('Error saving portfolio achievement:', error);
    return res.status(500).json({ success: false, message: 'Failed to save portfolio information.' });
  }
};

exports.updateComplaint = async (req, res) => {
  try {
    const complaintId = String(req.params && req.params.id ? req.params.id : '').trim();
    const reg = String(req.body && req.body.reg ? req.body.reg : '').trim();
    const reason = String(req.body && req.body.complaint ? req.body.complaint : '').trim();
    const rawImages = req.body && req.body.images;
    const imageUrls = (Array.isArray(rawImages) ? rawImages : [rawImages])
      .filter((item) => typeof item === 'string')
      .map((item) => item.trim())
      .filter(Boolean);

    if (!reg || !reason || !complaintId) {
      return res.status(400).json({ success: false, message: 'Reg, complaint, and complaint ID are required.' });
    }

    const isAdmin = req.user && String(req.user.role || '').toUpperCase() === 'ADMIN';
    const complaintOwner = req.user && (req.user.teacherName || req.user.username)
      ? String(req.user.teacherName || req.user.username).trim()
      : '';
    const complaintFilter = {
      reg,
      'complaints._id': complaintId
    };
    if (!isAdmin) {
      complaintFilter['complaints.by'] = complaintOwner;
    }

    const result = await Portfolio.updateOne(
      complaintFilter,
      {
        $set: {
          'complaints.$.reason': reason,
          'complaints.$.imageUrls': imageUrls
        }
      }
    );

    if (result.matchedCount === 0) {
      return res.status(404).json({ success: false, message: 'Complaint not found.' });
    }

    return res.json({ success: true });
  } catch (error) {
    console.error('Error updating complaint:', error);
    return res.status(500).json({ success: false, message: 'Failed to update complaint.' });
  }
};

exports.saveStudentRecordFromPortfolio = async (req, res) => {
  try {
    const reg = String(req.body && req.body.reg ? req.body.reg : '').trim();
    if (!reg) {
      return res.status(400).json({ success: false, message: 'Reg is required.' });
    }

    const allowedFields = [
      'name',
      'studentClass',
      'section',
      'gender',
      'age',
      'height',
      'weight',
      'mothersToungue',
      'previousSchool',
      'fatherName',
      'fatheroccupation',
      'fatherContact',
      'fatherqualification',
      'motherName',
      'motheroccupation',
      'motherContact',
      'motherqualification',
      'otherguardianName',
      'otherguardianOccupation',
      'otherguardianContact',
      'yearlyIncome',
      'bloodGroup',
      'otherbehaviouralCondition',
      'parentViewTowardsSchool',
      'parentVisitFrequency',
      'numberofmobile',
      'tvatHome',
      'internetAtHome',
      'feepaidduration'
    ];

    const update = {};
    allowedFields.forEach((field) => {
      if (Object.prototype.hasOwnProperty.call(req.body, field)) {
        update[field] = String(req.body[field] || '').trim();
      }
    });

    if (Object.prototype.hasOwnProperty.call(req.body, 'roll')) {
      const roll = Number(req.body.roll);
      update.roll = Number.isFinite(roll) ? roll : undefined;
    }

    if (Object.prototype.hasOwnProperty.call(req.body, 'dob')) {
      update.dob = req.body.dob ? new Date(req.body.dob) : undefined;
    }

    if (Object.prototype.hasOwnProperty.call(req.body, 'classStartedAt')) {
      update.classStartedAt = req.body.classStartedAt ? new Date(req.body.classStartedAt) : undefined;
    }

    if (Object.prototype.hasOwnProperty.call(req.body, 'anyMedicalCondition')) {
      const raw = req.body.anyMedicalCondition;
      if (Array.isArray(raw)) {
        update.anyMedicalCondition = raw.filter(Boolean);
      } else if (typeof raw === 'string') {
        update.anyMedicalCondition = raw
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean);
      }
    }

    const booleanFields = [
      'eyeproblem',
      'earproblem',
      'hairproblem',
      'liveWithFather',
      'liveWithMother'
    ];

    booleanFields.forEach((field) => {
      if (Object.prototype.hasOwnProperty.call(req.body, field)) {
        const value = String(req.body[field] || '').toLowerCase().trim();
        if (value === 'true' || value === 'yes' || value === '1') {
          update[field] = true;
        } else if (value === 'false' || value === 'no' || value === '0') {
          update[field] = false;
        }
      }
    });

    Object.keys(update).forEach((key) => {
      if (update[key] === undefined) {
        delete update[key];
      }
    });

    await studentRecord.updateOne(
      { reg },
      { $set: update, $setOnInsert: { reg } },
      { upsert: true }
    );

    return res.json({ success: true });
  } catch (error) {
    console.error('Error saving student record:', error);
    return res.status(500).json({ success: false, message: 'Failed to save student record.' });
  }
};
exports.uploadOldData = async (req, res, next) => {
  try {
    res.render("./exam/uploadolddata", {
      currentPage: "exammanagement",
      user: req.user,
      success:"false"
    });
  }
  catch (error) {
    console.error("Error loading upload old data page:", error);
    res.status(500).send("Internal Server Error");
  }
}
exports.schoolanalysis = async (req, res, next) => {
    try {
        const mongoose = require('mongoose');
        const ExamMark = await getSlipModel(); // Your exam marks model
        const normalizeAnalysisSubject = value => {
            const name = normalizeSubjectName(value);
            return { 'o.math': 'opt.math', 'e.science': 'env.science' }[name] || name;
        };

        // Helper function to sort by roll number (handles string values)
        function sortByRoll(students) {
            return students.sort((a, b) => {
                const rollA = a.roll || '';
                const rollB = b.roll || '';
                
                // Try to parse as number first
                const numA = parseInt(rollA);
                const numB = parseInt(rollB);
                
                // If both are valid numbers, sort numerically
                if (!isNaN(numA) && !isNaN(numB)) {
                    return numA - numB;
                }
                
                // If one is a number and the other is not, numbers come first
                if (!isNaN(numA) && isNaN(numB)) return -1;
                if (isNaN(numA) && !isNaN(numB)) return 1;
                
                // Otherwise sort as strings
                return rollA.localeCompare(rollB, undefined, { numeric: true, sensitivity: 'base' });
            });
        }

        // Helper function to sort by section then roll
        function sortBySectionAndRoll(students) {
            // Group by section
            const sectionGroups = {};
            students.forEach(student => {
                const section = student.section || 'No Section';
                if (!sectionGroups[section]) {
                    sectionGroups[section] = [];
                }
                sectionGroups[section].push(student);
            });
            
            // Sort each section by roll
            const sortedSections = {};
            Object.keys(sectionGroups).sort().forEach(section => {
                sortedSections[section] = sortByRoll(sectionGroups[section]);
            });
            
            // Flatten back to array
            const result = [];
            Object.keys(sortedSections).sort().forEach(section => {
                result.push(...sortedSections[section]);
            });
            
            return result;
        }

        function calculateGPA(subject, marksheetType, examMode, calcMode) {
            const theoryMarks = Number(subject.theoryMarks) || 0;
            const practicalMarks = Number(subject.practicalMarks) || 0;
            const theoryFullMarks = Number(subject.theoryFullMarks) || 0;
            const practicalFullMarks = Number(subject.practicalFullMarks) || 0;
            const includePractical = calcMode !== 'theory'
                && String(examMode || '').toUpperCase() !== 'THEORY_ONLY';
            const totalMarks = theoryMarks + (includePractical ? practicalMarks : 0);
            const totalFullMarks = theoryFullMarks + (includePractical ? practicalFullMarks : 0);
            const percentage = totalFullMarks > 0 ? (totalMarks / totalFullMarks) * 100 : 0;
            const gpa = calculateGradeCounterGP({
                marksheetType,
                calcMode,
                examMode,
                subject: subject.subject,
                theoryMarks,
                theoryFullMarks,
                practicalMarks,
                practicalFullMarks,
                theoryCredit: Number(subject.theoryCredit) || 1,
                practicalCredit: Number(subject.practicalCredit) || 1,
                worksheetGrades: subject.worksheetGrades
            });
            const passMarks = Number(subject.passMarks) || 0;
            const theoryPassed = theoryMarks >= passMarks;
            const practicalPassed = !includePractical
                || ['preprimary', 'primary'].includes(marksheetType)
                || practicalFullMarks <= 0
                || practicalMarks >= passMarks / 2;

            return {
                totalMarks,
                totalFullMarks,
                percentage,
                gpa,
                grade: getSchoolAnalysisGrade(gpa),
                isPassed: includePractical ? theoryPassed && practicalPassed : theoryPassed,
                theoryPassed,
                practicalPassed
            };
        }

        // Check if a value is empty/blank
        function isEmpty(value) {
            if (value === null || value === undefined) return true;
            if (typeof value === 'string') {
                const trimmed = value.trim();
                return trimmed === '' || trimmed === '—' || trimmed === 'N/A' || trimmed === '-' || trimmed === 'null';
            }
            return false;
        }

        // Check if student has valid data (not blank name/reg)
        function hasValidStudentData(student) {
            return !isEmpty(student.name) && !isEmpty(student.reg);
        }

        function getStudentsForClass(allDocs) {
            // Group by reg and merge subjects
            const studentMap = new Map();
            const subjectsByStudent = new Map();
            
            allDocs.forEach(doc => {
                const reg = doc.reg;
                if (!reg) return;
                
                // Get or create student entry
                let studentEntry = studentMap.get(reg);
                if (!studentEntry) {
                    studentEntry = {
                        reg: doc.reg,
                        name: doc.name,
                        roll: doc.roll,
                        gender: doc.gender,
                        section: doc.section,
                        subjects: []
                    };
                    studentMap.set(reg, studentEntry);
                    subjectsByStudent.set(reg, new Map());
                }
                
                // Check if subject already exists for this student
                const subjectMap = subjectsByStudent.get(reg);
                const existingSubject = subjectMap.get(doc.subject);
                if (existingSubject) {
                    // Update marks if existing subject has no marks but this one does
                    if ((!existingSubject.theoryMarks || existingSubject.theoryMarks === 0) && doc.theorymarks > 0) {
                        existingSubject.theoryMarks = doc.theorymarks;
                    }
                    const practicalMarks = doc.totalpracticalmarks ?? doc.practicalmarks;
                    if ((!existingSubject.practicalMarks || existingSubject.practicalMarks === 0) && practicalMarks > 0) {
                        existingSubject.practicalMarks = practicalMarks;
                    }
                    if ((!existingSubject.passMarks || existingSubject.passMarks === 0) && doc.passMarks > 0) {
                        existingSubject.passMarks = doc.passMarks;
                    }
                    if ((!existingSubject.theoryFullMarks || existingSubject.theoryFullMarks === 0) && doc.theoryfullmarks > 0) {
                        existingSubject.theoryFullMarks = doc.theoryfullmarks;
                    }
                    if ((!existingSubject.practicalFullMarks || existingSubject.practicalFullMarks === 0) && doc.practicalfullmarks > 0) {
                        existingSubject.practicalFullMarks = doc.practicalfullmarks;
                    }
                    if ((!existingSubject.worksheetGrades || !existingSubject.worksheetGrades.length)
                        && Array.isArray(doc.worksheetGrades)) {
                        existingSubject.worksheetGrades = doc.worksheetGrades;
                    }
                    if (String(doc.status || '').trim().toUpperCase() === 'PRESENT'
                        || !existingSubject.status) {
                        existingSubject.status = doc.status || existingSubject.status;
                    }
                } else {
                    // Add new subject
                    const subjectEntry = {
                        subject: doc.subject,
                        theoryMarks: doc.theorymarks || 0,
                        practicalMarks: doc.totalpracticalmarks ?? doc.practicalmarks ?? 0,
                        passMarks: doc.passMarks || 0,
                        theoryFullMarks: doc.theoryfullmarks || 0,
                        practicalFullMarks: doc.practicalfullmarks || 0,
                        worksheetGrades: Array.isArray(doc.worksheetGrades) ? doc.worksheetGrades : [],
                        status: doc.status || 'PRESENT',
                        terminalMarks: doc.terminalmarks || 0
                    };
                    studentEntry.subjects.push(subjectEntry);
                    subjectMap.set(doc.subject, subjectEntry);
                }
            });
            
            // Convert map to array
            const results = Array.from(studentMap.values());
            
            // Additional filter for blank values in results
            return results.filter(student => hasValidStudentData(student));
        }

        // Remove duplicate students by reg, keep the one with most subjects
        function removeDuplicateStudents(students) {
            const studentMap = new Map();
            
            students.forEach(student => {
                const reg = student.reg;
                
                // Count ALL subjects (including those with 0 marks)
                const subjectCount = student.subjects.length;
                
                if (!studentMap.has(reg)) {
                    studentMap.set(reg, {
                        student: student,
                        subjectCount: subjectCount
                    });
                } else {
                    // If this student has more subjects, replace the existing one
                    const existing = studentMap.get(reg);
                    if (subjectCount > existing.subjectCount) {
                        studentMap.set(reg, {
                            student: student,
                            subjectCount: subjectCount
                        });
                    }
                }
            });
            
            // Return only the unique students
            return Array.from(studentMap.values()).map(item => item.student);
        }

        function isStudentAbsent(student, practicalSubjects, optionalSubjects, selectedOptionalSubjects, examModeBySubject, analysisType) {
            return isStudentAbsentFromRecords(student.subjects, {
                isRelevantSubject: subject => {
                    const subjectName = normalizeAnalysisSubject(subject.subject);
                    return !optionalSubjects.has(subjectName) || selectedOptionalSubjects.has(subjectName);
                },
                subjectHasPractical: subject => {
                    const subjectName = normalizeAnalysisSubject(subject.subject);
                    return analysisType === 'both'
                        && practicalSubjects.has(subjectName)
                        && examModeBySubject.get(subjectName) !== 'THEORY_ONLY';
                }
            });
        }

        // Calculate student result with optional subject handling
        function calculateStudentResult(
            student,
            practicalSubjects,
            optionalSubjects,
            selectedOptionalSubjects,
            configuredSubjects,
            examModeBySubject,
            marksheetType,
            analysisType
        ) {
            const subjectResults = [];
            let passedSubjects = 0;
            let failedSubjects = 0;
            let totalGPA = 0;
            let totalSubjects = 0;
            
            // Get all subjects for this student
            const allSubjects = student.subjects;
            
            // Filter subjects for evaluation
            const subjectsToEvaluate = allSubjects.map(subject => {
                const subjectName = normalizeAnalysisSubject(subject.subject);
                const isOptional = optionalSubjects.has(subjectName);
                const isSelectedOptional = selectedOptionalSubjects.has(subjectName);
                const includeSubjectPractical = analysisType === 'both' && practicalSubjects.has(subjectName);
                const config = configuredSubjects.get(subjectName) || {};
                const examMode = examModeBySubject.get(subjectName) || 'THEORY_ONLY';
                const hasTheoryMarks = subject.theoryMarks !== undefined && subject.theoryMarks !== null && !isNaN(subject.theoryMarks);
                const hasPracticalMarks = subject.practicalMarks !== undefined && subject.practicalMarks !== null && !isNaN(subject.practicalMarks);
                const hasMarks = hasTheoryMarks || (includeSubjectPractical && hasPracticalMarks);

                if (isOptional && !isSelectedOptional) {
                    return {
                        ...subject,
                        isOptional: true,
                        hasData: false,
                        isCounted: false,
                        theoryMarks: 0,
                        practicalMarks: 0,
                        isIgnored: true
                    };
                }

                if (!hasMarks) {
                    return {
                        ...subject,
                        isOptional,
                        hasData: false,
                        isCounted: false,
                        theoryMarks: 0,
                        practicalMarks: 0
                    };
                }

                return {
                    ...subject,
                    isOptional,
                    hasData: true,
                    isCounted: true,
                    theoryMarks: subject.theoryMarks || 0,
                    practicalMarks: subject.practicalMarks || 0,
                    theoryFullMarks: Number(config.theoryFullMarks ?? subject.theoryFullMarks) || 0,
                    practicalFullMarks: Number(config.practicalFullMarks ?? subject.practicalFullMarks) || 0,
                    theoryCredit: Number(config.theoryCredit) || 1,
                    practicalCredit: Number(config.practicalCredit) || 1,
                    passMarks: Number(config.passingMarks) > 0
                        ? Number(config.passingMarks)
                        : Number(subject.passMarks) || 0,
                    worksheetGrades: Array.isArray(subject.worksheetGrades) ? subject.worksheetGrades : [],
                    examMode,
                    includePractical: includeSubjectPractical
                };
            });
            
            // Evaluate subjects
            subjectsToEvaluate.forEach(subject => {
                // Skip ignored optional subjects
                if (subject.isIgnored) {
                    subjectResults.push({
                        subject: subject.subject,
                        isOptional: true,
                        hasData: false,
                        isCounted: false,
                        isPassed: true,
                        totalMarks: 0,
                        totalFullMarks: 0,
                        percentage: 0,
                        gpa: 0,
                        grade: 'IGNORED',
                        isIgnored: true
                    });
                    return;
                }
                
                // Skip subjects that are not counted
                if (!subject.isCounted) {
                    subjectResults.push({
                        subject: subject.subject,
                        isOptional: subject.isOptional || false,
                        hasData: false,
                        isCounted: false,
                        isPassed: true,
                        totalMarks: 0,
                        totalFullMarks: 0,
                        percentage: 0,
                        gpa: 0,
                        grade: 'N/A'
                    });
                    return;
                }
                
                const result = calculateGPA(
                    subject,
                    marksheetType,
                    subject.examMode,
                    subject.includePractical ? 'combined' : 'theory'
                );
                
                // Check if subject has valid pass marks
                const hasValidPassMarks = subject.passMarks !== undefined && subject.passMarks !== null && !isNaN(subject.passMarks);
                const isPassed = hasValidPassMarks ? result.isPassed : true;
                
                subjectResults.push({
                    subject: subject.subject,
                    isOptional: subject.isOptional || false,
                    hasData: true,
                    isCounted: true,
                    ...result,
                    isPassed: isPassed
                });
                
                // Count only if subject is counted and has valid data
                if (subject.isCounted) {
                    totalSubjects++;
                    totalGPA += result.gpa;
                    if (isPassed) {
                        passedSubjects++;
                    } else {
                        failedSubjects++;
                    }
                }
            });
            
            const overallGPA = totalSubjects > 0 ? totalGPA / totalSubjects : 0;
            const isPassedAll = failedSubjects === 0 && totalSubjects > 0;
            const hasFailedAny = failedSubjects > 0;
            
            const overallGrade = getSchoolAnalysisGrade(Number(overallGPA.toFixed(2)));
            
            return {
                reg: student.reg,
                name: student.name,
                roll: student.roll,
                gender: student.gender,
                section: student.section,
                class: student.class || '',
                subjectResults,
                passedSubjects,
                failedSubjects,
                totalSubjects,
                isPassedAll,
                hasFailedAny,
                isAbsent: false,
                overallGPA: overallGPA.toFixed(2),
                overallGrade
            };
        }

        // Helper function to get class name
        function getClassName(classNum) {
            const classNames = {
                '1': 'One',
                '2': 'Two',
                '3': 'Three',
                '4': 'Four',
                '5': 'Five',
                '6': 'Six',
                '7': 'Seven',
                '8': 'Eight',
                '9': 'Nine',
                '10': 'Ten'
            };
            return classNames[classNum] || classNum;
        }

        // Get query parameters with defaults
        const { terminal, academicYear, analysisType = 'both' } = req.query;
        const practicalSelectionSubmitted = req.query.practicalSelectionSubmitted === '1';
        const submittedPracticalSubjects = Array.isArray(req.query.practicalSubjects)
            ? req.query.practicalSubjects
            : req.query.practicalSubjects ? [req.query.practicalSubjects] : [];
        
        // If no parameters provided, render empty state or show filters
        if (!terminal || !academicYear) {
            return res.render('./exam/schoolanalysis', {
                overallData: { totalStudents: 0, passedAll: 0, failedAny: 0, absent: 0, passPercentage: 0, failPercentage: 0 },
                groupAnalytics: [],
                classAnalytics: [],
                analysisType: 'both',
                classSubjects: [],
                optionalSubjectSummary: [],
                terminal: terminal || '',
                academicYear: academicYear || '',
                hasData: false,
                error: null
            });
        }

        const includePractical = analysisType === 'both';
        
        // Get all classes from 1 to 10
        const classes = Array.from({ length: 10 }, (_, i) => (i + 1).toString());
        const classAliases = {
            '1': ['1', 'One'], '2': ['2', 'Two'], '3': ['3', 'Three'],
            '4': ['4', 'Four'], '5': ['5', 'Five'], '6': ['6', 'Six'],
            '7': ['7', 'Seven'], '8': ['8', 'Eight'], '9': ['9', 'Nine'],
            '10': ['10', 'Ten']
        };
        const subjectConfigs = await newsubject.find({})
            .select('newsubject forClass subjectType theory practical passingMarks theoryCreditHour practicalCreditHour displayorder')
            .lean();
        const classSubjects = classes.map(classNum => {
            const configuredSubjects = subjectConfigs
                .filter(config => normalizeClassName(config.forClass) === normalizeClassName(classNum))
                .filter(config => String(config.newsubject || '').trim())
                .sort((a, b) => Number(a.displayorder ?? Number.MAX_SAFE_INTEGER) - Number(b.displayorder ?? Number.MAX_SAFE_INTEGER)
                    || String(a.newsubject).localeCompare(String(b.newsubject)));
            return {
                class: classNum,
                subjects: configuredSubjects.map(config => {
                    const subject = String(config.newsubject).trim();
                    const hasPractical = Number(config.practical) > 0 || Number(config.practicalCreditHour) > 0;
                    return {
                        subject,
                        subjectType: config.subjectType,
                        hasPractical,
                        theoryFullMarks: Number(config.theory) || 0,
                        practicalFullMarks: Number(config.practical) || 0,
                        passingMarks: Number(config.passingMarks) || 0,
                        theoryCredit: Number(config.theoryCreditHour) || 1,
                        practicalCredit: Number(config.practicalCreditHour) || 1,
                        value: JSON.stringify([classNum, subject])
                    };
                })
            };
        }).filter(item => item.subjects.length);
        const subjectConfigByClass = new Map(classSubjects.map(item => [
            item.class,
            new Map(item.subjects.map(subject => [normalizeAnalysisSubject(subject.subject), subject]))
        ]));
        const practicalSubjectsByValue = new Map();
        classSubjects.forEach(classData => {
            classData.subjects.forEach(subject => {
                practicalSubjectsByValue.set(subject.value, {
                    classNum: classData.class,
                    subjectName: normalizeAnalysisSubject(subject.subject)
                });
            });
        });
        const selectedPracticalByClass = new Map(classes.map(classNum => {
            const configs = subjectConfigByClass.get(classNum) || new Map();
            const selected = new Set();
            if (includePractical) {
                if (practicalSelectionSubmitted) {
                    submittedPracticalSubjects.forEach(value => {
                        const configuredSubject = practicalSubjectsByValue.get(String(value));
                        if (configuredSubject
                            && configuredSubject.classNum === classNum
                            && configs.has(configuredSubject.subjectName)) {
                            selected.add(configuredSubject.subjectName);
                        }
                    });
                } else {
                    configs.forEach((config, subjectName) => {
                        if (config.hasPractical) selected.add(subjectName);
                    });
                }
            }
            return [classNum, selected];
        }));
        classSubjects.forEach(classData => {
            const selected = selectedPracticalByClass.get(classData.class) || new Set();
            classData.subjects.forEach(subject => {
                subject.selectedForAnalysis = selected.has(normalizeAnalysisSubject(subject.subject));
            });
        });
        const optionalAssignments = await OptionalSubStudent.find({
            studentClass: { $in: [...new Set(Object.values(classAliases).flat())] },
            academicYear: String(academicYear)
        }).select('reg name studentClass section optionalSubjects').lean();
        const assignmentsByClassSectionAndName = new Map();
        const assignmentsByClassSectionAndReg = new Map();
        const addAssignedOptionalSubjects = (map, key, subjects) => {
            if (!map.has(key)) map.set(key, new Set());
            subjects.forEach(subject => map.get(key).add(subject));
        };
        const optionalSubjectRosterByClass = new Map();
        classes.forEach(classNum => {
            const configuredSubjects = subjectConfigByClass.get(classNum) || new Map();
            const optionalRoster = new Map([...configuredSubjects.entries()]
                .filter(([, config]) => String(config.subjectType || '').toLowerCase() === 'optional')
                .map(([subjectName, config]) => [
                    subjectName,
                    { subject: config.subject, students: new Map() }
                ]));
            if (classNum === '9' || classNum === '10') {
                ['OPT.MATH', 'O.MATH', 'ENV.SCIENCE', 'E.SCIENCE'].forEach(subject => {
                    const subjectName = normalizeAnalysisSubject(subject);
                    if (!optionalRoster.has(subjectName)) {
                        optionalRoster.set(subjectName, { subject, students: new Map() });
                    }
                });
            }
            optionalSubjectRosterByClass.set(classNum, optionalRoster);
        });
        optionalAssignments.forEach(assignment => {
            const classNum = classes.find(value =>
                classAliases[value].some(alias => normalizeClassName(alias) === normalizeClassName(assignment.studentClass))
            );
            if (!classNum) return;
            const sectionName = normalizeSubjectName(assignment.section);
            const studentName = String(assignment.name || '').trim();
            const normalizedName = normalizeSubjectName(studentName);
            const registrationNumber = String(assignment.reg || '').trim();
            const assignedSubjects = [...new Set((assignment.optionalSubjects || []).map(normalizeAnalysisSubject))];
            if (normalizedName) {
                addAssignedOptionalSubjects(
                    assignmentsByClassSectionAndName,
                    JSON.stringify([classNum, sectionName, normalizedName]),
                    assignedSubjects
                );
            }
            if (registrationNumber) {
                addAssignedOptionalSubjects(
                    assignmentsByClassSectionAndReg,
                    JSON.stringify([classNum, sectionName, registrationNumber]),
                    assignedSubjects
                );
            }

            const subjectRoster = optionalSubjectRosterByClass.get(classNum);
            assignedSubjects.forEach(subjectName => {
                const subjectData = subjectRoster.get(subjectName);
                if (!subjectData) return;
                const studentIdentity = JSON.stringify([
                    sectionName,
                    normalizedName || registrationNumber
                ]);
                const displayName = studentName
                    ? `${studentName}${assignment.section ? ` (${assignment.section})` : ''}`
                    : registrationNumber;
                subjectData.students.set(studentIdentity, displayName);
            });
        });
        const optionalSubjectSummary = classes.flatMap(classNum =>
            [...optionalSubjectRosterByClass.get(classNum).values()]
                .filter(subjectData => subjectData.students.size > 0)
                .map(subjectData => ({
                    classNum,
                    className: getClassName(classNum),
                    subject: subjectData.subject,
                    totalStudents: subjectData.students.size,
                    studentNames: [...subjectData.students.values()].sort((a, b) => a.localeCompare(b))
                }))
        );

        const allClassValues = [...new Set(Object.values(classAliases).flat())];
        const classNumberByValue = new Map(
            Object.entries(classAliases).flatMap(([classNum, aliases]) =>
                aliases.map(alias => [alias, classNum])
            )
        );
        const classSettings = await studentClass.find({
            studentClass: { $in: allClassValues }
        }).select('studentClass marksheetType').lean();
        const marksheetTypeByClass = new Map();
        const validMarksheetTypes = new Set(['auto', 'preprimary', 'primary', 'secondary']);
        classSettings.forEach(classSetting => {
            const classNum = classNumberByValue.get(String(classSetting.studentClass));
            const marksheetType = String(classSetting.marksheetType || 'auto').trim().toLowerCase();
            if (!classNum || !validMarksheetTypes.has(marksheetType)) return;
            const currentType = marksheetTypeByClass.get(classNum);
            if (!currentType || (currentType === 'auto' && marksheetType !== 'auto')) {
                marksheetTypeByClass.set(classNum, marksheetType);
            }
        });
        const examMarkDocs = await ExamMark.find({
            studentClass: { $in: allClassValues },
            terminal,
            academicYear,
            name: { $nin: ['', null, 'N/A', '—', '-', 'null'] },
            reg: { $nin: ['', null, 'N/A', '—', '-', 'null'] }
        }).select('studentClass reg name roll gender section subject status theorymarks practicalmarks totalpracticalmarks passMarks theoryfullmarks practicalfullmarks terminalmarks worksheetGrades').lean();
        const configurationsByScope = await examConfigurationController.getExamAnalysisConfigurations(req, [{
            academicYear,
            terminal
        }]);
        const examAnalysis = configurationsByScope.get(
            `${String(academicYear).trim()}\u0000${String(terminal).trim()}`
        )?.examAnalysis || [];
        const documentsByClass = new Map(classes.map(classNum => [classNum, []]));
        examMarkDocs.forEach(doc => {
            const classNum = classNumberByValue.get(String(doc.studentClass));
            if (classNum) documentsByClass.get(classNum).push(doc);
        });
        
        // Process each class
        const classAnalytics = [];
        const classGroups = {
            '1-3': { classes: ['1', '2', '3'], totalPassed: 0, totalFailed: 0, totalAbsent: 0, totalStudents: 0 },
            '4-7': { classes: ['4', '5', '6', '7'], totalPassed: 0, totalFailed: 0, totalAbsent: 0, totalStudents: 0 },
            '8-10': { classes: ['8', '9', '10'], totalPassed: 0, totalFailed: 0, totalAbsent: 0, totalStudents: 0 }
        };
        
        for (const classNum of classes) {
            const students = getStudentsForClass(documentsByClass.get(classNum) || []);
            
            if (students.length === 0) continue;
            
            // Remove duplicate students (keep the one with most subjects)
            const uniqueStudents = removeDuplicateStudents(students);
            
            if (uniqueStudents.length === 0) continue;
            
            // Add class info to each student
            const studentsWithClass = uniqueStudents.map(student => ({
                ...student,
                class: classNum
            }));
            const configuredSubjects = subjectConfigByClass.get(classNum) || new Map();
            const optionalSubjects = new Set([...configuredSubjects.entries()]
                .filter(([, config]) => String(config.subjectType || '').toLowerCase() === 'optional')
                .map(([subjectName]) => normalizeAnalysisSubject(subjectName)));
            if (classNum === '9' || classNum === '10') {
                ['OPT.MATH', 'O.MATH', 'ENV.SCIENCE', 'E.SCIENCE'].forEach(subject => {
                    optionalSubjects.add(normalizeAnalysisSubject(subject));
                });
            }
            const selectedOptionalForStudent = student => {
                const sectionName = normalizeSubjectName(student.section);
                const normalizedName = normalizeSubjectName(student.name);
                const nameKey = JSON.stringify([classNum, sectionName, normalizedName]);
                if (normalizedName && assignmentsByClassSectionAndName.has(nameKey)) {
                    return assignmentsByClassSectionAndName.get(nameKey);
                }
                const registrationNumber = String(student.reg || '').trim();
                const regKey = JSON.stringify([classNum, sectionName, registrationNumber]);
                return assignmentsByClassSectionAndReg.get(regKey) || new Set();
            };
            const practicalSubjects = selectedPracticalByClass.get(classNum) || new Set();
            const configuredMarksheetType = marksheetTypeByClass.get(classNum) || 'auto';
            const marksheetType = configuredMarksheetType !== 'auto'
                ? configuredMarksheetType
                : isPrePrimary(classNum) ? 'preprimary'
                    : isPrimary(classNum) ? 'primary' : 'secondary';
            const classExamAnalysis = examAnalysis.filter(item =>
                normalizeClassName(item.studentClass).toString().trim().toUpperCase()
                    === normalizeClassName(classNum).toString().trim().toUpperCase()
            );
            const examModeBySubject = new Map();
            const allSubjectNames = new Set([
                ...configuredSubjects.keys(),
                ...studentsWithClass.flatMap(student =>
                    student.subjects.map(subject => normalizeAnalysisSubject(subject.subject))
                )
            ]);
            allSubjectNames.forEach(subjectName => {
                const config = configuredSubjects.get(subjectName);
                const savedExamMode = classExamAnalysis.find(item =>
                    normalizeAnalysisSubject(item.subject) === subjectName
                )?.examMode;
                const recordPracticalFullMarks = studentsWithClass
                    .flatMap(student => student.subjects)
                    .find(subject => normalizeAnalysisSubject(subject.subject) === subjectName)
                    ?.practicalFullMarks;
                const practicalFullMarks = Number(config?.practicalFullMarks ?? recordPracticalFullMarks) || 0;
                examModeBySubject.set(
                    subjectName,
                    String(savedExamMode || (practicalFullMarks > 0 ? 'THEORY_PRACTICAL' : 'THEORY_ONLY'))
                        .trim()
                        .toUpperCase()
                );
            });
            
            // Only explicit zero-mark ABSENT records make a student absent.
            const activeStudents = studentsWithClass.filter(student => {
                return !isStudentAbsent(
                    student,
                    practicalSubjects,
                    optionalSubjects,
                    selectedOptionalForStudent(student),
                    examModeBySubject,
                    analysisType
                );
            });
            
            const absentStudents = studentsWithClass.length - activeStudents.length;
            
            if (activeStudents.length === 0) {
                // Only absent students, add to analytics with absent count
                const classData = {
                    class: classNum,
                    className: getClassName(classNum),
                    totalStudents: 0,
                    passedAll: 0,
                    failedAny: 0,
                    absent: absentStudents,
                    passPercentage: 0,
                    failPercentage: 0,
                    sections: [],
                    studentResults: []
                };
                classAnalytics.push(classData);
                
                // Add to group
                const groupKey = Object.keys(classGroups).find(key => 
                    classGroups[key].classes.includes(classNum)
                );
                if (groupKey) {
                    classGroups[groupKey].totalAbsent += absentStudents;
                    classGroups[groupKey].totalStudents += 0;
                }
                continue;
            }
            
            // Calculate results for each student (only active students)
            const studentResults = activeStudents.map(student => {
                const result = calculateStudentResult(
                    student,
                    practicalSubjects,
                    optionalSubjects,
                    selectedOptionalForStudent(student),
                    configuredSubjects,
                    examModeBySubject,
                    marksheetType,
                    analysisType
                );
                result.isAbsent = false;
                return result;
            });
            
            // Sort students by section and roll
            const sortedStudentResults = sortBySectionAndRoll(studentResults);
            
            const passedAll = sortedStudentResults.filter(s => s.isPassedAll).length;
            const failedAny = sortedStudentResults.filter(s => s.hasFailedAny).length;
            const totalStudents = sortedStudentResults.length;
            
            // Get unique sections for this class
            const sections = [...new Set(sortedStudentResults.map(s => s.section))].filter(s => s && !isEmpty(s));
            
            const classData = {
                class: classNum,
                className: getClassName(classNum),
                totalStudents,
                passedAll,
                failedAny,
                absent: absentStudents,
                passPercentage: totalStudents > 0 ? ((passedAll / totalStudents) * 100).toFixed(2) : 0,
                failPercentage: totalStudents > 0 ? ((failedAny / totalStudents) * 100).toFixed(2) : 0,
                sections: sections,
                studentResults: sortedStudentResults
            };
            
            classAnalytics.push(classData);
            
            // Add to group
            const groupKey = Object.keys(classGroups).find(key => 
                classGroups[key].classes.includes(classNum)
            );
            
            if (groupKey) {
                classGroups[groupKey].totalPassed += passedAll;
                classGroups[groupKey].totalFailed += failedAny;
                classGroups[groupKey].totalAbsent += absentStudents;
                classGroups[groupKey].totalStudents += totalStudents;
            }
        }
        
        // Calculate group analytics
        const groupAnalytics = Object.entries(classGroups).map(([groupName, groupData]) => {
            const totalStudents = groupData.totalStudents;
            return {
                groupName,
                totalStudents,
                passedAll: groupData.totalPassed,
                failedAny: groupData.totalFailed,
                absent: groupData.totalAbsent,
                passPercentage: totalStudents > 0 ? ((groupData.totalPassed / totalStudents) * 100).toFixed(2) : 0,
                failPercentage: totalStudents > 0 ? ((groupData.totalFailed / totalStudents) * 100).toFixed(2) : 0
            };
        });
        
        // Calculate overall totals
        const totalAllStudents = classAnalytics.reduce((sum, c) => sum + c.totalStudents, 0);
        const totalPassedAll = classAnalytics.reduce((sum, c) => sum + c.passedAll, 0);
        const totalFailedAny = classAnalytics.reduce((sum, c) => sum + c.failedAny, 0);
        const totalAbsent = classAnalytics.reduce((sum, c) => sum + c.absent, 0);
        
        const overallData = {
            totalStudents: totalAllStudents,
            passedAll: totalPassedAll,
            failedAny: totalFailedAny,
            absent: totalAbsent,
            passPercentage: totalAllStudents > 0 ? ((totalPassedAll / totalAllStudents) * 100).toFixed(2) : 0,
            failPercentage: totalAllStudents > 0 ? ((totalFailedAny / totalAllStudents) * 100).toFixed(2) : 0
        };
        
        return res.render('./exam/schoolanalysis', {
            overallData,
            groupAnalytics,
            classAnalytics,
            analysisType,
            classSubjects,
            optionalSubjectSummary,
            terminal,
            academicYear,
            hasData: true,
            error: null
        });
        
    } catch (error) {
        console.error('Error generating analytics:', error);
        return res.status(500).render('./exam/schoolanalysis', {
            error: error.message || 'An error occurred while generating analytics',
            overallData: { totalStudents: 0, passedAll: 0, failedAny: 0, absent: 0, passPercentage: 0, failPercentage: 0 },
            groupAnalytics: [],
            classAnalytics: [],
            classSubjects: [],
            optionalSubjectSummary: [],
            analysisType: req.query.analysisType || 'both',
            terminal: req.query.terminal || '',
            academicYear: req.query.academicYear || '',
            hasData: false
        });
    }
};

// analysisController.js


// analysisController.js


// analysisController.js
 // Adjust according to your project structure

// analysisController.js
// Adjust according to your project structure

// analysisController.js
 // Adjust according to your project structure

// analysisController.js


// Class name normalization map
// analysisController.js


// Class name normalization map
const CLASS_NORMALIZATION = {
    'nursery': 'Nursery',
    'lkg': 'LKG',
    'ukg': 'UKG',
    'one': 'One',
    'two': 'Two',
    'three': 'Three',
    'four': 'Four',
    'five': 'Five',
    'six': 'Six',
    'seven': 'Seven',
    'eight': 'Eight',
    'nine': 'Nine',
    'ten': 'Ten',
    '1': 'One',
    '2': 'Two',
    '3': 'Three',
    '4': 'Four',
    '5': 'Five',
    '6': 'Six',
    '7': 'Seven',
    '8': 'Eight',
    '9': 'Nine',
    '10': 'Ten'
};

// Reverse map for display
const DISPLAY_CLASS_MAP = {
    'nursery': 'Nursery',
    'lkg': 'LKG',
    'ukg': 'UKG',
    'one': 'One',
    'two': 'Two',
    'three': 'Three',
    'four': 'Four',
    'five': 'Five',
    'six': 'Six',
    'seven': 'Seven',
    'eight': 'Eight',
    'nine': 'Nine',
    'ten': 'Ten',
    '1': 'One',
    '2': 'Two',
    '3': 'Three',
    '4': 'Four',
    '5': 'Five',
    '6': 'Six',
    '7': 'Seven',
    '8': 'Eight',
    '9': 'Nine',
    '10': 'Ten'
};

// Class order for sorting
const CLASS_ORDER = {
    'Nursery': 0,
    'LKG': 1,
    'UKG': 2,
    'One': 3,
    'Two': 4,
    'Three': 5,
    'Four': 6,
    'Five': 7,
    'Six': 8,
    'Seven': 9,
    'Eight': 10,
    'Nine': 11,
    'Ten': 12
};

function normalizeClassName(cls) {
    if (!cls) return '';
    const key = String(cls).toLowerCase().trim();
    return CLASS_NORMALIZATION[key] || cls;
}

function getClassOrder(cls) {
    if (!cls) return 999;
    const normalized = normalizeClassName(cls);
    return CLASS_ORDER[normalized] !== undefined ? CLASS_ORDER[normalized] : 999;
}

function displayClassName(cls) {
    if (!cls) return '';
    const key = String(cls).toLowerCase().trim();
    return DISPLAY_CLASS_MAP[key] || cls;
}

function getIntervalSize(fullMarks) {
    if (fullMarks <= 25) return 5;
    if (fullMarks <= 50) return 10;
    if (fullMarks <= 75) return 15;
    if (fullMarks <= 100) return 20;
    return 25;
}

// ============================================================
// MAIN PROCESSING FUNCTION - ONLY ONE VERSION
// ============================================================
function processQuantumAnalysis(examMarks, subjectFullMarksMap) {
    // Group by class
    const classGroups = {};

    examMarks.forEach(record => {
        const cls = String(record.studentClass || '').trim();
        if (!cls) return;

        // Normalize class name for grouping
        const normalizedCls = normalizeClassName(cls);
        
        if (!classGroups[normalizedCls]) {
            classGroups[normalizedCls] = {
                subjects: {},
                totalStudents: new Set(),
                originalNames: new Set()
            };
        }
        
        // Store original class name for display
        classGroups[normalizedCls].originalNames.add(cls);

        // Track unique students by reg
        if (record.reg) {
            classGroups[normalizedCls].totalStudents.add(record.reg);
        }

        // Process subject data
        const subject = String(record.subject || '').trim();
        if (!subject) return;

        // Get full marks from subject config
        let fullMarks = 0;
        let configuredPassMarks = 0;
        
        // Try with normalized class name first
        const key1 = (normalizedCls + '||' + subject).toUpperCase();
        if (subjectFullMarksMap && subjectFullMarksMap[key1]) {
            fullMarks = subjectFullMarksMap[key1].theory || 0;
            configuredPassMarks = subjectFullMarksMap[key1].passingMarks || 0;
        }
        
        // If not found, try with original class name
        if (fullMarks === 0) {
            const key2 = (cls + '||' + subject).toUpperCase();
            if (subjectFullMarksMap && subjectFullMarksMap[key2]) {
                fullMarks = subjectFullMarksMap[key2].theory || 0;
                configuredPassMarks = subjectFullMarksMap[key2].passingMarks || 0;
            }
        }
        
        // If still not found, use from record
        if (fullMarks === 0) {
            fullMarks = record.theoryfullmarks || 0;
        }

        if (!classGroups[normalizedCls].subjects[subject]) {
            classGroups[normalizedCls].subjects[subject] = {
                marks: [],
                passCount: 0,
                failCount: 0,
                passMarks: record.passMarks || 0,
                fullMarks: fullMarks
            };
        }

        // Get theory marks
        const theoryMarks = parseFloat(record.theorymarks) || 0;
        classGroups[normalizedCls].subjects[subject].marks.push(theoryMarks);

        // Check pass/fail
        const passMarks = parseFloat(record.passMarks) || parseFloat(configuredPassMarks) || 0;
        if (theoryMarks >= passMarks) {
            classGroups[normalizedCls].subjects[subject].passCount++;
        } else {
            classGroups[normalizedCls].subjects[subject].failCount++;
        }
    });

    // Process each class to build distribution tables
    const result = {};

    Object.keys(classGroups).forEach(cls => {
        const classData = classGroups[cls];
        const subjects = classData.subjects;
        const totalStudents = classData.totalStudents.size;

        // Group subjects by full marks
        const groupedSubjects = {};

        Object.keys(subjects).forEach(sub => {
            const data = subjects[sub];
            const fullMarks = data.fullMarks || 50;

            if (!groupedSubjects[fullMarks]) {
                groupedSubjects[fullMarks] = {
                    fullMarks: fullMarks,
                    subjects: [],
                    distributions: {}
                };
            }

            groupedSubjects[fullMarks].subjects.push(sub);

            // Build intervals based on full marks
            const intervalSize = getIntervalSize(fullMarks);
            const intervals = [];
            let start = 0;
            while (start < fullMarks) {
                const end = Math.min(start + intervalSize, fullMarks);
                intervals.push({
                    start: start,
                    end: end,
                    count: 0,
                    label: start + '-' + end
                });
                start = end;
            }

            // Count marks in each interval
            data.marks.forEach(mark => {
                for (let i = 0; i < intervals.length; i++) {
                    if (mark >= intervals[i].start && mark < intervals[i].end) {
                        intervals[i].count++;
                        break;
                    }
                    if (mark === fullMarks && i === intervals.length - 1) {
                        intervals[i].count++;
                        break;
                    }
                }
            });

            // Calculate percentages
            const total = data.marks.length || 1;
            const passPercent = ((data.passCount / total) * 100).toFixed(2);
            const failPercent = ((data.failCount / total) * 100).toFixed(2);

            groupedSubjects[fullMarks].distributions[sub] = {
                intervals: intervals,
                total: data.marks.length,
                passCount: data.passCount,
                failCount: data.failCount,
                passPercent: passPercent,
                failPercent: failPercent,
                fullMarks: fullMarks
            };
        });

        result[cls] = {
            groupedSubjects: groupedSubjects,
            totalStudents: totalStudents,
            displayName: displayClassName(cls)
        };
    });

    return result;
}

// ============================================================
// EXPORT CONTROLLER FUNCTION
// ============================================================
exports.quantamanalysis = async (req, res) => {
    try {
        const { terminal, academicYear, filterClass } = req.query;
        const viewMode = req.query.viewMode === 'sectionwise' ? 'sectionwise' : 'classwise';

        // Build filter
        let filter = {};
        if (terminal) filter.terminal = terminal;
        if (academicYear) filter.academicYear = academicYear;
        
        // Normalize filter class if provided
        if (filterClass) {
            filter.studentClass = filterClass;
        }

        console.log('Filter:', filter);

        // Get the exam model
        const Exammodel = await getSlipModel();
        
        // Fetch all exam marks
        const examMarks = await Exammodel.find(filter).lean();
        console.log('Exam Marks found:', examMarks.length);

        // Fetch all subjects from newsubject collection
        const subjectConfigs = await newsubject.find({}).lean();
        console.log('Subject Configs found:', subjectConfigs.length);

        // Build subject full marks map
        const subjectFullMarksMap = {};
        subjectConfigs.forEach(sub => {
            const forClass = String(sub.forClass || '').trim();
            const subjectName = String(sub.newsubject || '').trim();
            
            // Store with original class name
            const key = (forClass + '||' + subjectName).toUpperCase();
            subjectFullMarksMap[key] = {
                theory: sub.theory || 0,
                practical: sub.practical || 0,
                total: sub.total || 0,
                passingMarks: sub.passingMarks || 0,
                theoryCreditHour: sub.theoryCreditHour || 0,
                practicalCreditHour: sub.practicalCreditHour || 0
            };
            
            // Also store with normalized class name
            const normalizedClass = normalizeClassName(forClass);
            if (normalizedClass !== forClass) {
                const normalizedKey = (normalizedClass + '||' + subjectName).toUpperCase();
                subjectFullMarksMap[normalizedKey] = {
                    theory: sub.theory || 0,
                    practical: sub.practical || 0,
                    total: sub.total || 0,
                    passingMarks: sub.passingMarks || 0,
                    theoryCreditHour: sub.theoryCreditHour || 0,
                    practicalCreditHour: sub.practicalCreditHour || 0
                };
            }
        });

        // Get unique classes for filter
        const allClasses = await Exammodel.distinct('studentClass', filter);
        const terminals = await Exammodel.distinct('terminal', filter);
        const years = await Exammodel.distinct('academicYear', filter);
        const optionalAcademicYears = [...new Set(examMarks
            .map(record => String(record.academicYear || '').trim())
            .filter(Boolean))];
        const optionalAssignments = optionalAcademicYears.length
            ? await OptionalSubStudent.find({ academicYear: { $in: optionalAcademicYears } })
                .select('reg studentClass section optionalSubjects academicYear')
                .lean()
            : [];
        const analysisMarks = prepareOptionalSubjectRecords(
            examMarks,
            subjectConfigs,
            optionalAssignments
        );

        // Process data
        const classwiseData = processQuantumAnalysis(analysisMarks, subjectFullMarksMap);
        let analysisData = classwiseData;
        if (viewMode === 'sectionwise') {
            const recordsByClassAndSection = new Map();
            analysisMarks.forEach(record => {
                const className = normalizeClassName(String(record.studentClass || '').trim());
                if (!className) return;
                const sectionName = String(record.section || '').trim() || 'No Section';
                if (!recordsByClassAndSection.has(className)) {
                    recordsByClassAndSection.set(className, new Map());
                }
                const sections = recordsByClassAndSection.get(className);
                if (!sections.has(sectionName)) sections.set(sectionName, []);
                sections.get(sectionName).push(record);
            });

            analysisData = {};
            recordsByClassAndSection.forEach((sections, className) => {
                const sectionResults = [];
                [...sections.entries()]
                    .sort(([sectionA], [sectionB]) => sectionA.localeCompare(sectionB, undefined, { numeric: true, sensitivity: 'base' }))
                    .forEach(([sectionName, sectionMarks]) => {
                        const sectionAnalysis = processQuantumAnalysis(sectionMarks, subjectFullMarksMap)[className];
                        if (sectionAnalysis) {
                            sectionResults.push({ sectionName, ...sectionAnalysis });
                        }
                    });
                const classAnalysis = classwiseData[className];
                analysisData[className] = {
                    displayName: classAnalysis?.displayName || displayClassName(className),
                    totalStudents: sectionResults.reduce((total, section) => total + section.totalStudents, 0),
                    sections: sectionResults
                };
            });
        }
        console.log('Analysis Data Classes:', Object.keys(analysisData));

        // Log first class structure for debugging
        if (Object.keys(analysisData).length > 0) {
            const firstClass = Object.keys(analysisData)[0];
            console.log('First class:', firstClass);
            const firstClassData = analysisData[firstClass];
            console.log(
                viewMode === 'sectionwise' ? 'First class sections:' : 'First class groupedSubjects keys:',
                viewMode === 'sectionwise'
                    ? firstClassData.sections.map(section => section.sectionName)
                    : Object.keys(firstClassData.groupedSubjects || {})
            );
        }

        res.render('./exam/quantamanalysis', {
            title: 'Quantum Analysis - Marks Distribution',
            analysisData: analysisData,
            classList: allClasses.sort(),
            terminals: terminals.sort(),
            years: years.sort(),
            selectedTerminal: terminal || '',
            selectedYear: academicYear || '',
            filterClass: filterClass || '',
            viewMode
        });

    } catch (error) {
        console.error('Error in quantamanalysis:', error);
        res.status(500).send('Error loading analysis page: ' + error.message);
    }
};
// gradeCounterController.js


// Class name normalization map


function normalizeClassName(cls) {
    if (!cls) return '';
    const key = String(cls).toLowerCase().trim();
    return CLASS_NORMALIZATION[key] || cls;
}

function getClassOrder(cls) {
    if (!cls) return 999;
    const normalized = normalizeClassName(cls);
    return CLASS_ORDER[normalized] !== undefined ? CLASS_ORDER[normalized] : 999;
}

function displayClassName(cls) {
    if (!cls) return '';
    const key = String(cls).toLowerCase().trim();
    return CLASS_NORMALIZATION[key] || cls;
}

function getGradeFromPercentage(percentage) {
    if (percentage >= 90) return 'A+';
    if (percentage >= 80) return 'A';
    if (percentage >= 70) return 'B+';
    if (percentage >= 60) return 'B';
    if (percentage >= 50) return 'C+';
    if (percentage >= 40) return 'C';
    if (percentage >= 35) return 'D';
    return 'NG';
}

function getGPFromPercentage(percentage) {
    if (percentage >= 90 && percentage <= 100) return 4.0;
    if (percentage >= 80 && percentage < 90) return 3.6;
    if (percentage >= 70 && percentage < 80) return 3.2;
    if (percentage >= 60 && percentage < 70) return 2.8;
    if (percentage >= 50 && percentage < 60) return 2.4;
    if (percentage >= 40 && percentage < 50) return 2.0;
    if (percentage >= 35 && percentage < 40) return 1.6;
    return 0;
}

// Grade order for sorting
const GRADE_ORDER = {
    'A+': 0,
    'A': 1,
    'B+': 2,
    'B': 3,
    'C+': 4,
    'C': 5,
    'D': 6,
    'NG': 7
};



// Class name normalization map


function normalizeClassName(cls) {
    if (!cls) return '';
    const key = String(cls).toLowerCase().trim();
    return CLASS_NORMALIZATION[key] || cls;
}

function getClassOrder(cls) {
    if (!cls) return 999;
    const normalized = normalizeClassName(cls);
    return CLASS_ORDER[normalized] !== undefined ? CLASS_ORDER[normalized] : 999;
}

function displayClassName(cls) {
    if (!cls) return '';
    const key = String(cls).toLowerCase().trim();
    return CLASS_NORMALIZATION[key] || cls;
}

function getGradeFromGP(gp) {
    if (gp >= 3.61) return 'A+';
    if (gp >= 3.21) return 'A';
    if (gp >= 2.81) return 'B+';
    if (gp >= 2.41) return 'B';
    if (gp >= 2.01) return 'C+';
    if (gp >= 1.61) return 'C';
    if (gp >= 1.6) return 'D';
    return 'NG';
}

function getGPFromPercentage(percentage) {
    if (percentage >= 90) return 4.0;
    if (percentage >= 80) return 3.6;
    if (percentage >= 70) return 3.2;
    if (percentage >= 60) return 2.8;
    if (percentage >= 50) return 2.4;
    if (percentage >= 40) return 2.0;
    if (percentage >= 35) return 1.6;
    return 0;
}

function calculateGP(theoryMarks, theoryFull, practicalMarks, practicalFull, theoryCredit, practicalCredit, calcMode) {
    let theoryGP = 0;
    let practicalGP = 0;
    
    // Calculate theory GP
    if (theoryFull > 0) {
        const theoryPercentage = (theoryMarks / theoryFull) * 100;
        theoryGP = getGPFromPercentage(theoryPercentage);
    }
    
    // Calculate practical GP
    if (practicalFull > 0 && practicalMarks > 0) {
        const practicalPercentage = (practicalMarks / practicalFull) * 100;
        practicalGP = getGPFromPercentage(practicalPercentage);
    }
    
    // If no practical marks, use theory only
    if (practicalMarks === 0 || practicalFull === 0) {
        return theoryGP;
    }
    
    // If theory marks is 0, use practical only
    if (theoryMarks === 0 || theoryFull === 0) {
        return practicalGP;
    }
    
    // Calculate based on mode
    if (calcMode === 'theory') {
        return theoryGP;
    } else if (calcMode === 'practical') {
        return practicalGP;
    } else {
        // Combined: (theoryGP * theoryCredit + practicalGP * practicalCredit) / (theoryCredit + practicalCredit)
        const totalCredit = (theoryCredit || 1) + (practicalCredit || 1);
        if (totalCredit > 0) {
            const weightedGP = ((theoryGP * (theoryCredit || 1)) + (practicalGP * (practicalCredit || 1))) / totalCredit;
            return weightedGP;
        }
        return theoryGP;
    }
}

// Grade order for sorting


// Check if class is pre-primary (Nursery, LKG, UKG)
function isPrePrimary(cls) {
    const normalized = normalizeClassName(cls);
    return ['Nursery', 'LKG', 'UKG'].includes(normalized);
}

// Check if class is primary (1-3)
function isPrimary(cls) {
    const normalized = normalizeClassName(cls);
    return ['One', 'Two', 'Three'].includes(normalized);
}

// Check if class is middle (4-7)
function isMiddle(cls) {
    const normalized = normalizeClassName(cls);
    return ['Four', 'Five', 'Six', 'Seven'].includes(normalized);
}

// Check if class is secondary (8-10)
function isSecondary(cls) {
    const normalized = normalizeClassName(cls);
    return ['Eight', 'Nine', 'Ten'].includes(normalized);
}

exports.getGradeCounter = async (req, res) => {
    try {
    const { academicYear, filterSubject, calcMode, classFilter, sectionFilter } = req.query;
    const requestedTerminal = String(req.query.terminal || '').trim();
    const hasTerminalQuery = Object.prototype.hasOwnProperty.call(req.query, 'terminal');

    const classSectionList = await studentClass.find({}, {
        studentClass: 1,
        section: 1,
        marksheetType: 1
    }).lean();
    const classSectionMap = buildClassSectionMap(classSectionList);
    const availableClasses = getAvailableClasses(classSectionList);
    const marksheetTypeByClass = new Map();
    const validMarksheetTypes = new Set(['auto', 'preprimary', 'primary', 'secondary']);
    classSectionList.forEach(classRecord => {
        const className = normalizeClassName(classRecord.studentClass).toString().trim().toUpperCase();
        const marksheetType = String(classRecord.marksheetType || 'auto').trim().toLowerCase();
        if (!className || !validMarksheetTypes.has(marksheetType)) return;
        const existingType = marksheetTypeByClass.get(className);
        if (!existingType || (existingType === 'auto' && marksheetType !== 'auto')) {
            marksheetTypeByClass.set(className, marksheetType);
        }
    });

        // Build filter
        let filter = {};
        if (academicYear) filter.academicYear = academicYear;
    if (classFilter && classFilter !== 'all') {
      const normalizedClass = normalizeClassName(classFilter);
      const displayClass = getClassDisplayName(normalizedClass);
      const registeredClassValues = classSectionList
        .map((item) => String(item.studentClass || '').trim())
        .filter((value) => normalizeClassName(value) === normalizedClass);
      filter.studentClass = { $in: [...new Set([classFilter, normalizedClass, displayClass, ...registeredClassValues])] };
    }
    if (sectionFilter && sectionFilter !== 'all' && sectionFilter !== 'with-section') {
      filter.section = sectionFilter;
    }

        // Get the exam model
        const Exammodel = await getSlipModel();
        const terminalOptions = [...new Set((await Exammodel.distinct('terminal', filter))
          .map(value => String(value || '').trim())
          .filter(Boolean))]
          .sort((a, b) => {
            if (a.toUpperCase() === 'FIRST') return -1;
            if (b.toUpperCase() === 'FIRST') return 1;
            return a.localeCompare(b);
          });
        const terminal = resolveGradeCounterTerminal(
          requestedTerminal,
          hasTerminalQuery,
          terminalOptions
        );
        if (terminal) filter.terminal = terminal;

        // Fetch all exam marks
        const examMarks = await Exammodel.find(filter).lean();
        console.log('Exam Marks found:', examMarks.length);
        const configurationsByScope = await examConfigurationController.getExamAnalysisConfigurations(
          req,
          examMarks.map(record => ({
              academicYear: record.academicYear,
              terminal: record.terminal
          }))
        );

        // Fetch subject configurations for credit hours
        const subjectConfigs = await newsubject.find({}).lean();
        console.log('Subject Configs found:', subjectConfigs.length);

        // Build subject config map
        const subjectConfigMap = {};
        subjectConfigs.forEach(config => {
            const forClass = String(config.forClass || '').trim();
            const subjectName = String(config.newsubject || '').trim();
            const key = (forClass + '||' + subjectName).toUpperCase();
            subjectConfigMap[key] = {
                theoryCredit: config.theoryCreditHour || 1,
                practicalCredit: config.practicalCreditHour || 1,
                theoryFull: config.theory || 0,
                practicalFull: config.practical || 0,
                totalFull: config.total || 0
            };
        });

        if (examMarks.length === 0) {
            return res.render('exam/gradeCounter', {
                title: 'Grade Counter - Subject Wise Analysis',
                gradeData: {},
                subjectList: [],
                classList: [],
                terminals: terminalOptions,
                years: [],
                availableClasses,
                classSectionMap,
                selectedTerminal: terminal,
                selectedYear: academicYear || '',
                filterSubject: filterSubject || '',
                classFilter: classFilter || 'all',
                sectionFilter: sectionFilter || 'all',
                calcMode: calcMode || 'combined'
            });
        }

        // Get all subjects for filter
        const storedSubjectList = await Exammodel.distinct('subject', filter);
        const classList = await Exammodel.distinct('studentClass', filter);
        const terminals = terminalOptions;
        const years = await Exammodel.distinct('academicYear', filter);
        const optionalAcademicYears = [...new Set(examMarks
          .map(record => String(record.academicYear || '').trim())
          .filter(Boolean))];
        const optionalAssignments = optionalAcademicYears.length
          ? await OptionalSubStudent.find({ academicYear: { $in: optionalAcademicYears } })
            .select('reg studentClass section optionalSubjects academicYear')
            .lean()
          : [];
        const analysisMarks = prepareOptionalSubjectRecords(
          examMarks,
          subjectConfigs,
          optionalAssignments
        );

        // Process grade data
        const gradeData = processGradeCounter(
          analysisMarks,
          subjectConfigMap,
          calcMode,
          configurationsByScope,
          marksheetTypeByClass
        );
        const subjectList = [...new Set([...storedSubjectList, ...Object.keys(gradeData)])];

        res.render('./exam/gradeCounter', {
            title: 'Grade Counter - Subject Wise Analysis',
            gradeData: gradeData,
            subjectList: subjectList.sort(),
            classList: classList.sort(),
            terminals: terminals.sort(),
            years: years.sort(),
            availableClasses,
            classSectionMap,
            selectedTerminal: terminal || '',
            selectedYear: academicYear || '',
            filterSubject: filterSubject || '',
            classFilter: classFilter || 'all',
            sectionFilter: sectionFilter || 'all',
            calcMode: calcMode || 'combined'
        });

    } catch (error) {
        console.error('Error in getGradeCounter:', error);
        res.status(500).send('Error loading grade counter page: ' + error.message);
    }
};

function processGradeCounter(
  examMarks,
  subjectConfigMap,
  calcMode = 'combined',
  configurationsByScope = new Map(),
  marksheetTypeByClass = new Map()
) {
    // Group by subject, then by class
    const subjectClassData = {};

    examMarks.forEach(record => {
        const subject = String(record.subject || '').trim();
        if (!subject) return;

        const cls = String(record.studentClass || '').trim();
        if (!cls) return;

        const normalizedCls = normalizeClassName(cls);

        // Get marks. Grade Counter uses the stored total practical marks.
        const theoryMarks = parseFloat(record.theorymarks) || 0;
        const practicalMarks = parseFloat(record.totalpracticalmarks ?? record.practicalmarks) || 0;
        
        // Get full marks from record
        const theoryFull = parseFloat(record.theoryfullmarks) || 0;
        const practicalFull = parseFloat(record.practicalfullmarks) || 0;

        // Get credit hours from config
        const configKey = (cls + '||' + subject).toUpperCase();
        const config = subjectConfigMap[configKey] || {};
        
        // Also try normalized class name
        const normalizedKey = (normalizedCls + '||' + subject).toUpperCase();
        const normalizedConfig = subjectConfigMap[normalizedKey] || {};
        
        // Use config if available, otherwise fallback to record values
        const theoryCredit = config.theoryCredit || normalizedConfig.theoryCredit || 1;
        const practicalCredit = config.practicalCredit || normalizedConfig.practicalCredit || 1;
        
        const scopeKey = `${String(record.academicYear || '').trim()}\u0000${String(record.terminal || '').trim()}`;
        const examAnalysis = configurationsByScope.get(scopeKey)?.examAnalysis || [];
        const normalizedClassKey = normalizeClassName(cls).toString().trim().toUpperCase();
        const normalizedSubjectKey = subject.toUpperCase();
        const savedExamMode = examAnalysis.find(item =>
          normalizeClassName(item.studentClass).toString().trim().toUpperCase() === normalizedClassKey
          && String(item.subject || '').trim().toUpperCase() === normalizedSubjectKey
        )?.examMode;
        const configuredPracticalFull = config.practicalFull ?? normalizedConfig.practicalFull ?? practicalFull;
        const examMode = savedExamMode || (Number(configuredPracticalFull) > 0 ? 'THEORY_PRACTICAL' : 'THEORY_ONLY');
        const configuredMarksheetType = marksheetTypeByClass.get(normalizedClassKey) || 'auto';
        const marksheetType = configuredMarksheetType !== 'auto'
          ? configuredMarksheetType
          : isPrePrimary(cls) ? 'preprimary'
            : isPrimary(cls) ? 'primary' : 'secondary';
        const finalGP = calculateGradeCounterGP({
          marksheetType,
          calcMode,
          examMode,
          subject,
          theoryMarks,
          theoryFullMarks: config.theoryFull ?? normalizedConfig.theoryFull ?? theoryFull,
          practicalMarks,
          practicalFullMarks: configuredPracticalFull,
          theoryCredit,
          practicalCredit,
          worksheetGrades: record.worksheetGrades
        });

        // Get grade from GP
        const grade = getGradeFromGP(finalGP);

        // Initialize structure
        if (!subjectClassData[subject]) {
            subjectClassData[subject] = {};
        }
        if (!subjectClassData[subject][normalizedCls]) {
            subjectClassData[subject][normalizedCls] = {
                grades: {
                    'A+': 0,
                    'A': 0,
                    'B+': 0,
                    'B': 0,
                    'C+': 0,
                    'C': 0,
                    'D': 0,
                    'NG': 0
                },
                total: 0,
                classNames: new Set()
            };
            subjectClassData[subject][normalizedCls].classNames.add(cls);
        }

        // Count grade
        subjectClassData[subject][normalizedCls].grades[grade]++;
        subjectClassData[subject][normalizedCls].total++;
        subjectClassData[subject][normalizedCls].classNames.add(cls);
    });

    return subjectClassData;
}

function processLegacyGradeCounter(examMarks) {
    // Group by subject, then by class
    const subjectClassData = {};

    examMarks.forEach(record => {
        const subject = String(record.subject || '').trim();
        if (!subject) return;

        const cls = String(record.studentClass || '').trim();
        if (!cls) return;

        const normalizedCls = normalizeClassName(cls);

        // Get marks
        const theoryMarks = parseFloat(record.theorymarks) || 0;
        const theoryFull = parseFloat(record.theoryfullmarks) || 0;
        
        // Calculate percentage
        const percentage = theoryFull > 0 ? (theoryMarks / theoryFull) * 100 : 0;
        
        // Get grade
        const grade = getGradeFromPercentage(percentage);

        // Initialize structure
        if (!subjectClassData[subject]) {
            subjectClassData[subject] = {};
        }
        if (!subjectClassData[subject][normalizedCls]) {
            subjectClassData[subject][normalizedCls] = {
                grades: {
                    'A+': 0,
                    'A': 0,
                    'B+': 0,
                    'B': 0,
                    'C+': 0,
                    'C': 0,
                    'D': 0,
                    'NG': 0
                },
                total: 0,
                classNames: new Set()
            };
            subjectClassData[subject][normalizedCls].classNames.add(cls);
        }

        // Count grade
        subjectClassData[subject][normalizedCls].grades[grade]++;
        subjectClassData[subject][normalizedCls].total++;
        subjectClassData[subject][normalizedCls].classNames.add(cls);
    });

    return subjectClassData;
}
// controllers/subjectwiseanalysis.js


// controllers/subjectwiseanalysis.js
function normalizeClassName(className) {
    if (!className) return className;
    
    const classMap = {
        'One': '1',
        'Two': '2',
        'Three': '3',
        'Four': '4',
        'Five': '5',
        'Six': '6',
        'Seven': '7',
        'Eight': '8',
        'Nine': '9',
        'Ten': '10',
        '1': '1',
        '2': '2',
        '3': '3',
        '4': '4',
        '5': '5',
        '6': '6',
        '7': '7',
        '8': '8',
        '9': '9',
        '10': '10'
    };
    
    const trimmed = className.toString().trim();
    return classMap[trimmed] || trimmed;
}

function getClassDisplayName(className) {
    const displayMap = {
        '1': 'One',
        '2': 'Two',
        '3': 'Three',
        '4': 'Four',
        '5': 'Five',
        '6': 'Six',
        '7': 'Seven',
        '8': 'Eight',
        '9': 'Nine',
        '10': 'Ten'
    };
    return displayMap[className] || className;
}



// Helper function to convert class names between formats
function normalizeClassName(className) {
    if (!className) return className;
    
    const classMap = {
        'One': '1',
        'Two': '2',
        'Three': '3',
        'Four': '4',
        'Five': '5',
        'Six': '6',
        'Seven': '7',
        'Eight': '8',
        'Nine': '9',
        'Ten': '10',
        '1': '1',
        '2': '2',
        '3': '3',
        '4': '4',
        '5': '5',
        '6': '6',
        '7': '7',
        '8': '8',
        '9': '9',
        '10': '10'
    };
    
    const trimmed = className.toString().trim();
    return classMap[trimmed] || trimmed;
}

function getClassDisplayName(className) {
    const displayMap = {
        '1': 'One',
        '2': 'Two',
        '3': 'Three',
        '4': 'Four',
        '5': 'Five',
        '6': 'Six',
        '7': 'Seven',
        '8': 'Eight',
        '9': 'Nine',
        '10': 'Ten'
    };
    return displayMap[className] || className;
}



// Helper function to convert class names between formats
function normalizeClassName(className) {
    if (!className) return className;
    
    const classMap = {
        'One': '1',
        'Two': '2',
        'Three': '3',
        'Four': '4',
        'Five': '5',
        'Six': '6',
        'Seven': '7',
        'Eight': '8',
        'Nine': '9',
        'Ten': '10',
        '1': '1',
        '2': '2',
        '3': '3',
        '4': '4',
        '5': '5',
        '6': '6',
        '7': '7',
        '8': '8',
        '9': '9',
        '10': '10'
    };
    
    const trimmed = className.toString().trim();
    return classMap[trimmed] || trimmed;
}

function getClassDisplayName(className) {
    const displayMap = {
        '1': 'One',
        '2': 'Two',
        '3': 'Three',
        '4': 'Four',
        '5': 'Five',
        '6': 'Six',
        '7': 'Seven',
        '8': 'Eight',
        '9': 'Nine',
        '10': 'Ten'
    };
    return displayMap[className] || className;
}

function getClassOrder(className) {
    const orderMap = {
        '1': 1,
        '2': 2,
        '3': 3,
        '4': 4,
        '5': 5,
        '6': 6,
        '7': 7,
        '8': 8,
        '9': 9,
        '10': 10,
        'One': 1,
        'Two': 2,
        'Three': 3,
        'Four': 4,
        'Five': 5,
        'Six': 6,
        'Seven': 7,
        'Eight': 8,
        'Nine': 9,
        'Ten': 10
    };
    return orderMap[className] || 999;
}

function subjectWiseStudentKey(record) {
  return JSON.stringify([
    String(record.reg ?? '').trim(),
    String(record.studentClass ?? '').trim().toLowerCase(),
    String(record.section ?? '').trim().toLowerCase()
  ]);
}

// A student is absent when theory marks are zero in every subject.
function isSubjectWiseStudentAbsent(studentMarks, examMarksByStudent) {
    const allStudentRecords = examMarksByStudent.get(subjectWiseStudentKey(studentMarks)) || [];
    
    let hasAnyTheoryMarks = false;
    for (const record of allStudentRecords) {
      const theoryValue = String(record.theorymarks ?? '').trim().toLowerCase();
      const theoryMarks = Number(record.theorymarks);
      const isAbsentValue = theoryValue === 'ab'
        || theoryValue === 'absent'
        || theoryValue === '0.000001'
        || (Number.isFinite(theoryMarks) && Math.abs(theoryMarks - 0.000001) < 0.0000001);

      if (Number.isFinite(theoryMarks) && theoryMarks > 0 && !isAbsentValue) {
        hasAnyTheoryMarks = true;
            break;
        }
    }
    
    return !hasAnyTheoryMarks;
}

function calculateGP(percentage) {
    if (percentage >= 90) return 4.0;
    if (percentage >= 80) return 3.6;
    if (percentage >= 70) return 3.2;
    if (percentage >= 60) return 2.8;
    if (percentage >= 50) return 2.4;
    if (percentage >= 40) return 2.0;
    if (percentage >= 30) return 1.6;
    return 0.0;
}

function calculateMedian(arr) {
    if (arr.length === 0) return 0;
    const sorted = [...arr].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    if (sorted.length % 2 === 0) {
        return (sorted[mid - 1] + sorted[mid]) / 2;
    }
    return sorted[mid];
}

function calculateOverallStats(subjectData) {
    let totalStudents = 0;
    let totalPass = 0;
    let totalFail = 0;
    
    for (const className in subjectData.classes) {
        const classData = subjectData.classes[className];
        totalStudents += classData.totalStudents;
        totalPass += classData.passCount;
        totalFail += classData.failCount;
    }
    
    return {
        totalStudents,
        passCount: totalPass,
        failCount: totalFail,
        passPercentage: totalStudents > 0 ? (totalPass / totalStudents) * 100 : 0,
        failPercentage: totalStudents > 0 ? (totalFail / totalStudents) * 100 : 0,
        avg: 0,
        median: 0
    };
}

async function processSubjectWiseClassData(className, subjectName, classMarks, calculationType, sectionFilter, classConfig, isOptionalSubject = false, examMarksByStudent = new Map()) {
  const getTheoryMarkForComparison = (record) => {
    const value = Number(record?.theorymarks);
    return Number.isFinite(value) && Math.abs(value - 0.000001) >= 0.0000001 ? value : 0;
  };

  const uniqueClassMarks = [...classMarks.reduce((recordsByStudent, record) => {
    const studentKey = String(record.reg || `${record.name || ''}-${record.roll || ''}`).trim();
    const currentRecord = recordsByStudent.get(studentKey);
    const currentTheoryMarks = getTheoryMarkForComparison(currentRecord);
    const recordTheoryMarks = getTheoryMarkForComparison(record);

    if (!currentRecord || recordTheoryMarks > currentTheoryMarks) {
      recordsByStudent.set(studentKey, record);
    }
    return recordsByStudent;
  }, new Map()).values()];

    const getSummary = (marksForSection) => {
    const uniqueStudents = [...marksForSection.reduce((recordsByStudent, record) => {
      const studentKey = String(record.reg || `${record.name || ''}-${record.roll || ''}`).trim();
      const currentRecord = recordsByStudent.get(studentKey);
            const currentTheoryMarks = getTheoryMarkForComparison(currentRecord);
            const recordTheoryMarks = getTheoryMarkForComparison(record);

      if (!currentRecord || recordTheoryMarks > currentTheoryMarks) {
        recordsByStudent.set(studentKey, record);
      }
      return recordsByStudent;
    }, new Map()).values()];

        // Filter out absent students (those with 0 in all subjects)
    const absentStudents = uniqueStudents.filter(student => isSubjectWiseStudentAbsent(student, examMarksByStudent)).length;
    const activeStudents = uniqueStudents.filter(student => {
            if (!student || typeof student !== 'object') {
                return false;
            }

            // If this is an optional subject and student has 0 marks, they might be in the other subject
            if (isOptionalSubject) {
                const theoryMarks = Number(student.theorymarks || 0);
                const practicalMarks = Number(student.practicalmarks || 0);
                if (theoryMarks === 0 && practicalMarks === 0) {
                    return false; // Skip - they're not in this optional subject
                }
            }
            
            // Check if student is absent (0 in all subjects)
            const isAbsent = isSubjectWiseStudentAbsent(student, examMarksByStudent);
            if (isAbsent) {
                console.log(`  ⏭️ Excluding absent student: ${student.name || 'Unknown'} (Reg: ${student.reg})`);
                return false;
            }
            return true;
        });
        
        const totalStudents = activeStudents.length;
        let passCount = 0;
        let failCount = 0;
        let totalMarks = 0;
        let marksArray = [];
        let minMarks = Infinity;
        let maxMarks = -Infinity;

        const theoryFullMarks = classConfig?.theory || 50;
        const practicalFullMarks = classConfig?.practical || 50;
        const passingMarks = classConfig?.passingMarks || 18;
        const theoryCredit = classConfig?.theoryCreditHour || 2.5;
        const practicalCredit = classConfig?.practicalCreditHour || 2.5;

        console.log(`\n=== Processing ${subjectName} - Class ${className} ===`);
        console.log(`Theory Pass Marks: ${passingMarks} (out of ${theoryFullMarks})`);
        console.log(`Total active students (excluding absent): ${totalStudents}`);

        let failDetails = [];

        for (const student of activeStudents) {
            let passed = false;
            let gp = 0;
            let marks = 0;

            let theoryMarks = student.theorymarks || 0;
            let practicalMarks = student.practicalmarks || 0;
            let theoryFullMarksStudent = student.theoryfullmarks || theoryFullMarks;
            let practicalFullMarksStudent = student.practicalfullmarks || practicalFullMarks;

            // If marked as fail from optional subject processing
            if (student._isFail === true) {
                failCount++;
                failDetails.push({
                    name: student.name || 'Unknown',
                    theory: theoryMarks,
                    practical: practicalMarks,
                    reason: 'Marked as fail from optional processing'
                });
                continue;
            }

            // For optional subjects, if student has 0 marks, skip
            if (isOptionalSubject && theoryMarks === 0 && practicalMarks === 0) {
                continue;
            }

            // Check if student has marks in this subject
            if (theoryMarks === 0 && practicalMarks === 0) {
                // For non-optional subjects, if they have 0 marks, they failed
                failCount++;
                failDetails.push({
                    name: student.name || 'Unknown',
                    theory: theoryMarks,
                    practical: practicalMarks,
                    reason: 'Zero marks in this subject'
                });
                continue;
            }

            // THEORY PASS MARKS: Compare theory marks against theory pass marks
            if (calculationType === 'theory') {
              // Match School Analysis: pass when theory marks reach pass marks.
              passed = theoryMarks >= passingMarks;
                gp = passed ? 1.6 : 0;
                marks = theoryMarks;
            } else {
                // Theory + Practical calculation
                // First check if theory marks meet the theory pass marks
                const theoryPassed = theoryMarks >= passingMarks;
                
                if (!theoryPassed) {
                    // Fail immediately if theory marks are below pass marks
                    passed = false;
                    gp = 0;
                    marks = theoryMarks;
                } else {
                    // Theory passed, now check practical with GP calculation
                    const theoryPercentage = theoryFullMarksStudent > 0 ? (theoryMarks / theoryFullMarksStudent) * 100 : 0;
                    const practicalPercentage = practicalFullMarksStudent > 0 ? (practicalMarks / practicalFullMarksStudent) * 100 : 0;

                    const theoryGP = calculateGP(theoryPercentage);
                    const practicalGP = calculateGP(practicalPercentage);

                    const totalCredit = theoryCredit + practicalCredit;
                    if (totalCredit > 0) {
                        gp = (theoryCredit * theoryGP + practicalCredit * practicalGP) / totalCredit;
                    } else {
                        gp = theoryGP;
                    }

                    passed = gp >= 1.6;
                    marks = theoryMarks;
                }
            }

            // Log fail details
            if (!passed) {
                failDetails.push({
                    name: student.name || 'Unknown',
                    theory: theoryMarks,
                    practical: practicalMarks,
                    theoryPassMarks: passingMarks,
                    reason: theoryMarks < passingMarks ? `Theory marks (${theoryMarks}) < Pass marks (${passingMarks})` : 'GP < 1.6'
                });
            }

            totalMarks += marks;
            marksArray.push(marks);
            minMarks = Math.min(minMarks, marks);
            maxMarks = Math.max(maxMarks, marks);

            if (passed) {
                passCount++;
            } else {
                failCount++;
            }
        }

        // Log fail details for debugging
        if (failDetails.length > 0) {
           
            failDetails.forEach((detail, index) => {
                console.log(`  ${index + 1}. ${detail.name} - Theory: ${detail.theory}, Practical: ${detail.practical}, Reason: ${detail.reason}`);
            });
        }

        console.log(`\n--- Results for ${subjectName} - Class ${className} ---`);
        console.log(`Total Active Students: ${totalStudents}`);
        console.log(`Pass: ${passCount}`);
        console.log(`Fail: ${failCount}`);
        console.log(`Pass %: ${totalStudents > 0 ? ((passCount / totalStudents) * 100).toFixed(2) : 0}%`);
        console.log('=====================================\n');

        const avg = totalStudents > 0 ? totalMarks / totalStudents : 0;
        const median = calculateMedian(marksArray);

        return {
            totalStudents,
            passCount,
            passPercentage: totalStudents > 0 ? (passCount / totalStudents) * 100 : 0,
            failCount,
            failPercentage: totalStudents > 0 ? (failCount / totalStudents) * 100 : 0,
            avg,
            median,
            maxMarks: maxMarks === -Infinity ? 0 : maxMarks,
            minMarks: minMarks === Infinity ? 0 : minMarks,
            theoryFullMarks,
            practicalFullMarks,
            passingMarks,
            theoryCredit,
            practicalCredit,
            absentStudents,
            reason: calculationType === 'theory'
              ? `Theory marks below pass marks (${passingMarks})`
              : 'Theory below pass marks or combined GP below 1.6'
        };
    };

    let filteredMarks = uniqueClassMarks;
    if (sectionFilter && sectionFilter !== 'all' && sectionFilter !== 'with-section') {
        filteredMarks = filteredMarks.filter(mark => mark.section === sectionFilter);
    }

    const totalStudents = filteredMarks.length;
    console.log(`    Processing ${totalStudents} total students for class ${className} (including absent)`);

    if (sectionFilter === 'with-section') {
        const sectionBreakdown = {};
        const groupedBySection = {};

        filteredMarks.forEach((mark) => {
            const sectionName = String(mark.section || 'Unassigned').trim() || 'Unassigned';
            if (!groupedBySection[sectionName]) groupedBySection[sectionName] = [];
            groupedBySection[sectionName].push(mark);
        });

        Object.keys(groupedBySection).sort((a, b) => a.localeCompare(b)).forEach((sectionName) => {
            sectionBreakdown[sectionName] = getSummary(groupedBySection[sectionName]);
        });

        const combinedSummary = getSummary(filteredMarks);

        return {
            ...combinedSummary,
            sections: sectionBreakdown
        };
    }

    return getSummary(filteredMarks);
}

async function buildSubjectWiseTerminalData(examMarks, subjects, calculationType, sectionFilter) {
    const examMarksByStudent = new Map();
    examMarks.forEach(mark => {
        const key = subjectWiseStudentKey(mark);
        if (!examMarksByStudent.has(key)) examMarksByStudent.set(key, []);
        examMarksByStudent.get(key).push(mark);
    });

    const subjectClassMap = {};
    subjects.forEach(subject => {
        if (!subjectClassMap[subject.newsubject]) subjectClassMap[subject.newsubject] = {};
        subjectClassMap[subject.newsubject][normalizeClassName(subject.forClass)] = subject;
    });

    const optionalSubjects = new Set(['ENV.SCIENCE', 'OPT.MATH', 'E.SCIENCE', 'O.MATH']);
    const optionalMarksByStudent = new Map();
    examMarks.forEach(mark => {
        const className = normalizeClassName(mark.studentClass);
        if (className !== '9' && className !== '10') return;
        const studentKey = JSON.stringify([
            className,
            String(mark.section || '').trim().toLowerCase(),
            String(mark.reg || '').trim()
        ]);
        if (!optionalMarksByStudent.has(studentKey)) optionalMarksByStudent.set(studentKey, []);
        optionalMarksByStudent.get(studentKey).push(mark);
    });

    const optionalSubjectMarks = new Map();
    optionalMarksByStudent.forEach(studentMarks => {
        const hasMarksInOptionalSubject = studentMarks.some(mark =>
            optionalSubjects.has(mark.subject)
            && (Number(mark.theorymarks) > 0 || Number(mark.practicalmarks) > 0)
        );
        studentMarks.forEach(mark => {
            if (!optionalSubjects.has(mark.subject)) return;
            const key = JSON.stringify([normalizeClassName(mark.studentClass), mark.subject]);
            if (!optionalSubjectMarks.has(key)) optionalSubjectMarks.set(key, []);
            optionalSubjectMarks.get(key).push({
                ...mark,
                _isProcessed: true,
                _isFail: !hasMarksInOptionalSubject
            });
        });
    });

    const analysisBySubject = new Map();
    const subjectNames = [...new Set(examMarks.map(mark => mark.subject).filter(Boolean))];
    for (const subjectName of subjectNames) {
        const subjectMarks = examMarks.filter(mark => mark.subject === subjectName);
        const classNames = [...new Set(subjectMarks.map(mark => normalizeClassName(mark.studentClass)))];
        const classes = {};

        for (const className of classNames) {
            const isOptionalSubject = (className === '9' || className === '10')
                && optionalSubjects.has(subjectName);
            const classMarks = isOptionalSubject
                ? optionalSubjectMarks.get(JSON.stringify([className, subjectName])) || []
                : subjectMarks.filter(mark => normalizeClassName(mark.studentClass) === className);
            const classData = await processSubjectWiseClassData(
                className,
                subjectName,
                classMarks,
                calculationType,
                sectionFilter,
                subjectClassMap[subjectName]?.[className],
                isOptionalSubject,
                examMarksByStudent
            );
            classes[className] = classData;
        }

        analysisBySubject.set(subjectName, classes);
    }

    return analysisBySubject;
}

exports.subjectWiseanalysis = async (req, res) => {
    try {
        const { classFilter, sectionFilter, calculationType, subjectFilter, terminalFilter } = req.query;
        const requestedClassFilters = Array.isArray(req.query.classFilters)
            ? req.query.classFilters.map(value => String(value).trim())
            : req.query.classFilters
                ? [String(req.query.classFilters).trim()]
                : null;
        const requestedTerminalFilters = Array.isArray(req.query.terminalFilters)
            ? req.query.terminalFilters.map(value => String(value).trim())
            : req.query.terminalFilters
                ? [String(req.query.terminalFilters).trim()]
                : null;
        
        console.log('=== Starting Subject Wise Analysis ===');
        console.log('Filters:', { classFilter, requestedClassFilters, sectionFilter, calculationType, subjectFilter, terminalFilter, requestedTerminalFilters });
        
        // Get all subjects
        const subjects = await newsubject.find({});
        console.log('Subjects found:', subjects.length);

        const terminals = await terminalModel.find({}).lean();
        const availableTerminalValues = [...new Set(
            terminals
                .map((item) => [item.terminalName, item.name, item.terminal, item.term].filter(Boolean).map((value) => String(value).trim()))
                .flat()
                .filter(Boolean)
        )].sort((a, b) => a.localeCompare(b));
        const terminalByKey = new Map();
        availableTerminalValues.forEach(value => {
            const key = normalizeTerminalKey(value);
            if (key && !terminalByKey.has(key)) terminalByKey.set(key, value);
        });
        const availableTerminals = [...terminalByKey.values()];
        const selectedTerminals = requestedTerminalFilters !== null
            ? requestedTerminalFilters.filter((terminalName, index) =>
                availableTerminals.includes(terminalName) && requestedTerminalFilters.indexOf(terminalName) === index
            )
            : terminalFilter && terminalFilter !== 'all'
                ? availableTerminals.filter(terminalName => normalizeTerminalKey(terminalName) === normalizeTerminalKey(terminalFilter))
                : availableTerminals;

        const classSectionList = await studentClass.find({}, { studentClass: 1, section: 1, classorder: 1 }).lean();
        const classSectionMap = {};
        const classOrderMap = {};
        classSectionList.forEach(item => {
            const className = normalizeClassName(String(item.studentClass || '').trim());
            if (item.classorder === null || item.classorder === undefined || item.classorder === '') return;
            const classOrder = Number(item.classorder);
            if (!className || !Number.isFinite(classOrder)) return;
            if (!Object.prototype.hasOwnProperty.call(classOrderMap, className) || classOrder < classOrderMap[className]) {
                classOrderMap[className] = classOrder;
            }
        });
        const availableClasses = [...new Set(
            classSectionList
                .map((item) => String(item.studentClass || '').trim())
                .filter(Boolean)
                .map((className) => normalizeClassName(className))
        )].sort((a, b) => {
            const aOrder = classOrderMap[a] ?? Number.MAX_SAFE_INTEGER;
            const bOrder = classOrderMap[b] ?? Number.MAX_SAFE_INTEGER;
            return aOrder - bOrder || String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
        });
        const selectedClasses = requestedClassFilters !== null
            ? availableClasses.filter(className => requestedClassFilters.includes(className))
            : classFilter && classFilter !== 'all'
                ? availableClasses.filter(className => className === normalizeClassName(classFilter))
                : availableClasses;

        classSectionList.forEach((item) => {
            const rawClass = String(item.studentClass || '').trim();
            const sectionName = String(item.section || '').trim();
            if (!rawClass || !sectionName) return;

            const normalizedClass = normalizeClassName(rawClass);
            const displayClass = getClassDisplayName(normalizedClass);
            const keys = new Set([
                rawClass,
                rawClass.toLowerCase(),
                rawClass.toUpperCase(),
                normalizedClass,
                displayClass,
                String(normalizedClass).toLowerCase(),
                String(displayClass).toLowerCase()
            ]);

            keys.forEach((key) => {
                if (!key) return;
                if (!classSectionMap[key]) classSectionMap[key] = [];
                if (!classSectionMap[key].includes(sectionName)) classSectionMap[key].push(sectionName);
            });
        });

        Object.keys(classSectionMap).forEach((classKey) => {
            classSectionMap[classKey] = [...new Set(classSectionMap[classKey])].sort((a, b) => a.localeCompare(b));
        });
        
        // BUILD QUERY FOR EXAM MARKS
        let examMarksQuery = {};
        
        // Handle class filter - search for both formats
        if (availableClasses.length > 0 || requestedClassFilters !== null || (classFilter && classFilter !== 'all')) {
            const classValues = [...new Set(selectedClasses.flatMap(className => [
                className,
                getClassDisplayName(className)
            ]))];
            examMarksQuery.studentClass = { $in: classValues };
            console.log('Searching for classes:', classValues);
        }
        
        // Handle section filter
        if (sectionFilter && sectionFilter !== 'all' && sectionFilter !== 'with-section') {
            examMarksQuery.section = sectionFilter;
        }

        if (selectedTerminals.length > 0 || requestedTerminalFilters !== null || (terminalFilter && terminalFilter !== 'all')) {
            const terminalValues = [...new Set(selectedTerminals.flatMap(terminalName => [
                terminalName,
                String(terminalName).trim(),
                String(terminalName).toLowerCase(),
                String(terminalName).toUpperCase(),
                getTerminalDisplayName(terminalName),
                normalizeTerminalKey(terminalName).toUpperCase()
            ]))];
            examMarksQuery.terminal = { $in: terminalValues };
        }
        
        console.log('Exam marks query:', JSON.stringify(examMarksQuery));
        
        // Get exam marks
        const examMarks = await getSlipModel().find(examMarksQuery)
            .select('reg name roll studentClass section terminal subject theorymarks practicalmarks theoryfullmarks practicalfullmarks passMarks')
            .lean();
        const availableSubjects = [...new Set([
            ...subjects.map((subject) => subject.newsubject).filter(Boolean),
            ...examMarks.map((mark) => mark.subject).filter(Boolean)
        ])].sort((a, b) => a.localeCompare(b));
        console.log('Total exam marks found:', examMarks.length);
        
        if (examMarks.length === 0) {
            return res.render('./exam/subjectwiseanalysis', {
                subjectAnalysis: [],
                maxFailSubject: null,
                maxPassSubject: null,
                highestAvgSubject: null,
                classFilter: classFilter || 'all',
                sectionFilter: sectionFilter || 'all',
                calculationType: calculationType || 'theory',
                subjectFilter: subjectFilter || 'all',
                terminalFilter: terminalFilter || 'all',
                selectedTerminals,
                selectedClasses,
                availableSubjects,
                availableClasses,
                classOrderMap,
                availableTerminals,
                classSectionMap,
                getClassDisplayName: getClassDisplayName,
                getTerminalDisplayName: getTerminalDisplayName
            });
        }

        const filteredSubjects = [...new Set(examMarks.map(mark => mark.subject).filter(Boolean))]
            .filter(subjectName => !subjectFilter || subjectFilter === 'all' || subjectName === subjectFilter);
        const subjectClassesByTerminal = new Map();
        
        for (const terminalName of selectedTerminals) {
            const terminalKey = normalizeTerminalKey(terminalName);
            const terminalMarks = examMarks.filter(mark => normalizeTerminalKey(mark.terminal) === terminalKey);
            const terminalAnalysis = await buildSubjectWiseTerminalData(
                terminalMarks,
                subjects,
                calculationType || 'theory',
                sectionFilter
            );

            filteredSubjects.forEach(subjectName => {
                if (!subjectClassesByTerminal.has(subjectName)) {
                    subjectClassesByTerminal.set(subjectName, {});
                }
                subjectClassesByTerminal.get(subjectName)[terminalName] = terminalAnalysis.get(subjectName) || {};
            });
        }

        const subjectAnalysis = [];
        let maxFailSubject = null;
        let maxPassSubject = null;
        let highestAvgSubject = null;
        let maxFailCount = -1;
        let maxPassCount = -1;
        let highestAvg = -1;

        const summaryTerminal = selectedTerminals[0];
        for (const [subjectName, classesByTerminal] of subjectClassesByTerminal) {
            const subjectData = {
                subjectName,
                classesByTerminal,
                classes: classesByTerminal[summaryTerminal] || {}
            };
            const overallStats = calculateOverallStats(subjectData);
            subjectData.overall = overallStats;
            if (overallStats.failCount > maxFailCount) {
                maxFailCount = overallStats.failCount;
                maxFailSubject = subjectName;
            }
            if (overallStats.passCount > maxPassCount) {
                maxPassCount = overallStats.passCount;
                maxPassSubject = subjectName;
            }
            if (overallStats.avg > highestAvg) {
                highestAvg = overallStats.avg;
                highestAvgSubject = subjectName;
            }
            subjectAnalysis.push(subjectData);
        }
        
        console.log('\n=== Analysis Complete ===');
        console.log('Subjects processed:', subjectAnalysis.length);
        
        res.render('./exam/subjectwiseanalysis', {
            subjectAnalysis,
            maxFailSubject,
            maxPassSubject,
            highestAvgSubject,
            classFilter: classFilter || 'all',
            sectionFilter: sectionFilter || 'all',
            calculationType: calculationType || 'theory',
            subjectFilter: subjectFilter || 'all',
            terminalFilter: terminalFilter || 'all',
            selectedTerminals,
            selectedClasses,
            availableSubjects,
            availableClasses,
            classOrderMap,
            availableTerminals,
            classSectionMap,
            getClassDisplayName: getClassDisplayName,
            getTerminalDisplayName: getTerminalDisplayName
        });
        
    } catch (error) {
        console.error('Error in subject wise analysis:', error);
        res.status(500).send('Error generating subject wise analysis: ' + error.message);
    }
};



// controllers/subjectwisefailstudents.js

// Helper function to convert class names between formats
function normalizeClassName(className) {
    if (!className) return className;
    
    const classMap = {
        'One': '1',
        'Two': '2',
        'Three': '3',
        'Four': '4',
        'Five': '5',
        'Six': '6',
        'Seven': '7',
        'Eight': '8',
        'Nine': '9',
        'Ten': '10',
        '1': '1',
        '2': '2',
        '3': '3',
        '4': '4',
        '5': '5',
        '6': '6',
        '7': '7',
        '8': '8',
        '9': '9',
        '10': '10'
    };
    
    const trimmed = className.toString().trim();
    return classMap[trimmed] || trimmed;
}

function getClassDisplayName(className) {
    const displayMap = {
        '1': 'One',
        '2': 'Two',
        '3': 'Three',
        '4': 'Four',
        '5': 'Five',
        '6': 'Six',
        '7': 'Seven',
        '8': 'Eight',
        '9': 'Nine',
        '10': 'Ten'
    };
    return displayMap[className] || className;
}

function getClassOrder(className) {
    const orderMap = {
        '1': 1,
        '2': 2,
        '3': 3,
        '4': 4,
        '5': 5,
        '6': 6,
        '7': 7,
        '8': 8,
        '9': 9,
        '10': 10,
        'One': 1,
        'Two': 2,
        'Three': 3,
        'Four': 4,
        'Five': 5,
        'Six': 6,
        'Seven': 7,
        'Eight': 8,
        'Nine': 9,
        'Ten': 10
    };
    return orderMap[className] || 999;
}

// Helper function to check if a student is absent (0 in all subjects)
function isStudentAbsent(studentMarks, allExamMarks) {
    if (!studentMarks || typeof studentMarks !== 'object') {
        return false;
    }

    const studentReg = studentMarks.reg;
    const studentClass = studentMarks.studentClass;
    const section = studentMarks.section;

    if (studentReg == null || studentClass == null) {
        return false;
    }

    const allStudentRecords = Array.isArray(allExamMarks)
        ? allExamMarks.filter(mark => {
            if (!mark || typeof mark !== 'object') return false;
            return String(mark.reg || '') === String(studentReg) &&
                String(mark.studentClass || '') === String(studentClass) &&
                String(mark.section || '') === String(section || '');
        })
        : [];
    
    let hasAnyMarks = false;
    for (const record of allStudentRecords) {
        const theoryMarks = Number(record.theorymarks || 0);
        const practicalMarks = Number(record.practicalmarks || 0);
        if (theoryMarks > 0 || practicalMarks > 0) {
            hasAnyMarks = true;
            break;
        }
    }
    
    return !hasAnyMarks;
}

function calculateGP(percentage) {
    if (percentage >= 90) return 4.0;
    if (percentage >= 80) return 3.6;
    if (percentage >= 70) return 3.2;
    if (percentage >= 60) return 2.8;
    if (percentage >= 50) return 2.4;
    if (percentage >= 40) return 2.0;
    if (percentage >= 30) return 1.6;
    return 0.0;
}

// Sort function for roll numbers (handle string numbers like "1", "2", "10")
function sortRollNumbers(a, b) {
    const numA = parseInt(a);
    const numB = parseInt(b);
    if (!isNaN(numA) && !isNaN(numB)) {
        return numA - numB;
    }
    return String(a).localeCompare(String(b));
}

function normalizeClassName(className) {
    if (!className) return className;
    const classMap = {
        'One': '1', 'Two': '2', 'Three': '3', 'Four': '4', 'Five': '5',
        'Six': '6', 'Seven': '7', 'Eight': '8', 'Nine': '9', 'Ten': '10',
        '1': '1', '2': '2', '3': '3', '4': '4', '5': '5',
        '6': '6', '7': '7', '8': '8', '9': '9', '10': '10'
    };
    return classMap[className.toString().trim()] || className;
}

function getClassDisplayName(className) {
    const displayMap = {
        '1': 'One', '2': 'Two', '3': 'Three', '4': 'Four', '5': 'Five',
        '6': 'Six', '7': 'Seven', '8': 'Eight', '9': 'Nine', '10': 'Ten'
    };
    return displayMap[className] || className;
}

function getClassOrder(className) {
    const orderMap = {
        '1': 1, '2': 2, '3': 3, '4': 4, '5': 5,
        '6': 6, '7': 7, '8': 8, '9': 9, '10': 10,
        'One': 1, 'Two': 2, 'Three': 3, 'Four': 4, 'Five': 5,
        'Six': 6, 'Seven': 7, 'Eight': 8, 'Nine': 9, 'Ten': 10
    };
    return orderMap[className] || 999;
}

function calculateGP(percentage) {
    if (percentage >= 90) return 4.0;
    if (percentage >= 80) return 3.6;
    if (percentage >= 70) return 3.2;
    if (percentage >= 60) return 2.8;
    if (percentage >= 50) return 2.4;
    if (percentage >= 40) return 2.0;
    if (percentage >= 30) return 1.6;
    return 0.0;
}

function sortRollNumbers(a, b) {
    const numA = parseInt(a);
    const numB = parseInt(b);
    if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
    return String(a).localeCompare(String(b));
}

exports.subjectWiseFailStudents = async (req, res) => {
    try {
        const { classFilter, sectionFilter, subjectFilter, terminalFilter, calculationType } = req.query;
    const selectedCalculationType = calculationType === 'practical' ? 'practical' : 'theory';
        
        console.log('=== Starting Subject Wise Fail Students ===');
        
        // Get all data in parallel
        const [subjects, terminals, classSectionList, examMarks, marksheetSetupDoc] = await Promise.all([
            newsubject.find({}),
            terminalModel.find({}).lean(),
            studentClass.find({}, { studentClass: 1, section: 1 }).lean(),
            getSlipModel().find(buildQuery(classFilter, sectionFilter, terminalFilter)),
            marksheetSetup.findOne({}).select('terminals').lean()
        ]);
        const selectedTerminalSetup = terminalFilter && terminalFilter !== 'all'
            ? (marksheetSetupDoc?.terminals || []).find(item =>
                normalizeTerminalKey(item.name) === normalizeTerminalKey(terminalFilter)
            )
            : null;
        const attendanceWorkingDays = Number(selectedTerminalSetup?.workingDays) || null;
        
        console.log(`Found ${examMarks.length} exam marks`);
        
        if (examMarks.length === 0) {
            return renderEmptyResponse(
                res,
                classFilter,
                sectionFilter,
                subjectFilter,
                terminalFilter,
                calculationType,
                subjects,
                terminals,
                classSectionList,
                attendanceWorkingDays
            );
        }

        // Build maps for quick lookup
        const subjectClassMap = buildSubjectClassMap(subjects);
        const classSectionMap = buildClassSectionMap(classSectionList);
        const availableClasses = getAvailableClasses(classSectionList);
        const availableSubjects = getAvailableSubjects(subjects, examMarks);
        const availableTerminals = getAvailableTerminals(terminals);

        // Build student mark map for absent check (optimized)
        const studentMarkMap = buildStudentMarkMap(examMarks);

        // Process fail students
        const failStudentsData = [];
        const subjectList = subjectFilter && subjectFilter !== 'all' ? [subjectFilter] : [...new Set(examMarks.map(m => m.subject))];
        
        for (const subjectName of subjectList) {
            const subjectMarks = examMarks.filter(m => m.subject === subjectName);
          const classMap = groupMarksByClass(subjectMarks, subjectClassMap, subjectName, selectedCalculationType, studentMarkMap, sectionFilter);
            
            if (Object.keys(classMap).length > 0) {
                const totalFail = Object.values(classMap).reduce((sum, sections) => {
                    return sum + Object.values(sections).reduce((s, arr) => s + arr.length, 0);
                }, 0);
                
                failStudentsData.push({
                    subject: subjectName,
                    classes: classMap,
                    totalFail,
                    terminal: terminalFilter !== 'all' ? getTerminalDisplayName(terminalFilter) : ''
                });
            }
        }

        // Sort by class order
        failStudentsData.sort((a, b) => {
            const aClass = Object.keys(a.classes)[0] || '';
            const bClass = Object.keys(b.classes)[0] || '';
            return getClassOrder(aClass) - getClassOrder(bClass);
        });

        console.log(`Found ${failStudentsData.length} subjects with fail students`);
        
        res.render('./exam/subjectwisefailstudents', {
            failStudentsData,
            classFilter: classFilter || 'all',
            sectionFilter: sectionFilter || 'all',
            subjectFilter: subjectFilter || 'all',
            terminalFilter: terminalFilter || 'all',
            calculationType: selectedCalculationType,
            availableSubjects,
            availableClasses,
            availableTerminals,
            classSectionMap,
            getClassDisplayName,
            getClassOrder: getClassOrder,
            attendanceWorkingDays
        });
        
    } catch (error) {
        console.error('Error:', error);
        res.status(500).send('Error: ' + error.message);
    }
};

// Helper functions
function buildQuery(classFilter, sectionFilter, terminalFilter) {
    const query = {};
    if (classFilter && classFilter !== 'all') {
        const normalized = normalizeClassName(classFilter);
        query.studentClass = { $in: [normalized, getClassDisplayName(normalized)] };
    }
    if (sectionFilter && sectionFilter !== 'all') {
        query.section = sectionFilter;
    }
    if (terminalFilter && terminalFilter !== 'all') {
        query.terminal = { $in: [terminalFilter, terminalFilter.toLowerCase(), terminalFilter.toUpperCase()] };
    }
    return query;
}

function buildSubjectClassMap(subjects) {
    const map = {};
    subjects.forEach(sub => {
        if (!map[sub.newsubject]) map[sub.newsubject] = {};
        map[sub.newsubject][normalizeClassName(sub.forClass)] = sub;
    });
    return map;
}

function buildClassSectionMap(classSectionList) {
    const map = {};
    classSectionList.forEach(item => {
        const rawClass = String(item.studentClass || '').trim();
        const section = String(item.section || '').trim();
        if (!rawClass || !section) return;
        const normalized = normalizeClassName(rawClass);
        if (!map[normalized]) map[normalized] = [];
        if (!map[normalized].includes(section)) map[normalized].push(section);
    });
    Object.keys(map).forEach(key => map[key].sort());
    return map;
}

function buildStudentMarkMap(examMarks) {
    const map = {};
    examMarks.forEach(mark => {
        const key = `${mark.reg}_${mark.studentClass}_${mark.section || ''}`;
        if (!map[key]) map[key] = { totalMarks: 0, hasMarks: false };
        const theory = mark.theorymarks || 0;
        const practical = mark.practicalmarks || 0;
        map[key].totalMarks += theory + practical;
        if (theory > 0 || practical > 0) map[key].hasMarks = true;
    });
    return map;
}

function isStudentAbsent(reg, studentClass, section, studentMarkMap) {
    if (studentMarkMap == null || typeof studentMarkMap !== 'object') return false;
    if (reg == null || studentClass == null) return false;

    const key = `${String(reg)}_${String(studentClass)}_${String(section || '')}`;
    const data = studentMarkMap[key];
    return data ? !data.hasMarks : false;
}

function groupMarksByClass(subjectMarks, subjectClassMap, subjectName, calculationType, studentMarkMap, sectionFilter) {
    const classMap = {};
    
    for (const student of subjectMarks) {
        const className = normalizeClassName(student.studentClass);
        const section = student.section || 'Unassigned';
        
        // Skip if section filter doesn't match
        if (sectionFilter && sectionFilter !== 'all' && section !== sectionFilter) continue;
        
        // Skip absent students
        if (isStudentAbsent(student.reg, student.studentClass, student.section, studentMarkMap)) continue;
        
        const theoryMarks = student.theorymarks || 0;
        const practicalMarks = student.practicalmarks || 0;
        const classConfig = subjectClassMap[subjectName]?.[className];
        const passingMarks = classConfig?.passingMarks || 18;
        const theoryFull = Number(classConfig?.theory) || Number(student.theoryfullmarks) || 50;
        const practicalFull = classConfig?.practical || 50;
        const theoryCredit = classConfig?.theoryCreditHour || 2.5;
        const practicalCredit = classConfig?.practicalCreditHour || 2.5;
        const normalizedClass = normalizeClassName(className);
        const isTheoryOnlyClass = ['1', '2', '3'].includes(normalizedClass);
        
        // Check if failed
        let failed = false;
        let failReason = '';
        
        if (calculationType === 'theory' || isTheoryOnlyClass) {
            if (theoryMarks < passingMarks) {
                failed = true;
                failReason = `Theory (${theoryMarks}) < Pass (${passingMarks})`;
            }
        } else {
            if (theoryMarks < passingMarks) {
                failed = true;
                failReason = `Theory (${theoryMarks}) < Pass (${passingMarks})`;
            } else {
                const theoryPct = theoryFull > 0 ? (theoryMarks / theoryFull) * 100 : 0;
                const practicalPct = practicalFull > 0 ? (practicalMarks / practicalFull) * 100 : 0;
                const gp = (theoryCredit * calculateGP(theoryPct) + practicalCredit * calculateGP(practicalPct)) / (theoryCredit + practicalCredit);
                if (gp < 1.6) {
                    failed = true;
                    failReason = `GP (${gp.toFixed(2)}) < 1.6`;
                }
            }
        }
        
        if (failed) {
            if (!classMap[className]) classMap[className] = {};
            if (!classMap[className][section]) classMap[className][section] = [];
            
            classMap[className][section].push({
                name: student.name || 'Unknown',
                roll: student.roll || '',
                reg: student.reg || '',
                theoryMarks,
                practicalMarks,
                theoryFull,
                practicalFull,
                totalPractical: student.totalpracticalmarks || 0,
                terminalMarks: student.terminalmarks || 0,
                attendance: student.attendance || 0,
                passMarks: passingMarks,
                failReason,
                terminal: student.terminal || '',
                academicYear: student.academicYear || ''
            });
        }
    }
    
    // Sort students by roll number in each section
    Object.keys(classMap).forEach(className => {
        Object.keys(classMap[className]).forEach(section => {
            classMap[className][section].sort((a, b) => sortRollNumbers(a.roll, b.roll));
        });
    });
    
    return classMap;
}

function getAvailableClasses(classSectionList) {
    const classes = [...new Set(
        classSectionList
            .map(item => String(item.studentClass || '').trim())
            .filter(Boolean)
            .map(normalizeClassName)
    )];
    return classes.sort((a, b) => getClassOrder(a) - getClassOrder(b));
}

function getAvailableSubjects(subjects, examMarks) {
    const subjectSet = new Set([
        ...subjects.map(s => s.newsubject).filter(Boolean),
        ...examMarks.map(m => m.subject).filter(Boolean)
    ]);
    return [...subjectSet].sort();
}

function getAvailableTerminals(terminals) {
    const terminalSet = new Set();
    terminals.forEach(item => {
        [item.terminalName, item.name, item.terminal, item.term]
            .filter(Boolean)
            .forEach(v => terminalSet.add(String(v).trim()));
    });
    return [...terminalSet].sort();
}

function normalizeTerminalKey(value) {
    const key = String(value || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    if (key.includes('first') || key === '1' || key === '1st') return 'first';
    if (key.includes('second') || key === '2' || key === '2nd') return 'second';
    if (key.includes('third') || key === '3' || key === '3rd') return 'third';
    if (key.includes('final')) return 'final';
    return key;
}

function getTerminalDisplayName(value) {
    const terminalNames = {
        first: 'First Terminal',
        second: 'Second Terminal',
        third: 'Third Terminal',
        final: 'Final Terminal'
    };
    const key = normalizeTerminalKey(value);
    return terminalNames[key] || String(value || '').trim();
}

function renderEmptyResponse(res, classFilter, sectionFilter, subjectFilter, terminalFilter, calculationType, subjects, terminals, classSectionList, attendanceWorkingDays) {
    const availableSubjects = [...new Set(subjects.map(s => s.newsubject).filter(Boolean))].sort();
    const availableClasses = getAvailableClasses(classSectionList);
    const availableTerminals = getAvailableTerminals(terminals);
    const classSectionMap = buildClassSectionMap(classSectionList);
    
    res.render('./exam/subjectwisefailstudents', {
        failStudentsData: [],
        classFilter: classFilter || 'all',
        sectionFilter: sectionFilter || 'all',
        subjectFilter: subjectFilter || 'all',
        terminalFilter: terminalFilter || 'all',
        calculationType: calculationType || 'theory',
        availableSubjects,
        availableClasses,
        availableTerminals,
        classSectionMap,
        getClassDisplayName,
        attendanceWorkingDays
    });
}

// ecd grade counter
// controllers/gradeCounterController.js


// Helper function to check if a value is Ab (sentinel 0.000001)
function isAb(value) {
    if (value === null || value === undefined) return false;
    const strValue = String(value).trim();
    if (strValue === '0.000001') return true;
    if (typeof value === 'number') {
        const epsilon = 0.0000001;
        if (Math.abs(value - 0.000001) < epsilon) return true;
    }
    if (typeof value === 'string') {
        const cleanValue = value.trim().toLowerCase();
        if (cleanValue === '0.000001' || cleanValue === 'ab' || cleanValue === 'absent') return true;
    }
    return false;
}

// Helper function to get numeric value
function getNumericValue(value) {
    if (isAb(value)) return 0;
    if (value === null || value === undefined) return 0;
    const num = Number(value);
    return isNaN(num) ? 0 : num;
}

// Helper function to get grade from GP
function getGradeFromGP(gp) {
    if (gp >=3.61 && gp <= 4.0) return "A+";
    if (gp >= 3.21 && gp <= 3.60) return "A";
    if (gp >= 2.81 && gp <= 3.20) return "B+";
    if (gp >= 2.41 && gp <= 2.80) return "B";
    if (gp >= 2.01 && gp <= 2.40) return "C+";
    if (gp >= 1.61 && gp <= 2.00) return "C";
    if (gp === 1.6) return "D";
    return "NG";
}

// Helper function to get worksheet GP
function getWorksheetGP(grade) {
    if (!grade) return 0;
    if (isAb(grade)) return 0;
    const gradeMap = {
        'A+': 4.0,
        'A': 3.6,
        'B+': 3.2,
        'B': 2.8,
        'C+': 2.4,
        'C': 2.0,
        'D': 1.6,
        'NG': 0.0
    };
    return gradeMap[grade] || 0;
}

// Helper function to get subject model
const getSubjectModel = (subjectinput, studentClass, section, terminal) => {
    const modelName = `${subjectinput.replace(/\s+/g, '_')}_${studentClass}_${section}_${terminal}`;
  if (mongoose.models[modelName]) {
    return mongoose.models[modelName];
  }
  return mongoose.model(modelName, studentSchema, modelName);
};

// Helper function to get all students for a class
const getStudentsForClass = async (studentClass, section, terminal) => {
    try {
    const studentModel = mongoose.models.students
      || mongoose.model('students', new mongoose.Schema({}, { strict: false }), 'students');
        const students = await studentModel.find({
            studentClass: studentClass,
            section: section,
            terminal: terminal
        }).lean();
        return students;
    } catch (err) {
        console.error('Error getting students:', err);
        return [];
    }
};

// Helper function to get all subjects for a class
const getSubjectsForClass = async (studentClass, terminal) => {
    try {
        const subjects = await subjectlist.find({
            forClass: studentClass,
            forTerminal: terminal
        }).lean();
        return subjects;
    } catch (err) {
        console.error('Error getting subjects:', err);
        return [];
    }
};

// Helper function to get subject data with question keys
const getSubjectData = async (subjectName, studentClass, terminal) => {
    try {
        const subjectData = await subjectlist.findOne({
            subject: subjectName,
            forClass: studentClass,
            forTerminal: terminal
        }).lean();
        return subjectData;
    } catch (err) {
        console.error('Error getting subject data:', err);
        return null;
    }
};

// Helper function to calculate GP for a student in a subject
function calculateStudentGP(studentMarks, subjectData, isNoWorksheet = false) {
    // Get question key values
    const keyValues = {};
    const roman = ['i','ii','iii','iv','v','vi','vii','viii','ix','x'];
    const questionToChapter = {};
    
    if (subjectData && subjectData.chapter && Array.isArray(subjectData.chapter)) {
        subjectData.chapter.forEach(chap => {
            if (chap.questions && Array.isArray(chap.questions)) {
                chap.questions.forEach(q => {
                    questionToChapter[q] = chap.chapterName;
                });
            }
        });
    }

    for (const key in subjectData) {
        if (/^q\d+[a-z]$/.test(key)) {
            const hasSubparts = subjectData[`${key}_has_subparts`] === "on" || subjectData[`${key}_has_subparts`] === true;
            const subpartsCount = parseInt(subjectData[`${key}_subparts_count`] || 0);
            const marksPerSubpart = parseFloat(subjectData[`${key}_marks_per_subpart`] || 0);
            const marks = parseFloat(subjectData[key] || 0);

            if (hasSubparts && subpartsCount > 0 && !isNaN(marksPerSubpart) && marksPerSubpart > 0) {
                for (let i = 0; i < subpartsCount; i++) {
                    const subKey = `${key}_${roman[i]}`;
                    keyValues[subKey] = marksPerSubpart;
                }
            } else if (!hasSubparts && !isNaN(marks) && marks > 0) {
                keyValues[key] = marks;
            }
        }
    }

    let totalTheoryMarks = 0;
    let totalTheoryPossible = 0;

    // Calculate theory marks
    for (const key in keyValues) {
        const fullMarks = keyValues[key];
        if (isNaN(fullMarks) || fullMarks <= 0) continue;

        const obtainedMarks = studentMarks[key] !== undefined ? parseFloat(studentMarks[key]) : 0;
        const isAbValue = isAb(obtainedMarks);
        
        totalTheoryMarks += isAbValue ? 0 : obtainedMarks;
        totalTheoryPossible += fullMarks;
    }

    // Calculate theory percentage
    const theoryPercentage = totalTheoryPossible > 0 ? (totalTheoryMarks / totalTheoryPossible) * 100 : 0;
    let theoryGP = 0;

    // Convert percentage to GP (matching ledger logic)
    if (theoryPercentage >= 90) theoryGP = 4.0;
    else if (theoryPercentage >= 80) theoryGP = 3.6;
    else if (theoryPercentage >= 70) theoryGP = 3.2;
    else if (theoryPercentage >= 60) theoryGP = 2.8;
    else if (theoryPercentage >= 50) theoryGP = 2.4;
    else if (theoryPercentage >= 40) theoryGP = 2.0;
    else if (theoryPercentage >= 33) theoryGP = 1.6;
    else theoryGP = 0.0;

    if (isNoWorksheet) {
        return theoryGP;
    }

    // Calculate practical/worksheet GP
    let practicalGP = 0;
    if (studentMarks.worksheetGrades && studentMarks.worksheetGrades.length > 0) {
        let totalWorksheetGP = 0;
        let validWorksheets = 0;
        studentMarks.worksheetGrades.forEach(grade => {
            const gp = getWorksheetGP(grade);
            if (gp > 0 || grade === 'NG' || grade === 'D') {
                totalWorksheetGP += gp;
                validWorksheets++;
            }
        });
        if (validWorksheets > 0) {
            practicalGP = totalWorksheetGP / validWorksheets;
        }
    }

    // Calculate combined GP (matching ledger logic)
    const avgGP = (theoryGP + practicalGP) / 2;
    return avgGP;
}

// Main controller method
exports.getGradeCounterLegacy = async (req, res) => {
    try {
        const { terminal, academicYear, filterSubject, calcMode } = req.query;
        
        // Get all class data for dropdown
        const classList = mongoose.model('studentClass', classSchema, 'classlist');
        const studentClassdata = await classList.find({}).lean();

        // Get all terminals
       
        const terminalsData = await terminalModel.find({}).lean();
        const terminals = terminalsData.map(t => t.terminal).filter(Boolean);

        // Get unique years from marksheet setups
    
        const marksheetSetups = await marksheetSetup.find({}).lean();
        const years = [...new Set(marksheetSetups.map(m => m.academicYear).filter(Boolean))].sort((a, b) => b - a);

        // Get all unique subjects
        const allSubjects = await subjectlist.find({}).lean();
        const subjectList = [...new Set(allSubjects.map(s => s.subject).filter(Boolean))].sort();

        // Initialize grade data structure
        const gradeData = {};
        const grades = ['A+', 'A', 'B+', 'B', 'C+', 'C', 'D', 'NG'];

        // If no filters are applied, show all data
        if (!terminal && !academicYear) {
            // Get all class-section combinations
            const classSections = [];
            studentClassdata.forEach(cls => {
                const key = `${cls.studentClass}-${cls.section}`;
                if (!classSections.includes(key)) {
                    classSections.push(key);
                }
            });

            // Process each class-section
            for (const classSection of classSections) {
                const [studentClass, section] = classSection.split('-');
                
                // Get all terminals for this class
              
                const studentTerminals = await getSlipModel().distinct('terminal', {
                    studentClass: studentClass,
                    section: section
                });

                for (const term of studentTerminals) {
                    await processClassData(studentClass, section, term, gradeData, grades, filterSubject, calcMode);
                }
            }
        } else {
            // Process with filters
            const classSections = [];
            studentClassdata.forEach(cls => {
                const key = `${cls.studentClass}-${cls.section}`;
                if (!classSections.includes(key)) {
                    classSections.push(key);
                }
            });

            for (const classSection of classSections) {
                const [studentClass, section] = classSection.split('-');
                await processClassData(studentClass, section, terminal, gradeData, grades, filterSubject, calcMode);
            }
        }

        // Get sidenav data
    

        res.render("./exam/gradeCounter", {
            gradeData: gradeData,
            grades: grades,
            terminals: terminals,
            years: years,
            subjectList: subjectList,
            selectedTerminal: terminal || '',
            selectedYear: academicYear || '',
            filterSubject: filterSubject || '',
            calcMode: calcMode || 'combined',
            studentClassdata: studentClassdata,
            currentPage: 'gradecounter',

        });

    } catch (err) {
        console.error("Error in getGradeCounter:", err);
        res.status(500).render('404', {
            errorMessage: 'Error loading grade counter: ' + err.message,
            currentPage: 'teacher'
        });
    }
};

// Helper function to process class data
async function processClassData(studentClass, section, terminal, gradeData, grades, filterSubject, calcMode) {
    try {
        // Get all subjects for this class and terminal
        const subjects = await getSubjectsForClass(studentClass, terminal);
        
        if (!subjects || subjects.length === 0) return;

        // Get all students for this class
        const students = await getStudentsForClass(studentClass, section, terminal);
        
        if (!students || students.length === 0) return;

        // Subjects that should NOT have worksheets
        const NO_WORKSHEET_SUBJECTS = ['ORAL', 'HYGIENE', 'ECA'];
        // if (studentClass && studentClass.toUpperCase() === 'LKG') {
        //     NO_WORKSHEET_SUBJECTS.push('THEME');
        // }

        // Process each subject
        for (const subjectItem of subjects) {
            const subjectName = subjectItem.subject;
            
            // Skip if filterSubject is set and doesn't match
            if (filterSubject && subjectName !== filterSubject) continue;

            const isNoWorksheet = NO_WORKSHEET_SUBJECTS.includes(subjectName.toUpperCase());

            // Get subject data
            const subjectData = await getSubjectData(subjectName, studentClass, terminal);
            if (!subjectData) continue;

            // Get the model for this subject
            const model = getSubjectModel(subjectName, studentClass, section, terminal);

            // Initialize grade counts for this subject if not exists
            if (!gradeData[subjectName]) {
                gradeData[subjectName] = {};
            }

            // Initialize class data
            const classKey = `${studentClass}`;
            if (!gradeData[subjectName][classKey]) {
                gradeData[subjectName][classKey] = {
                    grades: {},
                    total: 0
                };
                grades.forEach(g => gradeData[subjectName][classKey].grades[g] = 0);
            }

            // Process each student
            for (const student of students) {
                try {
                    const studentMarks = await model.findOne({
                        subject: subjectName,
                        studentClass: studentClass,
                        section: section,
                        terminal: terminal,
                        roll: parseInt(student.roll)
                    }).lean();

                    if (!studentMarks) continue;

                    // Calculate GP based on mode
                    let gp = 0;
                    
                    if (calcMode === 'theory') {
                        // Theory only
                        const theoryGP = calculateStudentGP(studentMarks, subjectData, true);
                        gp = theoryGP;
                    } else if (calcMode === 'practical') {
                        // Practical only - calculate from worksheet grades
                        let practicalGP = 0;
                        if (studentMarks.worksheetGrades && studentMarks.worksheetGrades.length > 0) {
                            let totalWorksheetGP = 0;
                            let validWorksheets = 0;
                            studentMarks.worksheetGrades.forEach(grade => {
                                const gradeGP = getWorksheetGP(grade);
                                if (gradeGP > 0 || grade === 'NG' || grade === 'D') {
                                    totalWorksheetGP += gradeGP;
                                    validWorksheets++;
                                }
                            });
                            if (validWorksheets > 0) {
                                practicalGP = totalWorksheetGP / validWorksheets;
                            }
                        }
                        gp = practicalGP;
                    } else {
                        // Combined (Theory + Practical)
                        gp = calculateStudentGP(studentMarks, subjectData, isNoWorksheet);
                    }

                    // Get grade from GP
                    const grade = getGradeFromGP(gp);

                    // Increment grade count
                    if (gradeData[subjectName][classKey].grades[grade] !== undefined) {
                        gradeData[subjectName][classKey].grades[grade]++;
                    }
                    gradeData[subjectName][classKey].total++;

                } catch (err) {
                    console.error(`Error processing student ${student.roll} for ${subjectName}:`, err);
                    continue;
                }
            }
        }

    } catch (err) {
        console.error(`Error processing class ${studentClass} ${section}:`, err);
    }
}

// Get grade counter page (alternative route)
exports.getGradeCounterPage = async (req, res) => {
    try {
  
        
        const classList = mongoose.model('studentClass', classSchema, 'classlist');
        const studentClassdata = await classList.find({}).lean();
        
      terminalModel.find({}).lean();
        const terminals = terminalsData.map(t => t.terminal).filter(Boolean);

        // Get unique years
        const marksheetModel = mongoose.model('marksheetsetup', new mongoose.Schema({}, { strict: false }), 'marksheetsetups');
        const marksheetSetups = await marksheetModel.find({}).lean();
        const years = [...new Set(marksheetSetups.map(m => m.academicYear).filter(Boolean))].sort((a, b) => b - a);

        // Get all unique subjects
        const allSubjects = await subjectlist.find({}).lean();
        const subjectList = [...new Set(allSubjects.map(s => s.subject).filter(Boolean))].sort();

        res.render("grade-counter-select", {
            studentClassdata: studentClassdata,
            terminals: terminals,
            years: years,
            subjectList: subjectList,
            currentPage: 'gradecounter',
            ...sidenavData
        });

    } catch (err) {
        console.error("Error in getGradeCounterPage:", err);
        res.status(500).render('404', {
            errorMessage: 'Error loading grade counter page: ' + err.message,
            currentPage: 'teacher'
        });
    }
};

exports.teacherAnalysis = async (req, res) => {
    try {
        const Teacher = usermodel;
        const ExamMarks = await getSlipModel()

        // Get all teachers with role TEACHER
        const teachers = await Teacher.find({ role: 'TEACHER' });
        
        let teacherData = [];

        for (const teacher of teachers) {
            const teacherName = teacher.teacherName || teacher.username;
            let subjectsData = [];
            let totalStudentsAll = 0;
            let totalPassedAll = 0;
            let totalFailedAll = 0;
            let totalMarksAll = 0;
            let passPercentages = [];

            // Process each allowed subject
            for (const allowedSubject of teacher.allowedSubjects) {
                if (!allowedSubject.studentClass || !allowedSubject.section) continue;

                const marks = await ExamMarks.find({
                    subject: allowedSubject.subject,
                    studentClass: allowedSubject.studentClass,
                    section: allowedSubject.section,
                    terminal: 'FIRST'
                });

                if (marks.length === 0) continue;

                let passed = 0;
                let failed = 0;
                let totalMarks = 0;

                for (const mark of marks) {
                    const theoryMarks = mark.theorymarks || mark.theoryMarks || 0;
                    const passMarks = mark.passMarks || 0;
                    
                    totalMarks += theoryMarks;
                    
                    if (theoryMarks >= passMarks) {
                        passed++;
                    } else {
                        failed++;
                    }
                }

                const totalStudents = marks.length;
                const passPercentage = totalStudents > 0 ? (passed / totalStudents) * 100 : 0;
                const failPercentage = totalStudents > 0 ? (failed / totalStudents) * 100 : 0;
                const averageMarks = totalStudents > 0 ? totalMarks / totalStudents : 0;

                subjectsData.push({
                    subject: allowedSubject.subject,
                    class: allowedSubject.studentClass,
                    section: allowedSubject.section,
                    totalStudents,
                    passed,
                    failed,
                    passPercentage: passPercentage.toFixed(2),
                    failPercentage: failPercentage.toFixed(2),
                    averageMarks: averageMarks.toFixed(2),
                    totalMarks
                });

                totalStudentsAll += totalStudents;
                totalPassedAll += passed;
                totalFailedAll += failed;
                totalMarksAll += totalMarks;
                passPercentages.push(passPercentage);
            }

            // Calculate overall achievement - average of all subject pass percentages
            const overallPassPercentage = passPercentages.length > 0 ? 
                passPercentages.reduce((a, b) => a + b, 0) / passPercentages.length : 0;

            // Also calculate overall pass rate (total passed / total students)
            const overallPassRate = totalStudentsAll > 0 ? 
                (totalPassedAll / totalStudentsAll) * 100 : 0;

            teacherData.push({
                teacherName: teacherName,
                username: teacher.username,
                subjects: subjectsData,
                totalStudents: totalStudentsAll,
                totalPassed: totalPassedAll,
                totalFailed: totalFailedAll,
                overallPassPercentage: overallPassPercentage.toFixed(2),
                overallPassRate: overallPassRate.toFixed(2),
                overallAverageMarks: totalStudentsAll > 0 ? 
                    (totalMarksAll / totalStudentsAll).toFixed(2) : 0
            });
        }

        // Sort by overall pass percentage
        teacherData.sort((a, b) => parseFloat(b.overallPassPercentage) - parseFloat(a.overallPassPercentage));

        // Get unique values for filters
        const teacherNames = teacherData.map(t => t.teacherName);
        const allSubjects = [...new Set(
            teacherData.flatMap(t => t.subjects.map(s => s.subject))
        )];
        const allClasses = [...new Set(
            teacherData.flatMap(t => t.subjects.map(s => s.class))
        )];

        res.render('./exam/teacherachievement', {
            teacherData,
            teacherNames,
            allSubjects,
            allClasses,
            success: true
        });

    } catch (err) {
        console.error('Error in teacherAnalysis:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching teacher analysis',
            error: err.message
        });
    }
};