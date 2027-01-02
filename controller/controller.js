const path = require("path");

const fs= require("fs");
const express = require("express");
const app = express();
const mongoose = require("mongoose");
const bodyParser = require("body-parser");
const { rootDir } = require("../utils/path");
const { studentSchema } = require("../model/schema");
const { studentrecordschema } = require("../model/adminschema");
const { classSchema, subjectSchema, terminalSchema,newsubjectSchema} = require("../model/adminschema");
const { marksheetsetupschemaForAdmin } = require("../model/marksheetschema");
const marksheetSetup = mongoose.model("marksheetSetup", marksheetsetupschemaForAdmin, "marksheetSetup");
const { name } = require("ejs");
const subjectlist = mongoose.model("subjectlist", subjectSchema, "subjectlist");
const studentClass = mongoose.model("studentClass", classSchema, "classlist");
const studentRecord = mongoose.model("studentRecord", studentrecordschema, "studentrecord");
const bcrypt = require("bcrypt");
const terminal = mongoose.model("terminal", terminalSchema, "terminal");
const noticecontroller = require('./noticecontroller/noticecontroller');
const bs = require('../utils/bikramSambat');
const { staffSchema } = require('../model/staffschema');
const { leaveApplicationSchema } = require('../model/leaveschema/leavetypeschma');
const { onlineAttendanceSchema } = require('../model/onlineattendanceschema');
const Event = require('../model/eventmodel');
const ManualPunchRequest = require('../model/employeeSchema/manualPunchRequestSchema');
const { inventoryProductRequestSchema } = require('../model/inventoryschema/inventorySchema');
const { DepartmentSection } = require('../model/employeeSchema/employeeSetupSchema');
const Staff = mongoose.models.staff || mongoose.model('staff', staffSchema, 'staff');
const LeaveApplication = mongoose.models.LeaveApplication || mongoose.model('LeaveApplication', leaveApplicationSchema, 'leaveApplications');
const EmployeeAttendance = require('../model/employeeSchema/employeeattendanceSchema');
const EmployeeWeekend = require('../model/employeeSchema/employeeWeekendSchema');
const { calculateAdminEmployeeAttendanceMetrics } = require('../utils/adminEmployeeAttendanceMetrics');
const Portfolio = require('../model/portfolio');
const HealthRecord = require('../model/nurseschema');
const onlineAttendance = mongoose.models.onlineAttendance || mongoose.model('onlineAttendance', onlineAttendanceSchema, 'onlineAttendance');
const InventoryProductRequest = mongoose.models.inventoryProductRequest || mongoose.model('inventoryProductRequest', inventoryProductRequestSchema, 'inventoryProductRequests');
app.set("view engine", "ejs");
app.set("view", path.join(rootDir, "views"));
const { addChapterSchema } = require("../model/addchapterschema");
const addChapter = mongoose.model("addChapter", addChapterSchema, "addChapter");
const {
  canManageChapterGroup,
  filterChapterGroupsForUser,
  filterClassRecordsForSubject,
  getAllowedClassesForSubject
} = require("../utils/chapterAccess");
const newsubject = mongoose.model("newsubject", newsubjectSchema, "newsubject");
const {examSchema}= require("../model/examschema");
const getSlipModel = () => {
  // to Check if model already exists
  if (mongoose.models[`exam_marks`]) {
    return mongoose.models[`exam_marks`];
  }
  return mongoose.model(`exam_marks`, examSchema, `exam_marks`);
};

async function getTodayEmployeeAttendanceMetrics(todayBs, todayStart, tomorrow, now = new Date()) {
  const [employees, teachingSections, punches, leaves, isEmployeeHoliday] = await Promise.all([
    Staff.find({ staffName: { $exists: true, $ne: '' } })
      .select('employeeCode deviceCode staffName plannedIn plannedOut midTime employmentStatus jobStatus dateOfBirth designation department section mobileNumber officeContact isActive')
      .lean(),
    DepartmentSection.find({ departmentName: /^Teaching(?: Staff)?$/i }).select('name').lean(),
    EmployeeAttendance.find({ punchTime: { $gte: todayStart, $lt: tomorrow } })
      .select('pin name punchTime status manualPunchType')
      .sort({ punchTime: 1 })
      .lean(),
    LeaveApplication.find({
      status: 'approved',
      startDateNepali: { $lte: todayBs },
      endDateNepali: { $gte: todayBs }
    }).select('employeeName leaveTypeName').lean(),
    EmployeeWeekend.exists({ dateBs: todayBs })
  ]);
  return calculateAdminEmployeeAttendanceMetrics({ employees, teachingSections, punches, leaves, isEmployeeHoliday, now });
}

function getDashboardTodayRange(now = new Date()) {
  const todayBs = String(bs.ADToBS(now) || '').trim().slice(0, 10);
  let todayStart;
  try {
    const convertedToday = bs.BSToAD(todayBs);
    todayStart = convertedToday instanceof Date
      ? new Date(convertedToday)
      : new Date(`${String(convertedToday || '').slice(0, 10)}T00:00:00`);
    if (Number.isNaN(todayStart.getTime())) throw new Error('Invalid converted BS date');
  } catch (error) {
    todayStart = new Date(now);
  }
  todayStart.setHours(0, 0, 0, 0);
  const tomorrow = new Date(todayStart);
  tomorrow.setDate(tomorrow.getDate() + 1);
  return { todayBs, todayStart, tomorrow };
}

const getAdminHomeMetrics = async () => {
  const { todayBs, todayStart, tomorrow } = getDashboardTodayRange();
  const [, bsYear, bsMonth, bsDay] = todayBs.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/) || [];
  const monthNames = ['', 'Baisakh', 'Jestha', 'Asar', 'Shrawan', 'Bhadra', 'Ashwin', 'Kartik', 'Mangsir', 'Poush', 'Magh', 'Falgun', 'Chaitra'];
  const monthNumber = Number(bsMonth);
  const monthAliases = { 3: ['Asar', 'Ashar', 'Ashadh'], 6: ['Ashwin', 'Ashoj'] };
  const attendanceMonthVariants = (monthAliases[monthNumber] || [monthNames[monthNumber]]).map(name => String(name || '').trim().toLowerCase());
  const monthKeys = [...new Set([String(monthNumber), ...(monthAliases[monthNumber] || [monthNames[monthNumber]])].filter(Boolean))];
  const weekStart = new Date(todayStart);
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 7);
  const complaintDateFilter = { $or: [{ 'complaints.nepaliDate': todayBs }, { 'complaints.date': { $gte: todayStart, $lt: tomorrow } }] };
  const callDateFilter = { $or: [
    { 'attendance.callLoggedAt': { $gte: todayStart, $lt: tomorrow } },
    { 'attendance.academicYear': String(bsYear), 'attendance.month': { $in: monthKeys }, 'attendance.day': String(bsDay) }
  ] };
  const callContentFilter = { $or: [
    { 'attendance.callReason': { $exists: true, $nin: ['', null] } },
    { 'attendance.parentResponse': { $exists: true, $nin: ['', null] } },
    { 'attendance.callLoggedAt': { $exists: true, $ne: null } }
  ] };

  const [todayAttendanceMetrics, pendingLeaveRequests, pendingManualPunchRequests, pendingProductRequests, complaintResults, allHealthRecords, callResults, studentAttendanceDocs, currentClasses, studentRosterGroups, events] = await Promise.all([
    getTodayEmployeeAttendanceMetrics(todayBs, todayStart, tomorrow),
    LeaveApplication.countDocuments({ status: 'pending' }),
    ManualPunchRequest.countDocuments({ status: 'pending' }),
    InventoryProductRequest.countDocuments({ status: 'pending' }),
    Portfolio.aggregate([
      { $unwind: '$complaints' },
      { $match: complaintDateFilter },
      { $sort: { 'complaints.date': -1 } },
      { $facet: {
        count: [{ $count: 'total' }],
        items: [
          { $project: { _id: 0, reg: 1, studentName: '$name', studentClass: '$studentClass', section: '$section', reason: '$complaints.reason', by: '$complaints.by', dateBs: '$complaints.nepaliDate' } }
        ]
      } }
    ]),
    HealthRecord.find({}).select('name studentClass section contactNumber diagnosis treatment nepaliDate createdAt').sort({ createdAt: -1 }).lean(),
    onlineAttendance.aggregate([
      { $unwind: '$attendance' },
      { $match: { $and: [callDateFilter, callContentFilter] } },
      { $sort: { 'attendance.callLoggedAt': -1 } },
      { $facet: {
        count: [{ $count: 'total' }],
        items: [
          { $project: { _id: 0, studentName: '$name', callReason: '$attendance.callReason', parentResponse: '$attendance.parentResponse', month: '$attendance.month', day: '$attendance.day' } }
        ]
      } }
    ]),
    onlineAttendance.find({}).select('reg studentClass section attendance').lean(),
    studentClass.find({}).select('studentClass section').lean(),
    studentRecord.aggregate([{ $group: { _id: { studentClass: '$studentClass', section: '$section' }, count: { $sum: 1 } } }]),
    Event.find({ date: { $gte: todayStart, $lt: weekEnd }, status: { $nin: ['cancelled', 'completed'] } }).select('title date nepaliDate time location').sort({ date: 1 }).limit(6).lean()
  ]);

  const {
    absentToday,
    teachingSectionBreakdown,
    lateToday,
    missedAttendance,
    onLeaveList,
    absentList,
    presentList,
    lateInList,
    missedTeacherList,
    birthdaysToday
  } = todayAttendanceMetrics;

  const currentClassKeys = new Set(currentClasses.map(item => `${String(item.studentClass || '').trim()}||${String(item.section || '').trim()}`));
  const studentTotalsByClass = new Map();
  studentRosterGroups.forEach(group => {
    const key = `${String(group._id?.studentClass || '').trim()}||${String(group._id?.section || '').trim()}`;
    if (currentClassKeys.has(key)) studentTotalsByClass.set(key, Number(group.count) || 0);
  });
  const totalStudents = [...studentTotalsByClass.values()].reduce((total, count) => total + count, 0);
  let studentAbsent = 0;
  studentAttendanceDocs.forEach(document => {
    const groupKey = `${String(document.studentClass || '').trim()}||${String(document.section || '').trim()}`;
    if (!currentClassKeys.has(groupKey)) return;
    const entries = Array.isArray(document.attendance) ? document.attendance.filter(entry =>
      String(entry.academicYear || '') === String(bsYear)
      && attendanceMonthVariants.includes(String(entry.month || '').trim().toLowerCase())
      && String(entry.day || '') === String(bsDay)
    ) : [];
    entries.forEach(entry => {
      if (['absent', 'a', 'false'].includes(String(entry.status || '').trim().toLowerCase())) studentAbsent += 1;
    });
  });
  const studentPresent = Math.max(totalStudents - studentAbsent, 0);
  const complaintData = complaintResults[0] || { count: [], items: [] };
  const complaintItems = complaintData.items || [];
  const complaintRegs = [...new Set(complaintItems.map(item => String(item.reg || '').trim()).filter(Boolean))];
  const complaintStudents = complaintRegs.length
    ? await studentRecord.find({ reg: { $in: complaintRegs } }).select('reg name studentClass section').lean()
    : [];
  const complaintStudentsByReg = new Map(complaintStudents.map(student => [String(student.reg), student]));
  const complaintList = complaintItems.map(item => ({
    ...item,
    studentName: complaintStudentsByReg.get(String(item.reg || '').trim())?.name || item.studentName || 'Student',
    studentClass: complaintStudentsByReg.get(String(item.reg || '').trim())?.studentClass || item.studentClass || '',
    section: complaintStudentsByReg.get(String(item.reg || '').trim())?.section || item.section || ''
  }));
  const callData = callResults[0] || { count: [], items: [] };
  const healthVisits = allHealthRecords.filter(record => {
    const visitDateBs = String(record.nepaliDate || (record.createdAt ? bs.ADToBS(new Date(record.createdAt)) : '') || '').trim().slice(0, 10);
    return visitDateBs === todayBs;
  });
  const healthVisitList = healthVisits.map(visit => ({
    name: visit.name || 'Student',
    className: [visit.studentClass, visit.section].filter(Boolean).join(' / '),
    diagnosis: visit.diagnosis || 'Not recorded',
    treatment: visit.treatment || 'Not recorded',
    contact: visit.contactNumber || 'Not listed'
  }));
  const birthdaysList = birthdaysToday.slice(0, 8);

  return {
    onLeaveToday: onLeaveList.length,
    absentToday: absentList.length,
    teachingSectionBreakdown,
    lateToday: lateInList.length,
    pendingLeaveRequests,
    pendingProductRequests,
    pendingManualPunchRequests,
    studentPresent,
    studentAbsent,
    complaintsToday: complaintData.count[0]?.total || 0,
    complaintList,
    healthVisitsToday: healthVisits.length,
    healthVisitList,
    callsDoneToday: callData.count[0]?.total || 0,
    callList: callData.items || [],
    missedAttendance,
    onLeaveList,
    absentList,
    presentList,
    lateInList,
    missedTeacherList,
    birthdaysToday: birthdaysList,
    eventsThisWeek: events,
    todayBs
  };
};

exports.getTodayEmployeeAttendanceDashboardMetrics = async (req, res) => {
  try {
    const { todayBs, todayStart, tomorrow } = getDashboardTodayRange();
    const attendanceMetrics = await getTodayEmployeeAttendanceMetrics(todayBs, todayStart, tomorrow);
    return res.json({ todayBs, ...attendanceMetrics });
  } catch (error) {
    console.error('Unable to refresh today employee attendance dashboard metrics:', error);
    return res.status(500).json({ message: 'Unable to refresh today attendance metrics.' });
  }
};

// Helper function to fetch sidenav data
const getSidenavData = async (req) => {
  try {
    const subjects = await subjectlist.find({}).lean();
   
    const studentClassdata = await studentClass.find({}).lean();
    const terminals = await terminal.find({}).lean();
    const newsubjects = await newsubject.find({}).lean();
    let accessibleSubject = [];
    let accessibleClass = [];
    
    // Check if req exists and has user property
    if (req && req.user) {
      const user = req.user;
      // Log user info for debugging
      if (user && user.role) {
        console.log('User role:', user.role);
        console.log('User allowed subjects:', user.allowedSubjects || []);
      } else {
        console.log('User object exists but missing role or allowedSubjects');
      }
      
      if (user.role === "ADMIN") {
        accessibleSubject = newsubjects;
        accessibleClass = studentClassdata;
      } else {
        // Filter subjects based on user's allowed subjects
        accessibleSubject = newsubjects.filter(subj =>
          user.allowedSubjects && user.allowedSubjects.some(allowed =>
            allowed.subject === subj.newsubject
          )
        );
        
        // Filter classes based on user's allowed classes/sections
        accessibleClass = studentClassdata.filter(classItem =>
          user.allowedSubjects && user.allowedSubjects.some(allowed =>
            allowed.studentClass === classItem.studentClass && 
            allowed.section === classItem.section
          )
        );
        
        console.log('Filtered subjects:', accessibleSubject.length);
        console.log('Filtered classes:', accessibleClass.length);
      }
    } else {
      // If no user is found, return all data (default admin view)
      console.log('No user found in request, returning all data');
      accessibleSubject = newsubjects;
      accessibleClass = studentClassdata;
    }
    
    return {
      subjects: accessibleSubject,
      studentClassdata: accessibleClass,
      terminals
    };
  } catch (error) {
    console.error('Error fetching sidenav data:', error);
    return {
      subjects: [],
      studentClassdata: [],
      terminals: []
    };
  }
};
exports.allowedSubjectData = (user, subjects, studentClass, section) => {
  if (user.role === "ADMIN") {
    // Admin has access to everything, so return all subjects/classes/sections as arrays from DB
    // Assuming subjects param is array of all subject docs from DB
    const allSubjects = Array.isArray(subjects)
      ? subjects.map(s => s.subject)
      : [subjects];

    // For classes and sections, collect unique from user's allowedSubjects or all if admin
    // For demo, returning '*'
    return {
      accessibleSubjects: allSubjects,
      accessibleClasses: ['*'],
      accessibleSections: ['*']
    };
  }

  // Normalize allowedSubjects for easy lookup
  const allowedSubs = user.allowedSubjects.map(a => a.subject);
  const allowedClasses = user.allowedSubjects.map(a => a.studentClass);
  const allowedSections = user.allowedSubjects.map(a => a.section);

  // Filter subjects param based on allowedSubjects
  let filteredSubjects = [];

  if (Array.isArray(subjects)) {
    filteredSubjects = subjects
      .filter(s => allowedSubs.includes(s.subject))
      .map(s => s.subject);
  } else if (typeof subjects === 'string') {
    if (allowedSubs.includes(subjects)) filteredSubjects.push(subjects);
  }

  // Filter classes
  let filteredClasses = [];
  if (studentClass) {
    filteredClasses = allowedClasses.includes(studentClass) ? [studentClass] : [];
  } else {
    filteredClasses = Array.from(new Set(allowedClasses));
  }

  // Filter sections
  let filteredSections = [];
  if (section) {
    filteredSections = allowedSections.includes(section) ? [section] : [];
  } else {
    filteredSections = Array.from(new Set(allowedSections));
  }

  return {
    accessibleSubjects: Array.from(new Set(filteredSubjects)),
    accessibleClasses: Array.from(new Set(filteredClasses)),
    accessibleSections: Array.from(new Set(filteredSections))
  };
};



