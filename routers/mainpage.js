const express = require('express');
const student = express.Router();
const controller = require('../controller/controller')
const dailydashboardcontroller = require('../controller/dailydashboardcontroller')
const newscontroller = require('../controller/newscontroller')
const examcontroller = require('../controller/examconntroller')
const examConfigurationController = require('../controller/examConfigurationController')
const lockcontroller = require('../controller/lockcontroller')
const nursecontroller = require('../controller/nursecontroller')
const noticecontroller = require('../controller/noticecontroller/noticecontroller')
const multer  = require('multer')
const newthemecontroller = require('../controller/newthemecontroller')
const examdashboardcontroller = require('../controller/examdashboardcontroller')
const attendancecontroller = require('../controller/attendancecontroller')
const practical410controller = require('../controller/practical410controller')
const themecontroller = require('../controller/themecontroller')
const eventcontroller = require('../controller/eventcontroller')
const ecdcontroller = require('../controller/ecdgradecontroller')
const {verifytoken,authorized,isAdmin,isnewsAdmin,isAllowedHome}=require('../middleware/auth')

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, './uploads/') 
    // Ensure this directory exists
  },
  filename: function (req, file, cb) {
    
    cb(null, Date.now() + '-' + file.originalname)
     // Use original name or modify as needed

  }
 //exports filename to controller.js
})

const upload = multer({ storage: storage })

const marksheetImageStorage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, './public/');
  },
  filename: function (req, file, cb) {
    if (file.fieldname === 'schoolImage') {
      cb(null, 'school.jpg');
      return;
    }
    if (file.fieldname === 'schoolLogo') {
      cb(null, 'image.png');
      return;
    }
    cb(null, file.originalname);
  }
});

const uploadMarksheetImages = multer({ storage: marksheetImageStorage });


const {authenticateToken} = require('../middleware/loginmiddleware')

const {authenticateTokenStudent} = require('../middleware/loginmiddleware')
const admincontrol = require('../controller/admincontroller');
const { verify } = require('jsonwebtoken');




// Secure password reset route
student.post('/reset-password', verifytoken, authorized, isAdmin, admincontrol.resetPassword);

student.get('/admin/login',admincontrol.adminlogin)
student.post('/admin/login',admincontrol.adminloginpost)
student.get('/admin/logout', (req, res) => {
  res.clearCookie('token');
  return res.redirect('/admin/login');
});

student.get('/',verifytoken,authorized,isAllowedHome,controller.homePage)
student.get('/dashboard/today-employee-attendance',verifytoken,authorized,isAdmin,controller.getTodayEmployeeAttendanceDashboardMetrics)

student.get('/admin/term/:terminal',verifytoken,authorized,isAdmin,admincontrol.admin)
student.get('/analysisentrycounter',verifytoken,authorized,isAdmin,admincontrol.analysisEntryCounter)
student.get('/report',verifytoken,authorized,isAdmin,admincontrol.report)
student.get('/reportprint',verifytoken,authorized,isAdmin,admincontrol.reportprint)
student.get('/admin/comparisionprint',verifytoken,authorized,isAdmin,admincontrol.comparisionPrint)
student.get('/admin/portfolio/eventscholarship',verifytoken,authorized,isAdmin,examdashboardcontroller.eventScholarshipReport)
student.get('/newform',verifytoken,authorized,controller.newform)

student.get('/admin/marksheetsetup',verifytoken,authorized,isAdmin,admincontrol.marksheetSetupForm)
student.post('/admin/marksheetsetup',verifytoken,authorized,isAdmin,uploadMarksheetImages.fields([{ name: 'schoolImage', maxCount: 1 }, { name: 'schoolLogo', maxCount: 1 }]),admincontrol.marksheetSetupSave)

student.get('/admin/subject/:subId?',verifytoken,authorized,admincontrol.showSubject)

student.post('/admin/subjectadd/:subId?',verifytoken,authorized,upload.single('questionPaperOfClass'),admincontrol.addSubject)
student.get('/admin/get_subject_data',verifytoken,admincontrol.subjectData)




// GET - Main selection page (class, section, terminal, roll selection)
student.get('/student-error-report', controller.getStudentErrorReportPage);

// GET - View report with data (after selection)
student.get('/student-error-report/view', controller.viewStudentErrorReport);

// GET - Print version of the report (auto-prints)
student.get('/student-error-report/print', controller.printStudentErrorReport);

// GET - Print specific student report by roll number
student.get('/student-error-report/print/:roll', controller.printSingleStudentReport);

// POST - Generate report data via AJAX (returns JSON)
student.post('/student-error-report/generate', controller.generateStudentErrorReport);

// ============================================
// AJAX / API ROUTES - For dynamic data loading
// ============================================

// GET - Get single student report data (AJAX)
student.get('/student-error-report/single', controller.getSingleStudentReport);