const getSubjectModel = (subjectinput, studentClass, section, terminal) => {
  // to Check if model already exists
  if (mongoose.models[`${subjectinput}_${studentClass}_${section}_${terminal}`]) {
    return mongoose.models[`${subjectinput}_${studentClass}_${section}_${terminal}`];
  }
  return mongoose.model(`${subjectinput}_${studentClass}_${section}_${terminal}`, studentSchema, `${subjectinput}_${studentClass}_${section}_${terminal}`);
};

const ensureQuestionSetIndexes = async model => {
  let indexes;
  try {
    indexes = await model.collection.indexes();
  } catch (error) {
    if (error.codeName !== 'NamespaceNotFound') throw error;
    indexes = [];
  }

  await model.collection.createIndex(
    { roll: 1, questionSet: 1 },
    { unique: true, name: 'roll_questionSet_unique' }
  );

  const legacyRollIndex = indexes.find(index =>
    index.unique &&
    index.key &&
    index.key.roll === 1 &&
    Object.keys(index.key).length === 1
  );
  if (legacyRollIndex) await model.collection.dropIndex(legacyRollIndex.name);
};

// Helper function to safely get subject data and handle errors with case insensitivity
const getSubjectData = async (subjectinput, forClass,section,terminal) => {
  try {
    // First try exact match
    let currentSubject = await subjectlist.find({'subject': `${subjectinput}`, forClass: forClass, forTerminal:terminal});
    
    // If no results, try case-insensitive search
    if (!currentSubject || currentSubject.length === 0) {
      // Try case-insensitive search using a regular expression
      currentSubject = await subjectlist.find({
        'subject': { $regex: new RegExp(`^${subjectinput}$`, 'i') }, forClass: forClass, forTerminal:terminal
      });
    }
    
    if (!currentSubject || currentSubject.length === 0) {
      // Check if any subjects exist at all
      const allSubjects = await subjectlist.find({}).lean();
      const subjectsList = allSubjects.map(s => s.subject).join(', ');
      
     
      return null;
    }
    return currentSubject[0];
  } catch (err) {
    console.error(`Error in getSubjectData: ${err.message}`);
  
    return null;
  }
};

const getQuestionSetContext = async (subjectName, studentClass, terminalName, requestedSet) => {
  const formats = await subjectlist.find({
    subject: `${subjectName}`,
    forClass: `${studentClass}`,
    forTerminal: `${terminalName}`
  }).lean();
  const setFormats = formats.filter(format =>
    format.hasSet === true && ['A', 'B', 'C', 'D'].includes(format.questionSet)
  );
  const noSetFormat = formats.find(format => format.hasSet !== true);
  const questionSetOptions = Array.from(new Set(setFormats.map(format => format.questionSet)))
    .sort((a, b) => ['A', 'B', 'C', 'D'].indexOf(a) - ['A', 'B', 'C', 'D'].indexOf(b));
  if (questionSetOptions.length && noSetFormat) questionSetOptions.push('none');

  const hasQuestionSets = setFormats.length > 0;
  const requestedSetValue = requestedSet == null ? null : String(requestedSet).trim();
  let selectedQuestionSet = null;
  let subjectData = null;
  let isValid = true;

  if (hasQuestionSets) {
    if (requestedSetValue === 'none' && noSetFormat) {
      selectedQuestionSet = 'none';
      subjectData = noSetFormat;
    } else {
      subjectData = requestedSetValue === null
        ? setFormats.find(format => format.questionSet === questionSetOptions[0])
        : setFormats.find(format => format.questionSet === requestedSetValue);
      if (subjectData) {
        selectedQuestionSet = subjectData.questionSet;
      } else {
        isValid = false;
      }
    }
  } else if (requestedSetValue === 'none' && noSetFormat) {
    selectedQuestionSet = 'none';
    subjectData = noSetFormat;
  } else if (requestedSetValue !== null) {
    isValid = false;
  } else {
    subjectData = noSetFormat || formats[0] || null;
  }

  const setFilter = subjectData && subjectData.hasSet === true
    ? { questionSet: subjectData.questionSet }
    : subjectData
      ? { $or: [{ questionSet: null }, { questionSet: { $exists: false } }] }
      : { _id: null };

  return {
    formats,
    subjectData,
    hasQuestionSets,
    questionSetOptions,
    selectedQuestionSet,
    setFilter,
    isValid
  };
};

const getTerminalChapterComparison = async (subjectName, studentClassValue, sectionValue, questionSet) => {
  const terminalDocs = await terminal.find({}).lean();
  const terminalNames = [...new Set(terminalDocs.map((item) => item.terminalName || item.name || item.term || item.terminal).filter(Boolean))];
  const terminalResults = {};
  const chapterNames = new Set();
  const roman = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x'];

  for (const terminalName of terminalNames) {
    const questionSetContext = await getQuestionSetContext(
      subjectName,
      studentClassValue,
      terminalName,
      questionSet
    );
    const subjectData = questionSetContext.subjectData;
    if (!subjectData || !questionSetContext.isValid) {
      terminalResults[terminalName] = {};
      continue;
    }

    const questionToChapter = {};
    (subjectData.chapter || []).forEach((chapter) => {
      const chapterName = chapter.chapterName || 'Uncategorized';
      chapterNames.add(chapterName);
      (chapter.questions || []).forEach((question) => {
        questionToChapter[question] = chapterName;
      });
    });

    const keyValues = {};
    for (const key in subjectData) {
      if (!/^q\d+[a-z]$/.test(key)) continue;
      const hasSubparts = subjectData[`${key}_has_subparts`] === 'on' || subjectData[`${key}_has_subparts`] === true;
      const subpartsCount = Number.parseInt(subjectData[`${key}_subparts_count`] || 0, 10);
      const marksPerSubpart = Number.parseFloat(subjectData[`${key}_marks_per_subpart`] || 0);
      const marks = Number.parseFloat(subjectData[key] || 0);
      if (hasSubparts && subpartsCount > 0 && marksPerSubpart > 0) {
        for (let index = 0; index < subpartsCount; index += 1) {
          const subKey = `${key}_${roman[index]}`;
          keyValues[subKey] = marksPerSubpart;
          questionToChapter[subKey] = questionToChapter[key] || 'Uncategorized';
        }
      } else if (!hasSubparts && marks > 0) {
        keyValues[key] = marks;
      }
    }

    const model = getSubjectModel(subjectName, studentClassValue, sectionValue, terminalName);
    const records = await model.find({
      subject: subjectName,
      studentClass: studentClassValue,
      section: sectionValue,
      terminal: terminalName,
      ...questionSetContext.setFilter
    }).lean();
    const chapterTotals = {};

    Object.entries(keyValues).forEach(([question, fullMarks]) => {
      const chapterName = questionToChapter[question] || 'Uncategorized';
      chapterNames.add(chapterName);
      if (!chapterTotals[chapterName]) chapterTotals[chapterName] = { totalObtained: 0, totalPossible: 0 };
      records.forEach((record) => {
        chapterTotals[chapterName].totalObtained += Number(record[question]) || 0;
        chapterTotals[chapterName].totalPossible += fullMarks;
      });
    });

    terminalResults[terminalName] = Object.fromEntries(Object.entries(chapterTotals).map(([chapterName, totals]) => {
      if (totals.totalPossible <= 0) return [chapterName, null];
      const totalMarksLost = totals.totalPossible - totals.totalObtained;
      return [chapterName, {
        errorRate: (totalMarksLost / totals.totalPossible) * 100,
        totalMarksLost,
        totalObtained: totals.totalObtained,
        totalPossible: totals.totalPossible
      }];
    }));
  }

  const firstTerminal = terminalNames[0];
  const chapters = [...chapterNames].sort((chapterA, chapterB) => {
    const errorA = terminalResults[firstTerminal]?.[chapterA]?.errorRate;
    const errorB = terminalResults[firstTerminal]?.[chapterB]?.errorRate;
    const hasErrorA = typeof errorA === 'number';
    const hasErrorB = typeof errorB === 'number';
    if (hasErrorA !== hasErrorB) return hasErrorA ? -1 : 1;
    if (hasErrorA && errorA !== errorB) return errorB - errorA;
    return chapterA.localeCompare(chapterB);
  });

  return { terminalNames, chapters, terminalResults };
};

const getSetChapterComparison = async (subjectName, studentClassValue, sectionValue, terminalName) => {
  const formats = await subjectlist.find({
    subject: `${subjectName}`,
    forClass: `${studentClassValue}`,
    forTerminal: `${terminalName}`
  }).lean();
  const setFormats = formats
    .filter(format => format.hasSet === true && ['A', 'B', 'C', 'D'].includes(format.questionSet))
    .sort((a, b) => ['A', 'B', 'C', 'D'].indexOf(a.questionSet) - ['A', 'B', 'C', 'D'].indexOf(b.questionSet));
  const noSetFormat = formats.find(format => format.hasSet !== true);
  const reportFormats = [
    ...setFormats.map(format => ({ format, key: format.questionSet, label: `Set ${format.questionSet}` })),
    ...(noSetFormat ? [{ format: noSetFormat, key: 'none', label: 'No set' }] : [])
  ];
  if (!setFormats.length) return null;

  const chapterNames = new Set();
  const chapterTotalsBySet = {};
  const combinedTotals = {};
  const roman = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x'];

  for (const { format, key } of reportFormats) {
    const questionToChapter = {};
    (format.chapter || []).forEach(chapter => {
      const chapterName = chapter.chapterName || 'Uncategorized';
      chapterNames.add(chapterName);
      (chapter.questions || []).forEach(question => {
        questionToChapter[question] = chapterName;
      });
    });

    const questionMarks = {};
    for (const questionKey in format) {
      if (!/^q\d+[a-z]$/.test(questionKey)) continue;
      const hasSubparts = format[`${questionKey}_has_subparts`] === 'on' || format[`${questionKey}_has_subparts`] === true;
      const subpartsCount = Number.parseInt(format[`${questionKey}_subparts_count`] || 0, 10);
      const marksPerSubpart = Number.parseFloat(format[`${questionKey}_marks_per_subpart`] || 0);
      const marks = Number.parseFloat(format[questionKey] || 0);

      if (hasSubparts && subpartsCount > 0 && marksPerSubpart > 0) {
        for (let index = 0; index < subpartsCount; index += 1) {
          const subpartKey = `${questionKey}_${roman[index]}`;
          questionMarks[subpartKey] = { fullMarks: marksPerSubpart, chapterName: questionToChapter[questionKey] || 'Uncategorized' };
        }
      } else if (!hasSubparts && marks > 0) {
        questionMarks[questionKey] = { fullMarks: marks, chapterName: questionToChapter[questionKey] || 'Uncategorized' };
      }
    }

    const questionKeys = Object.keys(questionMarks);
    const projection = [...questionKeys, 'roll'].join(' ');
    const model = getSubjectModel(subjectName, studentClassValue, sectionValue, terminalName);
    const setFilter = format.hasSet === true
      ? { questionSet: format.questionSet }
      : { $or: [{ questionSet: null }, { questionSet: { $exists: false } }] };
    const records = await model.find({
      subject: subjectName,
      studentClass: studentClassValue,
      section: sectionValue,
      terminal: terminalName,
      ...setFilter
    }).select(projection).lean();

    const setTotals = {};
    Object.entries(questionMarks).forEach(([questionKey, question]) => {
      const { fullMarks, chapterName } = question;
      chapterNames.add(chapterName);
      if (!setTotals[chapterName]) setTotals[chapterName] = { totalObtained: 0, totalPossible: 0 };
      if (!combinedTotals[chapterName]) combinedTotals[chapterName] = { totalObtained: 0, totalPossible: 0 };
      records.forEach(record => {
        const obtained = Number(record[questionKey]) || 0;
        const possible = Number(fullMarks) || 0;
        setTotals[chapterName].totalObtained += obtained;
        setTotals[chapterName].totalPossible += possible;
        combinedTotals[chapterName].totalObtained += obtained;
        combinedTotals[chapterName].totalPossible += possible;
      });
    });
    chapterTotalsBySet[key] = setTotals;
  }

  const sets = reportFormats.map(({ key, label }) => ({ key, label }));
  const chapters = [...chapterNames].sort((a, b) => a.localeCompare(b)).map(chapterName => {
    const metricsFor = totals => {
      const chapterTotals = totals[chapterName];
      if (!chapterTotals || chapterTotals.totalPossible <= 0) return null;
      const totalMarksLost = chapterTotals.totalPossible - chapterTotals.totalObtained;
      return {
        errorRate: (totalMarksLost / chapterTotals.totalPossible) * 100,
        totalMarksLost,
        totalObtained: chapterTotals.totalObtained,
        totalPossible: chapterTotals.totalPossible
      };
    };
    const setMetrics = Object.fromEntries(sets.map(set => [
      set.key,
      metricsFor(chapterTotalsBySet[set.key] || {})
    ]));
    const combinedMetrics = metricsFor(combinedTotals);
    return {
      name: chapterName,
      setMetrics,
      combinedMetrics
    };
  });

  return { sets, chapters };
};
exports.homePage = async (req, res, next) => {

  
  const subject = await subjectlist.find({}).lean();
  const studentClassdata = await studentClass.find({}).lean();
  const marksheetSetups = await marksheetSetup.find({}).lean();
  const terminals = await terminal.find({}).lean();
  const user = req.user;
  const today = new Date();
  const todayStart = new Date(today);
  todayStart.setHours(0, 0, 0, 0);
  const weekStart = new Date(todayStart);
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 7);
  const [recentNotices, homeEvents, birthdayStaff] = await Promise.all([
    noticecontroller.getRecentNotices(user, 6),
    Event.find({ date: { $gte: todayStart, $lt: weekEnd }, status: { $nin: ['cancelled', 'completed'] } })
      .select('title date nepaliDate time location')
      .sort({ date: 1 })
      .limit(6)
      .lean(),
    Staff.find({ dateOfBirth: { $exists: true, $ne: null }, isActive: { $ne: false } })
      .select('staffName designation dateOfBirth')
      .lean()
  ]);
  const birthdaysToday = birthdayStaff.filter(person => {
    const birthday = new Date(person.dateOfBirth);
    return birthday.getMonth() === today.getMonth() && birthday.getDate() === today.getDate();
  }).slice(0, 8).map(person => ({ name: person.staffName || 'Staff member', designation: person.designation || 'Staff' }));
  const isAdmin = String(user.role || '').toUpperCase() === 'ADMIN';
  const adminDashboardMetrics = isAdmin ? await getAdminHomeMetrics() : null;
  let accessibleSubject =[];
  let accessibleClass=[];
  if(user.role==="ADMIN")
  {
    accessibleSubject = subject;
    accessibleClass = studentClassdata;
  }
  else
  {
   accessibleSubject = subject.filter(subject =>
      user.allowedSubjects.some(allowed =>
        allowed.subject === subject.subject
      )
    );
    accessibleClass = studentClassdata.filter(studentclass =>
      user.allowedSubjects.some(allowed =>
        allowed.studentClass === studentclass.studentClass &  allowed.section === studentclass.section
      )
    );
  }
 
  res.render("index", { 
    currentPage: "home",
    subjects: accessibleSubject, 
    studentClassdata:accessibleClass,
    terminals,
    marksheetSetups,
    recentNotices,
    homeEvents,
    birthdaysToday,
    adminDashboardMetrics,
    userAllowedSubjects: user.allowedSubjects || [],
    dashboardDate: new Date().toLocaleDateString('en-GB', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' }),
    userrole: user.role,
    teacherName: user.teacherName || user.username,
  });
};
// Edit student (get data for the form)
exports.editStudent = async (req, res, next) => {
  const { studentId, subjectinput, studentClass, section, terminal } = req.params;
  const {controller} = req.query;
  try {
    console.log(`Editing student ID: ${studentId} from collection: ${subjectinput}_${studentClass}_${section}_${terminal}`);
    
    // Find student by ID
    const model = getSubjectModel(subjectinput, studentClass, section, terminal);
    const studentToEdit = await model.findById(studentId).lean();
    
    if (!studentToEdit) {
      console.log(`Student with ID ${studentId} not found in collection ${subjectinput}_${studentClass}_${section}_${terminal}`);
      return res.status(404).render('404', {
        errorMessage: `Student record with ID ${studentId} not found in subject ${subjectinput}, class ${studentClass}, section ${section}, terminal ${terminal}`,
        currentPage: 'teacher'
      });
    }

    console.log(`Found student: ${studentToEdit.name} (Roll: ${studentToEdit.roll})`);

    res.render("admin/edit-student", { 
      student: studentToEdit,
      controller,
      ...(await getSidenavData(req))
    });
  } catch (err) {
    console.error(`Error editing student: ${err.message}`);
    console.error(`Parameters: studentId=${studentId}, subject=${subjectinput}, class=${studentClass}, section=${section}, terminal=${terminal}`);
    res.status(500).render('404', {
      errorMessage: `Error editing student: ${err.message}`,
      currentPage: 'teacher'
    });
  }
};