// GET - Get all students list for a class (AJAX)
student.get('/student-error-report/students', controller.getStudentsList);

// GET - Get available roll numbers for a class (AJAX)
student.get('/student-error-report/rolls', controller.getAvailableRolls);

// ============================================
// BULK OPERATIONS
// ============================================

// GET - Print all students without filtering
student.get('/student-error-report/print-all', controller.printAllStudents);

// GET - Print selected students by roll numbers
student.get('/student-error-report/print-selected', controller.printSelectedStudents);

// GET - Print summary report (only chapter summaries, no details)
student.get('/student-error-report/print-summary', controller.printSummaryReport);

// ============================================
// ANALYTICS ROUTES
// ============================================

// GET - Get class-wise error analysis summary
student.get('/student-error-report/class-summary', controller.getClassErrorSummary);

// GET - Get subject-wise error analysis
student.get('/student-error-report/subject-analysis', controller.getSubjectErrorAnalysis);

// GET - Get student progress over time (if multiple terminals)
student.get('/student-error-report/progress/:roll', controller.getStudentProgress);

// ============================================
// EXPORT ROUTES
// ============================================

// GET - Export report as CSV
student.get('/student-error-report/export-csv', controller.exportReportCSV);

// GET - Export report as Excel
student.get('/student-error-report/export-excel', controller.exportReportExcel);

// GET - Download report as JSON data
student.get('/student-error-report/download-json', controller.downloadReportJSON);

// ============================================
// UTILITY ROUTES
// ============================================

// POST - Refresh/recalculate report data
student.post('/student-error-report/refresh', controller.refreshReportData);

// GET - Get student names by roll numbers (AJAX)
student.get('/student-error-report/student-names', controller.getStudentNames);

student.get('/admin/class/:classId?',verifytoken,authorized,isAdmin,admincontrol.showClass)
student.get('/class/:classId/:section?/:terminal?',verifytoken,authorized,isAdmin,admincontrol.showClass)
student.post('/admin/class/:classId?',verifytoken,authorized,isAdmin,admincontrol.addClass)
student.get('/admin/terminal',verifytoken,authorized,isAdmin,admincontrol.addTerminal)
student.post('/admin/terminal/:terminalId?',verifytoken,authorized,isAdmin,admincontrol.addTerminalpost)
student.get('/admin/terminal/:terminalId/:editing?',verifytoken,authorized,isAdmin,admincontrol.editTerminal)
student.get('/delete/terminal/:terminalId',verifytoken,authorized,isAdmin,admincontrol.deleteTerminal)
student.get('/admin/new/subject',verifytoken,authorized,isAdmin,admincontrol.addNewSubject)
student.post('/admin/new/subject/settings/:setting',verifytoken,authorized,isAdmin,admincontrol.updateNewSubjectSettings)
student.post('/admin/new/subject/:subjectId?',verifytoken,authorized,isAdmin,admincontrol.addNewSubjectPost)
student.get('/admin/new/subject/:subjectId/:editing?',verifytoken,authorized,isAdmin,admincontrol.editNewSubject)
student.get('/delete/new/subject/:subjectId',verifytoken,authorized,isAdmin,admincontrol.deleteNewSubject)
student.get('/admin/optional-students',verifytoken,authorized,isAdmin,admincontrol.optionalSubStudentPage)
student.post('/admin/optional-students/save',verifytoken,authorized,isAdmin,admincontrol.saveOptionalSubStudents)

student.get('/delete/subject/:subjectId/:subjectname?',verifytoken,authorized,admincontrol.deleteSubject)
student.get('/delete/class/:classId',verifytoken,authorized,isAdmin,admincontrol.deleteStudentClass)
student.get('/admin/editsub/:subId/:editing?',verifytoken,authorized,admincontrol.editSub)
student.get('/admin/editclass/:classId/:editing?',verifytoken,authorized,admincontrol.editClass)
// Route for editing a student
student.get('/edit-student/:studentId/:subjectinput?/:studentClass?/:section?/:terminal?',verifytoken,authorized, controller.editStudent);

// Route for updating a student
student.post('/update-student/:studentId/:subjectinput/:studentClass/:section/:terminal',verifytoken,authorized,controller.updateStudent);

// Route for deleting a student
student.get('/delete-student/:studentId/:subjectinput?/:studentClass?/:section?/:terminal?',verifytoken,authorized,controller.deleteStudent);
student.get('/crossheet',verifytoken,authorized,isAdmin,admincontrol.cross_sheet)
student.get('/teacher/:subject/:controller',verifytoken,authorized,controller.studentclass)