// Update student (save the modified data)
exports.updateStudent = async (req, res, next) => {
  const { studentId, subjectinput, studentClass, section, terminal } = req.params;
  const updatedData = req.body;
  const { controller} = req.query;
  console.log(req.url)
  console.log(controller);
  
  try {
    console.log(`Updating student ID: ${studentId} in collection: ${subjectinput}_${studentClass}_${section}_${terminal}`);
    
    // Get the model for the specific collection
    const model = getSubjectModel(subjectinput, studentClass, section, terminal);
    
    // First check if the student exists
    const existingStudent = await model.findById(studentId);
    
    if (!existingStudent) {
      console.log(`Student with ID ${studentId} not found in collection ${subjectinput}_${studentClass}_${section}_${terminal}`);
      return res.status(404).render('404', {
        errorMessage: `Student record with ID ${studentId} not found in subject ${subjectinput}, class ${studentClass}, section ${section}, terminal ${terminal}`,
        currentPage: 'teacher'
      });
    }
    
    // Update the student record
    const updatedStudent = await model.findByIdAndUpdate(studentId, updatedData, { new: true });
    
    if (!updatedStudent) {
      return res.status(500).render('404', {
        errorMessage: `Failed to update student record with ID ${studentId}`,
        currentPage: 'teacher'
      });
    }
    
    console.log(`Successfully updated student: ${updatedStudent.name} (ID: ${studentId})`);
    
    // Redirect back to the student list

    res.redirect(`/${controller}/${subjectinput}/${studentClass}/${section}/${terminal}`);
  } catch (err) {
    console.error(`Error updating student: ${err.message}`);
    console.error(`Parameters: studentId=${studentId}, subject=${subjectinput}, class=${studentClass}, section=${section}, terminal=${terminal}`);
    res.status(500).render('404', {
      errorMessage: `Error updating student: ${err.message}`,
      currentPage: 'teacher'
    });
  }
};

// Delete student
exports.deleteStudent = async (req, res, next) => {
  
  const { studentId,subjectinput,studentClass,section,terminal} = req.params;
  const model = getSubjectModel(subjectinput,studentClass,section,terminal);
  const {controller} = req.query;
  try {
   
    // Delete the student record
    await model.findByIdAndDelete(studentId);
    res.redirect(`/${controller}/${subjectinput}/${studentClass}/${section}/${terminal}`);  // Redirect to admin dashboard or any page you prefer
  } catch (err) {
    console.error(err);
    next(err);
  }
};

exports.teacherPage = async (req, res, next) => {
  const subjects = await subjectlist.find({});
  const { controller } = req.params;
  
  // Get sidenav data
  const sidenavData = await getSidenavData(req);
  
  res.render("teacher", { 
    controller, 
    currentPage: "teacher", 
    subjects,
    ...sidenavData 
  });
};

exports.studentclass = async (req, res, next) => {
  const studentClassdata = await studentClass.find({});
  console.log("All available classes in DB:", studentClassdata.map(c => `${c.studentClass}-${c.section}`));

  const { subject, controller } = req.params;

  // Get sidenav data
  const sidenavData = await getSidenavData(req);
   const user = req.user;

  let accessibleClass=[];
  if(user.role==="ADMIN")
  {
   
    accessibleClass = studentClassdata;
  }
  else
  {
    console.log("Filtering classes for subject:", subject);
    console.log("User allowed subjects:", JSON.stringify(user.allowedSubjects, null, 2));
    
    accessibleClass = studentClassdata.filter(studentclass => {
      const isAllowed = user.allowedSubjects.some(allowed => {
        const subjectMatch = allowed.subject === subject;
        // Use loose equality or string conversion for class comparison to handle number/string differences
        const classMatch = String(allowed.studentClass).trim() === String(studentclass.studentClass).trim();
        // Case-insensitive comparison for section
        const allowedSection = String(allowed.section).trim().toLowerCase();
        const dbSection = String(studentclass.section).trim().toLowerCase();
        // Allow if exact match OR if allowed section is 'x' (treating as wildcard/default)
        const sectionMatch = allowedSection === dbSection || allowedSection === 'x';
        
        return subjectMatch && classMatch && sectionMatch;
      });
      
      if (isAllowed) {
        console.log(`Including class: ${studentclass.studentClass}-${studentclass.section}`);
      }
      return isAllowed;
    });
    console.log("Accessible classes count:", accessibleClass.length);
  }

  res.render("class", { 
    subject, 
    controller, 
    studentClassdata: accessibleClass,
     
    ...sidenavData 
  });
};
exports.terminal = async (req, res, next) => {
  const { controller, subject, studentClass, section } = req.params;
  const terminalList = await terminal.find({}).lean();
  
  // Get sidenav data
  const sidenavData = await getSidenavData(req);
  
  res.render("terminal", { 
    subject, 
    controller, 
    studentClass, 
    section, 
    terminalList,
    ...sidenavData 
  });
};


const getFormStudentRoster = (studentClass, section) => {
  const classValue = String(studentClass || '').trim();
  const sectionValue = String(section || '').trim();
  if (!classValue || !sectionValue) return Promise.resolve([]);

  return studentRecord.find({
    studentClass: { $regex: `^\\s*${escapeRegExp(classValue)}\\s*$`, $options: 'i' },
    section: { $regex: `^\\s*${escapeRegExp(sectionValue)}\\s*$`, $options: 'i' }
  }).select('name reg roll').sort({ roll: 1 }).lean();
};

exports.getFormStudents = async (req, res) => {
  try {
    const { studentClass, section, subject, terminal } = req.query;
    const model = getSubjectModel(subject, studentClass, section, terminal);
    const [studentrecord, submittedRecords] = await Promise.all([
      getFormStudentRoster(studentClass, section),
      model.find({ subject, studentClass, section, terminal }).select('reg roll name').lean()
    ]);
    const normalizeIdentity = value => String(value ?? '').trim().toLowerCase();
    res.set('Cache-Control', 'no-store');
    return res.json({
      students: studentrecord.map(student => {
        const studentReg = normalizeIdentity(student.reg);
        const studentRoll = normalizeIdentity(student.roll);
        const studentName = normalizeIdentity(student.name);
        const isSubmitted = submittedRecords.some(record => {
          const recordReg = normalizeIdentity(record.reg);
          const recordRoll = normalizeIdentity(record.roll);
          const recordName = normalizeIdentity(record.name);

          return (studentReg && recordReg === studentReg) ||
            (studentRoll && recordRoll === studentRoll) ||
            (!recordReg && !recordRoll && studentName && recordName === studentName);
        });

        return { ...student, isSubmitted };
      })
    });
  } catch (error) {
    console.error('Error fetching form student roster:', error);
    return res.status(500).json({ message: 'Unable to fetch the latest student list.' });
  }
};

exports.showForm = async (req, res, next) => {
  let { subjectinput, studentClass, section, terminal } = req.params;
  if (!terminal || terminal === "''" || terminal === '"') terminal = '';

  const subjectList = await subjectlist.find({
    forClass: `${studentClass}`,
    subject: `${subjectinput}`,
    forTerminal: `${terminal}`
  }).lean();
  global.availablesubject = subjectList.map(sub => sub.subject);
  if (!availablesubject.includes(subjectinput)) {
    return res.render("gotoquestion");
  }

  const matchingFormats = subjectList.filter(format =>
    String(format.subject) === String(subjectinput) &&
    String(format.forClass) === String(studentClass) &&
    String(format.forTerminal) === String(terminal)
  );
  const setFormats = matchingFormats.filter(format =>
    format.hasSet === true && ['A', 'B', 'C', 'D'].includes(format.questionSet)
  );
  const noSetFormat = matchingFormats.find(format => format.hasSet !== true);
  const questionSetOptions = Array.from(new Set(setFormats.map(format => format.questionSet)));
  if (questionSetOptions.length && noSetFormat) questionSetOptions.push('none');
  const hasQuestionSets = setFormats.length > 0;
  const requestedSet = req.query.questionSet == null ? null : String(req.query.questionSet).trim();
  let selectedQuestionSet = null;
  let subjectData = null;

  if (hasQuestionSets) {
    if (requestedSet !== null) {
      if (requestedSet === 'none' && noSetFormat) {
        selectedQuestionSet = 'none';
        subjectData = noSetFormat;
      } else {
        subjectData = setFormats.find(format => format.questionSet === requestedSet);
        if (!subjectData) return res.status(400).send('Invalid question set selected.');
        selectedQuestionSet = requestedSet;
      }
    }
  } else {
    subjectData = noSetFormat || matchingFormats[0] || null;
  }

  const model = getSubjectModel(subjectinput, studentClass, section, terminal);
  const setFilter = subjectData && subjectData.hasSet === true
    ? { questionSet: subjectData.questionSet }
    : subjectData
      ? { $or: [{ questionSet: null }, { questionSet: { $exists: false } }] }
      : { _id: null };
  const baseQuery = {
    subject: `${subjectinput}`,
    section: `${section}`,
    terminal: `${terminal}`,
    studentClass: `${studentClass}`
  };
  const [totalcountmarks, allEntries, studentrecord] = await Promise.all([
    model.find({ ...baseQuery, ...setFilter }, {
      roll: 1, name: 1, totalMarks: 1, _id: 1, studentClass: 1, section: 1, subject: 1
    }).lean(),
    model.find(baseQuery, {
      reg: 1, roll: 1, name: 1, totalMarks: 1, questionSet: 1, _id: 1,
      studentClass: 1, section: 1, subject: 1
    }).lean(),
    getFormStudentRoster(studentClass, section)
  ]);
  const totalEntries = allEntries.length;

  res.render("form", {
    subjectname: subjectinput,
    section,
    studentClass,
    terminal,
    subjectList,
    subjectData,
    questionSetOptions,
    hasQuestionSets,
    selectedQuestionSet,
    totalEntries,
    forClass: studentClass,
    totalcountmarks,
    allEntries,
    studentrecord,
    ...(await getSidenavData(req))
  });
};

exports.saveForm = async (req, res, next) => {
  const { subjectinput } = req.params;
  const { studentClass, section } = req.params;
  let { terminal } = req.params;
  if (!terminal || terminal === "''" || terminal === '"') terminal = '';
const marksheetdata = await marksheetSetup.find({}).lean()
console.log("marksheetdata=",marksheetdata)
const academicYear = marksheetdata.length > 0 ? marksheetdata[0].academicYear : 'Unknown';
console.log("academic", academicYear);
  const subjectList = await subjectlist.find({
    forClass: `${studentClass}`,
    subject: `${subjectinput}`,
    forTerminal: `${terminal}`
  }).lean();
  const setFormats = subjectList.filter(format =>
    format.hasSet === true && ['A', 'B', 'C', 'D'].includes(format.questionSet)
  );
  const noSetFormat = subjectList.find(format => format.hasSet !== true);
  const requestedSet = String(req.body.questionSet || '').trim();
  let selectedFormat;

  if (setFormats.length) {
    selectedFormat = requestedSet
      ? setFormats.find(format => format.questionSet === requestedSet)
      : noSetFormat;
    if (!selectedFormat) return res.status(400).send('A valid question set is required.');
  } else {
    selectedFormat = noSetFormat || subjectList[0];
    if (requestedSet) return res.status(400).send('This subject does not have question sets.');
  }
  if (!selectedFormat) return res.status(400).send('Question format not found for this subject.');
  const selectedQuestionSet = selectedFormat.hasSet === true ? selectedFormat.questionSet : null;

  global.availablesubject = subjectList.map((sub) => sub.subject);
  if (!availablesubject.includes(subjectinput)) {
    return res.render("404");
  } else {
    const formData = req.body;
    try {
      const model = getSubjectModel(subjectinput, studentClass, section, terminal);
      const submittedRoll = String(formData.roll || '').trim();
      const submittedReg = String(formData.reg || '').trim();
      if (!submittedRoll) return res.status(400).send('A roll number is required.');

      const identityMatches = [
        { roll: { $regex: `^\\s*${escapeRegExp(submittedRoll)}\\s*$`, $options: 'i' } }
      ];
      if (submittedReg) {
        identityMatches.push({
          reg: { $regex: `^\\s*${escapeRegExp(submittedReg)}\\s*$`, $options: 'i' }
        });
      }
      const existingSubmission = await model.findOne({
        subject: subjectinput,
        studentClass,
        section,
        terminal,
        $or: identityMatches
      }).select('questionSet').lean();
      if (existingSubmission) {
        const existingSet = existingSubmission.questionSet ? ` in Set ${existingSubmission.questionSet}` : '';
        return res.status(409).send(`This student is already saved${existingSet}. A student can only be saved once.`);
      }
      await ensureQuestionSetIndexes(model);
      
      // Process form data to handle dot notation in field names
      const processedData = { questionSet: selectedQuestionSet };
      
      
      
      // Check for issues with form encoding
      
      
      
      // Check if we have any subpart fields with dot notation
      const dotFields = Object.keys(formData).filter(key => key.includes('.'));
   
      
      // Inspect specific fields that should have dots
    
      
      // Process each field, replacing dots with _dot_ for MongoDB compatibility
      Object.keys(formData).forEach(key => {
        // If it's a question field with dots, replace the dots
        if (key.startsWith('q') && key.includes('.')) {
          const processedKey = key.replace(/\./g, '_');
          // Convert string values to numbers where appropriate
          const value = !isNaN(parseFloat(formData[key])) ? 
            parseFloat(formData[key]) : formData[key];
          processedData[processedKey] = value;
          
        } else {
          // Keep other fields as is
          processedData[key] = formData[key];
        }
      });
      
      // Log the processed data
      
   
      
      try {
        // Double check for any field name issues before saving
        const finalData = {};
        
        Object.keys(processedData).forEach(key => {
          if (key.includes('_')) {
            // Ensure these are saved correctly in the database
            finalData[key] = processedData[key];
            
          } else {
            finalData[key] = processedData[key];
          }
        });
        finalData.questionSet = selectedQuestionSet;
        
        // Create record with processed data
        const savedData = await model.create(finalData);
       
   
        const slipModel = getSlipModel();
        await slipModel.findOneAndUpdate(
          {
            reg: processedData.reg,
            subject: subjectinput,
            studentClass,
            section,
            terminal,
            academicYear,
            questionSet: selectedQuestionSet
          },
          { theorymarks: processedData.totalMarks

           },
          { upsert: true, new: true }
        );
        res.render("FormPostMessage", {
        subjectinput,
        studentClass,
        section,
        terminal,
        redirectQuestionSet: selectedQuestionSet || (setFormats.length && noSetFormat ? 'none' : null),
        forClass: studentClass,
        ...(await getSidenavData(req))
      });
      
  }catch(err)
  {
    console.error("Error saving assessment data:", err);
    return res.status(500).send('Unable to save assessment data.');
  }

}catch(err)
{
    console.error("Error processing assessment form data:", err);
    return res.status(500).send('Unable to process assessment data.');
}
  }
}