student.get('/findData/:subjectinput/:studentClass/:section/:terminal',verifytoken,authorized,controller.findData)
student.get('/findData/:subjectinput/:studentClass/:section/:termwise/:status',verifytoken,authorized,controller.termwisestatus)
// student.get('/findData/:subjectinput/:studentClass/:section/:termwise/:termwisereport/:status',verifytoken,authorized,controller.termwisedata)
student.get('/findData/:subjectinput/:studentClass/:section/:termwise/:termwisereport/:status/:qno/:terminal',verifytoken,authorized,controller.termdetail)

student.get('/student_data/:subjectinput/:studentClass/:section/:terminal', verifytoken,authorized,controller.studentrecord)
student.post('/search/:subject/:studentClass/:section/:terminal',verifytoken,authorized,controller.search)



// Temporary debug route
student.get('/debug/:subjectinput/:studentClass/:section/:terminal',verifytoken,authorized, (req, res) => {
  const { subjectinput, studentClass, section, terminal } = req.params;
  
  // Get subject data similar to the showForm controller
  const Model = require('../model/schema');
  Model.find({ subject: subjectinput })
    .then(subjects => {
      if (!subjects) {
        return res.status(404).render('404');
      }
      res.render('debug', {
        subjects,
        subjectname: subjectinput,
        studentClass,
        section,
        terminal,
        totalEntries: 0
      });
    })
    .catch(err => {
      console.error(err);
      res.status(500).send('Server Error');
    });
});

student.get('/studentData/:subjectinput/:studentClass/:section/:qno/:status/:terminal',verifytoken,authorized,controller.studentData)
// student.get('/totalStudent/:subjectinput/:studentClass/:section/:terminal',verifytoken,authorized,controller.totalStudent)
student.get('/checkroll/:subjectinput/:studentClass/:section/:terminal',verifytoken,authorized,controller.checkroll)
student.get('/checksubjectexist',verifytoken,authorized,admincontrol.subjectlistcheck)
// Debug route to check available subjects
student.get('/debug/subjects', verifytoken,authorized,async (req, res) => {
  try {
    const mongoose = require('mongoose');
    const { subjectSchema } = require('../model/adminschema');
    const subjectlist = mongoose.model("subjectlist", subjectSchema, "subjectlist");
    
    // Get all subjects
    const subjects = await subjectlist.find({}).lean();
    
    // Get all collections
    const collections = await mongoose.connection.db.listCollections().toArray();
    const collectionNames = collections.map(c => c.name);
    
    res.json({
      totalSubjects: subjects.length,
      subjects: subjects.map(s => ({
        name: s.subject,
        max: s.max,
        existsAsCollection: collectionNames.includes(s.subject)
      })),
      availableCollections: collectionNames
    });
  } catch (error) {
    res.status(500).json({
      error: error.message,
      stack: error.stack
    });
  }
});
student.get('/studentrecord',verifytoken,authorized,isAdmin,upload.single('studentRecords'),admincontrol.studentrecord)
student.post('/studentrecord',verifytoken,authorized,isAdmin,upload.single('studentRecords'),admincontrol.studentrecordpost)
student.get('/studentrecord/template',verifytoken,authorized,isAdmin,admincontrol.downloadStudentRecordTemplate)
student.post('/studentrecord/add',verifytoken,authorized,isAdmin,admincontrol.studentrecordadd)
student.get('/studentrecord/edit/:studentId/:editing?',verifytoken,authorized,isAdmin,admincontrol.studentrecordedit)
student.post('/studentrecord/delete/:studentId',verifytoken,authorized,isAdmin,admincontrol.studentrecorddelete)
student.post('/studentrecord/update-field',verifytoken,authorized,isAdmin,admincontrol.updateStudentRecordField)
student.post('/studentrecord/bulk-update',verifytoken,authorized,isAdmin,admincontrol.bulkUpdateStudentRecords)
student.post('/studentrecord/bulk-delete',verifytoken,authorized,isAdmin,admincontrol.bulkDeleteStudentRecords)
student.get('/student-transfer', verifytoken, authorized, admincontrol.showStudentTransfer)
student.post('/student-transfer', verifytoken, authorized, admincontrol.transferStudentRecords)
student.get('/user',verifytoken,authorized,isAdmin,admincontrol.showuser)
student.post('/user/:userId?',verifytoken,authorized,isAdmin,admincontrol.saveuser)
// Route to view/display uploaded files in browser
student.get('/view-file/:filename',verifytoken,authorized, admincontrol.viewFile)
student.get('/marksheet',verifytoken,authorized,isAdmin, admincontrol.marksheet);
student.get('/deleteanalysis',verifytoken,authorized,isAdmin, admincontrol.deleteAnalysisPage);
student.post('/deleteanalysis',verifytoken,authorized,isAdmin, admincontrol.deleteAnalysis);
student.get('/marksheetprint',verifytoken,authorized,isAdmin, admincontrol.marksheetprint);
student.get('/copytheory',verifytoken,authorized,isAdmin, admincontrol.copytheory);
student.get('/user/delete-teacher/:teacherId', verifytoken, authorized, isAdmin, admincontrol.deleteTeacher);
student.get('/teacher-record', verifytoken, authorized, isAdmin, admincontrol.showTeacherRecord);
student.get('/teacher-record/teachers', verifytoken, authorized, isAdmin, admincontrol.searchTeacherRecordTeachers);
student.post('/teacher-record', verifytoken, authorized, isAdmin, admincontrol.saveTeacherRecord);
// Update existing issue
student.post('/teacher-record/issue/:issueId', verifytoken, authorized, isAdmin, admincontrol.updateTeacherIssue);
// Get teacher record data for editing
student.get('/teacher-record/data', verifytoken, authorized, isAdmin, admincontrol.getTeacherRecordData);

student.get('/practical',verifytoken,authorized, admincontrol.practicalMarks);
student.post('/practicalMarks/autoSave',verifytoken,authorized, admincontrol.autoSavePracticalMarks);
// Enhanced file viewer routes for better VM compatibility
student.get('/file-viewer/:filename', (req, res) => {
  const filename = req.params.filename;
  const path = require('path');
  const fs = require('fs');
  const rootDir = require('../utils/path').rootDir;
  const filePath = path.join(rootDir, 'uploads', filename);
  
  // Check if file exists
  if (!fs.existsSync(filePath)) {
    return res.status(404).render('404', { message: 'File not found' });
  }
  
  res.render('file-viewer', { filename: filename });
});

student.get('/view-pdf/:filename', (req, res) => {
  const filename = req.params.filename;
  const path = require('path');
  const fs = require('fs');
  const rootDir = require('../utils/path').rootDir;
  const filePath = path.join(rootDir, 'uploads', filename);
  
  // Check if file exists
  if (!fs.existsSync(filePath)) {
    return res.status(404).send('File not found');
  }
  
  // Serve PDF with explicit headers for VM compatibility
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', 'inline; filename="' + filename + '"');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'public, max-age=31536000');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  
  // Send the file
  res.sendFile(filePath);
});

// Diagnostic route for VM deployment issues
student.get('/admin/diagnostics', admincontrol.diagnostics)
student.get('/user/edit-teacher/:userId/:editing?', verifytoken, authorized, isAdmin, admincontrol.editTeacher);

student.get('/newsadmin',verifytoken,authorized,isnewsAdmin,newscontroller.newsadmin);
student.post(
  '/newsadmin',
  verifytoken,
  authorized,
  isnewsAdmin,
  upload.fields([
    { name: 'image1', maxCount: 1 },     // matches form name
    { name: 'image2', maxCount: 1 }      // matches form name
  ]),
  newscontroller.savenewspost
);

student.get('/news', newscontroller.getNewsJson);
student.get('/newsdescription', newscontroller.getNewsPage);

student.get('/notice', verifytoken, authorized, noticecontroller.noticeList);
student.get('/notice/unread-count', verifytoken, authorized, noticecontroller.unreadNoticeCount);
student.get('/notice/add', verifytoken, authorized, isAdmin, noticecontroller.addNoticePage);
student.post('/notice/add', verifytoken, authorized, isAdmin, noticecontroller.uploadNoticeImages, noticecontroller.createNotice);
student.get('/notice/share/:id', noticecontroller.publicNoticeShare);
student.get('/notice/:id/edit', verifytoken, authorized, isAdmin, noticecontroller.editNoticePage);
student.post('/notice/:id/edit', verifytoken, authorized, isAdmin, noticecontroller.uploadNoticeImages, noticecontroller.updateNotice);
student.post('/notice/:id/delete', verifytoken, authorized, isAdmin, noticecontroller.deleteNotice);
student.get('/notice/:id', verifytoken, authorized, noticecontroller.noticeDescription);

// Support both POST and DELETE for news deletion (AJAX prefers DELETE)
student.delete('/newsadmin/delete/:id', verifytoken, authorized, isnewsAdmin, newscontroller.deleteNews);
student.post('/newsadmin/delete/:id', verifytoken, authorized, isnewsAdmin, newscontroller.deleteNews);

student.get('/newsadmin/edit', verifytoken, authorized, isnewsAdmin, newscontroller.editNewsPage);
student.post('/newsadmin/update', verifytoken, authorized, isnewsAdmin, upload.fields([
  { name: 'image1', maxCount: 1 },
  { name: 'image2', maxCount: 1 }
]), newscontroller.updateNews);