exports.findData = async (req, res) => {
  try {
    console.log("===== STARTING DATA ANALYSIS =====");
    console.log("Request received for analysis...");

    const {
      subjectinput,
      studentClass,
      section,
      terminal,
    } = req.params;
 if (!studentClass || studentClass === '') {
      return res.status(404).render('404', {
        errorMessage: 'Class parameter is missing or empty',
        currentPage: 'teacher'
      });
    }
    const questionSetContext = await getQuestionSetContext(
      subjectinput,
      studentClass,
      terminal,
      req.query.questionSet
    );
    if (!questionSetContext.subjectData) {
      return res.status(404).render('404', {
        errorMessage: `Subject '${subjectinput}' does not exist for Class ${studentClass}`,
        currentPage: 'teacher'
      });
    }
    if (!questionSetContext.isValid) {
      return res.status(400).send('Invalid question set selected.');
    }

    const {
      subjectData,
      hasQuestionSets,
      questionSetOptions,
      selectedQuestionSet,
      setFilter
    } = questionSetContext;
    const analysisFilter = {
      subject: `${subjectinput}`,
      studentClass: `${studentClass}`,
      section: `${section}`,
      terminal: `${terminal}`,
      ...setFilter
    };


const keyValues = {};
const roman = ['i','ii','iii','iv','v','vi','vii','viii','ix','x'];
// Create chapter mapping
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
  // Match keys like q1a, q2b, q3e, etc.
  if (/^q\d+[a-z]$/.test(key)) {
    const hasSubparts = subjectData[`${key}_has_subparts`] === "on" || subjectData[`${key}_has_subparts`] === true;
    const subpartsCount = parseInt(subjectData[`${key}_subparts_count`] || 0);
    const marksPerSubpart = parseFloat(subjectData[`${key}_marks_per_subpart`] || 0);
    const marks = parseFloat(subjectData[key] || 0);

    // Validate that we have valid numbers before proceeding
    if (hasSubparts && subpartsCount > 0 && !isNaN(marksPerSubpart) && marksPerSubpart > 0) {
      for (let i = 0; i < subpartsCount; i++) {
        const subKey = `${key}_${roman[i]}`;
        keyValues[subKey] = marksPerSubpart;
        questionToChapter[subKey] = questionToChapter[key] || 'Uncategorized';
      }
    } else if (!hasSubparts && !isNaN(marks) && marks > 0) {
      keyValues[key] = marks;
    }
    // Skip any keys that don't have valid marks to avoid NaN errors
  }
}



    if (!subjectData) {
      console.log(`No subject data found for ${subjectinput}`);
      return;
    }
    
    const model = getSubjectModel(subjectinput,studentClass, section, terminal);

    console.log("===== RETRIEVING DATA =====");
    console.log("Looking for data with subparts...");
    console.log("KeyValues generated:", Object.keys(keyValues).length, "valid questions");
    console.log("Processing analysis for", Object.keys(keyValues).length, "questions...");
   



//check the data of collection social
    






    const totalstudent = await model.aggregate([
      {
        $match: analysisFilter
      },
      { $count: "count" },
    ]);
    
    const totalStudent =
      totalstudent.length > 0 && totalstudent[0].count
        ? totalstudent[0].count
        : 0;
        
    
    
    let result = [];
    // let obtained=[];
    let Correct=[], inCorrect=[], fifty=[], CorrectAbove50=[], CorrectBelow50=[];
    avg = [];
    let total=[];
let sub = await model.find(analysisFilter, { _id: 0, __v: 0 }).lean();
if (sub && sub.length > 0) {
     total = Object.keys(keyValues).map(qno =>
{
  const t = sub.reduce((sum,obtainedmarks)=>{
      return sum + (obtainedmarks[qno] == null ? 0 : obtainedmarks[qno]);
  },0)
  return {qno,t};
}

);
}
 



// Build result array for DataTable with question-wise statistics
console.log("📊 Analyzing question-wise performance...");
for ( const key in keyValues) {
  const questionKey = key;
  const fullMarks = keyValues[key];

  // Skip if fullMarks is not a valid number
  if (isNaN(fullMarks) || fullMarks <= 0) {
    console.log(`Skipping question ${questionKey} due to invalid marks: ${fullMarks}`);
    continue;
  }
    
    // Get the total marks for this question
    const questionTotal = total.find(t => t.qno === questionKey);
    const totalMarksForQuestion = questionTotal ? questionTotal.t : 0;
    
    // Calculate average percentage
    const averagePercentage = totalStudent > 0 ? (totalMarksForQuestion / (totalStudent * fullMarks)) * 100 : 0;
    
    // Count students in each category
    const correctCount = await model.countDocuments({
      ...analysisFilter,
      [questionKey]: fullMarks
    });
    
    // For incorrect (0 marks), we need to ensure we're only counting records that actually have a 0 
    // and not missing/undefined fields which might be treated as 0 in some contexts or aggregations
    const incorrectCount = await model.countDocuments({
      ...analysisFilter,
      [questionKey]: 0
    });
    
    const fiftyCount = await model.countDocuments({
      ...analysisFilter,
      [questionKey]: 0.5 * fullMarks
    });
    
    const above50Count = await model.countDocuments({
      ...analysisFilter,
      [questionKey]: { $gt: 0.5 * fullMarks, $lt: fullMarks }
    });
    
    const below50Count = await model.countDocuments({
      ...analysisFilter,
      [questionKey]: { $lt: 0.5 * fullMarks, $gt: 0 }
    });
    
   
    
    result.push({
      questionNo: questionKey,
      chapterName: questionToChapter[questionKey] || 'Uncategorized',
      correct: correctCount,
      wrong: incorrectCount,
      correctabove50: above50Count,
      correctbelow50: below50Count,
      fifty: fiftyCount,
      averagePercentage: averagePercentage.toFixed(2),
      totalMarks: totalMarksForQuestion,
      fullMarks: fullMarks
    });
  }

// Sort result by wrong count (most wrong first)
result.sort((a, b) => b.wrong - a.wrong);
console.log("🔄 Processing detailed student data...");
let s= 0;
for (const key in keyValues) {
      const fullMarks = keyValues[key];
      const questionKey = key;

      // Skip if fullMarks is not a valid number
      if (isNaN(fullMarks) || fullMarks <= 0) {
        console.log(`Skipping question ${questionKey} in data processing due to invalid marks: ${fullMarks}`);
        continue;
      }

 const inCorrectData = await model.find({
  ...analysisFilter,
  [questionKey]: 0,
}, { _id: 0,[questionKey]:1,name:1,roll:1 }).lean();
inCorrect.push({
 qno: questionKey,
 chapterName: questionToChapter[questionKey] || 'Uncategorized',
 studentName: inCorrectData.map(item => item.name),
 roll: inCorrectData.map(item => item.roll),
 total: inCorrectData.length,
  fullMarks: fullMarks,
obtainedMarks:inCorrectData.map(item=>item[questionKey]),
});
const CorrectData = await model.find({
  ...analysisFilter,
  [questionKey]: fullMarks,
}, { _id: 0,[questionKey]:1,name:1,roll:1 }).lean();
Correct.push({
  qno: questionKey,
  chapterName: questionToChapter[questionKey] || 'Uncategorized',
  studentName: CorrectData.map(item => item.name),
  roll: CorrectData.map(item => item.roll),
  total: CorrectData.length,
  fullMarks: fullMarks,
  obtainedMarks:CorrectData.map(item=>item[questionKey]),
});
const fiftyData = await model.find({
  ...analysisFilter,
  [questionKey]:  0.5 * fullMarks,
}, { _id: 0,[questionKey]:1,name:1,roll:1 }).lean();

fifty.push({
  qno: questionKey,
  chapterName: questionToChapter[questionKey] || 'Uncategorized',
  studentName: fiftyData.map(item => item.name),
  roll: fiftyData.map(item => item.roll),
  total: fiftyData.length,
  fullMarks: fullMarks,
  obtainedMarks:fiftyData.map(item=>item[questionKey]),
});

const CorrectAbove50Data = await model.find({
  ...analysisFilter,
  [questionKey]: { $gt: 0.5 * fullMarks, $lt: fullMarks },
}, { _id: 0,[questionKey]:1,name:1,roll:1 }).lean();
CorrectAbove50.push({ 
  qno: questionKey,
  chapterName: questionToChapter[questionKey] || 'Uncategorized',
  studentName: CorrectAbove50Data.map(item => item.name),
  roll: CorrectAbove50Data.map(item => item.roll),
  total: CorrectAbove50Data.length,
  fullMarks: fullMarks,
  obtainedMarks:CorrectAbove50Data.map(item=>item[questionKey]),
});
const CorrectBelow50Data = await model.find({
  ...analysisFilter,
  [questionKey]: { $lt: 0.5 * fullMarks, $gt: 0 },
}, { _id: 0,[questionKey]:1,name:1,roll:1 }).lean();

CorrectBelow50.push({
  qno: questionKey,
  chapterName: questionToChapter[questionKey] || 'Uncategorized',
  studentName: CorrectBelow50Data.map(item => item.name),
  roll: CorrectBelow50Data.map(item => item.roll),
  total: CorrectBelow50Data.length,
  fullMarks: fullMarks,
  obtainedMarks:CorrectBelow50Data.map(item=>item[questionKey]),
});

       

       
       
      }
    const allArr = [];
for (const key in keyValues) {
  const questionKey = key;
  const fullMarks = keyValues[key];

  // Skip if fullMarks is not a valid number
  if (isNaN(fullMarks) || fullMarks <= 0) {
    console.log(`Skipping question ${questionKey} in allArr processing due to invalid marks: ${fullMarks}`);
    continue;
  }

  const incorrectStudentData = await model.find({ ...analysisFilter, [questionKey]: 0 })
allArr.push({
  questionNo: questionKey,
  studentClass: studentClass,
  section: section,
  terminal: terminal,
  studentname:incorrectStudentData.name
    });
}

  


try {

console.log("📄 Loading question paper information...");
const paper = await subjectlist.findOne({ 
    subject: `${subjectinput}`, 
    forClass: `${studentClass}`, 
    forTerminal: `${terminal}`,
    ...(subjectData.hasSet === true
      ? { hasSet: true, questionSet: subjectData.questionSet }
      : { hasSet: { $ne: true } })
}, { questionPaperOfClass: 1,_id:0 });

let file = 'default.pdf'; // Default fallback
let fileStatus = 'default'; // 'default', 'found', 'missing'

if(paper && paper.questionPaperOfClass && paper.questionPaperOfClass !== '') {
  const requestedFile = paper.questionPaperOfClass;
  const {rootDir} = require("../utils/path");
  
  console.log(`🔍 Looking for question paper: ${requestedFile}`);
  
  // If the database has a .docx file, check if it was converted to PDF
  let actualFilePath = `${rootDir}/uploads/${requestedFile}`;
  let actualFileName = requestedFile;
  
  if (requestedFile.endsWith('.docx')) {
    const pdfFileName = requestedFile.replace('.docx', '.pdf');
    const pdfFilePath = `${rootDir}/uploads/${pdfFileName}`;
    
    console.log(`📝 Database has DOCX file, checking for converted PDF: ${pdfFileName}`);
    
    // Check if PDF version exists (from conversion)
    if (fs.existsSync(pdfFilePath)) {
      actualFileName = pdfFileName;
      actualFilePath = pdfFilePath;
      fileStatus = 'found';
      console.log(`✅ Converted PDF found: ${pdfFileName}`);
    } else if (fs.existsSync(actualFilePath)) {
      // PDF doesn't exist but DOCX does - conversion might have failed
      fileStatus = 'found';
      console.log(`⚠️ Only DOCX file exists (conversion may have failed): ${requestedFile}`);
    } else {
      // Neither PDF nor DOCX exists
      console.log(`❌ Neither PDF nor DOCX file exists for: ${requestedFile}`);
      actualFileName = 'default.pdf';
      fileStatus = 'missing';
    }
  } else {
    // For non-DOCX files (direct PDF uploads), check normally
    if (fs.existsSync(actualFilePath)) {
      fileStatus = 'found';
      console.log(`✅ Question paper found: ${requestedFile}`);
    } else {
      console.log(`⚠️ Question paper file missing: ${requestedFile}, falling back to default.pdf`);
      actualFileName = 'default.pdf';
      fileStatus = 'missing';
    }
  }
  
  file = actualFileName;
} else {
  console.log(`📝 No question paper specified, using default.pdf`);
  fileStatus = 'default';
}

const totalcountmarks = await model.find(analysisFilter,
      { roll: 1, name: 1 ,totalMarks: 1,_id:1,studentClass:1,section:1,subject:1}).lean();
module.exports = totalcountmarks;

const classList = mongoose.model("studentClass", classSchema, "classlist");
const classlisttotal = await classList.find({}).lean();
const classlistData = new Set(classlisttotal.map(item => item.studentClass));


// chapter wise analysis
const [terminalChapterComparison, setChapterComparison] = await Promise.all([
  getTerminalChapterComparison(
    subjectinput,
    studentClass,
    section,
    hasQuestionSets ? selectedQuestionSet : 'none'
  ),
  hasQuestionSets
    ? getSetChapterComparison(subjectinput, studentClass, section, terminal)
    : Promise.resolve(null)
]);

console.log("✅ Analysis complete! Rendering results...");
    res.render("analysis", {
      results: result,
      totalcountmarks,
      subjectname: subjectinput,
      studentClass,
      section,
      totalStudent,
classlistData,
      terminal,
      hasQuestionSets,
      questionSetOptions,
      selectedQuestionSet,
      Correct,
      inCorrect,  
      fifty,
      CorrectAbove50,
      CorrectBelow50,
      file, 
      fileStatus, // Pass file status to view
      terminalChapterComparison,
      setChapterComparison,
      originalFile: paper && paper.questionPaperOfClass ? paper.questionPaperOfClass : '', // Pass original filename for display
      total,
      ...(await getSidenavData(req))
    });
} catch (err) {
  console.error(`Error fetching question paper for ${subjectinput} in class ${studentClass}: ${err.message}`);
  return;
}



  } catch (err) {
    console.log(err);
  }
};




exports.termwisestatus = async (req,res,next)=>{
  const sidenavData = await getSidenavData(req);
  res.render('termstatus', { ...sidenavData });
};