//exam part started here
student.get('/examform',verifytoken,authorized,examcontroller.loadForm)
student.get('/admin/entrypagesetup',verifytoken,authorized,isAdmin,examcontroller.entryPageSetup)
student.post('/admin/entrypagesetup',verifytoken,authorized,isAdmin,examcontroller.saveEntryPageSetup)
student.get('/admin/exam-configuration',verifytoken,authorized,isAdmin,examConfigurationController.showExamConfiguration)
student.post('/admin/exam-configuration',verifytoken,authorized,isAdmin,examConfigurationController.saveExamConfiguration)
student.get('/overallgpagrade',verifytoken,authorized,isAdmin,examdashboardcontroller.overallGpaGrade)
student.get('/entryform',verifytoken,authorized,lockcontroller.checkEntryLocker,examcontroller.entryform)
student.post('/entryform',verifytoken,authorized,lockcontroller.checkEntryLocker,examcontroller.saveEntryform)

student.post('/entryformpreprimary',verifytoken,authorized,lockcontroller.checkEntryLocker,examcontroller.saveEntryFormPrePrimay)
// Persist totalWorksheet for entire class/section/subject
student.post('/entryform/setTotalWorksheet',verifytoken,authorized,isAdmin,lockcontroller.checkEntryLocker,examcontroller.setTotalWorksheetForClass)
student.get('/getPreviousmarks',verifytoken,authorized,examcontroller.getPreviousmarks)
student.get('/getAttendanceData',verifytoken,authorized,examcontroller.getAttendanceData)
student.get('/exammanagement',verifytoken,authorized,isAdmin,examdashboardcontroller.examManagement)
student.get('/formatchoose',verifytoken,authorized,isAdmin,examdashboardcontroller.formatChoose)
student.get('/generatemarksheet',verifytoken,authorized,isAdmin,examdashboardcontroller.generateMarksheet)
student.get('/schoolanalysis',verifytoken,authorized,isAdmin,examdashboardcontroller.schoolanalysis);
student.get('/quantamanalysis',verifytoken,authorized,isAdmin,examdashboardcontroller.quantamanalysis);
student.get('/gradecounter',verifytoken,authorized,isAdmin,examdashboardcontroller.getGradeCounter);


student.get('/ecd-gradecounter', ecdcontroller.getECDGradeCounter);

// Export to Excel
student.get('/ecd-gradecounter/export', ecdcontroller.exportECDGradeCounterExcel);

student.get('/subjectwiseanalysis',verifytoken,authorized,isAdmin,examdashboardcontroller.subjectWiseanalysis);

student.get('/teacheranalysis',verifytoken,authorized,isAdmin,examdashboardcontroller.teacherAnalysis);

student.get('/subjectwisefail',verifytoken,authorized,isAdmin,examdashboardcontroller.subjectWiseFailStudents);
student.get('/admitcard',verifytoken,authorized,isAdmin,examdashboardcontroller.admitCard)
student.get('/routineterminalchoose'  ,verifytoken,authorized,isAdmin,examdashboardcontroller.routineTerminalChoose)
student.get('/examroutine',verifytoken,authorized,isAdmin,examdashboardcontroller.examRoutine)
student.post('/saveexamroutine',verifytoken,authorized,isAdmin,examdashboardcontroller.saveExamRoutine)
student.get('/analytics',verifytoken,authorized,isAdmin,examdashboardcontroller.analytics)
student.get('/editroutine',verifytoken,authorized,isAdmin,examdashboardcontroller.editRoutine)
student.get('/deleteroutine',verifytoken,authorized,isAdmin,examdashboardcontroller.deleteRoutine)
student.get('/ledger',verifytoken,authorized,isAdmin,examdashboardcontroller.ledger)
student.get('/myresult',examdashboardcontroller.myResult)
student.get('/locker',verifytoken,authorized,isAdmin,lockcontroller.locker);
student.post('/locker/save',verifytoken,authorized,isAdmin,lockcontroller.saveLocker);
student.post('/locker/save-bulk',verifytoken,authorized,isAdmin,lockcontroller.saveLockerBulk);
student.post('/locker/save-all',verifytoken,authorized,isAdmin,lockcontroller.saveLockerAll);
student.post('/locker/save',verifytoken,authorized,isAdmin,lockcontroller.saveLocker);
student.get('/dailydashboard',verifytoken,authorized,isAdmin,dailydashboardcontroller.dailydashboard);
student.get('/formatchoosestudent',examdashboardcontroller.formatChooseStudent)
student.get('/student/generatemarksheet',examdashboardcontroller.generateMarksheetStudent)
student.get('/studentportfolio',verifytoken,authorized,examdashboardcontroller.studentPortfolio)
student.get('/printportfolio',verifytoken,authorized,examdashboardcontroller.printPortfolio)
student.get('/projectcounter',verifytoken,authorized,practical410controller.projectWorkCounter)
student.get('/projectlist',verifytoken,authorized,practical410controller.projectList)
student.post('/addComplaint',verifytoken,authorized,examdashboardcontroller.addComplaint)
student.post('/studentportfolio/parent-meeting',verifytoken,authorized,examdashboardcontroller.addParentMeeting)
student.post('/studentportfolio/achievement',verifytoken,authorized,examdashboardcontroller.addPortfolioAchievement)
student.put('/complaint/:id',verifytoken,authorized,examdashboardcontroller.updateComplaint)
student.post('/studentportfolio/record',verifytoken,authorized,examdashboardcontroller.saveStudentRecordFromPortfolio)
student.post('/studentportfolio/call-log',verifytoken,authorized,attendancecontroller.saveFrontdeskCallLog)

student.get('/healthrecord',verifytoken,nursecontroller.showHealthRecordForm)

//render summary page of attendance
student.get('/attendance-summary', attendancecontroller.renderAttendanceSummary);

// Main API endpoints
student.get('/api/attendance/filter-options', attendancecontroller.getFilterOptions);
student.get('/api/attendance/summary', attendancecontroller.getAttendanceSummaryclassWise);

// Additional API endpoints
student.get('/api/attendance/student', attendancecontroller.getStudentAttendance);
student.get('/api/attendance/month', attendancecontroller.getMonthAttendance);
student.get('/api/attendance/stats', attendancecontroller.getAttendanceStats);
student.post('/api/attendance/add', attendancecontroller.addAttendance);
student.get('/api/attendance/export', attendancecontroller.exportAttendanceCSV);

// Original function
student.get('/api/attendance/data', attendancecontroller.getAttendanceData);



student.get('/healthrecord/students',verifytoken,nursecontroller.searchStudents)
student.get('/healthrecord/records',verifytoken,nursecontroller.getHealthRecordsFiltered)
student.post('/healthrecord',verifytoken,nursecontroller.createHealthRecord)
student.post('/healthrecord/refer',verifytoken,nursecontroller.updateHealthRecordReferral)
student.get('/healthrecord/bmi', verifytoken, nursecontroller.showBmiForm)
student.get('/healthrecord/bmi/filter-options', verifytoken, nursecontroller.getBmiFilterOptions)
student.get('/healthrecord/bmi/students', verifytoken,  nursecontroller.getBmiStudents)
student.post('/healthrecord/bmi/save', verifytoken, nursecontroller.saveBmiRows)
student.get('/healthrecord/bp/add', verifytoken, nursecontroller.showBpRecordForm)
student.get('/healthrecord/bp/staff', verifytoken, nursecontroller.getStaffList)
student.post('/healthrecord/bp/staff/upload', verifytoken, upload.single('staffCsv'), nursecontroller.uploadStaffCsv)
student.post('/healthrecord/bp/save', verifytoken, nursecontroller.saveBpRows)
student.get('/healthrecord/medicine', verifytoken, nursecontroller.showMedicineForm)
student.get('/healthrecord/medicine/list', verifytoken, nursecontroller.getMedicineNames)
student.post('/healthrecord/medicine', verifytoken,  nursecontroller.saveMedicineName)
student.post('/healthrecord/medicine/update/:id', verifytoken, nursecontroller.updateMedicineName)
student.post('/healthrecord/medicine/delete/:id', verifytoken, nursecontroller.deleteMedicineName)
student.get('/healthrecord/medicine/distributed', verifytoken, nursecontroller.showMedicineDistributedRecordForm)
student.get('/healthrecord/medicine/distributed/options', verifytoken,  nursecontroller.getMedicineDistributionOptions)
student.get('/healthrecord/medicine/distributed/students', verifytoken, nursecontroller.getMedicineDistributionStudents)
student.post('/healthrecord/medicine/distributed/save', verifytoken,  nursecontroller.saveMedicineDistributionRecords)
student.get('/healthrecord/padrecord', verifytoken, nursecontroller.showPadRecordForm)
student.get('/healthrecord/padrecord/records', verifytoken,  nursecontroller.getPadRecordsFiltered)
student.post('/healthrecord/padrecord', verifytoken, nursecontroller.savePadRecord)
student.get('/healthrecord/analytics', verifytoken, nursecontroller.showHealthAnalytics)

//entryform slip practical api
student.get('/getpracticalslipdata',verifytoken,authorized,examcontroller.getPracticalSlipData)
// Theme Routes Start Here
student.get('/theme', verifytoken, authorized, themecontroller.themeopener);
student.get('/cascounter', verifytoken, authorized, themecontroller.themeAssessmentCounter);
student.get('/themeform', verifytoken, authorized, themecontroller.themeform);
student.get('/themefillupform', verifytoken, authorized, themecontroller.themefillupform);
student.post('/themefillupform', verifytoken, authorized, themecontroller.themefillupformsave);
student.post('/themeform', verifytoken, authorized, newthemecontroller.themeformSavenew);
student.get('/thememarks', verifytoken, authorized, themecontroller.themeformMarks);
student.post('/autosave-themefillup', verifytoken, authorized, themecontroller.autoSaveThemeFillup);
student.post('/autosave-projectrubrik', verifytoken, authorized, practical410controller.autoSaveRubrik);
student.get('/thememarksofstudent', verifytoken, authorized, themecontroller.thememarksheetOfStudent);
student.get('/themewisemarks', verifytoken, authorized, themecontroller.themewisemarks);
student.get('/themeMarksheet', verifytoken, authorized, themecontroller.themeMarksheet);
//api to send themedata
student.get('/getthemedata',verifytoken,authorized,themecontroller.sendthemeData);
student.get('/themeslip', verifytoken, authorized, themecontroller.themeslip);