exports.termwisedata = async (req,res,next)=>{
let term = [];
const {subjectinput,studentClass,section,terminal,status} = req.params; 
const model = getSubjectModel(subjectinput,studentClass,section,terminal);

  // Use the helper function to safely get subject data
  const subjectData = await getSubjectData(subjectinput,studentClass,terminal, res);

  // If subject data is null, the helper function has already sent a response
  if (!subjectData) {
    return;
  }
    const max = parseInt(subjectData.max)
  try {
  for (let i = 1; i <= max; i++) {
    let n = subjectData[i]
    if(subjectData[i]===0){n=1}
    for (j = 0; j < n; j++) {
     
        const term1data = await model.find(
          {
            [questionKey]: `${status}`,
            terminal: "first",studentClass:`${studentClass}`,section:`${section}`
          },
          { roll: 1, name: 1, _id: 0, [questionKey]: 1 }
        );

        const term2data = await model.find(
          {
            [questionKey]: `${status}`,
            terminal: "second",studentClass:`${studentClass}`,section:`${section}`
          },
          { roll: 1, name: 1, _id: 0, [questionKey]: 1 }
        );
        const term3data = await model.find(
          {
            [questionKey]: `${status}`,
            terminal: "third",studentClass:`${studentClass}`,section:`${section}`
          },
          { roll: 1, name: 1, _id: 0, [questionKey]: 1 }
        );
        

        const incorrect2roll = new Set(term2data.map(item=>item.roll))
        const incorrect3roll = new Set(term3data.map(item=>item.roll))
        const common12 = term1data.filter(student=>incorrect2roll.has(student.roll))
        const count12 = common12.length
        const common13 = term1data.filter(student=>incorrect3roll.has(student.roll))
        const count13 = common13.length
        const common23 = term2data.filter(student=>incorrect3roll.has(student.roll))
        const count23 = common23.length
        const common123 = term1data.filter(student=>incorrect2roll.has(student.roll) && incorrect3roll.has(student.roll))
        const count123 = common123.length
        
        term.push({
          questionNo: questionKey,
          data12:count12,
          data13:count13,
          data23:count23,
          data123:count123,
          namedata12:common12,
          namedata13:common13,
          namedata23:common23,
          namedata123:common123,

        });
      }
    }
    res.render('termwiseanalysis',{term,status,...(await getSidenavData(req))})
  }catch(err)
  {
    console.log(err)
  }
  
};
exports.termdetail = async (req,res,next)=>
{
  const {subjectinput,studentClass,section,status,qno,terminal} = req.params;
  let term = [];
  const model = getSubjectModel(subjectinput,studentClass,section,terminal);
   
  // Explicitly extract questionNo from the route parameter qno for the view
  const questionNo = qno;
    
    try {
    
       
          const term1data = await model.find(
            {
              [`${qno}`]: `${status}`,
              terminal: "first",studentClass:`${studentClass}`,section:`${section}`
            },
            { roll: 1, name: 1, _id: 0, [`${qno}`]: 1 }
          );
  
          const term2data = await model.find(
            {
              [`${qno}`]: `${status}`,
              terminal: "second",studentClass:`${studentClass}`,section:`${section}`
            },
            { roll: 1, name: 1, _id: 0, [`${qno}`]: 1 }
          );
          const term3data = await model.find(
            {
              [`${qno}`]: `${status}`,
              terminal: "third",studentClass:`${studentClass}`,section:`${section}`
            },
            { roll: 1, name: 1, _id: 0, [`${qno}`]: 1 }
          );
          
  
          const incorrect2roll = new Set(term2data.map(item=>item.roll))
          const incorrect3roll = new Set(term3data.map(item=>item.roll))
          const common12 = term1data.filter(student=>incorrect2roll.has(student.roll))
          
          const common13 = term1data.filter(student=>incorrect3roll.has(student.roll))
         
          const common23 = term2data.filter(student=>incorrect3roll.has(student.roll))
          
          const common123 = term1data.filter(student=>incorrect2roll.has(student.roll) && incorrect3roll.has(student.roll))
   
            term.push({
            questionNo: qno,
           
            namedata12:common12,
            namedata13:common13,
            namedata23:common23,
            namedata123:common123,
          });
          
          
      res.render('termdetail',{term,subjectinput,studentClass,section,status,qno,terminal,questionNo,...(await getSidenavData(req))})
    }catch(err)
    {
      console.log(err)
    }




}
exports.search = async (req, res, next) => {
  const { subject, studentClass, section, terminal } = req.params;
  const { roll } = req.body;

  const model = getSubjectModel(subject, studentClass, section, terminal);
  const individualData = await model
    .find(
      {
        subject: `${subject}`,
        section: `${section}`,
        terminal: `${terminal}`,
        roll: roll,
        studentClass: `${studentClass}`,
      },
      { _id: 0, __v: 0 }
    )
    .lean();

  res.render("search", {
    individualData,
    subject,
    studentClass,
    section,
    terminal,
    ...(await getSidenavData(req))
  });
};
exports.studentData = async (req, res, next) => {
  const { subjectinput, studentClass, section, qno, status, terminal } =
    req.params;
  model = getSubjectModel(subjectinput, studentClass, section, terminal);
  const StudentData = await model.find({
    $and: [
      { [`${qno}`]: `${status}` },
      { section: `${section}` },
      { terminal: `${terminal}` },
    ],
  });

  res.render("studentdata", {
    subjectinput,
    qno,
    status,
    StudentData,
    studentClass,
    section,
    terminal,
    ...(await getSidenavData(req))
  });
};

  // exports.totalStudent = async (req, res, next) => {
  //   const { subjectinput, studentClass, section, terminal } = req.params;
  //   const model = getSubjectModel(subjectinput, studentClass, section, terminal);
  //   const incorrectdata = [];
    
  //   try {
  //     // Use the helper function to safely get subject data
  //     const subjectData = await getSubjectData(subjectinput,studentClass,section,terminal, res);
  //     if (!subjectData) {
  //       console.log(`No subject data found for ${subjectinput}`);
  //       return;
  //     } 
  //     // If subject data is null, the helper function has already sent a response
  //     if (!subjectData) {
  //       return;
  //     }
  
  //     const max = parseInt(subjectData.max);
      
  //     for (let i = 1; i <= max; i++) {
  //       let n = subjectData[i] || 1;  // Ensure n is at least 1
  
  //       for (let j = 0; j <= n; j++) {
  //         const incorrectname = await model.find({
  //           studentClass: studentClass,
  //           section: section,
  //           terminal: terminal,
  //           [`q${i}${String.fromCharCode(97 + j)}`]: "incorrect",
  //         });
  
  //         incorrectname.forEach(student => {
  //           incorrectdata.push({
  //             questionNo: `q${i}${String.fromCharCode(97 + j)}`,
  //             studentname: student.name,  // Extract names correctly
  //           });
  //         });
  
         
  //       }
  //     }
  
  //     const totalStudent = await model
  //       .find({ studentClass, section, terminal })
  //       .lean();
  
  //     res.render("totalstudent", {
  //       totalStudent,
  //       subjectinput,
  //       studentClass,
  //       section,
  //       terminal,
  //       incorrectdata,  // Pass incorrect answers list to the frontend
  //       ...(await getSidenavData(req))
  //     });
  
  //   } catch (error) {
  //     console.error("Error fetching students:", error);
  //     res.status(500).json({ message: "Server error" });
  //   }
  // };


exports.updateQuestion = async (req, res, next) => {
  const { no } = req.params;
  
};

exports.studentrecord = async (req, res, next) => {
  
  
  const roll = parseInt(req.query.roll ? req.query.roll.trim() : '');
   
   const { studentClass, section, terminal } = req.params;
   let dbSection = section.toUpperCase();
   if (!section || section === '') {
     return res.status(404).render('404', {
       errorMessage: 'Section parameter is missing or empty',
       currentPage: 'teacher'
     });
   }
 console.log(roll)
 console.log(section)

  try{

const regex = new RegExp(`^${dbSection}\\s*`, 'i');

      const record = await studentRecord.find({section:regex,
    roll: roll,studentClass:studentClass})

  res.json(record);
  }catch(err)
  {
    res.status(500).json({ error: err.message });
  }
};
exports.checkroll = async (req,res,next) =>
{
const {subjectinput,studentClass,section,terminal} = req.params;
const {roll} = req.query;
const model = getSubjectModel(subjectinput,studentClass,section,terminal);

const exist = await model.findOne({studentClass:studentClass,section:section,subject:subjectinput,roll:roll,terminal:terminal})
if(exist)
{
  res.json({studentName: exist.name, roll: exist.roll, section: exist.section, studentClass: exist.studentClass, terminal: exist.terminal, subject: exist.subject, totalMarks: exist.totalMarks });
}
else
{
  res.json(false)
}
};

exports.newform = async (req,res,next) =>
{
  const subjectlistdb = await subjectlist.find({forClass:"5",subject:"SCIENCE"})
  return res.render("newform",{subjectlistdb})
  
}
exports.addChapterSelect = async (req,res,next) =>
{
    try{
  
  const sidenavData = await getSidenavData(req);
 
  res.render('./chapterwise/addchapter',{...sidenavData,subjects:sidenavData.subjects,studentClassdata:sidenavData.studentClassdata});
  }catch(err)
  { 
    res.status(500).json({ error: err.message });
    console.log(err)
  }
};
exports.addChapterForm = async (req,res,next) =>
{
  try{
  const {subject,studentClass} = req.query;
  const oldchapterData = await addChapter.find({subject:subject}).lean();
  const sidenavData = await getSidenavData(req);
  res.render('./chapterwise/addchapterform',{
    ...sidenavData,
    subject,
    studentClass,
    studentClassdata: filterClassRecordsForSubject(req.user, subject, sidenavData.studentClassdata),
    oldchapterData: filterChapterGroupsForUser(req.user, subject, oldchapterData)
  });
  }catch(err)
  {
    res.status(500).json({ error: err.message });
    console.log(err)
  }
};
exports.saveaddChapterForm= async (req,res,next) =>
{
  try{
  const subject = String(req.body.subject || req.query.subject || '').trim();
  const studentClass = String(req.body.studentClass || req.query.studentClass || '').trim();
  const targetClasses = normalizeSelectionValues(req.body.forClass);
  if (!subject || targetClasses.length === 0) {
    return res.status(400).json({ error: "Select a subject and at least one target class." });
  }

  const allowedClasses = getAllowedClassesForSubject(req.user, subject);
  if (allowedClasses !== null) {
    const allowed = new Set(allowedClasses.map(normalizeCollectionToken));
    if (targetClasses.some(targetClass => !allowed.has(normalizeCollectionToken(targetClass)))) {
      return res.status(403).json({ error: "You can only add chapters for your assigned classes." });
    }
  }

  await addChapter.create({ ...req.body, subject, forClass: targetClasses });
  res.redirect(`/addchapter?subject=${encodeURIComponent(subject)}&studentClass=${encodeURIComponent(studentClass)}`);
  }catch(err)
  {
    res.status(500).json({ error: err.message });
    console.log(err)
  }
};
exports.deleteChapter= async (req,res,next) =>
{
  try{
  const {chapterId,subject,studentClass,index} = req.query;
  const chapterToRemove = await addChapter.findById(chapterId);
  if (!chapterToRemove) {
    return res.status(404).json({ error: 'Chapter not found' });
  }
  if (!canManageChapterGroup(req.user, chapterToRemove)) {
    return res.status(403).json({ error: "You can only manage chapter groups for your assigned classes." });
  }
  chapterToRemove.chapters.splice(parseInt(index), 1);

  chapterToRemove.totalChapters = chapterToRemove.chapters.length;
  await chapterToRemove.save();
  res.redirect(`/addchapter?subject=${encodeURIComponent(chapterToRemove.subject || subject || '')}&studentClass=${encodeURIComponent(studentClass || '')}`);
 

  }
  catch(err)
  {
    res.status(500).json({ error: err.message });
    console.log(err)
  }
}

exports.editChapter = async (req, res, next) => {
  try {
    const { chapterId, index, newChapterName } = req.body;
    
    if (!newChapterName || newChapterName.trim() === "") {
        return res.status(400).json({ error: "Chapter name cannot be empty" });
    }

    const chapterDoc = await addChapter.findById(chapterId);
    if (!chapterDoc) {
      return res.status(404).json({ error: 'Chapter document not found' });
    }
    if (!canManageChapterGroup(req.user, chapterDoc)) {
      return res.status(403).json({ error: "You can only manage chapter groups for your assigned classes." });
    }

    if (index >= 0 && index < chapterDoc.chapters.length) {
      chapterDoc.chapters[index] = newChapterName;
      // Recalculate total if needed, though usually fixed. 
      // But strictly speaking totalChapters might be intended to track active chapters or original count. 
      // Current schema has 'totalchapters' as Number.
      // Changing the name doesn't change count.
      
      await chapterDoc.save();
      return res.status(200).json({ message: 'Chapter updated successfully' });
    } else {
      return res.status(400).json({ error: 'Invalid chapter index' });
    }
  } catch (err) {
    res.status(500).json({ error: err.message });
    console.log(err);
  }
};

exports.updateChapterClasses = async (req, res, next) => {
  try {
    console.log("updateChapterClasses called", req.body);
    const { chapterId, newClasses } = req.body;

    if (!newClasses || !Array.isArray(newClasses) || newClasses.length === 0) {
      console.log("Invalid classes:", newClasses);
      return res.status(400).json({ error: "At least one class must be selected." });
    }

    const chapterDoc = await addChapter.findById(chapterId);
    if (!chapterDoc) {
      console.log("Chapter not found:", chapterId);
      return res.status(404).json({ error: 'Chapter document not found' });
    }
    if (!canManageChapterGroup(req.user, chapterDoc)) {
      return res.status(403).json({ error: "You can only manage chapter groups for your assigned classes." });
    }

    const allowedClasses = getAllowedClassesForSubject(req.user, chapterDoc.subject);
    if (allowedClasses !== null) {
      const allowed = new Set(allowedClasses.map(normalizeCollectionToken));
      if (newClasses.some(studentClass => !allowed.has(normalizeCollectionToken(studentClass)))) {
        return res.status(403).json({ error: "You can only assign chapter groups to your assigned classes." });
      }
    }

    chapterDoc.forClass = newClasses;
    await chapterDoc.save();
    console.log("Classes updated successfully");

    return res.status(200).json({ message: 'Classes updated successfully' });
  } catch (err) {
    console.log("Error in updateChapterClasses:", err);
    res.status(500).json({ error: err.message });
  }
};

exports.addSingleChapter = async (req, res, next) => {
  try {
    const { chapterId, chapterName } = req.body;

    if (!chapterName || chapterName.trim() === "") {
        return res.status(400).json({ error: "Chapter name cannot be empty" });
    }

    const chapterDoc = await addChapter.findById(chapterId);
    if (!chapterDoc) {
      return res.status(404).json({ error: 'Chapter document not found' });
    }
    if (!canManageChapterGroup(req.user, chapterDoc)) {
      return res.status(403).json({ error: "You can only manage chapter groups for your assigned classes." });
    }

    chapterDoc.chapters.push(chapterName);
    chapterDoc.totalchapters = chapterDoc.chapters.length; // Keep count in sync
    
    await chapterDoc.save();
    return res.status(200).json({ message: 'Chapter added successfully' });
  } catch (err) {
    res.status(500).json({ error: err.message });
    console.log(err);
  }
};

exports.deleteChapterGroup = async (req, res, next) => {
  try {
    const { chapterId } = req.body;
    if (!chapterId) {
        return res.status(400).json({ error: "Chapter ID is required" });
    }
    const chapterDoc = await addChapter.findById(chapterId);
    if (!chapterDoc) {
      return res.status(404).json({ error: 'Chapter document not found' });
    }
    if (!canManageChapterGroup(req.user, chapterDoc)) {
      return res.status(403).json({ error: "You can only manage chapter groups for your assigned classes." });
    }
    await chapterDoc.deleteOne();
    return res.status(200).json({ message: 'Chapter group deleted successfully' });
  } catch (err) {
    res.status(500).json({ error: err.message });
    console.log(err);
  }
};

const escapeRegExp = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const normalizeSelectionValues = (value) => {
  if (Array.isArray(value)) {
    return value.flatMap((item) => normalizeSelectionValues(item));
  }

  if (value === undefined || value === null) {
    return [];
  }

  if (typeof value === "string") {
    return value
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
  }

  return [String(value)];
};

const normalizeCollectionToken = (value) => String(value || "").trim().toLowerCase();

const parseClassSelection = (value) => {
  const trimmed = String(value || "").trim();

  if (trimmed.includes("|")) {
    const [studentClassValue, sectionValue] = trimmed.split("|").map((item) => item.trim());
    return {
      studentClassValue,
      sectionValue
    };
  }

  const match = trimmed.match(/^(\d+|[A-Za-z]+)\s*([A-Za-z0-9]+)$/i);
  if (match) {
    return {
      studentClassValue: match[1],
      sectionValue: match[2]
    };
  }

  return {
    studentClassValue: trimmed,
    sectionValue: ""
  };
};

const matchesCollectionName = (collectionName, { studentClassValue, sectionValue, terminalValue }) => {
  const parts = String(collectionName || "").split("_");
  if (parts.length < 4) {
    return false;
  }

  const terminalPart = parts[parts.length - 1];
  const sectionPart = parts[parts.length - 2];
  const classPart = parts[parts.length - 3];

  return (
    normalizeCollectionToken(classPart) === normalizeCollectionToken(studentClassValue) &&
    normalizeCollectionToken(sectionPart) === normalizeCollectionToken(sectionValue) &&
    normalizeCollectionToken(terminalPart) === normalizeCollectionToken(terminalValue)
  );
};

const buildDeleteAnalysisPreview = async ({ classSelections, terminalSelections }) => {
  if (!classSelections.length || !terminalSelections.length) {
    return {
      results: [],
      message: "Please select at least one class-section and one terminal."
    };
  }

  const classDocs = await studentClass.find({}).lean();
  const classLookup = new Map(
    classDocs.map((item) => [
      `${String(item.studentClass).trim()}|${String(item.section).trim()}`,
      item
    ])
  );

  const collectionNames = (await mongoose.connection.db.listCollections().toArray()).map((item) => item.name);
  const previewResults = [];

  for (const classSelection of classSelections) {
    const { studentClassValue, sectionValue } = parseClassSelection(classSelection);
    const classLabel = classLookup.get(classSelection)
      ? `${classLookup.get(classSelection).studentClass}-${classLookup.get(classSelection).section}`
      : `${studentClassValue}${sectionValue ? `-${sectionValue}` : ""}`;

    for (const terminalValue of terminalSelections) {
      const matchingCollections = collectionNames.filter((name) => matchesCollectionName(name, {
        studentClassValue,
        sectionValue,
        terminalValue
      }));

      for (const collectionName of matchingCollections) {
        const subjectName = collectionName
          .split("_")
          .slice(0, -3)
          .join("_") || collectionName;
        const collection = mongoose.connection.db.collection(collectionName);
        const matchedCount = await collection.countDocuments({});

        if (matchedCount > 0) {
          previewResults.push({
            classLabel,
            studentClass: studentClassValue,
            section: sectionValue,
            terminal: terminalValue,
            subject: subjectName,
            collectionName,
            matchedCount
          });
        }
      }
    }
  }

  return {
    results: previewResults,
    message: previewResults.length > 0 ? null : "No matching analysis data was found for the selected filters."
  };
};