student.get('/theme/previous-data', verifytoken, authorized, themecontroller.getPreviousThemeData);
student.get('/theme/student-themes', verifytoken, authorized, themecontroller.getStudentThemes);
student.get('/marksheetsetup',verifytoken,authorized,isAdmin,admincontrol.showmarksheetSetupForm);
student.post('/marksheetsetup',verifytoken,authorized,isAdmin,uploadMarksheetImages.fields([{ name: 'schoolImage', maxCount: 1 }, { name: 'schoolLogo', maxCount: 1 }]),admincontrol.savemarksheetSetupForm);
student.get('/marksheetsetup/delete/:id',verifytoken,authorized,isAdmin,admincontrol.deletemarksheetSetup);


student.get('/class',verifytoken,authorized,practical410controller.chooseClass);
student.get('/evaluationform',verifytoken,authorized,practical410controller.evaluationForm);
student.get('/practicaldetailform/students',verifytoken,authorized,practical410controller.getPracticalFormStudents);
student.get('/practicaldetailform',verifytoken,authorized,practical410controller.showpracticalDetailForm);
student.post('/practicaldetailform',verifytoken,authorized,practical410controller.savepracticalDetailForm);

student.get('/practicalslip',verifytoken,authorized,practical410controller.showpracticalSlip);

// Science Practical Form Routes
student.get('/practicalform', verifytoken, authorized, practical410controller.sciencepracticalForm)

student.post('/sciencepractical', verifytoken, authorized, practical410controller.saveSciencePractical);

// Temporary test route to debug form data
student.post('/test-form-data', (req, res) => {
  console.log('=== TEST FORM DATA ===');
  console.log('Raw body:', JSON.stringify(req.body, null, 2));
  console.log('=== END TEST ===');
  res.json({ received: req.body });
});
student.post('/scienceData', verifytoken, authorized, practical410controller.saveScienceData);
student.post('/practicalprojectform/maximum-marks-preference', verifytoken, authorized, isAdmin, practical410controller.saveMaximumMarksPreference);
student.post('/practicalprojectform', verifytoken, authorized, practical410controller.savepracticalprojectform);
student.post('/upload-project-image', verifytoken, authorized, upload.array('image', 10), practical410controller.uploadProjectImage);
student.get('sciencepractical',verifytoken,authorized,practical410controller.sciencepracticalForm)
student.post('/practicalslipsave', verifytoken, authorized, practical410controller.savepracticalslip);

student.get('/choosesubject',verifytoken,authorized,practical410controller.choosesubject)

student.get('/internalreport',verifytoken,authorized,practical410controller.internalReport)

student.get('/getPracticalData', verifytoken, authorized, practical410controller.getPracticalData);

student.get('/projectrubrikscreate', verifytoken, authorized, practical410controller.projectrubrikscreate);
student.post('/projectrubrikscreatesave',verifytoken,authorized,practical410controller.projectrubrikscreatesave)

student.get('/editprojectrubriks',verifytoken,authorized,practical410controller.editprojectrubriks)
student.get('/deleteprojectrubriks',verifytoken,authorized,practical410controller.deleteprojectrubriks)
student.get('/editpracticalrubriks',verifytoken,authorized,themecontroller.editpracticalrubriks)

student.get('/deletepracticalrubriks',verifytoken,authorized,themecontroller.deletepracticalrubriks)
student.get('/getThemeDataFromDB', verifytoken, authorized, themecontroller.getThemeDataFromDB);
student.get('/get-tools', verifytoken, authorized, themecontroller.getTools);
student.get('/get-aspects', verifytoken, authorized, themecontroller.getAspects);
student.post('/add-tool', verifytoken, authorized, themecontroller.addTool);

student.get('/editlessondata', verifytoken, authorized, practical410controller.editlessondata);
student.get('/deletelessondata', verifytoken, authorized, practical410controller.deletelessondata);
student.get('/attendance', verifytoken, authorized, practical410controller.attendance);
student.post('/attendance', verifytoken, authorized, practical410controller.saveAttendance);

student.get('/showrubriksforadmin', verifytoken, authorized,isAdmin, practical410controller.showrubriksforadmin);
student.get('/seerubriks',verifytoken,authorized,isAdmin,practical410controller.seerubriks)
student.get('/indicatorwisereport',verifytoken,authorized,practical410controller.indicatorwiserecord)

student.get('/datafromanotherclass',verifytoken,authorized,themecontroller.datafromanotherclass)
student.get('/projectdatafromanotherclass',verifytoken,authorized,practical410controller.datafromanotherclass)
// end Theme Routes
student.get('/uploadolddata',verifytoken,authorized,isAdmin,examdashboardcontroller.uploadOldData)
student.post('/uploadCSV',verifytoken,authorized,isAdmin,upload.single('marksFile'),examcontroller.uploadOldDataPost)
// attendance system routes
student.post('/updateanalysistheorymarks',verifytoken,authorized,examcontroller.updateAnalysisTheoryMarks);
student.get('/theoryentrycounter',verifytoken,authorized,isAdmin,examcontroller.theoryEntryCounter);
student.get('/entry-counter',verifytoken,authorized,isAdmin,examcontroller.entryCounter);
student.get('/addchapterselect', verifytoken, authorized, controller.addChapterSelect);
student.get('/addchapter', verifytoken, authorized, controller.addChapterForm);
student.post('/addchapter/single', verifytoken, authorized, controller.addSingleChapter);
student.post('/addchapter', verifytoken, authorized, controller.saveaddChapterForm);
student.delete('/addchapter/group', verifytoken, authorized, controller.deleteChapterGroup);
student.put('/addchapter/classes', verifytoken, authorized, controller.updateChapterClasses);
student.put('/addchapter', verifytoken, authorized, controller.editChapter);
student.delete('/addchapter', verifytoken, authorized, controller.deleteChapter);

student.get('/addtools', verifytoken, authorized, themecontroller.addtoolsForm);
student.post('/addtools/single', verifytoken, authorized, themecontroller.addSingletools);
student.post('/addtools', verifytoken, authorized, themecontroller.saveaddtoolsForm);
student.delete('/addtools/group', verifytoken, authorized, themecontroller.deletetoolsGroup);
student.put('/addtools/classes', verifytoken, authorized, themecontroller.updatetoolsClasses);
student.put('/addtools', verifytoken, authorized, themecontroller.edittools);
student.delete('/addtools', verifytoken, authorized, themecontroller.deletetools);
// Assessment Aspect routes (mirror of addtools)
student.get('/addaspect', verifytoken, authorized, themecontroller.addaspectForm);
student.post('/addaspect/single', verifytoken, authorized, themecontroller.addSingleaspect);
student.post('/addaspect', verifytoken, authorized, themecontroller.saveaddaspectForm);
student.delete('/addaspect/group', verifytoken, authorized, themecontroller.deleteaspectsGroup);
student.put('/addaspect/classes', verifytoken, authorized, themecontroller.updateaspectsClasses);
student.put('/addaspect', verifytoken, authorized, themecontroller.editaspects);
student.delete('/addaspect', verifytoken, authorized, themecontroller.deleteaspects);

// add events
student.get('/createevent', verifytoken, authorized, eventcontroller.createEventForm);
student.get('/createevent/edit/:id', verifytoken, authorized, eventcontroller.createEventForm);
student.post('/createevent', verifytoken, authorized, eventcontroller.saveEvent);
student.post('/createevent/:id/status', verifytoken, authorized, eventcontroller.updateEventStatus);
student.post('/createevent/:id/winners', verifytoken, authorized, eventcontroller.updateEventWinners);
student.get('/events', eventcontroller.listEvents);
student.get('/delete-event/:id', verifytoken, authorized, eventcontroller.deleteEvent);

// push notification routes
student.post("/save-fcm-token", verifytoken, authorized, eventcontroller.saveFcmToken);

// analyis of parents
student.get('/data', verifytoken, authorized, examcontroller.analysisOfParents);

// Parent data analysis routes
student.get('/parentsdata', verifytoken, authorized, isAdmin, examcontroller.parentsDataForm);
student.post('/parentsdata/analyze', verifytoken, authorized, isAdmin, examcontroller.analyzeParentsData);

student.get('/forms/students',verifytoken,authorized,controller.getFormStudents)
student.get('/forms/:subjectinput/:studentClass/:section/:terminal',verifytoken,authorized,controller.showForm)
student.post('/forms/:subjectinput/:studentClass?/:section?/:terminal?',verifytoken,authorized,controller.saveForm)

student.get('/:controller/:subject',verifytoken,authorized,controller.studentclass)
student.get('/:controller/:subject/:studentClass/:section',verifytoken,authorized,controller.terminal)

// Student-specific analysis
student.get('/student-analysis/:subjectinput/:studentClass/:section/:terminal/:roll', verifytoken, authorized, controller.studentAnalysis);
module.exports = student;