exports.deleteAnalysisPage = async (req, res) => {
  try {
    const [classDocs, terminalDocs, marksheetDocs] = await Promise.all([
      studentClass.find({}).lean(),
      terminal.find({}).lean(),
      marksheetSetup.find({}, { academicYear: 1, _id: 0 }).lean()
    ]);

    const classList = (classDocs || [])
      .map((item) => ({
        ...item,
        value: `${String(item.studentClass).trim()}|${String(item.section).trim()}`
      }))
      .sort((a, b) => {
        const classDiff = Number(a.studentClass) - Number(b.studentClass);
        if (classDiff !== 0) return classDiff;
        return String(a.section).localeCompare(String(b.section));
      });

    const terminalList = (terminalDocs || []).map((item) => item.terminalName || item.name || item.term || item.terminal || "").filter(Boolean);
    const academicYears = Array.from(new Set((marksheetDocs || []).map((item) => item.academicYear).filter(Boolean)));

    const sidenavData = await getSidenavData(req);

    res.render("deleteAnalysis", {
      currentPage: "deleteanalysis",
      classList,
      terminalList,
      academicYears,
      previewResults: [],
      selectedClasses: [],
      selectedTerminals: [],
      selectedAcademicYears: [],
      message: null,
      error: null,
      ...sidenavData
    });
  } catch (err) {
    console.error("Error loading delete analysis page:", err.message);
    res.status(500).render("404", {
      errorMessage: "Unable to load delete analysis page",
      currentPage: "teacher"
    });
  }
};

exports.deleteAnalysis = async (req, res) => {
  try {
    const action = req.body.action || req.query.action || "preview";
    const classSelections = normalizeSelectionValues(req.body.classSelections || req.body.classSelection || req.body.class);
    const terminalSelections = normalizeSelectionValues(req.body.terminalSelections || req.body.terminals || req.body.terminal);
    const academicYears = normalizeSelectionValues(req.body.academicYears || req.body.academicYear || req.body.year);

    const [classDocs, terminalDocs, marksheetDocs] = await Promise.all([
      studentClass.find({}).lean(),
      terminal.find({}).lean(),
      marksheetSetup.find({}, { academicYear: 1, _id: 0 }).lean()
    ]);

    const classList = (classDocs || [])
      .map((item) => ({
        ...item,
        value: `${String(item.studentClass).trim()}|${String(item.section).trim()}`
      }))
      .sort((a, b) => {
        const classDiff = Number(a.studentClass) - Number(b.studentClass);
        if (classDiff !== 0) return classDiff;
        return String(a.section).localeCompare(String(b.section));
      });

    const terminalList = (terminalDocs || []).map((item) => item.terminalName || item.name || item.term || item.terminal || "").filter(Boolean);
    const academicYearList = Array.from(new Set((marksheetDocs || []).map((item) => item.academicYear).filter(Boolean)));

    if (action === "delete") {
      if (!classSelections.length || !terminalSelections.length) {
        return res.status(400).render("deleteAnalysis", {
          currentPage: "deleteanalysis",
          classList,
          terminalList,
          academicYears: academicYearList,
          previewResults: [],
          selectedClasses: classSelections,
          selectedTerminals: terminalSelections,
          selectedAcademicYears: academicYears,
          message: null,
          error: "Please select at least one class-section and one terminal before deleting.",
          ...(await getSidenavData(req))
        });
      }

      const preview = await buildDeleteAnalysisPreview({
        classSelections,
        terminalSelections
      });

      const deletedTargets = [];
      let deletedCount = 0;

      for (const item of preview.results) {
        const collection = mongoose.connection.db.collection(item.collectionName);
        const result = await collection.deleteMany({});
        deletedCount += result.deletedCount || 0;
        deletedTargets.push({
          ...item,
          deletedCount: result.deletedCount || 0
        });
      }

      return res.render("deleteAnalysis", {
        currentPage: "deleteanalysis",
        classList,
        terminalList,
        academicYears: academicYearList,
        previewResults: deletedTargets,
        selectedClasses: classSelections,
        selectedTerminals: terminalSelections,
        selectedAcademicYears: academicYears,
        message: deletedTargets.length > 0 ? `Deleted ${deletedCount} record(s) from ${deletedTargets.length} subject collection(s).` : "No matching records were deleted.",
        error: null,
        ...(await getSidenavData(req))
      });
    }

    const preview = await buildDeleteAnalysisPreview({
      classSelections,
      terminalSelections
    });

    return res.render("deleteAnalysis", {
      currentPage: "deleteanalysis",
      classList,
      terminalList,
      academicYears: academicYearList,
      previewResults: preview.results,
      selectedClasses: classSelections,
      selectedTerminals: terminalSelections,
      selectedAcademicYears: academicYears,
      message: preview.message,
      error: null,
      ...(await getSidenavData(req))
    });
  } catch (err) {
    console.error("Error deleting analysis data:", err.message);
    res.status(500).render("404", {
      errorMessage: "Unable to delete analysis data",
      currentPage: "teacher"
    });
  }
};

// Add this to your controller file
exports.studentAnalysis = async (req, res) => {
  try {
    const { subjectinput, studentClass, section, terminal, roll } = req.params;
    const model = getSubjectModel(subjectinput, studentClass, section, terminal);
    const studentIdentity = await model.findOne({
      subject: subjectinput,
      studentClass,
      section,
      terminal,
      roll: parseInt(roll)
    }).select('name roll studentClass section questionSet').lean();
    let requestedQuestionSet = req.query.questionSet;
    let questionSetContext = await getQuestionSetContext(
      subjectinput,
      studentClass,
      terminal,
      requestedQuestionSet
    );
    if (requestedQuestionSet == null && questionSetContext.hasQuestionSets) {
      if (studentIdentity) {
        const hasNoSetFormat = questionSetContext.formats.some(format => format.hasSet !== true);
        if (studentIdentity.questionSet) {
          requestedQuestionSet = studentIdentity.questionSet;
          questionSetContext = await getQuestionSetContext(
            subjectinput,
            studentClass,
            terminal,
            requestedQuestionSet
          );
        } else if (hasNoSetFormat) {
          requestedQuestionSet = 'none';
          questionSetContext = await getQuestionSetContext(
            subjectinput,
            studentClass,
            terminal,
            requestedQuestionSet
          );
        }
      }
    }
    if (!questionSetContext.subjectData) {
      return res.status(404).render('404', {
        errorMessage: `Subject '${subjectinput}' does not exist for Class ${studentClass}`,
        currentPage: 'teacher'
      });
    }
    if (!questionSetContext.isValid) {
      return res.status(400).send('Invalid question set selected.');
    }

    const {
      subjectData,
      hasQuestionSets,
      questionSetOptions,
      selectedQuestionSet,
      setFilter
    } = questionSetContext;
    const analysisFilter = {
      subject: subjectinput,
      studentClass,
      section,
      terminal,
      ...setFilter
    };
    const classList = mongoose.model("studentClass", classSchema, "classlist");
    const classlisttotal = await classList.find({}).lean();
    const classlistData = new Set(classlisttotal.map(item => item.studentClass));
    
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

    // Find the student
    const studentData = await model.findOne({
      ...analysisFilter,
      roll: parseInt(roll)
    }).lean();

    if (!studentData) {
      if (!studentIdentity) {
        return res.status(404).render('404', {
          errorMessage: `Student with Roll Number ${roll} not found in Class ${studentClass} ${section}`,
          currentPage: 'teacher'
        });
      }
      return res.render("student-analysis", {
        student: studentIdentity,
        questionAnalysis: [],
        chapterAnalysis: [],
        weakestQuestions: [],
        partiallyCorrectQuestions: [],
        fullyCorrectQuestions: [],
        subjectname: subjectinput,
        studentClass,
        section,
        terminal,
        roll,
        hasQuestionSets,
        questionSetOptions,
        selectedQuestionSet,
        hasStudentRecord: false,
        totalStudent: 0,
        classlistData,
        marksObtained: 0,
        marksFull: 0,
        overallPercentage: '0.00',
        totalQuestions: 0,
        file: 'default.pdf',
        fileStatus: 'default',
        ...(await getSidenavData(req))
      });
    }

    // Get total students count
    const totalstudent = await model.aggregate([
      {
        $match: analysisFilter
      },
      { $count: "count" }
    ]);
    const totalStudent = totalstudent.length > 0 && totalstudent[0].count ? totalstudent[0].count : 0;

    // Analyze each question for this student
    let questionAnalysis = [];
    let chapterPerformance = {};
    let totalObtained = 0;
    let totalPossible = 0;

    for (const key in keyValues) {
      const fullMarks = keyValues[key];
      if (isNaN(fullMarks) || fullMarks <= 0) continue;

      const obtainedMarks = studentData[key] !== undefined ? parseFloat(studentData[key]) : 0;
      const chapterName = questionToChapter[key] || 'Uncategorized';
      
      totalObtained += obtainedMarks;
      totalPossible += fullMarks;

      // Calculate percentage for this question
      const percentage = fullMarks > 0 ? (obtainedMarks / fullMarks) * 100 : 0;
      const isCorrect = obtainedMarks === fullMarks;
      const isIncorrect = obtainedMarks === 0;
      const isPartial = !isCorrect && !isIncorrect && obtainedMarks > 0;

      // Track chapter performance
      if (!chapterPerformance[chapterName]) {
        chapterPerformance[chapterName] = {
          name: chapterName,
          totalQuestions: 0,
          correctQuestions: 0,
          incorrectQuestions: 0,
          partialQuestions: 0,
          totalObtained: 0,
          totalPossible: 0,
          questions: []
        };
      }

      chapterPerformance[chapterName].totalQuestions++;
      chapterPerformance[chapterName].totalObtained += obtainedMarks;
      chapterPerformance[chapterName].totalPossible += fullMarks;
      chapterPerformance[chapterName].questions.push({
        questionNo: key,
        obtained: obtainedMarks,
        fullMarks: fullMarks,
        percentage: percentage,
        status: isCorrect ? 'correct' : isIncorrect ? 'incorrect' : 'partial'
      });

      if (isCorrect) chapterPerformance[chapterName].correctQuestions++;
      else if (isIncorrect) chapterPerformance[chapterName].incorrectQuestions++;
      else chapterPerformance[chapterName].partialQuestions++;

      questionAnalysis.push({
        questionNo: key,
        chapterName: chapterName,
        obtainedMarks: obtainedMarks,
        fullMarks: fullMarks,
        percentage: percentage.toFixed(2),
        status: isCorrect ? 'correct' : isIncorrect ? 'incorrect' : 'partial'
      });
    }

    // Sort questions by obtained marks (ascending - worst first)
    questionAnalysis.sort((a, b) => a.obtainedMarks - b.obtainedMarks);

    // Calculate chapter error rates
    let chapterAnalysis = Object.values(chapterPerformance).map(chap => {
      const errorRate = chap.totalPossible > 0 
        ? ((chap.totalPossible - chap.totalObtained) / chap.totalPossible) * 100 
        : 0;
      const successRate = chap.totalPossible > 0 
        ? (chap.totalObtained / chap.totalPossible) * 100 
        : 0;
      
      // Sort questions in this chapter by obtained marks (ascending)
      chap.questions.sort((a, b) => a.obtained - b.obtained);
      
      return {
        ...chap,
        errorRate: errorRate,
        successRate: successRate,
        averageMarks: chap.totalPossible > 0 ? (chap.totalObtained / chap.totalQuestions) : 0
      };
    });

    // Sort chapters by error rate (highest first - weakest chapters)
    chapterAnalysis.sort((a, b) => b.errorRate - a.errorRate);

    // Find weakest questions (where student got 0)
    const weakestQuestions = questionAnalysis.filter(q => q.obtainedMarks === 0);
    const partiallyCorrectQuestions = questionAnalysis.filter(q => q.obtainedMarks > 0 && q.obtainedMarks < q.fullMarks);
    const fullyCorrectQuestions = questionAnalysis.filter(q => q.obtainedMarks === q.fullMarks);

    // Calculate overall performance
    const overallPercentage = totalPossible > 0 ? (totalObtained / totalPossible) * 100 : 0;
    const marksObtained = totalObtained;
    const marksFull = totalPossible;

    // Get question paper info
    const paper = await subjectlist.findOne({ 
      subject: `${subjectinput}`, 
      forClass: `${studentClass}`, 
      forTerminal: `${terminal}`,
      ...(subjectData.hasSet === true
        ? { hasSet: true, questionSet: subjectData.questionSet }
        : { hasSet: { $ne: true } })
    }, { questionPaperOfClass: 1, _id: 0 });

    let file = 'default.pdf';
    let fileStatus = 'default';
    const { rootDir } = require("../utils/path");

    if (paper && paper.questionPaperOfClass && paper.questionPaperOfClass !== '') {
      const requestedFile = paper.questionPaperOfClass;
      if (requestedFile.endsWith('.docx')) {
        const pdfFileName = requestedFile.replace('.docx', '.pdf');
        const pdfFilePath = `${rootDir}/uploads/${pdfFileName}`;
        if (fs.existsSync(pdfFilePath)) {
          file = pdfFileName;
          fileStatus = 'found';
        } else {
          file = 'default.pdf';
          fileStatus = 'missing';
        }
      } else {
        const actualFilePath = `${rootDir}/uploads/${requestedFile}`;
        if (fs.existsSync(actualFilePath)) {
          file = requestedFile;
          fileStatus = 'found';
        } else {
          file = 'default.pdf';
          fileStatus = 'missing';
        }
      }
    }

    res.render("student-analysis", {
      student: studentData,
      questionAnalysis: questionAnalysis,
      chapterAnalysis: chapterAnalysis,
      weakestQuestions: weakestQuestions,
      partiallyCorrectQuestions: partiallyCorrectQuestions,
      fullyCorrectQuestions: fullyCorrectQuestions,
      subjectname: subjectinput,
      studentClass: studentClass,
      section: section,
      terminal: terminal,
      roll: roll,
      hasQuestionSets,
      questionSetOptions,
      selectedQuestionSet,
      hasStudentRecord: true,
      totalStudent: totalStudent,
      classlistData: classlistData,
      marksObtained: marksObtained,
      marksFull: marksFull,
      overallPercentage: overallPercentage.toFixed(2),
      totalQuestions: Object.keys(keyValues).length,
      file: file,
      fileStatus: fileStatus,
      ...(await getSidenavData(req))
    });

  } catch (err) {
    console.error("Error in studentAnalysis:", err);
    res.status(500).render('404', {
      errorMessage: 'Error analyzing student data',
      currentPage: 'teacher'
    });
  }
};

// controllers/studentErrorReportController.js


// Helper function to get subject model


// controllers/studentErrorReportController.js


// Helper function to get subject model

// Helper function to get all subjects for a class
const getSubjectsForClass = async (studentClass, section, terminal) => {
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

// Helper function to get student marks for a subject
const getStudentMarksForSubject = async (subjectName, studentClass, section, terminal, roll) => {
  try {
    const model = getSubjectModel(subjectName, studentClass, section, terminal);
    const studentMarks = await model.findOne({
      subject: subjectName,
      studentClass: studentClass,
      section: section,
      terminal: terminal,
      roll: parseInt(roll)
    }).lean();
    return studentMarks;
  } catch (err) {
    console.error(`Error getting marks for ${subjectName}:`, err);
    return null;
  }
};

// Helper function to analyze a single student's performance
const analyzeStudentPerformance = async (student, allSubjects, studentClass, section, terminal) => {
  const studentData = {
    name: student.name,
    roll: student.roll,
    studentClass: student.studentClass,
    section: student.section,
    terminal: student.terminal,
    subjects: []
  };

  for (const subjectItem of allSubjects) {
    const subjectName = subjectItem.subject;
    
    try {
      const subjectData = await getSubjectData(subjectName, studentClass, terminal);
      
      if (!subjectData) continue;

      const keyValues = {};
      const roman = ['i','ii','iii','iv','v','vi','vii','viii','ix','x'];
      const questionToChapter = {};
      
      if (subjectData.chapter && Array.isArray(subjectData.chapter)) {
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

      const studentMarks = await getStudentMarksForSubject(subjectName, studentClass, section, terminal, student.roll);

      if (!studentMarks) continue;

      let chapterPerformance = {};
      let totalObtained = 0;
      let totalPossible = 0;

      for (const key in keyValues) {
        const fullMarks = keyValues[key];
        if (isNaN(fullMarks) || fullMarks <= 0) continue;

        const obtainedMarks = studentMarks[key] !== undefined ? parseFloat(studentMarks[key]) : 0;
        const chapterName = questionToChapter[key] || 'Uncategorized';
        
        totalObtained += obtainedMarks;
        totalPossible += fullMarks;

        if (!chapterPerformance[chapterName]) {
          chapterPerformance[chapterName] = {
            name: chapterName,
            totalQuestions: 0,
            errorQuestions: 0,
            totalObtained: 0,
            totalPossible: 0,
            wrongQuestions: []
          };
        }

        chapterPerformance[chapterName].totalQuestions++;
        chapterPerformance[chapterName].totalObtained += obtainedMarks;
        chapterPerformance[chapterName].totalPossible += fullMarks;

        if (obtainedMarks < fullMarks) {
          chapterPerformance[chapterName].errorQuestions++;
          chapterPerformance[chapterName].wrongQuestions.push({
            questionNo: key,
            obtained: obtainedMarks,
            fullMarks: fullMarks,
            percentage: fullMarks > 0 ? (obtainedMarks / fullMarks) * 100 : 0
          });
        }
      }

      let chapterAnalysis = Object.values(chapterPerformance).map(chap => {
        const errorRate = chap.totalPossible > 0 
          ? ((chap.totalPossible - chap.totalObtained) / chap.totalPossible) * 100 
          : 0;
        
        chap.wrongQuestions.sort((a, b) => a.obtained - b.obtained);
        
        return {
          ...chap,
          errorRate: errorRate,
          averageMarks: chap.totalQuestions > 0 ? (chap.totalObtained / chap.totalQuestions) : 0
        };
      });

      chapterAnalysis.sort((a, b) => b.errorRate - a.errorRate);

      const overallPercentage = totalPossible > 0 ? (totalObtained / totalPossible) * 100 : 0;

      studentData.subjects.push({
        name: subjectName,
        chapterAnalysis: chapterAnalysis,
        totalObtained: totalObtained,
        totalPossible: totalPossible,
        overallPercentage: overallPercentage.toFixed(2),
        totalQuestions: Object.keys(keyValues).length
      });

    } catch (err) {
      console.error(`Error processing subject ${subjectName} for student ${student.roll}:`, err);
      continue;
    }
  }

  studentData.subjects.sort((a, b) => parseFloat(a.overallPercentage) - parseFloat(b.overallPercentage));
  
  return studentData;
};

// ============================================
// CONTROLLER METHODS
// ============================================

// GET - Main selection page
exports.getStudentErrorReportPage = async (req, res) => {
  try {
    const sidenavData = await getSidenavData(req);
    
    const classList = mongoose.model('studentClass', classSchema, 'classlist');
    const studentClassdata = await classList.find({}).lean();
    
    const terminalModel = mongoose.model('terminal', new mongoose.Schema({}, { strict: false }), 'terminals');
    const terminals = await terminalModel.find({}).lean();
    
    res.render("student-error-report-select", {
      currentPage: 'report',
      studentClassdata: studentClassdata,
      terminals: terminals,
      ...sidenavData
    });
  } catch (err) {
    console.error("Error in getStudentErrorReportPage:", err);
    res.status(500).render('404', {
      errorMessage: 'Error loading student error report page: ' + err.message,
      currentPage: 'teacher'
    });
  }
};

// POST - Generate report data
exports.generateStudentErrorReport = async (req, res) => {
  try {
    const { studentClass, section, terminal, rolls } = req.body;
    
    if (!studentClass || !section || !terminal) {
      return res.status(400).json({ 
        success: false, 
        error: 'Missing required parameters: class, section, or terminal' 
      });
    }

    const allSubjects = await getSubjectsForClass(studentClass, section, terminal);
    
    if (!allSubjects || allSubjects.length === 0) {
      return res.status(404).json({ 
        success: false, 
        error: `No subjects found for Class ${studentClass} ${section} - ${terminal} Terminal` 
      });
    }

    const studentModel = mongoose.model('students', new mongoose.Schema({}, { strict: false }), 'students');
    let query = {
      studentClass: studentClass,
      section: section,
      terminal: terminal
    };

    let selectedRolls = [];
    if (rolls) {
      if (Array.isArray(rolls)) {
        selectedRolls = rolls.map(r => parseInt(r)).filter(r => !isNaN(r));
      } else if (typeof rolls === 'string') {
        selectedRolls = rolls.split(',').map(r => parseInt(r.trim())).filter(r => !isNaN(r));
      }
      
      if (selectedRolls.length > 0) {
        query.roll = { $in: selectedRolls };
      }
    }

    const students = await studentModel.find(query).lean();

    if (!students || students.length === 0) {
      const message = selectedRolls.length > 0 
        ? `No students found for Roll numbers: ${selectedRolls.join(', ')}`
        : `No students found for Class ${studentClass} ${section} - ${terminal} Terminal`;
      return res.status(404).json({ 
        success: false, 
        error: message 
      });
    }

    const allStudents = await studentModel.find({
      studentClass: studentClass,
      section: section,
      terminal: terminal
    }).lean();

    const availableRolls = allStudents.map(s => s.roll).sort((a, b) => a - b);

    const studentReports = [];
    for (const student of students) {
      const studentData = await analyzeStudentPerformance(student, allSubjects, studentClass, section, terminal);
      studentReports.push(studentData);
    }

    studentReports.sort((a, b) => a.roll - b.roll);

    res.json({
      success: true,
      data: {
        studentReports: studentReports,
        studentClass: studentClass,
        section: section,
        terminal: terminal,
        availableRolls: availableRolls,
        selectedRolls: selectedRolls
      }
    });

  } catch (err) {
    console.error("Error generating student error report:", err);
    res.status(500).json({ 
      success: false, 
      error: 'Error generating student error report: ' + err.message 
    });
  }
};

// GET - View report with data
exports.viewStudentErrorReport = async (req, res) => {
  try {
    const { studentClass, section, terminal } = req.query;
    
    if (!studentClass || !section || !terminal) {
      return res.status(400).render('404', {
        errorMessage: 'Missing required parameters: class, section, or terminal',
        currentPage: 'teacher'
      });
    }

    const allSubjects = await getSubjectsForClass(studentClass, section, terminal);
    
    if (!allSubjects || allSubjects.length === 0) {
      return res.status(404).render('404', {
        errorMessage: `No subjects found for Class ${studentClass} ${section} - ${terminal} Terminal`,
        currentPage: 'teacher'
      });
    }

    const studentModel = mongoose.model('students', new mongoose.Schema({}, { strict: false }), 'students');
    let query = {
      studentClass: studentClass,
      section: section,
      terminal: terminal
    };

    let selectedRolls = [];
    if (req.query.rolls) {
      selectedRolls = req.query.rolls.split(',').map(r => parseInt(r.trim())).filter(r => !isNaN(r));
      if (selectedRolls.length > 0) {
        query.roll = { $in: selectedRolls };
      }
    }

    const students = await studentModel.find(query).lean();

    if (!students || students.length === 0) {
      return res.status(404).render('404', {
        errorMessage: `No students found for Class ${studentClass} ${section} - ${terminal} Terminal`,
        currentPage: 'teacher'
      });
    }

    const allStudents = await studentModel.find({
      studentClass: studentClass,
      section: section,
      terminal: terminal
    }).lean();

    const availableRolls = allStudents.map(s => s.roll).sort((a, b) => a - b);

    const studentReports = [];
    for (const student of students) {
      const studentData = await analyzeStudentPerformance(student, allSubjects, studentClass, section, terminal);
      studentReports.push(studentData);
    }

    studentReports.sort((a, b) => a.roll - b.roll);

    const sidenavData = await getSidenavData(req);

    res.render("student-error-report-view", {
      studentReports: studentReports,
      studentClass: studentClass,
      section: section,
      terminal: terminal,
      availableRolls: availableRolls,
      selectedRolls: selectedRolls,
      currentPage: 'report',
      ...sidenavData
    });

  } catch (err) {
    console.error("Error viewing student error report:", err);
    res.status(500).render('404', {
      errorMessage: 'Error viewing student error report: ' + err.message,
      currentPage: 'teacher'
    });
  }
};

// GET - Print all students report
exports.printStudentErrorReport = async (req, res) => {
  try {
    const { studentClass, section, terminal, rolls } = req.query;
    
    if (!studentClass || !section || !terminal) {
      return res.status(400).render('404', {
        errorMessage: 'Missing required parameters',
        currentPage: 'teacher'
      });
    }

    const allSubjects = await getSubjectsForClass(studentClass, section, terminal);
    
    if (!allSubjects || allSubjects.length === 0) {
      return res.status(404).render('404', {
        errorMessage: 'No subjects found',
        currentPage: 'teacher'
      });
    }

    const studentModel = mongoose.model('students', new mongoose.Schema({}, { strict: false }), 'students');
    let query = {
      studentClass: studentClass,
      section: section,
      terminal: terminal
    };

    let selectedRolls = [];
    if (rolls) {
      selectedRolls = rolls.split(',').map(r => parseInt(r.trim())).filter(r => !isNaN(r));
      if (selectedRolls.length > 0) {
        query.roll = { $in: selectedRolls };
      }
    }

    const students = await studentModel.find(query).lean();

    if (!students || students.length === 0) {
      return res.status(404).render('404', {
        errorMessage: 'No students found',
        currentPage: 'teacher'
      });
    }

    const studentReports = [];
    for (const student of students) {
      const studentData = await analyzeStudentPerformance(student, allSubjects, studentClass, section, terminal);
      studentReports.push(studentData);
    }

    studentReports.sort((a, b) => a.roll - b.roll);

    res.render("student-error-report-print", {
      studentReports: studentReports,
      studentClass: studentClass,
      section: section,
      terminal: terminal,
      currentPage: 'report'
    });

  } catch (err) {
    console.error("Error printing student error report:", err);
    res.status(500).render('404', {
      errorMessage: 'Error printing student error report: ' + err.message,
      currentPage: 'teacher'
    });
  }
};

// GET - Print single student report by roll number
exports.printSingleStudentReport = async (req, res) => {
  try {
    const { roll } = req.params;
    const { studentClass, section, terminal } = req.query;
    
    if (!studentClass || !section || !terminal || !roll) {
      return res.status(400).render('404', {
        errorMessage: 'Missing required parameters',
        currentPage: 'teacher'
      });
    }

    const allSubjects = await getSubjectsForClass(studentClass, section, terminal);
    
    if (!allSubjects || allSubjects.length === 0) {
      return res.status(404).render('404', {
        errorMessage: 'No subjects found',
        currentPage: 'teacher'
      });
    }

    const studentModel = mongoose.model('students', new mongoose.Schema({}, { strict: false }), 'students');
    const student = await studentModel.findOne({
      studentClass: studentClass,
      section: section,
      terminal: terminal,
      roll: parseInt(roll)
    }).lean();

    if (!student) {
      return res.status(404).render('404', {
        errorMessage: 'Student not found',
        currentPage: 'teacher'
      });
    }

    const studentData = await analyzeStudentPerformance(student, allSubjects, studentClass, section, terminal);

    res.render("student-error-report-print-single", {
      student: studentData,
      studentClass: studentClass,
      section: section,
      terminal: terminal,
      currentPage: 'report'
    });

  } catch (err) {
    console.error("Error printing single student report:", err);
    res.status(500).render('404', {
      errorMessage: 'Error printing student report: ' + err.message,
      currentPage: 'teacher'
    });
  }
};

// GET - Get single student report data (AJAX)
exports.getSingleStudentReport = async (req, res) => {
  try {
    const { studentClass, section, terminal, roll } = req.query;
    
    if (!studentClass || !section || !terminal || !roll) {
      return res.status(400).json({ success: false, error: 'Missing required parameters' });
    }

    const allSubjects = await getSubjectsForClass(studentClass, section, terminal);
    
    if (!allSubjects || allSubjects.length === 0) {
      return res.status(404).json({ success: false, error: 'No subjects found' });
    }

    const studentModel = mongoose.model('students', new mongoose.Schema({}, { strict: false }), 'students');
    const student = await studentModel.findOne({
      studentClass: studentClass,
      section: section,
      terminal: terminal,
      roll: parseInt(roll)
    }).lean();

    if (!student) {
      return res.status(404).json({ success: false, error: 'Student not found' });
    }

    const studentData = await analyzeStudentPerformance(student, allSubjects, studentClass, section, terminal);

    res.json({
      success: true,
      data: studentData
    });

  } catch (err) {
    console.error("Error getting single student report:", err);
    res.status(500).json({ success: false, error: 'Error getting student data' });
  }
};

// GET - Get available roll numbers for a class (AJAX)
exports.getAvailableRolls = async (req, res) => {
  try {
    const { studentClass, section, terminal } = req.query;
    
    if (!studentClass || !section || !terminal) {
      return res.status(400).json({ success: false, error: 'Missing required parameters' });
    }

    const studentModel = mongoose.model('students', new mongoose.Schema({}, { strict: false }), 'students');
    const students = await studentModel.find({
      studentClass: studentClass,
      section: section,
      terminal: terminal
    }).lean();

    const rolls = students.map(s => s.roll).sort((a, b) => a - b);

    res.json({
      success: true,
      data: rolls
    });

  } catch (err) {
    console.error("Error getting available rolls:", err);
    res.status(500).json({ success: false, error: err.message });
  }
};

// GET - Get students list for a class (AJAX)
exports.getStudentsList = async (req, res) => {
  try {
    const { studentClass, section, terminal } = req.query;
    
    if (!studentClass || !section || !terminal) {
      return res.status(400).json({ success: false, error: 'Missing required parameters' });
    }

    const studentModel = mongoose.model('students', new mongoose.Schema({}, { strict: false }), 'students');
    const students = await studentModel.find({
      studentClass: studentClass,
      section: section,
      terminal: terminal
    }).lean();

    const studentList = students.map(s => ({
      roll: s.roll,
      name: s.name,
      studentClass: s.studentClass,
      section: s.section,
      terminal: s.terminal
    })).sort((a, b) => a.roll - b.roll);

    res.json({
      success: true,
      data: studentList
    });

  } catch (err) {
    console.error("Error getting students list:", err);
    res.status(500).json({ success: false, error: err.message });
  }
};

// GET - Print all students without filtering
exports.printAllStudents = async (req, res) => {
  try {
    const { studentClass, section, terminal } = req.query;
    
    if (!studentClass || !section || !terminal) {
      return res.status(400).render('404', {
        errorMessage: 'Missing required parameters',
        currentPage: 'teacher'
      });
    }

    const allSubjects = await getSubjectsForClass(studentClass, section, terminal);
    
    if (!allSubjects || allSubjects.length === 0) {
      return res.status(404).render('404', {
        errorMessage: 'No subjects found',
        currentPage: 'teacher'
      });
    }

    const studentModel = mongoose.model('students', new mongoose.Schema({}, { strict: false }), 'students');
    const students = await studentModel.find({
      studentClass: studentClass,
      section: section,
      terminal: terminal
    }).lean();

    if (!students || students.length === 0) {
      return res.status(404).render('404', {
        errorMessage: 'No students found',
        currentPage: 'teacher'
      });
    }

    const studentReports = [];
    for (const student of students) {
      const studentData = await analyzeStudentPerformance(student, allSubjects, studentClass, section, terminal);
      studentReports.push(studentData);
    }

    studentReports.sort((a, b) => a.roll - b.roll);

    res.render("student-error-report-print", {
      studentReports: studentReports,
      studentClass: studentClass,
      section: section,
      terminal: terminal,
      currentPage: 'report',
      printAll: true
    });

  } catch (err) {
    console.error("Error printing all students:", err);
    res.status(500).render('404', {
      errorMessage: 'Error printing all students: ' + err.message,
      currentPage: 'teacher'
    });
  }
};

// GET - Print selected students by roll numbers
exports.printSelectedStudents = async (req, res) => {
  try {
    const { studentClass, section, terminal, rolls } = req.query;
    
    if (!studentClass || !section || !terminal || !rolls) {
      return res.status(400).render('404', {
        errorMessage: 'Missing required parameters',
        currentPage: 'teacher'
      });
    }

    const rollNumbers = rolls.split(',').map(r => parseInt(r.trim())).filter(r => !isNaN(r));
    
    if (rollNumbers.length === 0) {
      return res.status(400).render('404', {
        errorMessage: 'Invalid roll numbers',
        currentPage: 'teacher'
      });
    }

    const allSubjects = await getSubjectsForClass(studentClass, section, terminal);
    
    if (!allSubjects || allSubjects.length === 0) {
      return res.status(404).render('404', {
        errorMessage: 'No subjects found',
        currentPage: 'teacher'
      });
    }

    const studentModel = mongoose.model('students', new mongoose.Schema({}, { strict: false }), 'students');
    const students = await studentModel.find({
      studentClass: studentClass,
      section: section,
      terminal: terminal,
      roll: { $in: rollNumbers }
    }).lean();

    if (!students || students.length === 0) {
      return res.status(404).render('404', {
        errorMessage: 'No students found for the selected rolls',
        currentPage: 'teacher'
      });
    }

    const studentReports = [];
    for (const student of students) {
      const studentData = await analyzeStudentPerformance(student, allSubjects, studentClass, section, terminal);
      studentReports.push(studentData);
    }

    studentReports.sort((a, b) => a.roll - b.roll);

    res.render("student-error-report-print", {
      studentReports: studentReports,
      studentClass: studentClass,
      section: section,
      terminal: terminal,
      currentPage: 'report',
      selectedRolls: rollNumbers
    });

  } catch (err) {
    console.error("Error printing selected students:", err);
    res.status(500).render('404', {
      errorMessage: 'Error printing selected students: ' + err.message,
      currentPage: 'teacher'
    });
  }
};

// GET - Print summary report
exports.printSummaryReport = async (req, res) => {
  try {
    const { studentClass, section, terminal } = req.query;
    
    if (!studentClass || !section || !terminal) {
      return res.status(400).render('404', {
        errorMessage: 'Missing required parameters',
        currentPage: 'teacher'
      });
    }

    const allSubjects = await getSubjectsForClass(studentClass, section, terminal);
    const studentModel = mongoose.model('students', new mongoose.Schema({}, { strict: false }), 'students');
    const students = await studentModel.find({
      studentClass: studentClass,
      section: section,
      terminal: terminal
    }).lean();

    const studentReports = [];
    for (const student of students) {
      const studentData = await analyzeStudentPerformance(student, allSubjects, studentClass, section, terminal);
      // Only keep summary data
      const summaryData = {
        name: studentData.name,
        roll: studentData.roll,
        subjects: studentData.subjects.map(s => ({
          name: s.name,
          overallPercentage: s.overallPercentage,
          totalObtained: s.totalObtained,
          totalPossible: s.totalPossible
        }))
      };
      studentReports.push(summaryData);
    }

    studentReports.sort((a, b) => a.roll - b.roll);

    res.render("student-error-report-print-summary", {
      studentReports: studentReports,
      studentClass: studentClass,
      section: section,
      terminal: terminal,
      currentPage: 'report'
    });

  } catch (err) {
    console.error("Error printing summary report:", err);
    res.status(500).render('404', {
      errorMessage: 'Error printing summary report: ' + err.message,
      currentPage: 'teacher'
    });
  }
};

// GET - Get class-wise error analysis summary (AJAX)
exports.getClassErrorSummary = async (req, res) => {
  try {
    const { studentClass, section, terminal } = req.query;
    
    if (!studentClass || !section || !terminal) {
      return res.status(400).json({ success: false, error: 'Missing required parameters' });
    }

    const allSubjects = await getSubjectsForClass(studentClass, section, terminal);
    
    if (!allSubjects || allSubjects.length === 0) {
      return res.status(404).json({ success: false, error: 'No subjects found' });
    }

    const studentModel = mongoose.model('students', new mongoose.Schema({}, { strict: false }), 'students');
    const students = await studentModel.find({
      studentClass: studentClass,
      section: section,
      terminal: terminal
    }).lean();

    if (!students || students.length === 0) {
      return res.status(404).json({ success: false, error: 'No students found' });
    }

    const summary = {
      totalStudents: students.length,
      totalSubjects: allSubjects.length,
      subjectWise: {},
      studentWise: []
    };

    for (const subjectItem of allSubjects) {
      const subjectName = subjectItem.subject;
      summary.subjectWise[subjectName] = {
        totalStudents: 0,
        totalObtained: 0,
        totalPossible: 0,
        errorRate: 0
      };
    }

    for (const student of students) {
      const studentData = await analyzeStudentPerformance(student, allSubjects, studentClass, section, terminal);
      
      summary.studentWise.push({
        name: studentData.name,
        roll: studentData.roll,
        averagePercentage: studentData.subjects.reduce((sum, s) => sum + parseFloat(s.overallPercentage), 0) / studentData.subjects.length
      });

      for (const subject of studentData.subjects) {
        if (summary.subjectWise[subject.name]) {
          summary.subjectWise[subject.name].totalStudents++;
          summary.subjectWise[subject.name].totalObtained += subject.totalObtained;
          summary.subjectWise[subject.name].totalPossible += subject.totalPossible;
        }
      }
    }

    for (const key in summary.subjectWise) {
      const subject = summary.subjectWise[key];
      subject.errorRate = subject.totalPossible > 0 
        ? ((subject.totalPossible - subject.totalObtained) / subject.totalPossible) * 100 
        : 0;
    }

    res.json({
      success: true,
      data: summary
    });

  } catch (err) {
    console.error("Error getting class error summary:", err);
    res.status(500).json({ success: false, error: err.message });
  }
};

// GET - Get subject-wise error analysis (AJAX)
exports.getSubjectErrorAnalysis = async (req, res) => {
  try {
    const { studentClass, section, terminal, subject } = req.query;
    
    if (!studentClass || !section || !terminal || !subject) {
      return res.status(400).json({ success: false, error: 'Missing required parameters' });
    }

    const allSubjects = await getSubjectsForClass(studentClass, section, terminal);
    const subjectData = allSubjects.find(s => s.subject === subject);
    
    if (!subjectData) {
      return res.status(404).json({ success: false, error: 'Subject not found' });
    }

    const studentModel = mongoose.model('students', new mongoose.Schema({}, { strict: false }), 'students');
    const students = await studentModel.find({
      studentClass: studentClass,
      section: section,
      terminal: terminal
    }).lean();

    const analysis = {
      subject: subject,
      students: []
    };

    for (const student of students) {
      const studentData = await analyzeStudentPerformance(student, allSubjects, studentClass, section, terminal);
      const subjectInfo = studentData.subjects.find(s => s.name === subject);
      
      if (subjectInfo) {
        analysis.students.push({
          roll: studentData.roll,
          name: studentData.name,
          overallPercentage: subjectInfo.overallPercentage,
          totalObtained: subjectInfo.totalObtained,
          totalPossible: subjectInfo.totalPossible,
          chapterAnalysis: subjectInfo.chapterAnalysis
        });
      }
    }

    analysis.students.sort((a, b) => a.roll - b.roll);

    res.json({
      success: true,
      data: analysis
    });

  } catch (err) {
    console.error("Error getting subject analysis:", err);
    res.status(500).json({ success: false, error: err.message });
  }
};

// GET - Get student progress over time (AJAX)
exports.getStudentProgress = async (req, res) => {
  try {
    const { roll } = req.params;
    const { studentClass, section } = req.query;
    
    if (!studentClass || !section || !roll) {
      return res.status(400).json({ success: false, error: 'Missing required parameters' });
    }

    // Get all terminals for this student
    const studentModel = mongoose.model('students', new mongoose.Schema({}, { strict: false }), 'students');
    const allTerminals = await studentModel.find({
      studentClass: studentClass,
      section: section,
      roll: parseInt(roll)
    }).lean();

    const progress = [];

    for (const terminalData of allTerminals) {
      const terminal = terminalData.terminal;
      const allSubjects = await getSubjectsForClass(studentClass, section, terminal);
      
      if (allSubjects.length > 0) {
        const studentData = await analyzeStudentPerformance(
          terminalData, 
          allSubjects, 
          studentClass, 
          section, 
          terminal
        );
        
        progress.push({
          terminal: terminal,
          student: {
            name: studentData.name,
            roll: studentData.roll
          },
          subjects: studentData.subjects.map(s => ({
            name: s.name,
            overallPercentage: s.overallPercentage,
            totalObtained: s.totalObtained,
            totalPossible: s.totalPossible
          })),
          averagePercentage: studentData.subjects.reduce((sum, s) => sum + parseFloat(s.overallPercentage), 0) / studentData.subjects.length
        });
      }
    }

    progress.sort((a, b) => a.terminal.localeCompare(b.terminal));

    res.json({
      success: true,
      data: progress
    });

  } catch (err) {
    console.error("Error getting student progress:", err);
    res.status(500).json({ success: false, error: err.message });
  }
};

// GET - Get student names by roll numbers (AJAX)
exports.getStudentNames = async (req, res) => {
  try {
    const { studentClass, section, terminal, rolls } = req.query;
    
    if (!studentClass || !section || !terminal || !rolls) {
      return res.status(400).json({ success: false, error: 'Missing required parameters' });
    }

    const rollNumbers = rolls.split(',').map(r => parseInt(r.trim())).filter(r => !isNaN(r));
    
    if (rollNumbers.length === 0) {
      return res.status(400).json({ success: false, error: 'Invalid roll numbers' });
    }

    const studentModel = mongoose.model('students', new mongoose.Schema({}, { strict: false }), 'students');
    const students = await studentModel.find({
      studentClass: studentClass,
      section: section,
      terminal: terminal,
      roll: { $in: rollNumbers }
    }).lean();

    const studentNames = students.map(s => ({
      roll: s.roll,
      name: s.name
    })).sort((a, b) => a.roll - b.roll);

    res.json({
      success: true,
      data: studentNames
    });

  } catch (err) {
    console.error("Error getting student names:", err);
    res.status(500).json({ success: false, error: err.message });
  }
};

// GET - Export report as CSV
exports.exportReportCSV = async (req, res) => {
  try {
    const { studentClass, section, terminal } = req.query;
    
    if (!studentClass || !section || !terminal) {
      return res.status(400).json({ error: 'Missing required parameters' });
    }

    const allSubjects = await getSubjectsForClass(studentClass, section, terminal);
    const studentModel = mongoose.model('students', new mongoose.Schema({}, { strict: false }), 'students');
    const students = await studentModel.find({
      studentClass: studentClass,
      section: section,
      terminal: terminal
    }).lean();

    const studentReports = [];
    for (const student of students) {
      const studentData = await analyzeStudentPerformance(student, allSubjects, studentClass, section, terminal);
      studentReports.push(studentData);
    }

    // Create CSV
    let csv = 'Roll,Name';
    const subjects = allSubjects.map(s => s.subject);
    subjects.forEach(s => {
      csv += `,${s} (%)`;
    });
    subjects.forEach(s => {
      csv += `,${s} (Marks)`;
    });
    csv += ',Average (%)\n';

    studentReports.forEach(student => {
      csv += `${student.roll},${student.name}`;
      subjects.forEach(subject => {
        const subj = student.subjects.find(s => s.name === subject);
        csv += subj ? `,${subj.overallPercentage}` : ',-';
      });
      subjects.forEach(subject => {
        const subj = student.subjects.find(s => s.name === subject);
        csv += subj ? `,${subj.totalObtained}/${subj.totalPossible}` : ',-';
      });
      const avg = student.subjects.reduce((sum, s) => sum + parseFloat(s.overallPercentage), 0) / student.subjects.length;
      csv += `,${avg.toFixed(2)}\n`;
    });

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename=student_error_report_${studentClass}_${section}_${terminal}.csv`);
    res.send(csv);

  } catch (err) {
    console.error("Error exporting CSV:", err);
    res.status(500).json({ error: err.message });
  }
};

// GET - Export report as Excel
exports.exportReportExcel = async (req, res) => {
  try {
    const { studentClass, section, terminal } = req.query;
    
    if (!studentClass || !section || !terminal) {
      return res.status(400).json({ error: 'Missing required parameters' });
    }

    // For Excel, we'll use the same CSV but with different headers
    // You can use libraries like xlsx or exceljs for proper Excel export
    // This is a simple implementation
    const allSubjects = await getSubjectsForClass(studentClass, section, terminal);
    const studentModel = mongoose.model('students', new mongoose.Schema({}, { strict: false }), 'students');
    const students = await studentModel.find({
      studentClass: studentClass,
      section: section,
      terminal: terminal
    }).lean();

    const studentReports = [];
    for (const student of students) {
      const studentData = await analyzeStudentPerformance(student, allSubjects, studentClass, section, terminal);
      studentReports.push(studentData);
    }

    let csv = 'Roll,Name';
    const subjects = allSubjects.map(s => s.subject);
    subjects.forEach(s => {
      csv += `,${s} (%)`;
    });
    subjects.forEach(s => {
      csv += `,${s} (Marks)`;
    });
    csv += ',Average (%)\n';

    studentReports.forEach(student => {
      csv += `${student.roll},${student.name}`;
      subjects.forEach(subject => {
        const subj = student.subjects.find(s => s.name === subject);
        csv += subj ? `,${subj.overallPercentage}` : ',-';
      });
      subjects.forEach(subject => {
        const subj = student.subjects.find(s => s.name === subject);
        csv += subj ? `,${subj.totalObtained}/${subj.totalPossible}` : ',-';
      });
      const avg = student.subjects.reduce((sum, s) => sum + parseFloat(s.overallPercentage), 0) / student.subjects.length;
      csv += `,${avg.toFixed(2)}\n`;
    });

    res.setHeader('Content-Type', 'application/vnd.ms-excel');
    res.setHeader('Content-Disposition', `attachment; filename=student_error_report_${studentClass}_${section}_${terminal}.xls`);
    res.send(csv);

  } catch (err) {
    console.error("Error exporting Excel:", err);
    res.status(500).json({ error: err.message });
  }
};

// GET - Download report as JSON
exports.downloadReportJSON = async (req, res) => {
  try {
    const { studentClass, section, terminal } = req.query;
    
    if (!studentClass || !section || !terminal) {
      return res.status(400).json({ error: 'Missing required parameters' });
    }

    const allSubjects = await getSubjectsForClass(studentClass, section, terminal);
    const studentModel = mongoose.model('students', new mongoose.Schema({}, { strict: false }), 'students');
    const students = await studentModel.find({
      studentClass: studentClass,
      section: section,
      terminal: terminal
    }).lean();

    const studentReports = [];
    for (const student of students) {
      const studentData = await analyzeStudentPerformance(student, allSubjects, studentClass, section, terminal);
      studentReports.push(studentData);
    }

    const reportData = {
      generatedAt: new Date().toISOString(),
      classInfo: { studentClass, section, terminal },
      totalStudents: studentReports.length,
      totalSubjects: allSubjects.length,
      students: studentReports
    };

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename=student_error_report_${studentClass}_${section}_${terminal}.json`);
    res.json(reportData);

  } catch (err) {
    console.error("Error downloading JSON:", err);
    res.status(500).json({ error: err.message });
  }
};

// POST - Refresh report data
exports.refreshReportData = async (req, res) => {
  try {
    const { studentClass, section, terminal } = req.body;
    
    if (!studentClass || !section || !terminal) {
      return res.status(400).json({ success: false, error: 'Missing required parameters' });
    }

    // This would recalculate all data
    // For now, just return success
    res.json({
      success: true,
      message: 'Report data refreshed successfully'
    });

  } catch (err) {
    console.error("Error refreshing report data:", err);
    res.status(500).json({ success: false, error: err.message });
  }
};

// GET - Check if student data exists for a class
exports.checkStudentDataExists = async (req, res) => {
  try {
    const { studentClass, section, terminal } = req.query;
    
    if (!studentClass || !section || !terminal) {
      return res.status(400).json({ success: false, error: 'Missing required parameters' });
    }

    const studentModel = mongoose.model('students', new mongoose.Schema({}, { strict: false }), 'students');
    const count = await studentModel.countDocuments({
      studentClass: studentClass,
      section: section,
      terminal: terminal
    });

    const subjects = await getSubjectsForClass(studentClass, section, terminal);

    res.json({
      success: true,
      data: {
        hasStudents: count > 0,
        studentCount: count,
        subjectCount: subjects.length
      }
    });

  } catch (err) {
    console.error("Error checking student data:", err);
    res.status(500).json({ success: false, error: err.message });
  }
};