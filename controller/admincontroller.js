const path = require("path");
const express = require("express");
const app = express();
const jwt = require("jsonwebtoken");
// Use libreoffice-convert instead of docx-pdf to avoid PhantomJS crash
const libre = require('libreoffice-convert');
const util = require('util');
const convertAsync = util.promisify(libre.convert);
const bs = require("../utils/bikramSambat")
const mongoose = require("mongoose");
const bodyParser = require("body-parser");
const { rootDir } = require("../utils/path");
const {marksheetSchema} = require("../model/masrksheetschema");
const { classSchema, subjectSchema, terminalSchema,newsubjectSchema,marksheetsetupSchema } = require("../model/adminschema");
const { adminSchema,superadminSchema, teacherSchema} = require("../model/admin");
const { teacherRecordSchema } = require("../model/teacherrecordschema");
const { staffSchema } = require("../model/staffschema");
const EmployeeAttendance = require("../model/employeeSchema/employeeattendanceSchema");
const EmployeeWeekend = require("../model/employeeSchema/employeeWeekendSchema");
const { leaveApplicationSchema } = require("../model/leaveschema/leavetypeschma");
const { studentSchema } = require("../model/schema");
const { optionalSubStudentSchema } = require("../model/optionalsubstudentschema");
const terminal = mongoose.model("terminal", terminalSchema, "terminal");
const newsubject = mongoose.model("newsubject", newsubjectSchema, "newsubject");
const newsubjectModel = mongoose.model("newsubject", newsubjectSchema, "newsubject");
const userlist = mongoose.model("userlist", teacherSchema, "users");
const TeacherRecord = mongoose.models.teacherRecord || mongoose.model("teacherRecord", teacherRecordSchema, "teacherRecord");
const Staff = mongoose.models.staff || mongoose.model("staff", staffSchema, "staff");
const LeaveApplication = mongoose.models.LeaveApplication
  || mongoose.model("LeaveApplication", leaveApplicationSchema, "leaveApplications");
 const { studentrecordschema } = require("../model/adminschema");
const modal = mongoose.model("studentrecord", studentrecordschema, "studentrecord");
const OptionalSubStudent = mongoose.models.optionalSubStudent
  || mongoose.model("optionalSubStudent", optionalSubStudentSchema, "optionalstudents");
const bcrypt = require("bcrypt");
const controllerModule = require("./controller");
const {allowedSubjectData} = controllerModule;
const {generateToken} = require("../middleware/auth");

const parseTeacherRecordEmployeeLabel = (value) => {
  const label = String(value || '').trim();
  const separatedCode = label.match(/^([A-Za-z0-9_-]+)\s*-\s*(.+)$/);
  if (separatedCode) {
    return { employeeCode: separatedCode[1].trim().toUpperCase(), name: separatedCode[2].trim() };
  }

  const compactCode = label.match(/^(\d+)\s*([^\d\s].+)$/);
  if (compactCode) {
    return { employeeCode: compactCode[1], name: compactCode[2].trim() };
  }

  return { employeeCode: '', name: label };
};

app.set("view engine", "ejs");
app.set("view", path.join(rootDir, "views"));
const {marksheetsetupschemaForAdmin} = require("../model/masrksheetschema");
const marksheetSetup = mongoose.models.marksheetSetup || mongoose.model("marksheetSetup", marksheetsetupschemaForAdmin, "marksheetSetup");
const { addChapterSchema } = require("../model/addchapterschema");
const addChapter = mongoose.model("addChapter", addChapterSchema, "addChapter");
const multer = require('multer')
const fs = require('fs')

// Configure storage with better file naming

// Helper function to fetch sidenav data
const getSidenavData = async (req) => {
  try {
    const subjects = await newsubject.find({}).lean();
  
    const studentClassdata = await studentClass.find({}).lean();
    const terminals = await terminal.find({}).lean();
    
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
        accessibleSubject = subjects;
        accessibleClass = studentClassdata;
      } else {
        // Filter subjects based on user's allowed subjects
        accessibleSubject = subjects.filter(subj =>
          user.allowedSubjects && user.allowedSubjects.some(allowed =>
            allowed.subject === subj.newsubject && allowed.studentClass === subj.forClass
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
      accessibleSubject = subjects;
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
const getSubjectModelPractical = (subjectinput, studentClass, section, terminal, type, year) => {
  const modelName = `${subjectinput}_${studentClass}_${section}_${terminal}_${type}_${year}`;
  
  // Check if model already exists
  if (mongoose.models[modelName]) {
    return mongoose.models[modelName];
  }
  
  // Create a new schema with roll as unique index to prevent duplicates
  const practicalSchema = new mongoose.Schema({
    ...marksheetSchema.obj,
    roll: { 
      type: String, 
      required: true,
      unique: true // Enforce uniqueness at schema level
    },
    lastUpdated: { 
      type: Date, 
      default: Date.now 
    }
  });
  
  // Explicitly ensure roll is a unique index
  practicalSchema.index({ roll: 1 }, { 
    unique: true,
    background: true,
    name: "unique_roll_index"
  });
  
  // Add a compound index for better query performance
  practicalSchema.index({ 
    studentClass: 1, 
    section: 1, 
    terminal: 1 
  }, { 
    background: true,
    name: "class_section_terminal_index"
  });
  
  // Create and return the model with unique index on roll
  const model = mongoose.model(modelName, practicalSchema, modelName);
  
  // Ensure indexes are applied
  model.createIndexes().catch(err => {
    console.error(`Error creating indexes for ${modelName}:`, err);
  });
  
  return model;
};
// Create mongoose models
const subject = mongoose.model("subject", subjectSchema, "subjectlist");
const studentClass = mongoose.model("studentClass", classSchema, "classlist");
const studentTerminal = mongoose.model("studentTerminal", classSchema, "terminal");
const admin = mongoose.model("admin", adminSchema, "admin");
const superadmin = mongoose.model("superadmin", superadminSchema, "superadmin");
let entryArray = [];

exports.deleteAnalysisPage = async (req, res) => {
  return controllerModule.deleteAnalysisPage(req, res);
};

exports.deleteAnalysis = async (req, res) => {
  return controllerModule.deleteAnalysis(req, res);
};

const CLASS_ORDER = {
  nursery: 1,
  lkg: 2,
  ukg: 3,
  one: 4,
  two: 5,
  three: 6,
  four: 7,
  five: 8,
  six: 9,
  seven: 10,
  eight: 11,
  nine: 12,
  ten: 13
};

const normalizeClassName = (value) => {
  let raw = String(value || '').trim().replace(/\s+/g, ' ');
  if (!raw) return '';

  // Remove common prefixes/suffixes that leak from CSV formatting.
  raw = raw.replace(/^class\s+/i, '').replace(/\s+section$/i, '').trim();

  // Normalize common misspelling variants for nursery.
  raw = raw.replace(/^nurser$/i, 'nursery').replace(/^nursary$/i, 'nursery');

  const lower = raw.toLowerCase();

  const numberWordMap = {
    '1': 'one',
    '2': 'two',
    '3': 'three',
    '4': 'four',
    '5': 'five',
    '6': 'six',
    '7': 'seven',
    '8': 'eight',
    '9': 'nine',
    '10': 'ten'
  };

  if (numberWordMap[lower]) {
    raw = numberWordMap[lower];
  }

  if (lower === 'lkg') return 'LKG';
  if (lower === 'ukg') return 'UKG';

  const words = raw.split(' ').map((word) => {
    const w = word.toLowerCase();
    if (w === 'lkg') return 'LKG';
    if (w === 'ukg') return 'UKG';
    return w.charAt(0).toUpperCase() + w.slice(1);
  });

  return words.join(' ');
};

const classSortWeight = (className) => {
  const raw = String(className || '').trim();
  if (!raw) return 9999;
  const lower = raw.toLowerCase();
  const words = lower.split(/\s+/);

  for (const token of words) {
    if (Object.prototype.hasOwnProperty.call(CLASS_ORDER, token)) {
      return CLASS_ORDER[token];
    }
  }

  const numeric = Number(raw);
  if (Number.isFinite(numeric)) {
    return 100 + numeric;
  }

  return 9000;
};

const sortClassSectionList = (items) => {
  return [...(items || [])].sort((a, b) => {
    const classA = normalizeClassName(a.studentClass);
    const classB = normalizeClassName(b.studentClass);
    const weightA = classSortWeight(classA);
    const weightB = classSortWeight(classB);

    if (weightA !== weightB) return weightA - weightB;

    const classCmp = classA.localeCompare(classB, undefined, { sensitivity: 'base' });
    if (classCmp !== 0) return classCmp;

    const sectionA = String(a.section || '').trim();
    const sectionB = String(b.section || '').trim();
    return sectionA.localeCompare(sectionB, undefined, { sensitivity: 'base' });
  });
};

/**
 * Sort student records according to:
 * 1. classorder from classlist collection (with fallback to standard grade progression)
 * 2. Section within that class (all students of same section appear together, then next section)
 * 3. Roll number (numeric ascending)
 * 4. Name / Reg (tie-breakers)
 */
const sortStudentRecords = (records, classList = []) => {
  if (!Array.isArray(records) || records.length === 0) {
    return [];
  }

  const normalizeKey = (val) => String(val || '').trim().toLowerCase();
  const canonicalClassKey = (value) => normalizeClassName(value).toLowerCase();
  const classOrderMap = new Map();
  const sectionSequenceMap = new Map();

  (classList || []).forEach((item, index) => {
    const normClass = canonicalClassKey(item.studentClass);
    const rawSection = String(item.section || '').trim().toUpperCase();
    const orderNum = item.classorder !== null && item.classorder !== undefined && item.classorder !== ''
      ? Number(item.classorder)
      : NaN;
    const hasOrder = Number.isFinite(orderNum);

    if (normClass) {
      if (hasOrder) {
        if (!classOrderMap.has(normClass) || orderNum < classOrderMap.get(normClass)) {
          classOrderMap.set(normClass, orderNum);
        }
      }
      if (rawSection) {
        const secKey = `${normClass}__${rawSection}`;
        if (!sectionSequenceMap.has(secKey)) {
          sectionSequenceMap.set(secKey, index);
        }
      }
    }
  });

  const getStudentClassWeight = (cls) => {
    const classKey = canonicalClassKey(cls);
    if (classOrderMap.has(classKey)) return classOrderMap.get(classKey);
    return 10000 + classSortWeight(classKey || normalizeKey(cls));
  };

  const parseRoll = (val) => {
    if (val === null || val === undefined || String(val).trim() === '') {
      return { num: Infinity, str: '' };
    }
    const str = String(val).trim();
    const num = Number.parseInt(str.replace(/[^\d-]/g, ''), 10);
    return { num: Number.isFinite(num) ? num : Infinity, str };
  };

  return [...records].sort((a, b) => {
    // 1. Sort by classorder from classlist
    const weightA = getStudentClassWeight(a.studentClass);
    const weightB = getStudentClassWeight(b.studentClass);
    if (weightA !== weightB) {
      return weightA - weightB;
    }

    const classCmp = canonicalClassKey(a.studentClass).localeCompare(
      canonicalClassKey(b.studentClass),
      undefined,
      { numeric: true, sensitivity: 'base' }
    );
    if (classCmp !== 0) {
      return classCmp;
    }

    // 2. Same class: same section appear together, then next section
    const secA = String(a.section || '').trim().toUpperCase();
    const secB = String(b.section || '').trim().toUpperCase();
    if (secA !== secB) {
      const normClass = canonicalClassKey(a.studentClass);
      const seqA = sectionSequenceMap.get(`${normClass}__${secA}`);
      const seqB = sectionSequenceMap.get(`${normClass}__${secB}`);
      if (seqA !== undefined && seqB !== undefined && seqA !== seqB) {
        return seqA - seqB;
      }
      if (seqA !== undefined && seqB === undefined) return -1;
      if (seqA === undefined && seqB !== undefined) return 1;
      return secA.localeCompare(secB, undefined, { numeric: true, sensitivity: 'base' });
    }

    // 3. Same section: sort by roll number (numerical ascending)
    const rollA = parseRoll(a.roll);
    const rollB = parseRoll(b.roll);
    if (rollA.num !== rollB.num) {
      return rollA.num - rollB.num;
    }
    const rollStrCmp = rollA.str.localeCompare(rollB.str, undefined, { numeric: true });
    if (rollStrCmp !== 0) {
      return rollStrCmp;
    }

    // 4. Same roll: sort by student name
    const nameCmp = String(a.name || '').trim().localeCompare(
      String(b.name || '').trim(),
      undefined,
      { sensitivity: 'base' }
    );
    if (nameCmp !== 0) {
      return nameCmp;
    }

    // 5. Tie breaker: registration number
    return String(a.reg || '').trim().localeCompare(
      String(b.reg || '').trim(),
      undefined,
      { numeric: true, sensitivity: 'base' }
    );
  });
};

/**
 * Transform entry array data into a pivoted format for better data visualization
 * 
 * This function takes the MongoDB aggregation results and creates a pivot table structure:
 * - Rows represent unique subjects (math, science, etc.)
 * - Columns represent unique class-section combinations (4-janak, 2-chanakya, etc.)
 * - Each cell contains the totalentry value for that subject and class-section
 * - Empty cells are represented as 0
 * 
 * The returned object has three properties:
 * - subjects: Array of unique subject names sorted alphabetically
 * - headers: Array of class-section combinations sorted by class number then section name
 * - pivotTable: Nested object where pivotTable[subject][classSection] gives the entry count
 * 
 * Example output:
 * {
 *   subjects: ["English", "Math", "Science"],
 *   headers: ["1-A", "1-B", "2-A"],
 *   pivotTable: {
 *     "English": { "1-A": 20, "1-B": 15, "2-A": 18 },
 *     "Math": { "1-A": 22, "1-B": 17, "2-A": 19 },
 *     "Science": { "1-A": 21, "1-B": 16, "2-A": 17 }
 *   }
 * }
 * 
 * @param {Array} entries - The original entry array data from MongoDB aggregation
 * @returns {Object} Object containing subjects, headers and pivoted table data
 */
function transformToPivotedFormat(entries) {
  if (!Array.isArray(entries) || entries.length === 0) {
    return { subjects: [], headers: [], pivotTable: {} };
  }

  try {
    // Extract unique subjects and class-section combinations
    const subjects = [...new Set(entries.map(entry => entry.subject))].sort();
    
    // Create headers by combining class and section (e.g., "4-janak")
    const classSections = [...new Set(entries.map(entry => `${entry.studentClass}-${entry.section}`))];
    
    // Sort headers by class number first, then section
    const headers = classSections.sort((a, b) => {
      try {
        const classA = parseInt(a.split('-')[0]);
        const classB = parseInt(b.split('-')[0]);
        
        // If classes are different, sort by class number
        if (classA !== classB) {
          return classA - classB;
        }
        
        // If classes are the same, sort
        const sectionA = a.split('-')[1];
        const sectionB = b.split('-')[1];
        return sectionA.localeCompare(sectionB);
      } catch (error) {
        console.error("Error sorting headers:", error);
        return 0;
      }
    });
    
    // Create a pivot table as an object
    const pivotTable = {};
    
    // Initialize the pivot table with zeros for all combinations
    subjects.forEach(subject => {
      pivotTable[subject] = {};
      headers.forEach(header => {
        pivotTable[subject][header] = 0;
      });
    });
    
    // Fill in the pivot table with actual values
    entries.forEach(entry => {
      try {
        const subject = entry.subject;
        const header = `${entry.studentClass}-${entry.section}`;
        pivotTable[subject][header] = entry.totalentry;
      } catch (error) {
        console.error("Error setting pivot table value:", error);
      }
    });
    
    return {
      subjects,
      headers,
      pivotTable
    };
  } catch (error) {
    console.error("Error in transformToPivotedFormat:", error);
    return { subjects: [], headers: [], pivotTable: {} };
  }
}

exports.adminlogin = async (req, res, next) => {
  try {
    res.render("admin/login");
  } catch (err) {
    console.log(err);
  }
};
exports.adminloginpost = async (req, res, next) => {
  try {
    const { username, password } = req.body;
    


const user = await userlist.findOne({ username });

if (!user) return res.render("admin/invalid",{message: "Invalid username"});
if (user.active === false) return res.render("admin/invalid",{message: "Invalid username or password"});
const isMatch = await bcrypt.compare(password, user.password);
if (!isMatch) return res.render("admin/invalid",{message: "Invalid password"});

const token = generateToken(user);



      console.log("Generated Token:", token); // Log the generated token
  res.cookie("token", token, {
      httpOnly: true,  // prevent JavaScript access
      secure: false,   // change to true if using HTTPS
      // 365 days 
      maxAge: 365 * 24 * 60 * 60 * 1000 // 365 days
    });



      if (user.role === "NEWSADMIN") {
  return res.redirect('/newsadmin');
} else if (user.role === "ADMIN") {
  return res.redirect('/');
}
  else if (user.role === "NURSE") {
  return res.redirect('/healthrecord');
  }
  else if (user.role === "FRONTDESKOFFICER") {
  return res.redirect('/frontdesk');
  }
  else if (user.role === "LIBRARY") {
  return res.redirect('/library/dashboard');
  }
  else if (user.role === "STUDENT") {
  return res.redirect('/parents');
  }
  else if (user.role === "ACCOUNTANT" || user.role === "CASHIER") {
  return res.redirect('/cashbank');
  }
 else {
  return res.redirect('/');
}
}
   catch (err) {
    console.log(err);
  }
};



exports.admin = async (req, res, next) => {
  try {
    // Initialize array
    entryArray = [];
    const subjects = await subject.find({});
    const studentClasslist = await studentClass.find({});
    const terminal = req.params.terminal; // Get terminal from params
    
  

    // Create subject mappings
    const subjectMappings = await subject.find({});
    const allowedSubjectsMap = {};
subjectMappings.forEach(sub => {
  if (!allowedSubjectsMap[sub.subject]) {
    allowedSubjectsMap[sub.subject] = [];
  }
  allowedSubjectsMap[sub.subject].push(String(sub.forClass));
});



    

    // Optimized batch processing for entry counts
    const db = mongoose.connection.db;
    const batchSize = 50; // Process in batches to avoid memory issues
    entryArray = [];

    // Process subjects in batches
    for (let i = 0; i < subjects.length; i += batchSize) {
      const batchSubjects = subjects.slice(i, i + batchSize);
      const batchPromises = [];

      for (const sub of batchSubjects) {
        for (const stuclass of studentClasslist) {
          const section = stuclass.section;
          const studentClass = stuclass.studentClass;

          // Skip if subject not allowed for this class
          if (!allowedSubjectsMap[sub.subject] || !allowedSubjectsMap[sub.subject].includes(studentClass.toString())) {
            entryArray.push({
              studentClass,
              section,
              subject: sub.subject,
              terminal,
              totalentry: 0,
            });
            continue;
          }

          const modelName = `${sub.subject}_${studentClass}_${section}_${terminal}`;
          
          // Create a promise for this collection check and count
          const processPromise = (async () => {
            try {
              const collections = await db.listCollections({ name: modelName }).toArray();
              
              if (collections.length === 0) {
                return {
                  studentClass,
                  section,
                  subject: sub.subject,
                  terminal,
                  totalentry: 0,
                };
              }

              // Use collection directly instead of creating model for better performance
              const collection = db.collection(modelName);
              const count = await collection.countDocuments({
                section,
                terminal,
                studentClass
              });

              return {
                studentClass,
                section,
                subject: sub.subject,
                terminal,
                totalentry: count,
              };
            } catch (error) {
              console.error(`Error processing ${modelName}:`, error.message);
              return {
                studentClass,
                section,
                subject: sub.subject,
                terminal,
                totalentry: 0,
              };
            }
          })();

          batchPromises.push(processPromise);
        }
      }

      // Wait for all promises in this batch to complete
      const batchResults = await Promise.all(batchPromises);
      entryArray.push(...batchResults);
    }

  

    // Transform entryArray into pivoted format with fixed variable names
    let pivotedData;
    try {
      if (typeof transformToPivotedFormat === 'function') {
        pivotedData = transformToPivotedFormat(entryArray);
        console.log("✅ Pivoted data generated successfully using function");
      } else {
        console.log("⚠️  transformToPivotedFormat function not available, creating manually");
        
        // Create pivot table manually with DIFFERENT variable names to avoid conflict
        const uniqueSubjects = [...new Set(entryArray.map(e => e.subject))].sort();
        const uniqueHeaders = [...new Set(entryArray.map(e => `${e.studentClass}-${e.section}`))].sort();
        
   
        
        // Create pivot table
        const pivotTable = {};
        uniqueSubjects.forEach(subjectName => {
          pivotTable[subjectName] = {};
          uniqueHeaders.forEach(header => {
            pivotTable[subjectName][header] = 0;
          });
        });
        
        // Fill in values
        entryArray.forEach(entry => {
          const header = `${entry.studentClass}-${entry.section}`;
          if (pivotTable[entry.subject]) {
            pivotTable[entry.subject][header] = entry.totalentry;
          }
        });
        
        pivotedData = { 
          subjects: uniqueSubjects, 
          headers: uniqueHeaders, 
          pivotTable: pivotTable 
        };
        
        
      }
    } catch (error) {
      console.error("❌ Error transforming data:", error);
      pivotedData = { subjects: [], headers: [], pivotTable: {} };
    }

    // Get student class data separately to avoid variable conflicts
    const studentClassdata = await studentClass.find({});
    
    // Get sidenav data
    const sidenavData = await getSidenavData(req);
    
    console.log(`\n🎯 Final data summary:`);
    console.log(`  - Subjects: ${subjects.length}`);
    console.log(`  - Class list: ${studentClasslist.length}`);
    console.log(`  - Entry array: ${entryArray.length}`);
    console.log(`  - Pivot subjects: ${pivotedData.subjects.length}`);
    console.log(`  - Pivot headers: ${pivotedData.headers.length}`);
    
    // Render with entryArray and pivotedData
    res.render("admin/adminpannel", {
      editing: false,
      subjects,
      studentClasslist,
      entryArray,
      pivotedData,
      terminal, 
      studentClassdata,
      ...sidenavData
    });
    
  } catch (err) {
    console.error("❌ Error in admin function:", err);
    console.error("Stack trace:", err.stack);
    next(err);
  }
};

// Analysis Entry Counter Page
exports.analysisEntryCounter = async (req, res, next) => {
  try {
    entryArray = [];
    const subjects = await subject.find({});
    const studentClasslist = await studentClass.find({});
    const selectedTerminal = req.query.terminal || 'FIRST'; // Get terminal from query params
    const terminals = await terminal.find({}).lean(); // Fetch all terminals for dropdown
    
    console.log(`🔍 Processing analysis entry counter data for terminal: ${selectedTerminal}`);
    console.log(`📚 Found ${subjects.length} subjects`);
    console.log(`🏫 Found ${studentClasslist.length} class-sections`);

    // Create subject mappings
    const subjectMappings = await subject.find({});
    const allowedSubjectsMap = {};
    subjectMappings.forEach(sub => {
      if (!allowedSubjectsMap[sub.subject]) {
        allowedSubjectsMap[sub.subject] = [];
      }
      allowedSubjectsMap[sub.subject].push(String(sub.forClass));
    });

    // Optimized batch processing for entry counts
    const db = mongoose.connection.db;
    const batchSize = 50;
    entryArray = [];

    // Process subjects in batches
    for (let i = 0; i < subjects.length; i += batchSize) {
      const batchSubjects = subjects.slice(i, i + batchSize);
      const batchPromises = [];

      for (const sub of batchSubjects) {
        for (const stuclass of studentClasslist) {
          const section = stuclass.section;
          const studentClass = stuclass.studentClass;

          if (!allowedSubjectsMap[sub.subject] || !allowedSubjectsMap[sub.subject].includes(studentClass.toString())) {
            entryArray.push({
              studentClass,
              section,
              subject: sub.subject,
              terminal: selectedTerminal,
              totalentry: 0,
            });
            continue;
          }

          const modelName = `${sub.subject}_${studentClass}_${section}_${selectedTerminal}`;
          
          const processPromise = (async () => {
            try {
              const collections = await db.listCollections({ name: modelName }).toArray();
              
              if (collections.length === 0) {
                return {
                  studentClass,
                  section,
                  subject: sub.subject,
                  terminal: selectedTerminal,
                  totalentry: 0,
                };
              }

              const collection = db.collection(modelName);
              const count = await collection.countDocuments({
                section,
                terminal: selectedTerminal,
                studentClass
              });

              return {
                studentClass,
                section,
                subject: sub.subject,
                terminal: selectedTerminal,
                totalentry: count,
              };
            } catch (error) {
              console.error(`Error processing ${modelName}:`, error.message);
              return {
                studentClass,
                section,
                subject: sub.subject,
                terminal: selectedTerminal,
                totalentry: 0,
              };
            }
          })();

          batchPromises.push(processPromise);
        }
      }

      const batchResults = await Promise.all(batchPromises);
      entryArray.push(...batchResults);
    }

    // Transform entryArray into pivoted format
    let pivotedData;
    try {
      if (typeof transformToPivotedFormat === 'function') {
        pivotedData = transformToPivotedFormat(entryArray);
        console.log("✅ Pivoted data generated successfully using function");
      } else {
        console.log("⚠️  transformToPivotedFormat function not available, creating manually");
        
        const uniqueSubjects = [...new Set(entryArray.map(e => e.subject))].sort();
        const uniqueHeaders = [...new Set(entryArray.map(e => `${e.studentClass}-${e.section}`))].sort();
        
        const pivotTable = {};
        uniqueSubjects.forEach(subjectName => {
          pivotTable[subjectName] = {};
          uniqueHeaders.forEach(header => {
            pivotTable[subjectName][header] = 0;
          });
        });
        
        entryArray.forEach(entry => {
          const header = `${entry.studentClass}-${entry.section}`;
          if (pivotTable[entry.subject]) {
            pivotTable[entry.subject][header] = entry.totalentry;
          }
        });
        
        pivotedData = { 
          subjects: uniqueSubjects, 
          headers: uniqueHeaders, 
          pivotTable: pivotTable 
        };
      }
    } catch (error) {
      console.error("❌ Error transforming data:", error);
      pivotedData = { subjects: [], headers: [], pivotTable: {} };
    }

    const studentClassdata = await studentClass.find({});
    const sidenavData = await getSidenavData(req);
    
    console.log(`\n🎯 Final data summary:`);
    console.log(`  - Subjects: ${subjects.length}`);
    console.log(`  - Class list: ${studentClasslist.length}`);
    console.log(`  - Entry array: ${entryArray.length}`);
    console.log(`  - Pivot subjects: ${pivotedData.subjects.length}`);
    console.log(`  - Pivot headers: ${pivotedData.headers.length}`);
    
    res.render("admin/analysisentrycounter", {
      editing: false,
      subjects,
      studentClasslist,
      entryArray,
      pivotedData,
      terminal: selectedTerminal, 
      terminals,
      studentClassdata,
      ...sidenavData
    });
    
  } catch (err) {
    console.error("❌ Error in analysisEntryCounter function:", err);
    console.error("Stack trace:", err.stack);
    next(err);
  }
};

exports.showSubject = async (req, res, next) => {
  const {forClass,subjectname} = req.query;

  // Fetch subjects with question paper information
  const subjectsformat = await subject.find({}, {
  }).lean();

  // Add file URL and status to each subject
const chapterData = await addChapter.find({subject: subjectname,forClass:{$in: [forClass]}}).lean();
console.log("Chapter Data:", chapterData);
  

  const studentClassdata = await studentClass.find({});
    const className = req.query.className;
    const newsubjectList = await newsubject.find({}).lean();
   const terminals = await terminal.find({}).lean();
 
  // Get sidenav data
  const sidenavData = await getSidenavData(req);
  let accessibleSubjects = [];
  let newaccessibleSubjects = [];
  let accessibleClasses = [];
  const user = req.user;
if(user.role === 'ADMIN')
{
  accessibleSubjects = subjectsformat;
  newaccessibleSubjects = newsubjectList;
  accessibleClasses = studentClassdata;
}
else
{
  accessibleSubjects = subjectsformat.filter(subj =>
    user.allowedSubjects.some(allowed =>
      allowed.subject === subj.subject && allowed.studentClass === subj.forClass
    )
  );

 newaccessibleSubjects = newsubjectList.filter(subj =>
  user.allowedSubjects.some(allowed =>
    allowed.subject === subj.newsubject
  )
);

accessibleClasses = studentClassdata.filter(classItem =>
    user.allowedSubjects && user.allowedSubjects.some(allowed =>
      allowed.studentClass === classItem.studentClass && 
      allowed.section === classItem.section
    )
  );
}
  res.render("admin/subjectlist", {
    subjectsformat: accessibleSubjects,
    editing: false,
    currentPage: 'adminSubject',
    studentClassdata: accessibleClasses,
    className,
    newsubjectList:newaccessibleSubjects,
    ...sidenavData,
    chapterData,
    terminals
  });
};
exports.addSubject = async (req, res, next) => {  
  try {
    const { subId} = req.params;
    const className = req.query.className;
    
    
    console.log("=== ADDSUBJECT FUNCTION START ===");
    console.log("Subject ID (editing):", subId);
    console.log("File uploaded:", req.file);
    console.log("Form data:", req.body);
    console.log("Form has currentQuestionPaper:", req.body.currentQuestionPaper);
    console.log("=====================================");

    // Process the form data
    const formData = req.body;
    if (formData.subject) {
  formData.subject = formData.subject.trim();
}
    
    // Create a clean object with ONLY the fields we want
    const hasSet = String(formData.hasSet || '').trim().toLowerCase() === 'true';
    const questionSet = hasSet
      ? String(formData.questionSet || '').trim().toUpperCase()
      : null;
    const processedData = {
      // Basic fields
      subject: formData.subject,
      forClass: formData.forClass,
      forTerminal: formData.forTerminal,
      hasSet,
      max: formData.max
    };

    if (hasSet && !['A', 'B', 'C', 'D'].includes(questionSet)) {
      return res.status(400).send('Select a question set from A to D.');
    }
    if (hasSet) processedData.questionSet = questionSet;

    const duplicateSetFilter = processedData.hasSet
      ? { hasSet: true, questionSet }
      : { $or: [{ hasSet: false }, { hasSet: { $exists: false } }] };
    const duplicateSubjectQuery = {
      subject: processedData.subject,
      forClass: processedData.forClass,
      forTerminal: processedData.forTerminal,
      ...duplicateSetFilter
    };
    if (subId) duplicateSubjectQuery._id = { $ne: subId };
    if (await subject.exists(duplicateSubjectQuery)) {
      return res.status(409).send('A question format already exists for this subject, class, terminal, and set.');
    }
    
    // Add question field data to processed data
    console.log("Form Data Keys:", Object.keys(formData));
    console.log("Form Data:", formData);
    
    Object.keys(formData).forEach(key => {
      // Question fields start with q followed by their question number.
      if (/^q\d/i.test(key)) {
        let value = formData[key];
        
        // Handle boolean checkboxes
        if (key.endsWith('_has_subparts')) {
             if (value === 'on') {
                 value = true;
             }
        }

        // Handle nested objects (subparts parsed by body-parser)
        if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
             // It's an object like { i: '5', ii: '5' }
             // We need to flatten this into q1b_i, q1b_ii
             Object.keys(value).forEach(subKey => {
                 let subValue = value[subKey];
                 // Try to convert to number
                 if (!isNaN(parseFloat(subValue)) && isFinite(subValue)) {
                     subValue = parseFloat(subValue);
                 }
                 
                 const flatKey = `${key}_${subKey}`; // e.g. q1b_i
                 processedData[flatKey] = subValue;
                 console.log(`Flattened nested field ${key}.${subKey} → ${flatKey} = ${subValue}`);
             });
             // We do NOT add the object itself to processedData to avoid CastError
             return; 
        }

        // Convert string values to numbers where appropriate
        // But only if it's not the boolean we just converted
        if (typeof value !== 'boolean') {
             if (!isNaN(parseFloat(value)) && isFinite(value)) {
                 value = parseFloat(value);
             }
        }
        
        // MongoDB treats fields with dots as nested objects, so we need to replace dots
        // with a different character like underscore for storage
        const processedKey = key.replace(/\./g, '_');
        
        // Add to processedData with the modified key name if it contains dots
        processedData[processedKey] = value;
        console.log(`Question field ${key} → ${processedKey} = ${value}`);
      }
    });

    // PROCESS CHAPTER DATA - construct the chapter array structure requested
    const chapterMap = {}; // chapterName -> [questions]
    
    // Find all chapter keys in processedData (both main questions q1_chapter and subquestions q1a_chapter)
    // We prefer subquestion specific chapters if available
    
    // First, categorize questions by main question number
    const questionsByNum = {};
    
    console.log("--- CHAPTER PROCESSING DEBUG START ---");
    
    // Identify all subquestions that exist (e.g. q1a, q1b)
    Object.keys(processedData).forEach(key => {
        // Match keys like q1a but NOT q1a_chapter or q1_subcount
        if (/^q\d+[a-z]$/.test(key)) {
             const match = key.match(/^q(\d+)([a-z])$/);
             const qNum = match[1];
             const letter = match[2];
             
             if (!questionsByNum[qNum]) questionsByNum[qNum] = [];
             questionsByNum[qNum].push(key);
        }
    });

    console.log("Questions by Num:", JSON.stringify(questionsByNum));
    
    // Now iterate through questions and assign chapters
    Object.keys(questionsByNum).forEach(qNum => {
        const subQuestions = questionsByNum[qNum];
        
        // Check if main question has a chapter assigned (default for all its subquestions)
        const mainChapterKey = `q${qNum}_chapter`;
        const mainChapter = processedData[mainChapterKey];
        
        console.log(`Processing Q${qNum}. Main Chapter Key: ${mainChapterKey}, Value: "${mainChapter}"`);
        
        subQuestions.forEach(subQ => {
            // Check if subquestion has specific chapter
            const subChapterKey = `${subQ}_chapter`;
            let chapterName = processedData[subChapterKey];
            
            console.log(`  SubQ: ${subQ}. Specific Key: ${subChapterKey}, Value: "${chapterName}"`);
            
            // Fallback to main chapter if no specific one
            if (!chapterName || String(chapterName).trim() === '') {
                console.log(`  -> Fallback to main chapter: "${mainChapter}"`);
                chapterName = mainChapter;
            } else {
                console.log(`  -> Using specific chapter: "${chapterName}"`);
            }
            
            if (chapterName && typeof chapterName === 'string' && chapterName.trim() !== '') {
                if (!chapterMap[chapterName]) {
                    chapterMap[chapterName] = [];
                }
                // Add to the list if not already there
                if (!chapterMap[chapterName].includes(subQ)) {
                    chapterMap[chapterName].push(subQ);
                }
            }
        });
    });
    
    console.log("Final Chapter Map:", JSON.stringify(chapterMap));
    console.log("--- CHAPTER PROCESSING DEBUG END ---");
    
    // Convert map to array structure for schema
    if (Object.keys(chapterMap).length > 0) {
        processedData.chapter = Object.keys(chapterMap).map(name => ({
            chapterName: name,
            questions: chapterMap[name]
        }));
        console.log("Constructed chapter data:", processedData.chapter);
    }



    // Handle file upload logic
    // default.pdf serves as a shared placeholder file for subjects without specific question papers
    if (req.file) {
      // New file uploaded - process and save it
      const {rootDir} = require("../utils/path");
  
      console.log("Processing uploaded file:", req.file);
      
      // Check if the file is a DOCX file that needs conversion
      if (req.file.filename.endsWith('.docx')) {
        try {
          console.log(`🔄 Starting DOCX to PDF conversion for: ${req.file.filename}`);
          
          // Use Promise wrapper for better error handling
          await new Promise((resolve, reject) => {
            const inputPath = `${rootDir}/uploads/${req.file.filename}`;
            const outputPath = `${rootDir}/uploads/${req.file.filename.replace('.docx', '.pdf')}`;
            
            console.log(`📂 Input path: ${inputPath}`);
            console.log(`📂 Output path: ${outputPath}`);
            
            // Check if input file exists
            if (!fs.existsSync(inputPath)) {
              const error = new Error(`Input DOCX file not found: ${inputPath}`);
              console.error("❌ Input file check failed:", error.message);
              reject(error);
              return;
            }
            
            console.log(`✅ Input file exists, size: ${fs.statSync(inputPath).size} bytes`);
            console.log(`🔄 Converting DOCX to PDF: ${inputPath} -> ${outputPath}`);
            
            // docx-pdf replacement: Use libreoffice-convert
            const { exec } = require('child_process');
            let sofficeCmd;

            if (process.platform === 'win32') {
                const libreOfficePath = 'C:\\Program Files\\LibreOffice\\program';
                // Force add LibreOffice to PATH to avoid restart requirement
                if (!process.env.PATH.includes(libreOfficePath)) {
                    process.env.PATH = `${libreOfficePath};${process.env.PATH}`;
                    console.log(`🔧 Added LibreOffice to PATH: ${libreOfficePath}`);
                }
                sofficeCmd = `"${libreOfficePath}\\soffice.exe" --headless --convert-to pdf --outdir "${path.dirname(inputPath)}" "${inputPath}"`;
            } else {
                // Linux/Unix: Assume installed via package manager (apt/yum) and in global PATH
                sofficeCmd = `soffice --headless --convert-to pdf --outdir "${path.dirname(inputPath)}" "${inputPath}"`;
            }

            // DIRECT CALL TO SOFFICE - More reliable than library wrappers
            console.log(`🚀 Executing conversion command: ${sofficeCmd}`);
            
            exec(sofficeCmd, (execErr, stdout, stderr) => {
                if (execErr) {
                    console.error("❌ DOCX conversion error (exec):", execErr);
                    return reject(execErr);
                }
                
                if (stderr) console.error("⚠️ Conversion stderr:", stderr);
                if (stdout) console.log("ℹ️ Conversion stdout:", stdout);
                
                  console.log("✅ DOCX conversion operation completed");
                  
                  // Verify the PDF was created
                  if (fs.existsSync(outputPath)) {
                    const pdfSize = fs.statSync(outputPath).size;
                    console.log(`✅ PDF created successfully, size: ${pdfSize} bytes`);
                    
                    // Delete the temporary DOCX file after successful conversion
                    fs.unlink(inputPath, (unlinkErr) => {
                      if (unlinkErr) {
                        console.error(`⚠️ Error deleting temporary docx file: ${unlinkErr.message}`);
                      } else {
                        console.log(`🗑️ Temporary docx file deleted successfully: ${req.file.filename}`);
                      }
                    });
                    
                    resolve('Success');
                  } else {
                    const error = new Error("PDF file was not created despite successful exit");
                    console.error("❌ PDF verification failed:", error.message);
                    reject(error);
                  }
            });
            // Removed nested fs.readFile since we use exec on file path directly
            /* 
            fs.readFile(inputPath, (readErr, docxBuf) => { ... }) 
            */
          });
          
          // Convert filename to PDF
          const finalFileName = req.file.filename.replace('.docx', '.pdf');
          processedData.questionPaperOfClass = finalFileName;
          console.log(`✅ CONVERSION COMPLETE - NEW FILE SET: ${finalFileName}`);
          
        } catch (conversionError) {
          console.error("❌ DOCX conversion failed:", conversionError.message);
          console.error("❌ Stack trace:", conversionError.stack);
          
          // If conversion fails, keep the original DOCX file but warn about it
          processedData.questionPaperOfClass = req.file.filename;
          console.log(`⚠️ CONVERSION FAILED - KEEPING ORIGINAL DOCX FILE: ${req.file.filename}`);
          console.log(`⚠️ Note: This file will force download instead of inline display`);
        }
      } else {
        // For non-DOCX files (PDF, etc.), use as-is
        processedData.questionPaperOfClass = req.file.filename;
        console.log(`NON-DOCX FILE - USING AS-IS: ${req.file.filename}`);
      }
      
      console.log("processedData.questionPaperOfClass =", processedData.questionPaperOfClass);
    } else if (formData.currentQuestionPaper) {
      // Editing mode: Keep existing file (could be default.pdf or a specific file)
      processedData.questionPaperOfClass = formData.currentQuestionPaper;
      console.log(`KEEPING EXISTING FILE: ${formData.currentQuestionPaper}`);
    } else {
      // Creating new subject with no file: Use default.pdf as placeholder
      // default.pdf is shared across multiple subjects and should never be deleted
      processedData.questionPaperOfClass = "default.pdf";
      console.log("NO FILE PROVIDED - USING DEFAULT: default.pdf");
    }

  // We don't need to delete or filter anything since we're building a new object

  // We don't need to delete or filter anything since we're building a new object

  // Redundant processing block removed to prevent CastError with nested objects
  // The form data is already processed and sanitized at the beginning of the function
  
  // Process questions with their marks - For backwards compatibility
  const numericKeys = Object.keys(formData)
    .filter(key => /^\d+$/.test(key))
    .map(key => parseInt(key))
    .sort((a, b) => a - b);
    
  console.log("Question numbers found:", numericKeys);

  // Process all questions that have mark inputs - For backwards compatibility
  for (const qNum of numericKeys) {
    // Get the marks array which now includes the count as first element
    if (Array.isArray(formData[qNum])) {
      // Convert all values to numbers
      processedData[qNum] = formData[qNum].map(val => 
        !isNaN(parseFloat(val)) ? parseFloat(val) : val
      );
      console.log(`Question ${qNum} values (array):`, processedData[qNum]);
    } else {
      // If it's a single value, convert to a one-element array
      const value = !isNaN(parseFloat(formData[qNum])) ? 
        parseFloat(formData[qNum]) : formData[qNum];        
      processedData[qNum] = [value];
      console.log(`Question ${qNum} value (single):`, processedData[qNum]);
    }
  }
    

    console.log("=== FINAL PROCESSED DATA ===");
    console.log("Complete processedData object:", JSON.stringify(processedData, null, 2));
    console.log("questionPaperOfClass specifically:", processedData.questionPaperOfClass);
    console.log("============================");

    // Previous chapter processing logic removed as it relied on incorrect formData structure
    // New logic added above handles chapter grouping by question correctly

    if (subId) {
      // Edit mode
      console.log("Edit mode - updating subject");
      const oldSubject = await subject.findById(subId);
      if (!oldSubject) {
        return res.status(404).send("Subject not found");
      }
      
      // File cleanup logic when editing a subject
      // When a new file is uploaded, delete the old file BUT protect default.pdf
      // default.pdf is a shared placeholder used by multiple subjects - never delete it
      if (req.file && oldSubject.questionPaperOfClass && 
          oldSubject.questionPaperOfClass !== processedData.questionPaperOfClass) {
        
        console.log(`Old file: ${oldSubject.questionPaperOfClass}`);
        console.log(`New file: ${processedData.questionPaperOfClass}`);
        
        // Only delete the old file if it's NOT default.pdf
        if (oldSubject.questionPaperOfClass !== "default.pdf") {
          try {
            const {rootDir} = require("../utils/path");
            const oldFilePath = `${rootDir}/uploads/${oldSubject.questionPaperOfClass}`;
            
            // Check if file exists before trying to delete it
            fs.access(oldFilePath, fs.constants.F_OK, (accessErr) => {
              if (accessErr) {
                console.log(`Old file not found (already deleted or moved): ${oldSubject.questionPaperOfClass}`);
              } else {
                // File exists, proceed with deletion
                fs.unlink(oldFilePath, (unlinkErr) => {
                  if (unlinkErr) {
                    console.error(`Error deleting old file: ${unlinkErr.message}`);
                  } else {
                    console.log(`✅ Old file deleted successfully: ${oldSubject.questionPaperOfClass}`);
                  }
                });
              }
            });
          } catch (error) {
            console.error("Error handling old file deletion:", error);
          }
        } else {
          console.log("🛡️ Protected: default.pdf is a shared system file - NOT deleting from uploads folder");
        }
      } else if (oldSubject.questionPaperOfClass === "default.pdf" && req.file) {
        console.log("📝 Replacing default.pdf placeholder with new uploaded file:", processedData.questionPaperOfClass);
        console.log("🛡️ default.pdf remains in uploads folder for other subjects to use");
      }
      
      // Update the subject in database
      console.log("BEFORE DATABASE UPDATE:");
      console.log("Subject ID:", subId);
      console.log("Processed Data:", processedData);
      console.log("Old questionPaperOfClass:", oldSubject.questionPaperOfClass);
      console.log("New questionPaperOfClass:", processedData.questionPaperOfClass);
      
      console.log("Before database update - FULL PROCESSED DATA:", JSON.stringify(processedData, null, 2));
      console.log("Question field keys:", Object.keys(processedData).filter(k => k.startsWith('q')));
      
      const update = { $set: processedData };
      if (!hasSet) update.$unset = { questionSet: 1 };
      const updatedSubject = await subject.findByIdAndUpdate(subId, update, { new: true, runValidators: true });
      
      console.log("AFTER DATABASE UPDATE:");
      console.log("Updated subject questionPaperOfClass:", updatedSubject.questionPaperOfClass);
      
      if (updatedSubject.questionPaperOfClass === processedData.questionPaperOfClass) {
        console.log("✅ Database update successful - file path updated correctly");
      } else {
        console.log("❌ Database update failed - file path not updated");
      }

      // Handle collection rename if subject name changed
      if (oldSubject.subject !== processedData.subject) {
        try {
          const db = mongoose.connection.db;
          await db.collection(oldSubject.subject).rename(processedData.subject);
          console.log(`Renamed collection from ${oldSubject.subject} to ${processedData.subject}`);
        } catch (err) {
          console.error(`Error renaming collection: ${err.message}`);
          // Continue anyway as the document is updated
        }
      }

      res.redirect("/admin/subject");
    } else {
      // Create mode
      console.log("Create mode - adding new subject with data:", processedData);

     
     console.log("Before database create - FULL PROCESSED DATA:", JSON.stringify(processedData, null, 2));
     console.log("Question field keys:", Object.keys(processedData).filter(k => k.startsWith('q')));
     
     // =====================


     const createdSubject = await subject.create(processedData);
     console.log("After save - Data saved to DB:", createdSubject);
     res.redirect("/admin/subject");
    }
  } catch (err) {
    console.log(err);
    res.status(500).send("Error adding subject: " + err.message);
  }
};


exports.showClass = async (req, res, next) => {
  const studentClasslist = sortClassSectionList(await studentClass.find({}).lean());

  
  // Get sidenav data
  const sidenavData = await getSidenavData(req);
  
  res.render("admin/classlist", {
    editing: false,
    studentClasslist,
    currentPage: 'adminClass',
    ...sidenavData
  });
};


exports.subjectData = async (req, res, next) => {
  try {
    // Get parameters from query string
    const className = req.query.className;
    const subjectName = req.query.subjectName;
    const forTerminal = req.query.forTerminal;
    const hasSetParam = req.query.hasSet;
    const hasSet = String(hasSetParam || '').trim().toLowerCase() === 'true';
    const questionSet = String(req.query.questionSet || '').trim().toUpperCase();
    
    console.log("Fetching subject data for:", { className, subjectName, forTerminal });
    
    // Validate parameters
    if (!className || !subjectName) {
      return res.status(400).json({ 
        error: "Missing parameters", 
        message: "Both className and subjectName are required" 
      });
    }

    // Build query object
    const query = { subject: subjectName, forClass: className };
    // If terminal is provided, add it to query to get specific terminal data
    if (forTerminal && forTerminal !== "undefined" && forTerminal !== "") {
        query.forTerminal = forTerminal;
    }

    if (hasSetParam !== undefined) {
      if (hasSet && !['A', 'B', 'C', 'D'].includes(questionSet)) {
        return res.status(400).json({
          error: 'Invalid question set',
          message: 'Select a question set from A to D.'
        });
      }
      Object.assign(query, hasSet
        ? { hasSet: true, questionSet }
        : { $or: [{ hasSet: false }, { hasSet: { $exists: false } }] });
    }

    // Find the subject in the database
    // Use sort to favor the requested terminal if multiple exist but query was underspecified?
    // But since we added terminal to query if present, it should be exact match.
    // If multiple docs match class+subject (and terminal wasn't provided), we just pick one (the first one).
    const result = await subject.findOne(query);
    
    if (!result) {
      console.log(`No subject found for ${subjectName} in Class ${className} (Terminal: ${forTerminal})`);
      return res.status(404).json({ 
        error: "Subject not found", 
        message: `Cannot find ${subjectName} for Class ${className}` 
      });
    }
    
    console.log("Found subject data:", result);
    res.json(result);
  } catch (err) {
    console.error("Error in subjectData controller:", err);
    res.status(500).json({ 
      error: "Server error", 
      message: err.message 
    });
  }
}

exports.addClass = async (req, res, next) => {
  const { classId } = req.params;
  const updateClass = req.body.studentClass;
  const updateSection = req.body.section;



  console.log(updateClass)
  
  if (classId && !undefined) {
    await studentClass.findByIdAndUpdate(
      classId,
      { studentClass: `${updateClass}`, section: `${updateSection}` },
      { new: true, runValidators: true }
    );

    const studentclass = await studentClass.find({});
    res.redirect('/admin/class')
  } 
  else {
    console.log(req.body)
    await studentClass.create(req.body);
    console.log(req.body)
    res.redirect("/admin/class");
  }
};
exports.addNewSubject = async (req, res, next) => {
  const newsubjectList = await newsubject.find({}).sort({ displayorder: 1, newsubject: 1, forClass: 1 }).lean();


  // Get sidenav data
  const sidenavData = await getSidenavData(req);

  res.render("admin/newsubject", {
    newsubjectList,
    editing: false,
    ...sidenavData
  });
}
exports.copytheory = async (req, res, next) => {
    const {subject,studentClass} = req.query;
    console.log("Copying theory for subject:", subject, "and class:", studentClass);
    if (!subject || !studentClass) {
      console.error("Missing subject or class parameters");
      return res.status(400).json({ error: "Missing subject or class parameters" });
    }

  if(subject && studentClass) {
  const data = await newsubject.findOne({newsubject:subject,forClass:studentClass}).lean();
  console.log(data)
  return res.json(data);
  }
}
exports.updateNewSubjectSettings = async (req, res) => {
  try {
    const setting = String(req.params.setting || '').trim();
    const subjectNames = Array.isArray(req.body.subjectNames)
      ? req.body.subjectNames
      : [req.body.subjectNames];
    const values = Array.isArray(req.body.values) ? req.body.values : [req.body.values];
    let field;
    if (setting === 'displayorder') {
      field = 'displayorder';
    } else if (setting === 'subjectType') {
      field = 'subjectType';
    } else {
      return res.status(400).send("Invalid subject setting");
    }

    if (!subjectNames.length || subjectNames.length !== values.length) {
      return res.status(400).send("Subject names and values are required");
    }

    const updates = [];
    const seenSubjectNames = new Set();
    for (let index = 0; index < subjectNames.length; index += 1) {
      const subjectName = String(subjectNames[index] || '').trim();
      const value = String(values[index] || '').trim();
      if (!subjectName || seenSubjectNames.has(subjectName)) {
        return res.status(400).send("Invalid or duplicate subject name");
      }
      seenSubjectNames.add(subjectName);
      if (!value) {
        continue;
      }

      let validatedValue = value;
      if (field === 'displayorder') {
        validatedValue = Number(value);
        if (!Number.isInteger(validatedValue) || validatedValue < 0) {
          return res.status(400).send("Display order must be a non-negative whole number");
        }
      } else if (!['compulsory', 'local', 'optional', 'Extra'].includes(value)) {
        return res.status(400).send("Invalid subject type");
      }
      updates.push({ subjectName, value: validatedValue });
    }

    if (!updates.length) {
      return res.status(400).send("Enter a value for at least one subject");
    }

    const existingSubjectNames = new Set(await newsubjectModel.distinct('newsubject', {
      newsubject: { $in: updates.map((item) => item.subjectName) }
    }));
    if (updates.some((item) => !existingSubjectNames.has(item.subjectName))) {
      return res.status(404).send("One or more subjects were not found");
    }

    await newsubjectModel.bulkWrite(updates.map(({ subjectName, value }) => ({
      updateMany: {
        filter: { newsubject: subjectName },
        update: { $set: { [field]: value } }
      }
    })));
    res.redirect("/admin/new/subject?success=updated");
  } catch (err) {
    console.error("Error updating new subject settings:", err);
    res.status(500).send("Error updating subject settings: " + err.message);
  }
};

exports.addNewSubjectPost = async (req, res, next) => {
  try {
    const { subjectId } = req.params;
    const updatedNewSubject = String(req.body.newsubject || '').toUpperCase().trim();
    const subjectType = String(req.body.subjectType || '').trim();
    const displayorderValue = String(req.body.displayorder || '').trim();
    const displayorder = Number(displayorderValue);
    const allowedSubjectTypes = ['compulsory', 'local', 'optional', 'Extra'];
    if (!allowedSubjectTypes.includes(subjectType)) {
      return res.status(400).send("Invalid subject type");
    }
    if (!displayorderValue || !Number.isInteger(displayorder) || displayorder < 0) {
      return res.status(400).send("Display order must be a non-negative whole number");
    }
    const { newsubject, theory, practical, selectedClasses, total, passingMarks, theoryCreditHour, practicalCreditHour } = req.body;
    const classes = JSON.parse(selectedClasses || '[]');
console.log("Selected classes for new subject:", classes);


    if (subjectId) {
      const existingSubject = await newsubjectModel.findById(subjectId).lean();
      if (!existingSubject) {
        return res.status(404).send("New subject not found");
      }

      const previousName = String(existingSubject.newsubject || '').trim();
      const selectedClasses = classes.map((cls) => String(cls));
      const existingDocs = await newsubjectModel.find({
        newsubject: previousName,
        forClass: { $in: selectedClasses }
      }).lean();

      const existingClassSet = new Set(existingDocs.map((doc) => String(doc.forClass)));
      const missingClasses = selectedClasses.filter((cls) => !existingClassSet.has(String(cls)));

      await newsubjectModel.updateMany(
        {
          newsubject: previousName,
          forClass: { $in: selectedClasses }
        },
        {
          $set: {
            newsubject: updatedNewSubject,
            displayorder,
            subjectType,
            theory,
            practical,
            total,
            passingMarks,
            theoryCreditHour,
            practicalCreditHour
          }
        }
      );

      if (missingClasses.length > 0) {
        const inserts = missingClasses.map((cls) => ({
          newsubject: updatedNewSubject,
          displayorder,
          subjectType,
          theory,
          practical,
          total,
          passingMarks,
          theoryCreditHour,
          practicalCreditHour,
          forClass: cls
        }));
        await newsubjectModel.insertMany(inserts);
      }
    } else {
      
  const dataToInsert = classes.map(cls => ({
      newsubject: updatedNewSubject,
      displayorder,
      subjectType,
      theory,
      practical,
      total,
      passingMarks,
      theoryCreditHour,
      practicalCreditHour,

      forClass: cls
  }));
    await newsubjectModel.insertMany(dataToInsert);
    }
    res.redirect("/admin/new/subject");
  } catch (err) {
    console.error("Error in addNewSubjectPost:", err);
    res.status(500).send("Error adding new subject: " + err.message);
  }
}
exports.editNewSubject = async (req, res, next) => {
  try {
    const { subjectId } = req.params;
    const newsubjectList = await newsubject.find({}).sort({ displayorder: 1, newsubject: 1, forClass: 1 }).lean();
    const editing = req.query.editing === "true";
    const newsubjectData = await newsubject.findOne({ _id: subjectId });
    const subjectClassDocs = newsubjectData
      ? await newsubject.find({ newsubject: newsubjectData.newsubject }).lean()
      : [];
    const existingClasses = subjectClassDocs.map((doc) => String(doc.forClass));

    if (!newsubjectData) {
      return res.status(404).send("New subject not found");
    }
    res.render("admin/newsubject", {
      editing,
      subjectId,
      newsubjectData,
      existingClasses,
      newsubjectList,
      ...(await getSidenavData(req))
    });
  }
  catch (err) {
    console.error("Error in editNewSubject:", err);
    res.status(500).send("Error editing new subject: " + err.message);
  }
}
exports.deleteNewSubject = async (req, res, next) => {
  const { subjectId } = req.params;
  await newsubject.findByIdAndDelete(subjectId);
  res.redirect("/admin/new/subject");
}

exports.optionalSubStudentPage = async (req, res) => {
  try {
    const classList = await studentClass.find({}).sort({ classorder: 1, studentClass: 1, section: 1 }).lean();
    const optionalSubjects = await newsubject.find({ subjectType: 'optional' })
      .select('newsubject forClass displayorder')
      .lean();
    optionalSubjects.sort((a, b) =>
      Number(a.displayorder ?? Number.MAX_SAFE_INTEGER) - Number(b.displayorder ?? Number.MAX_SAFE_INTEGER)
      || String(a.newsubject || '').localeCompare(String(b.newsubject || ''))
    );
    const marksheetSettings = await marksheetSetup.findOne({}).select('academicYear').lean();
    const currentYear = Number(marksheetSettings?.academicYear) || new Date().getFullYear();
    const academicYears = Array.from({ length: 5 }, (_, index) => String(currentYear - index));
    const studentClassValue = String(req.query.studentClass || '').trim();
    const sectionValue = String(req.query.section || '').trim();
    const academicYear = academicYears.includes(String(req.query.academicYear || ''))
      ? String(req.query.academicYear)
      : String(currentYear);
    const subjectValue = String(req.query.subject || '').trim();

    const [students, assignments] = studentClassValue && sectionValue
      ? await Promise.all([
        modal.find({ studentClass: studentClassValue, section: sectionValue })
          .select('reg name roll studentClass section')
          .sort({ roll: 1, name: 1 })
          .lean(),
        OptionalSubStudent.find({
          studentClass: studentClassValue,
          section: sectionValue,
          academicYear
        }).sort({ roll: 1, name: 1 }).lean()
      ])
      : [[], []];
    const classOptionalSubjects = optionalSubjects.filter((item) =>
      String(item.forClass || '').trim().toLowerCase() === studentClassValue.toLowerCase()
    );
    const selectedSubject = classOptionalSubjects.some((item) =>
      String(item.newsubject || '').trim().toLowerCase() === subjectValue.toLowerCase()
    ) ? subjectValue : '';
    const selectedSubjectRecord = classOptionalSubjects.find((item) =>
      String(item.newsubject || '').trim().toLowerCase() === selectedSubject.toLowerCase()
    );
    const selectedRegs = new Set(
      assignments
        .filter((assignment) => (assignment.optionalSubjects || []).some((name) =>
          String(name).toLowerCase() === String(selectedSubjectRecord?.newsubject || '').toLowerCase()
        ))
        .map((assignment) => String(assignment.reg))
    );

    res.render('exam/optionalsubstudent', {
      classList,
      optionalSubjects,
      classOptionalSubjects,
      students,
      assignments,
      selectedRegs,
      studentClass: studentClassValue,
      section: sectionValue,
      academicYear,
      academicYears,
      selectedSubject,
      success: req.query.success === 'saved',
      ...(await getSidenavData(req))
    });
  } catch (err) {
    console.error('Error loading optional subject student assignments:', err);
    res.status(500).send('Error loading optional subject students: ' + err.message);
  }
};

exports.saveOptionalSubStudents = async (req, res) => {
  try {
    const studentClassValue = String(req.body.studentClass || '').trim();
    const sectionValue = String(req.body.section || '').trim();
    const academicYear = String(req.body.academicYear || '').trim();
    const subjectName = String(req.body.subject || '').trim();
    const selectedStudentIds = [...new Set(
      (Array.isArray(req.body.studentIds) ? req.body.studentIds : req.body.studentIds ? [req.body.studentIds] : [])
        .map((id) => String(id).trim())
        .filter((id) => mongoose.isValidObjectId(id))
    )];
    const marksheetSettings = await marksheetSetup.findOne({}).select('academicYear').lean();
    const currentYear = Number(marksheetSettings?.academicYear) || new Date().getFullYear();
    const allowedYears = Array.from({ length: 5 }, (_, index) => String(currentYear - index));
    if (!studentClassValue || !sectionValue || !allowedYears.includes(academicYear) || !subjectName) {
      return res.status(400).send('Class, section, optional subject, and a valid academic year are required.');
    }

    const subjectRecord = await newsubject.findOne({
      subjectType: 'optional',
      forClass: studentClassValue,
      newsubject: subjectName
    }).select('newsubject').lean();
    if (!subjectRecord) {
      return res.status(400).send('The selected subject is not an optional subject for this class.');
    }

    const studentQuery = { studentClass: studentClassValue, section: sectionValue };
    const selectedStudents = selectedStudentIds.length
      ? await modal.find({ ...studentQuery, _id: { $in: selectedStudentIds } })
        .select('reg name roll studentClass section')
        .lean()
      : [];
    const studentsWithoutReg = selectedStudents.filter((student) => !String(student.reg || '').trim());
    if (studentsWithoutReg.length) {
      return res.status(400).send('Every selected student must have a registration number before saving.');
    }

    const assignmentScope = {
      studentClass: studentClassValue,
      section: sectionValue,
      academicYear
    };
    await OptionalSubStudent.updateMany(assignmentScope, {
      $pull: { optionalSubjects: subjectRecord.newsubject }
    });

    if (selectedStudents.length) {
      await OptionalSubStudent.bulkWrite(selectedStudents.map((student) => ({
        updateOne: {
          filter: {
            reg: String(student.reg).trim(),
            ...assignmentScope
          },
          update: {
            $set: {
              name: String(student.name || '').trim(),
              roll: student.roll,
              studentClass: studentClassValue,
              section: sectionValue,
              academicYear
            },
            $addToSet: { optionalSubjects: subjectRecord.newsubject }
          },
          upsert: true
        }
      })));
    }
    await OptionalSubStudent.deleteMany({
      ...assignmentScope,
      optionalSubjects: { $size: 0 }
    });

    res.redirect(`/admin/optional-students?${new URLSearchParams({
      studentClass: studentClassValue,
      section: sectionValue,
      academicYear,
      subject: subjectRecord.newsubject,
      success: 'saved'
    }).toString()}`);
  } catch (err) {
    console.error('Error saving optional subject student assignments:', err);
    res.status(500).send('Error saving optional subject students: ' + err.message);
  }
};


exports.addTerminal = async (req, res, next) => {
  const terminalList = await terminal.find({},{ __v: 0 }).lean();
  
  // Get sidenav data
  const sidenavData = await getSidenavData(req);
  
  res.render("admin/terminal", { 
    terminalList, 
    editing: false,
    ...sidenavData
  });
}
exports.addTerminalpost = async (req, res, next) => {
  try {
    const { terminalId } = req.params;
    const updatedTerminal = String(req.body.terminal || '').trim();
    const terminalType = String(req.body.terminalType || 'TEST').toUpperCase();
    const fullMarks = Number(req.body.fullMarks || 100);
    const passMarks = Number(req.body.passMarks || 9)

    const payload = {
      terminal: updatedTerminal,
      terminalType: ['TEST', 'TERMINAL'].includes(terminalType) ? terminalType : 'TEST',
      fullMarks: Number.isFinite(fullMarks) && fullMarks > 0 ? fullMarks : 100,
      passMarks:  Number.isFinite(passMarks) && passMarks > 0 ? passMarks : 9,
    };

    if (terminalId) {
      await terminal.findByIdAndUpdate(terminalId, payload, { new: true, runValidators: true });
    } else {
      await terminal.create(payload);
    }

    res.redirect("/admin/terminal");
  } catch (err) {
    console.error("Error in addTerminalpost:", err);
    res.status(500).send("Error adding terminal: " + err.message);
  }
}
exports.editTerminal = async (req, res, next) => {
  try {
    const { terminalId } = req.params;
      const terminalList = await terminal.find({},{ __v: 0 }).lean();
    const editing = req.query.editing === "true";
    const terminalData = await terminal.findOne({ _id: terminalId });

    if (!terminalData) {
      return res.status(404).send("Terminal not found");
    }
    res.render("admin/terminal", {
      editing,
      terminalData,
      terminalList,
      ...(await getSidenavData(req))
    });
  } catch (err) {
    console.error("Error in addTerminalpost:", err);
    res.status(500).send("Error adding terminal: " + err.message);
  }
}
exports.deleteTerminal = async (req, res, next) => {
  const {terminalId} = req.params;
  await terminal.findByIdAndDelete(terminalId);
  res.redirect("/admin/terminal");
}


exports.deleteSubject = async (req, res, next) => {
  const { subjectId, subjectname } = req.params;
  try {
    // Get the subject data before deletion to handle file cleanup
    const subjectData = await subject.findById(subjectId);
    
    // Clean up question paper file, but protect the shared default.pdf
    // default.pdf serves as a placeholder for multiple subjects and should never be deleted
    if (subjectData && subjectData.questionPaperOfClass && 
        subjectData.questionPaperOfClass !== "default.pdf") {
      try {
        const {rootDir} = require("../utils/path");
        const filePath = `${rootDir}/uploads/${subjectData.questionPaperOfClass}`;
        
        fs.unlink(filePath, (err) => {
          if (err) {
            console.error(`Error deleting question paper file: ${err.message}`);
          } else {
            console.log(`Question paper file deleted successfully: ${subjectData.questionPaperOfClass}`);
          }
        });
      } catch (error) {
        console.error("Error handling question paper file deletion:", error);
      }
    } else if (subjectData && subjectData.questionPaperOfClass === "default.pdf") {
      console.log("Protected: default.pdf is a shared placeholder file used by multiple subjects - not deleted");
    }

    // Drop the MongoDB collection for this subject
    
    
    // Delete the subject document from the database
    await subject.findByIdAndDelete(subjectId);
    
    res.redirect("/admin/subject");
  } catch (err) {
    console.error("Error deleting subject:", err);
    res.status(500).send("Error deleting subject: " + err.message);
  }
};

exports.deleteStudentClass = async (req, res, next) => {
  const { classId } = req.params;
  await studentClass.findByIdAndDelete(classId);
  res.redirect("/admin/class");
};

exports.editSub = async (req, res, next) => {
  try {
    const { subId } = req.params;
    const {subjectname, forClass, forTerminal} = req.query;
    const editing = req.query.editing === "true";
    const subjectsformat = await subject.find({}).lean();
    const subjectedit = await subject.findOne({ _id: `${subId}` });
     const studentClassdata = await studentClass.find({});
    const newsubjectList = await newsubject.find({}).lean();
    if (!subjectedit) {
      return res.status(404).send("Subject not found");
    }
    const chapterData = await addChapter.find({subject: subjectname,forClass:{$in: [forClass]}}).lean();
    const terminals = await terminal.find({}).lean();
    
    console.log("Editing subject:", subjectedit);
      const className = req.query.className;
    // Get student class data for form dropdown
    const sidenavData = await getSidenavData(req);
    const user = req.user;
if(user.role === 'ADMIN')
{
  accessibleSubjects = subjectsformat;
  newaccessibleSubjects = newsubjectList;
  accessibleClasses = studentClassdata;
}
else
{
  accessibleSubjects = subjectsformat.filter(subj =>
    user.allowedSubjects.some(allowed =>
      allowed.subject === subj.subject && allowed.studentClass === subj.forClass
    )
  );

 newaccessibleSubjects = newsubjectList.filter(subj =>
  user.allowedSubjects.some(allowed =>
    allowed.subject === subj.newsubject
  )
);

accessibleClasses = studentClassdata.filter(classItem =>
    user.allowedSubjects && user.allowedSubjects.some(allowed =>
      allowed.studentClass === classItem.studentClass && 
      allowed.section === classItem.section
    )
  );
}
    
    res.render("admin/subjectlist", {
  
      editing,
      subId,
      subjectedit,
      subjectsformat: accessibleSubjects,
      studentClassdata: accessibleClasses,
      className,
      newsubjectList: newaccessibleSubjects,
      ...sidenavData,
      chapterData,
      forTerminal,
      terminals
    });
  } catch (err) {
    console.error("Error in editSub function:", err);
    res.status(500).send("Error loading subject edit form: " + err.message);
  }
};
exports.editClass = async (req, res, next) => {
  const { classId } = req.params;
  const editing = req.query.editing === "true";
  const classedit = await studentClass.findOne({ _id: `${classId}` });
  console.log(classedit)
  const studentClasslist = sortClassSectionList(await studentClass.find({}).lean());
  
  // Get sidenav data
  const sidenavData = await getSidenavData(req);
  
   res.render("admin/classlist", {
      editing,
      classedit,
      classId,
      studentClasslist,
      currentPage: 'adminClass',
      ...sidenavData
    });
  }

exports.showTerminal = async (req, res, next) => {
  const terminalList = await studentTerminal.find({});
  res.render("admin/terminallist", {
    editing: false,
    terminalList,
  });
};

exports.addClass = async (req, res, next) => {
  const { classId } = req.params;
  const updateClass = req.body.studentClass;
  console.log(updateClass)
  if (classId && !undefined) {
    await studentClass.findByIdAndUpdate(
      classId,
      {
        studentClass: `${updateClass}`,
        section: `${req.body.section}`,
        classorder: req.body.classorder === '' || req.body.classorder === undefined ? null : Number(req.body.classorder)
      },
      { new: true, runValidators: true }
    );
   
    const studentclass = await studentClass.find({});
    res.redirect('/admin/class')
  } else {
    await studentClass.create(req.body);
    res.redirect("/admin/class");
  }
};
exports.cross_sheet = async (req, res, next) => {
  const subjectlist = await subject.find({}, { _id: 0, subject: 1, forClass: 1 });
  const classlist = await studentClass.find({}, { _id: 0, studentClass: 1, section: 1 });

  const sortedClassList = classlist.sort((a, b) => Number(a.studentClass) - Number(b.studentClass));
  const sortedsubjectlist = subjectlist.sort((a, b) => Number(a.forClass) - Number(b.forClass));

  const sidenavData = await getSidenavData(req);
  const terminalList = await terminal.find({}).lean();

  // 👇 Declare with default value (empty array)
  let sortedMarkslip = [];

  // ✅ Run this block only if full query is provided
  if (
    req.query.subject &&
    req.query.class &&
    req.query.section &&
    req.query.terminal
  ) {
    const modelName = `${req.query.subject}_${req.query.class}_${req.query.section}_${req.query.terminal}`;
    const subjectdata = mongoose.models[modelName] || mongoose.model(modelName, studentSchema, modelName);

    const slipclass = req.query.class;
    const subjectinput = req.query.subject;
    const section = req.query.section;

    const markslip = await subjectdata.find({ studentClass: slipclass, subject: subjectinput, section: section }, { _id: 0, __v: 0 });

    sortedMarkslip = markslip.sort((a, b) => {
      if (a.section === b.section) {
        return Number(a.roll) - Number(b.roll);
      }
      return a.section.localeCompare(b.section);
    });
  }


  res.render("admin/crosssheet", {
    editing: false,
    sortedMarkslip,
    currentPage: 'crossSheet',
    terminalList,
    sortedsubjectlist,
    sortedClassList,
    ...sidenavData
  });
};
exports.studentrecord = async (req, res, next) => {
  try {
    const classList = await studentClass.find({}).lean();
    const rawStudentRecord = await modal.find({}).lean();
    const studentRecord = sortStudentRecords(rawStudentRecord, classList);
    const year = new Date();
    const nepaliYear = bs.ADToBS(`${year}`).slice(0, 4);
    console.log(nepaliYear);

    // Get sidenav data
    const sidenavData = await getSidenavData(req);

    res.render("admin/schoolstudentrecord", {
      editing: false,
      nepaliYear,
      studentRecord,
      classList,
      currentPage: 'studentRecord',
      ...sidenavData
    });
  } catch (err) {
    console.error("Error in studentrecord:", err);
    res.status(500).send("Error loading student record page: " + err.message);
  }
};
exports.studentrecordpost = async (req, res, next) => {
try
{

  const { studentrecordschema } = require("../model/adminschema");
const modal = mongoose.model("studentrecord", studentrecordschema, "studentrecord");
//insert new record, delete old record from studentrecord collection when new file is uploaded csv,

  if (!req.file) {
    return res.status(400).send("Please upload a valid CSV file");
  }

  const normalizeHeader = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const parseBoolLike = (value) => {
    const normalized = String(value || '').toLowerCase().trim();
    if (['yes', 'true', '1'].includes(normalized)) return true;
    if (['no', 'false', '0'].includes(normalized)) return false;
    return undefined;
  };
  const parseDateSafe = (value) => {
    if (!value) return undefined;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? undefined : date;
  };

  const headerMap = {
    sn: 'sn',
    regno: 'reg',
    regdno: 'regdNo',
    registrationno: 'reg',
    nameofstudent: 'name',
    name: 'name',
    gender: 'gender',
    class: 'studentClass',
    section: 'section',
    rollno: 'roll',
    rollnumber: 'roll',
    classgroup: 'classGroup',
    asmissionstatus: 'admissionStatus',
    admissionstatus: 'admissionStatus',
    district: 'district',
    address: 'address',
    dobnepali: 'dobNepali',
    dobenglish: 'dob',
    age: 'age',
    contactno: 'numberofmobile',
    contactnumber: 'numberofmobile',
    fathersname: 'fatherName',
    mothersname: 'motherName',
    guardianname: 'otherguardianName',
    religion: 'religion',
    ethnicity: 'ethnicity',
    busstop: 'busStop',
    house: 'house',
    status: 'status',
    registrationdate: 'registrationDate',
    fathersmobile: 'fatherMobile',
    mothersmobile: 'motherMobile',
    handicap: 'handicap',
    iemisno: 'iemisNo',
    previousschool: 'previousSchool',
    bloodgroup: 'bloodGroup',

    height: 'height',
    weight: 'weight',
    mothertongue: 'mothersToungue',
    motherstoungue: 'mothersToungue',
    fatheroccupation: 'fatheroccupation',
    motheroccupation: 'motheroccupation',
    guardianoccupation: 'otherguardianOccupation',
    fathercontact: 'fatherContact',
    mothercontact: 'motherContact',
    guardiancontact: 'otherguardianContact',
    yearlyincome: 'yearlyIncome',
    anymedicalcondition: 'anyMedicalCondition',
    behaviouralcondition: 'otherbehaviouralCondition',
    otherbehaviouralcondition: 'otherbehaviouralCondition',
    eyeproblem: 'eyeproblem',
    earproblem: 'earproblem',
    hairproblem: 'hairproblem',
    livewithfather: 'liveWithFather',
    livewithmother: 'liveWithMother',
    parentviewtowardsschool: 'parentViewTowardsSchool',
    parentvisitfrequency: 'parentVisitFrequency',
    tvathome: 'tvatHome',
    internetathome: 'internetAtHome',
    feepaidduration: 'feepaidduration'
  };
  
  // Read the CSV file
  const csvFilePath = req.file.path;
  const csv = require('csvtojson');
  
  // Convert CSV to JSON (support comma, tab, and semicolon delimiters).
  const rawRows = await csv({ delimiter: [',', '\t', ';'] }).fromFile(csvFilePath);

  const jsonArray = rawRows.map((row) => {
    const mapped = {};
    let rawClassValue = '';
    let rawSectionValue = '';

    Object.keys(row || {}).forEach((key) => {
      const schemaKey = headerMap[normalizeHeader(key)];
      if (!schemaKey) return;

      let value = row[key];
      if (typeof value === 'string') {
        value = value.trim();
      }

      if (schemaKey === 'studentClass') {
        rawClassValue = String(value || '').trim();
      }

      if (schemaKey === 'section') {
        rawSectionValue = String(value || '').trim();
      }

      if (schemaKey === 'roll') {
        const parsedRoll = Number(value);
        mapped.roll = Number.isFinite(parsedRoll) ? parsedRoll : undefined;
        return;
      }

      if (schemaKey === 'dob' || schemaKey === 'registrationDate') {
        mapped[schemaKey] = parseDateSafe(value);
        return;
      }

      if (schemaKey === 'anyMedicalCondition') {
        mapped.anyMedicalCondition = String(value || '')
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean);
        return;
      }

      if (['eyeproblem', 'earproblem', 'hairproblem', 'liveWithFather', 'liveWithMother'].includes(schemaKey)) {
        mapped[schemaKey] = parseBoolLike(value);
        return;
      }

      mapped[schemaKey] = value;
    });

    if (!mapped.reg && mapped.regdNo) {
      mapped.reg = mapped.regdNo;
    }

    if (!mapped.fatherContact && mapped.fatherMobile) {
      mapped.fatherContact = mapped.fatherMobile;
    }

    if (!mapped.motherContact && mapped.motherMobile) {
      mapped.motherContact = mapped.motherMobile;
    }

    // If class and section come combined (e.g. "Nursery Section A" or "Class Six SITA"), split safely.
    if ((!mapped.section || String(mapped.section).trim() === '') && mapped.studentClass) {
      const combined = String(mapped.studentClass).trim().replace(/\s+/g, ' ');
      const sectionPattern = /^(.*)\s+section\s+(.+)$/i;
      const match = combined.match(sectionPattern);

      if (match) {
        mapped.studentClass = match[1];
        mapped.section = match[2];
      } else {
        const parts = combined.split(' ');
        if (parts.length >= 2) {
          mapped.section = parts.pop();
          mapped.studentClass = parts.join(' ');
        }
      }
    }

    if (mapped.studentClass) {
      mapped.studentClass = normalizeClassName(String(mapped.studentClass).trim().replace(/\s+/g, ' '));
    }
    if (mapped.section) {
      mapped.section = String(mapped.section).trim().replace(/\s+/g, ' ').toUpperCase();
    }

    if (rawClassValue) {
      mapped.__rawClass = rawClassValue;
    }
    if (rawSectionValue) {
      mapped.__rawSection = rawSectionValue;
    }

    Object.keys(mapped).forEach((key) => {
      if (mapped[key] === '' || mapped[key] === undefined) {
        delete mapped[key];
      }
    });

    return mapped;
  }).filter((row) => row && row.reg && row.name);
  
  if (jsonArray.length === 0) {
    return res.status(400).send('No valid rows found in the CSV. Check headers and delimiter.');
  }

  const escapeRegex = (value) => String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const classSectionPairs = new Map();
  jsonArray.forEach((row) => {
    const normalizedClass = normalizeClassName(String(row.studentClass || '').trim());
    const normalizedSection = String(row.section || '').trim().toUpperCase();
    const rawClass = String(row.__rawClass || '').trim();
    const rawSection = String(row.__rawSection || '').trim();
    const classVariants = [normalizedClass, rawClass].filter((value) => value && value !== 'undefined');
    const sectionVariants = [normalizedSection, rawSection].filter((value) => value && value !== 'undefined');

    if (!classVariants.length || !sectionVariants.length) return;

    const classRegex = `^\\s*(?:${classVariants.map(escapeRegex).join('|')})\\s*$`;
    const sectionRegex = `^\\s*(?:${sectionVariants.map(escapeRegex).join('|')})\\s*$`;
    classSectionPairs.set(`${classRegex}__${sectionRegex}`, {
      studentClass: { $regex: classRegex, $options: 'i' },
      section: { $regex: sectionRegex, $options: 'i' }
    });
  });

  // Replace only the classes/sections present in the uploaded file.
  const deleteFilters = Array.from(classSectionPairs.values());
  if (deleteFilters.length > 0) {
    await modal.deleteMany({ $or: deleteFilters });
  }

  const regList = Array.from(new Set(jsonArray.map((row) => row.reg).filter(Boolean)));
  if (regList.length > 0) {
    await modal.deleteMany({ reg: { $in: regList } });
  }

  jsonArray.forEach((row) => {
    delete row.__rawClass;
    delete row.__rawSection;
  });

  await modal.insertMany(jsonArray, { ordered: false });

  // Keep classlist in sync with the full studentrecord collection while preserving existing classorder
  const existingClasses = await studentClass.find({}).lean();
  const existingClassOrderMap = new Map();
  existingClasses.forEach((item) => {
    const cls = normalizeClassName(String(item.studentClass || '').trim());
    const sec = String(item.section || '').trim().toUpperCase();
    if (item.classorder !== null && item.classorder !== undefined && item.classorder !== '') {
      existingClassOrderMap.set(`${cls}__${sec}`, Number(item.classorder));
      if (!existingClassOrderMap.has(cls)) {
        existingClassOrderMap.set(cls, Number(item.classorder));
      }
    }
  });

  const allClassSectionRows = await modal.find({}, { studentClass: 1, section: 1 }).lean();
  const uniqueClassSections = new Map();
  allClassSectionRows.forEach((row) => {
    const cls = normalizeClassName(String(row.studentClass || '').trim());
    const sec = String(row.section || '').trim().toUpperCase();
    if (!cls || !sec) return;
    const order = existingClassOrderMap.get(`${cls}__${sec}`) ?? existingClassOrderMap.get(cls) ?? null;
    uniqueClassSections.set(`${cls}__${sec}`, { studentClass: cls, section: sec, classorder: order });
  });

  await studentClass.deleteMany({});
  if (uniqueClassSections.size > 0) {
    await studentClass.insertMany(Array.from(uniqueClassSections.values()));
  }
 
  // Delete the uploaded file after processing
  fs.unlinkSync(csvFilePath);
  const classListFromCsv = await modal.find({}, { studentClass: 1 ,section:1}).lean();





  if (!req.file) {
    return res.status(400).send("No file uploaded");
  } 
  else
  {

    res.redirect("/studentrecord");
  }
}catch(err)
{
  console.log(err);
  res.status(500).send("Error processing student records: " + err.message);
}
};

exports.downloadStudentRecordTemplate = async (req, res) => {
  try {
    const headers = [
      'SN',
      'Reg No',
      'Name of Student',
      'Gender',
      'Class',
      'Section',
      'Roll No',
      'Class Group',
      'Asmission Status',
      'District',
      'Address',
      'DOB Nepali',
      'DOB English',
      'Age',
      'Contact No',
      "Father's Name",
      "Mother's Name",
      'Guardian Name',
      'Religion',
      'Ethnicity',
      'Bus Stop',
      'House',
      'Regd.No',
      'Status',
      'Registration Date',
      "Father's Mobile",
      "Mother's Mobile",
      'Handicap',
      'IEMIS No',
      'Previous School',
      'Blood Group',

      'Height',
      'Weight',
      'Any Medical Condition',
      'Behavioural Condition',
      'Eye Problem',
      'Ear Problem',
      'Hair Problem',
      'Live With Father',
      'Live With Mother',
      'Parent View Towards School',
      'Parent Visit Frequency',
      'TV At Home',
      'Internet At Home',
      'Fee Paid Duration'
    ];

    const csvContent = `${headers.join(',')}\n`;
    const fileName = 'studentrecord_template.csv';
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    return res.status(200).send(csvContent);
  } catch (error) {
    console.error('Error downloading student record template:', error);
    return res.status(500).send('Failed to download template.');
  }
};
exports.studentrecordadd = async (req, res, next) => {
  try {
    const { studentrecordschema } = require("../model/adminschema");
    const modal = mongoose.model("studentrecord", studentrecordschema, "studentrecord");
    const { studentId, reg, roll, name, studentClass: inputClass, section, gender } = req.body;

    const updatePayload = {
      reg,
      roll,
      name,
      studentClass: inputClass,
      section,
      gender
    };

    if (studentId) {
      const updated = await modal.findByIdAndUpdate(
        studentId,
        { $set: updatePayload },
        { new: true, runValidators: true }
      );

      if (updated) {
        return res.render("./partials/success", {
          message: 'Student record updated successfully',
          redirectUrl: '/studentrecord'
        });
      }
    } else {
      const created = await modal.create(updatePayload);

      if (created) {
        // Ensure class/section is represented in classlist collection
        const trimmedClass = normalizeClassName(String(inputClass || '').trim());
        const trimmedSection = String(section || '').trim().toUpperCase();
        if (trimmedClass && trimmedSection) {
          const classExists = await studentClass.findOne({
            studentClass: trimmedClass,
            section: trimmedSection
          });
          if (!classExists) {
            const siblingClass = await studentClass.findOne({ studentClass: trimmedClass });
            await studentClass.create({
              studentClass: trimmedClass,
              section: trimmedSection,
              classorder: siblingClass ? siblingClass.classorder : null
            });
          }
        }

        return res.render("./partials/success", {
          message: 'Student record added successfully',
          redirectUrl: '/studentrecord'
        });
      }
    }

    return res.json({ success: false, message: 'Save failed' });
  } catch (err) {
    console.error("Error in studentrecordadd:", err);
    res.status(500).send("Error adding student record: " + err.message);
  }
};
exports.studentrecordedit = async (req, res, next) => {
  try {
    const { studentrecordschema } = require("../model/adminschema");
    const modal = mongoose.model("studentrecord", studentrecordschema, "studentrecord");
    const classList = await studentClass.find({}).lean();
    const rawStudentRecord = await modal.find({}).lean();
    const studentRecord = sortStudentRecords(rawStudentRecord, classList);
    const { studentId } = req.params;
    const editing = req.query.editing === "true"; // Check if editing mode is enabled
    const studentrecordData = await modal.findOne({ _id: studentId }).lean();
    console.log("Editing student record:", studentrecordData);

    if (!studentrecordData) {
      return res.status(404).send("Student record not found");
    }    
    return res.render("admin/schoolstudentrecord", {
      editing: true,
      studentrecordData,
      studentId,
      studentRecord,
      classList,
      nepaliYear: bs.ADToBS(new Date()).slice(0, 4), // Convert current date to Nepali year
      currentPage: 'studentRecord',
      ...await getSidenavData(req)
    });
  }
  catch (err) {
    console.error("Error in studentrecordedit:", err);
    res.status(500).send("Error editing student record: " + err.message);
  }
};
exports.studentrecorddelete = async (req, res, next) => {
  try {
    const { studentrecordschema } = require("../model/adminschema");
    const modal = mongoose.model("studentrecord", studentrecordschema, "studentrecord");
    const { studentId } = req.params;
    if (!studentId) {
      return res.status(400).send("Student ID is required for deletion");
    }
    // Find the student record to delete
    const studentToDelete = await modal.findById(studentId);
    if (!studentToDelete) {
      return res.status(404).send("Student record not found");
    }
    // Delete the student record
    await modal.findByIdAndDelete(studentId);
    console.log(`Student record ${studentToDelete.name} deleted successfully`);
    res.redirect("/studentrecord");
  } catch (err) {
    console.error("Error deleting student record:", err);
    res.status(500).send("Error deleting student record: " + err.message);
  }
};

exports.updateStudentRecordField = async (req, res) => {
  try {
    const { studentrecordschema } = require("../model/adminschema");
    const modal = mongoose.model("studentrecord", studentrecordschema, "studentrecord");
    const { id, field, value } = req.body || {};

    if (!id || !field) {
      return res.status(400).json({ success: false, message: 'Missing required fields' });
    }

    const allowedFields = new Set([
      'reg',
      'roll',
      'name',
      'studentClass',
      'section',
      'gender',
      'dobNepali',
      'numberofmobile',
      'fatherName',
      'motherName',
      'busStop',
      'fatherMobile',
      'motherMobile'
    ]);

    if (!allowedFields.has(field)) {
      return res.status(400).json({ success: false, message: 'Field not allowed' });
    }

    const updateValue = field === 'roll'
      ? (Number.isFinite(Number(value)) ? Number(value) : value)
      : String(value || '').trim();

    await modal.updateOne(
      { _id: id },
      { $set: { [field]: updateValue } }
    );

    return res.json({ success: true });
  } catch (error) {
    console.error('Error updating student record field:', error);
    return res.status(500).json({ success: false, message: 'Internal Server Error' });
  }
};

exports.bulkUpdateStudentRecords = async (req, res) => {
  try {
    const { studentrecordschema } = require("../model/adminschema");
    const modal = mongoose.model("studentrecord", studentrecordschema, "studentrecord");
    const { ids, studentClass, section } = req.body || {};

    const idList = Array.isArray(ids) ? ids.map((value) => String(value)) : [];
    if (!idList.length) {
      return res.status(400).json({ success: false, message: 'No students selected' });
    }

    const normalizedClass = normalizeClassName(String(studentClass || '').trim());
    const normalizedSection = String(section || '').trim().toUpperCase();

    if (!normalizedClass || !normalizedSection) {
      return res.status(400).json({ success: false, message: 'Class and Section are required' });
    }

    await modal.updateMany(
      { _id: { $in: idList } },
      { $set: { studentClass: normalizedClass, section: normalizedSection } }
    );

    return res.json({ success: true });
  } catch (error) {
    console.error('Error bulk updating student records:', error);
    return res.status(500).json({ success: false, message: 'Internal Server Error' });
  }
};

exports.bulkDeleteStudentRecords = async (req, res) => {
  try {
    const { studentrecordschema } = require("../model/adminschema");
    const modal = mongoose.model("studentrecord", studentrecordschema, "studentrecord");
    const { ids } = req.body || {};
    const idList = Array.isArray(ids) ? ids.map((value) => String(value)) : [];

    if (!idList.length) {
      return res.status(400).json({ success: false, message: 'No students selected' });
    }

    await modal.deleteMany({ _id: { $in: idList } });
    return res.json({ success: true });
  } catch (error) {
    console.error('Error bulk deleting student records:', error);
    return res.status(500).json({ success: false, message: 'Internal Server Error' });
  }
};
exports.showStudentTransfer = async (req, res) => {
  try {
    const [rawStudentRecords, classSections] = await Promise.all([
      modal.find({}, { reg: 1, name: 1, studentClass: 1, section: 1, roll: 1, gender: 1 }).lean(),
      studentClass.find({}, { studentClass: 1, section: 1, classorder: 1 }).lean()
    ]);
    const studentRecords = sortStudentRecords(rawStudentRecords, classSections);

    const combinedClassSections = new Map();
    [...studentRecords, ...classSections].forEach((item) => {
      const normalizedClass = normalizeClassName(item.studentClass);
      const normalizedSection = String(item.section || '').trim().toUpperCase();

      if (!normalizedClass || !normalizedSection) return;
      combinedClassSections.set(`${normalizedClass}__${normalizedSection}`, {
        studentClass: normalizedClass,
        section: normalizedSection
      });
    });

    const availableClassSections = sortClassSectionList(Array.from(combinedClassSections.values()));
    const availableClasses = [...new Set(availableClassSections.map((item) => item.studentClass))].sort((a, b) => {
      const weightA = classSortWeight(a);
      const weightB = classSortWeight(b);
      if (weightA !== weightB) return weightA - weightB;
      return a.localeCompare(b, undefined, { sensitivity: 'base' });
    });

    const sidenavData = await getSidenavData(req);

    return res.render('admin/studenttransfer', {
      currentPage: 'studentTransfer',
      availableClasses,
      availableClassSections,
      studentRecords,
      ...sidenavData
    });
  } catch (error) {
    console.error('Error loading student transfer page:', error);
    return res.status(500).send('Error loading student transfer page: ' + error.message);
  }
};

exports.transferStudentRecords = async (req, res) => {
  try {
    const selectedIds = Array.isArray(req.body.studentIds)
      ? req.body.studentIds
      : req.body.studentIds
        ? [req.body.studentIds]
        : [];
    const selectionOrderRaw = String(req.body.selectionOrder || '').trim();
    let selectionOrder = [];

    if (selectionOrderRaw) {
      try {
        const parsedSelectionOrder = JSON.parse(selectionOrderRaw);
        if (Array.isArray(parsedSelectionOrder)) {
          selectionOrder = parsedSelectionOrder.map((value) => String(value));
        }
      } catch (parseError) {
        console.warn('Invalid selection order payload:', parseError.message);
      }
    }

    const targetClass = normalizeClassName(req.body.targetClass);
    const targetSection = String(req.body.targetSection || '').trim().toUpperCase();
    const sourceClass = normalizeClassName(req.body.sourceClass);
    const rollMap = req.body.rollMap && typeof req.body.rollMap === 'object' ? req.body.rollMap : {};

    if (!selectedIds.length) {
      return res.redirect('/student-transfer?error=no-students');
    }

    if (!targetClass || !targetSection) {
      return res.redirect('/student-transfer?error=missing-target');
    }

    const studentsToMove = await modal.find({ _id: { $in: selectedIds } }).lean();
    const studentMap = new Map(studentsToMove.map((student) => [String(student._id), student]));
    const orderedStudents = selectionOrder.length
      ? selectionOrder.map((studentId) => studentMap.get(String(studentId))).filter(Boolean)
      : selectedIds.map((studentId) => studentMap.get(String(studentId))).filter(Boolean);

    const bulkUpdates = orderedStudents.map((student, index) => {
      const rollKey = String(student._id);
      const rollCandidate = rollMap && rollMap[rollKey] !== undefined ? Number(rollMap[rollKey]) : index + 1;
      const nextRoll = Number.isFinite(rollCandidate) && rollCandidate > 0 ? rollCandidate : index + 1;
      return {
        updateOne: {
          filter: { _id: student._id },
          update: {
            $set: {
              studentClass: targetClass,
              section: targetSection,
              roll: nextRoll
            }
          }
        }
      };
    });

    const updateResult = bulkUpdates.length
      ? await modal.bulkWrite(bulkUpdates)
      : { matchedCount: 0, modifiedCount: 0 };

    console.log('Student transfer completed:', {
      sourceClass,
      targetClass,
      targetSection,
      selectionOrder,
      rollMap,
      matchedCount: updateResult.matchedCount,
      modifiedCount: updateResult.modifiedCount
    });

    return res.redirect(`/student-transfer?success=true&count=${updateResult.modifiedCount}`);
  } catch (error) {
    console.error('Error transferring student records:', error);
    return res.redirect('/student-transfer?error=server');
  }
};
exports.showuser = async (req, res, next) => {
  try {

    const subjects = await subject.find({}).lean();
    const classlist = await studentClass.find({}).lean();
    const [aasuser, employeeProfiles] = await Promise.all([
      userlist.find().lean(),
      Staff.find({ employeeCode: { $exists: true, $ne: '' } })
        .select('employeeCode staffName designation department branchName mobileNumber officeContact permanentAddress address employeePhoto.url')
        .sort({ staffName: 1 })
        .lean()
    ]);

    const sidenavData = await getSidenavData(req);
    res.render("admin/user", {
      editing: false,
      subjects,
      classlist,
      employeeProfiles,
      userlist: aasuser,
      ...sidenavData,
      currentPage: 'adminUser'
    });
  } catch (err) {
    console.error("Error in showuser:", err);
    res.status(500).send("Error loading user list: " + err.message);
  }
};
exports.saveuser = async (req, res, next) => {
  try {
    const { userId } = req.params;
    const editing = userId ? true : false; // Check if userId exists in params
    let allowedSubjects = [];
    allowedSubjects = req.body.allowedSubjects || []; // This should be an array of strings like "subject_class_section"
    if (typeof allowedSubjects === 'string') {
      allowedSubjects = [allowedSubjects];
    }
     allowedSubjects = allowedSubjects.map(sub => {
      const [subject, studentClass, section] = sub.split('_');
      return { subject, studentClass, section };
    });
    const teacherName = req.body.teacherName.toUpperCase().trim();
    const role = req.body.role.toUpperCase().trim();
    const username = req.body.username.toLowerCase().trim();
    const employeeCode = String(req.body.employeeCode || '').trim().toUpperCase();

    if (employeeCode) {
      const employeeProfile = await Staff.findOne({ employeeCode }).select('_id').lean();
      if (!employeeProfile) return res.status(400).send('Select a valid employee profile.');

      const assignedUserFilter = { employeeCode };
      if (editing) assignedUserFilter._id = { $ne: userId };
      const assignedUser = await userlist.findOne(assignedUserFilter).select('_id').lean();
      if (assignedUser) return res.status(409).send('This employee profile is already linked to another user.');
    }

    // Only handle password if it's provided in the request
    let updateData = {
      teacherName,
      employeeCode,
      teacherID: req.body.teacherID,
      role,
      allowedSubjects,
      username
    };

    // For new users or password changes, hash the password
    if (!editing || (req.body.password && req.body.password.trim())) {
      const password = req.body.password.toLowerCase().trim();
      updateData.password = await bcrypt.hash(password, 10);
    }

if(editing)
{
    if (!userId) {
      return res.status(400).send("User ID is required for editing");
    }
    
    // Update existing user - only increment tokenVersion if there is any changes 
   
      updateData.$inc = { tokenVersion: 1 };
    
    
    const existingUser = await userlist.findByIdAndUpdate(
      userId,
      updateData,
      { new: true, runValidators: true }
    );
    if (!existingUser) {
      return res.status(404).send("User not found");
    }
    console.log("User updated successfully:", existingUser);
    
    // Check if this is a password change
    if (req.body.password && req.body.password.trim()) {
      // Force the updated user to login again
      if (req.user && req.user._id && req.user._id.toString() === userId) {
        // If it's the current user, log them out
        res.clearCookie('token');
        return res.redirect("/admin/login");
      }
    }
    // For all other cases, just redirect to user list
    res.redirect("/user");
  }
else
{
   // For new users, password is required
    if (!updateData.password) {
      return res.status(400).send("Password is required for new users");
    }
    
    const user = await userlist.create({
      ...updateData,
      tokenVersion: 1 // Initialize tokenVersion for new users
    });

    console.log("User created successfully:", req.body);
    res.redirect("/user");
  }
  } catch (err) {
    console.error("Error saving user:", err);
    res.status(500).send("Error saving user: " + err.message);
  }
};

exports.showTeacherRecord = async (req, res) => {
  try {
    const todayBs = String(bs.ADToBS(new Date()) || '');
    const teacherQuery = String(req.query.teacherName || '').trim();
    const escapeRegex = (value) => String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    const toDateKey = (value) => {
      const date = value instanceof Date ? value : new Date(value);
      if (Number.isNaN(date.getTime())) return '';
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    };
    const parseBsDate = (value) => {
      const normalized = String(value || '').trim().slice(0, 10);
      if (!/^\d{4}-\d{1,2}-\d{1,2}$/.test(normalized)) return null;
      try {
        const converted = bs.BSToAD(normalized);
        const date = converted instanceof Date ? converted : new Date(`${String(converted || '').slice(0, 10)}T00:00:00`);
        return Number.isNaN(date.getTime()) ? null : date;
      } catch (error) {
        return null;
      }
    };
    const normalizeName = (value) => String(value || '').trim().replace(/\s+/g, ' ').toLowerCase();
    const getMinutes = (value) => {
      const match = String(value || '').match(/^(\d{1,2}):(\d{2})$/);
      return match ? Number(match[1]) * 60 + Number(match[2]) : null;
    };
    const [staffProfiles, academicYearSetups, defaultAcademicSetup, approvedLeaves] = await Promise.all([
      Staff.find({}).select('staffName employeeCode plannedIn plannedOut midTime dateOfJoining isActive employmentStatus jobStatus').lean(),
      marksheetSetup.find({ academicYear: { $exists: true, $ne: '' } }).select('academicYear').lean(),
      marksheetSetup.findOne({}).select('academicYear').lean(),
      LeaveApplication.find({ status: 'approved' })
        .select('employeeName employeeCode leaveDay requestedDays startDateAd endDateAd startDateNepali endDateNepali').lean()
    ]);
    const setupAcademicYear = String(defaultAcademicSetup?.academicYear || '').trim();
    const defaultAcademicYear = /^\d{4}$/.test(setupAcademicYear) ? setupAcademicYear : todayBs.slice(0, 4);
    const academicYears = [...new Set(academicYearSetups
      .map(setup => String(setup.academicYear || '').trim())
      .filter(year => /^\d{4}$/.test(year)))];
    if (!academicYears.includes(defaultAcademicYear)) academicYears.push(defaultAcademicYear);
    academicYears.sort((first, second) => Number(second) - Number(first));
    const requestedAcademicYear = String(req.query.academicYear || '').trim();
    const academicYear = academicYears.includes(requestedAcademicYear) ? requestedAcademicYear : defaultAcademicYear;
    const academicStart = parseBsDate(`${academicYear}-01-01`);
    const academicEnd = parseBsDate(`${Number(academicYear) + 1}-01-01`);
    if (!academicStart || !academicEnd) throw new Error(`Unable to resolve dates for academic year ${academicYear}`);
    const academicStartKey = toDateKey(academicStart);
    const academicEndKey = toDateKey(academicEnd);
    const isInAcademicYear = (date) => {
      const key = toDateKey(date);
      return Boolean(key && key >= academicStartKey && key < academicEndKey);
    };
    const normalizeQuery = parseTeacherRecordEmployeeLabel(teacherQuery);
    const queriedEmployee = staffProfiles.find(profile =>
      normalizeQuery.employeeCode && String(profile.employeeCode || '').trim().toUpperCase() === normalizeQuery.employeeCode
    ) || staffProfiles.find(profile => normalizeName(profile.staffName) === normalizeName(normalizeQuery.name));
    const queryName = queriedEmployee?.staffName || normalizeQuery.name;
    const queryCode = String(queriedEmployee?.employeeCode || normalizeQuery.employeeCode || '').trim().toUpperCase();
    const recordFilter = teacherQuery
      ? { teacherName: { $regex: `${escapeRegex(queryName)}$`, $options: 'i' } }
      : {};
    const records = (await TeacherRecord.find(recordFilter).sort({ teacherName: 1 }).lean())
      .map(record => ({
        ...record,
        issues: (Array.isArray(record.issues) ? record.issues : []).filter(item => {
          const issueDate = parseBsDate(item.dateBs) || (item.createdAt ? new Date(item.createdAt) : null);
          return issueDate && !Number.isNaN(issueDate.getTime()) && isInAcademicYear(issueDate);
        })
      }))
      .filter(record => record.issues.length)
      .filter(record => !teacherQuery
        || normalizeName(parseTeacherRecordEmployeeLabel(record.teacherName).name) === normalizeName(queryName));
    const employeesByCode = new Map();
    const employeesByName = new Map();
    staffProfiles.forEach(profile => {
      const code = String(profile.employeeCode || '').trim().toUpperCase();
      const name = normalizeName(profile.staffName);
      if (code) employeesByCode.set(code, profile);
      if (name) employeesByName.set(name, profile);
    });
    const getRecordEmployee = (record) => {
      const label = parseTeacherRecordEmployeeLabel(record.teacherName);
      const nameMatch = employeesByName.get(normalizeName(label.name));
      const codeMatch = label.employeeCode ? employeesByCode.get(label.employeeCode) : null;
      return (codeMatch && normalizeName(codeMatch.staffName) === normalizeName(label.name) ? codeMatch : null)
        || nameMatch
        || null;
    };
    const reportByEmployee = new Map();
    records.forEach(record => {
      const employee = getRecordEmployee(record);
      const label = parseTeacherRecordEmployeeLabel(record.teacherName);
      const key = employee?.employeeCode
        ? `code:${String(employee.employeeCode).trim().toUpperCase()}`
        : `name:${normalizeName(label.name)}`;
      const existing = reportByEmployee.get(key);
      if (existing) existing.issues.push(...(Array.isArray(record.issues) ? record.issues : []));
      else reportByEmployee.set(key, {
        ...record,
        teacherName: employee?.staffName || label.name,
        issues: Array.isArray(record.issues) ? [...record.issues] : []
      });
    });
    const reportRecords = [
      ...reportByEmployee.values(),
      ...staffProfiles
        .filter(profile => profile.staffName
          && profile.isActive !== false
          && !['resigned', 'terminated'].includes(String(profile.employmentStatus || profile.jobStatus || '').toLowerCase())
          && !reportByEmployee.has(profile.employeeCode
            ? `code:${String(profile.employeeCode).trim().toUpperCase()}`
            : `name:${normalizeName(profile.staffName)}`)
          && (!teacherQuery || (queriedEmployee
            ? String(profile.employeeCode || '').trim().toUpperCase() === queryCode
            : normalizeName(profile.staffName) === normalizeName(queryName))))
        .map(profile => ({ teacherName: profile.staffName, issues: [] }))
    ].sort((first, second) => String(first.teacherName || '').localeCompare(String(second.teacherName || '')));
    const attendanceQuery = { punchTime: { $gte: academicStart, $lt: academicEnd } };
    const [punches, oldestAcademicPunch, holidays] = await Promise.all([
      EmployeeAttendance.find(attendanceQuery).select('pin punchTime isHoliday').sort({ punchTime: 1 }).lean(),
      EmployeeAttendance.findOne(attendanceQuery).sort({ punchTime: 1 }).select('punchTime').lean(),
      EmployeeWeekend.find({}).select('dateBs').lean()
    ]);
    const attendanceCoverageStart = oldestAcademicPunch?.punchTime
      ? new Date(oldestAcademicPunch.punchTime)
      : null;
    const dayPunches = new Map();
    const attendanceDaysByCode = new Map();
    punches.forEach(punch => {
      const code = String(punch.pin || '').trim().toUpperCase();
      const dateKey = toDateKey(punch.punchTime);
      if (!code || !dateKey) return;
      const key = `${code}|${dateKey}`;
      if (!dayPunches.has(key)) dayPunches.set(key, []);
      dayPunches.get(key).push(punch);
      if (!attendanceDaysByCode.has(code)) attendanceDaysByCode.set(code, new Set());
      attendanceDaysByCode.get(code).add(dateKey);
    });
    const holidayDateKeys = new Set(holidays.map(item => toDateKey(parseBsDate(item.dateBs))).filter(Boolean));
    const leaveByCode = new Map();
    const leaveByName = new Map();
    const leaveRangesByCode = new Map();
    const leaveRangesByName = new Map();
    const addToMap = (map, key, value) => {
      if (!key) return;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(value);
    };
    approvedLeaves.forEach(leave => {
      const code = String(leave.employeeCode || '').trim().toUpperCase();
      const name = normalizeName(leave.employeeName);
      const startDate = leave.startDateAd ? new Date(`${leave.startDateAd}T00:00:00`) : parseBsDate(leave.startDateNepali);
      const endDate = leave.endDateAd ? new Date(`${leave.endDateAd}T00:00:00`) : parseBsDate(leave.endDateNepali);
      if (startDate && endDate && !Number.isNaN(startDate.getTime()) && !Number.isNaN(endDate.getTime())) {
        if (toDateKey(endDate) < academicStartKey || toDateKey(startDate) >= academicEndKey) return;
        const totalDays = Math.floor((endDate - startDate) / 86400000) + 1;
        const overlapStart = new Date(Math.max(startDate.getTime(), academicStart.getTime()));
        const overlapEnd = new Date(Math.min(endDate.getTime(), academicEnd.getTime() - 86400000));
        const overlapDays = Math.floor((overlapEnd - overlapStart) / 86400000) + 1;
        const selectedLeave = {
          ...leave,
          selectedRequestedDays: totalDays > 0
            ? (Number(leave.requestedDays) || 0) * overlapDays / totalDays
            : 0
        };
        addToMap(leaveByCode, code, selectedLeave);
        addToMap(leaveByName, name, selectedLeave);
        const range = { start: toDateKey(overlapStart), end: toDateKey(overlapEnd) };
        addToMap(leaveRangesByCode, code, range);
        addToMap(leaveRangesByName, name, range);
      }
    });
    const attendanceStatsByCode = new Map();
    dayPunches.forEach((items, key) => {
      const [code] = key.split('|');
      const employee = employeesByCode.get(code) || {};
      const ordered = items.slice().sort((first, second) => new Date(first.punchTime) - new Date(second.punchTime));
      const midTime = getMinutes(employee.midTime) ?? Math.floor(((getMinutes(employee.plannedIn || '09:00') ?? 540) + (getMinutes(employee.plannedOut || '17:00') ?? 1020)) / 2);
      let checkIn = null;
      let checkOut = null;
      ordered.forEach(punch => {
        const date = new Date(punch.punchTime);
        const minutes = date.getHours() * 60 + date.getMinutes();
        if (minutes < midTime && !checkIn) checkIn = date;
        else if (minutes >= midTime && !checkOut) checkOut = date;
      });
      const stats = attendanceStatsByCode.get(code) || { lateInCount: 0, earlyOutCount: 0 };
      const plannedIn = getMinutes(employee.plannedIn || '09:00');
      const plannedOut = getMinutes(employee.plannedOut || '17:00');
      if (!items.some(punch => punch.isHoliday) && checkIn && plannedIn !== null && checkIn.getHours() * 60 + checkIn.getMinutes() > plannedIn) stats.lateInCount += 1;
      if (!items.some(punch => punch.isHoliday) && checkOut && plannedOut !== null && checkOut.getHours() * 60 + checkOut.getMinutes() < plannedOut) stats.earlyOutCount += 1;
      attendanceStatsByCode.set(code, stats);
    });
    const todayKey = toDateKey(new Date());
    const absenceCountByCode = new Map();
    staffProfiles.forEach(profile => {
      const code = String(profile.employeeCode || '').trim().toUpperCase();
      if (!code || profile.isActive === false || ['resigned', 'terminated'].includes(String(profile.employmentStatus || profile.jobStatus || '').toLowerCase())) return;
      const parsedJoiningDate = profile.dateOfJoining ? new Date(profile.dateOfJoining) : academicStart;
      const joiningDate = Number.isNaN(parsedJoiningDate.getTime()) ? academicStart : parsedJoiningDate;
      if (!attendanceCoverageStart) return;
      const startDate = new Date(Math.max(academicStart.getTime(), joiningDate.getTime(), attendanceCoverageStart.getTime()));
      if (Number.isNaN(startDate.getTime())) return;
      startDate.setHours(0, 0, 0, 0);
      let absentCount = 0;
      const date = new Date(startDate);
      const leaveRanges = leaveRangesByCode.get(code)?.length
        ? leaveRangesByCode.get(code)
        : leaveRangesByName.get(normalizeName(profile.staffName)) || [];
      while (toDateKey(date) < academicEndKey && toDateKey(date) <= todayKey) {
        const dateKey = toDateKey(date);
        const isWeekend = date.getDay() === 6;
        const approvedLeave = leaveRanges.some(range => dateKey >= range.start && dateKey <= range.end);
        if (!isWeekend && !holidayDateKeys.has(dateKey) && !approvedLeave && !(attendanceDaysByCode.get(code)?.has(dateKey))) absentCount += 1;
        date.setDate(date.getDate() + 1);
      }
      absenceCountByCode.set(code, absentCount);
    });

    const rows = reportRecords.map((record) => {
      const issues = Array.isArray(record.issues) ? record.issues : [];
      // Count only entries that have a non-empty `issue` text
      const issueCount = issues.filter(it => it && String(it.issue || '').trim()).length;
      const employee = employeesByName.get(normalizeName(record.teacherName));
      const employeeCode = String(employee?.employeeCode || '').trim().toUpperCase();
      const matchingLeaves = leaveByCode.get(employeeCode) || leaveByName.get(normalizeName(record.teacherName)) || [];
      const halfLeaveCount = matchingLeaves.filter(leave => ['Early leave', 'Late leave'].includes(String(leave.leaveDay || ''))).length;
      const fullLeaveCount = matchingLeaves
        .filter(leave => !['Early leave', 'Late leave'].includes(String(leave.leaveDay || '')))
        .reduce((sum, leave) => sum + (Number(leave.selectedRequestedDays) || 0), 0);
      const attendanceStats = attendanceStatsByCode.get(employeeCode) || { lateInCount: 0, earlyOutCount: 0 };
      const absentCount = absenceCountByCode.get(employeeCode) || 0;
      // Ensure issues are ordered oldest-first so first entry shows first
      const orderedIssues = Array.isArray(issues) ? issues.slice().sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt)) : [];

      return {
        ...record,
        issueCount,
        halfLeaveCount,
        fullLeaveCount,
        lateInCount: attendanceStats.lateInCount,
        earlyOutCount: attendanceStats.earlyOutCount,
        absentCount,
        issues: orderedIssues.map((item) => ({
          _id: item && item._id ? String(item._id) : '',
          dateBs: String(item && item.dateBs || ''),
          issue: String(item && item.issue || ''),
          halfLeave: Boolean(item && item.halfLeave),
          fullLeave: Boolean(item && item.fullLeave),
          lateIn: Boolean(item && item.lateIn),
          lateInTime: String(item && item.lateInTime || ''),
          lateInReason: String(item && item.lateInReason || ''),
          earlyOut: Boolean(item && item.earlyOut),
          earlyOutTime: String(item && item.earlyOutTime || ''),
          earlyOutReason: String(item && item.earlyOutReason || ''),
          temporaryOut: Boolean(item && item.temporaryOut),
          outTime: String(item && item.outTime || ''),
          comebackTime: String(item && item.comebackTime || ''),
          outReason: String(item && item.outReason || ''),
          addedBy: item && item.addedBy ? String(item.addedBy) : '',
          addedByName: String(item && item.addedByName || '')
        }))
      };
    }).filter(row => row.issues.length
      || row.halfLeaveCount
      || row.fullLeaveCount
      || row.lateInCount
      || row.earlyOutCount
      || row.absentCount);

    res.render('teacher-record', {
      todayBs,
      teacherQuery,
      academicYear,
      academicYears,
      rows
    });
  } catch (error) {
    console.error('Error loading teacher record page:', error);
    res.status(500).send('Internal Server Error');
  }
};

exports.searchTeacherRecordTeachers = async (req, res) => {
  try {
    const query = String(req.query.q || '').trim();
    if (query.length < 1) {
      return res.status(200).json([]);
    }
    const escapedQuery = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    const staffRows = await Staff.find({
      staffName: { $regex: escapedQuery, $options: 'i' }
    })
      .select('staffName')
      .limit(10)
      .lean();

    const recordRows = await TeacherRecord.find({
      teacherName: { $regex: escapedQuery, $options: 'i' }
    })
      .select('teacherName')
      .limit(20)
      .lean();

    const results = [
      ...staffRows
      .map((staff) => String(staff.staffName || '').trim())
      .filter(Boolean),
      ...recordRows
        .map(record => parseTeacherRecordEmployeeLabel(record.teacherName).name)
        .filter(name => name && name.toLowerCase().includes(query.toLowerCase()))
    ];
    if (!results.length) {
      const userRows = await userlist.find({
        teacherName: { $regex: escapedQuery, $options: 'i' }
      })
        .select('teacherName')
        .limit(10)
        .lean();

      results.push(...userRows
        .map((user) => String(user.teacherName || '').trim())
        .filter(Boolean));
    }

    res.status(200).json([...new Set(results)]);
  } catch (error) {
    console.error('Error searching teachers:', error);
    res.status(500).json({ message: 'Internal Server Error' });
  }
};

exports.saveTeacherRecord = async (req, res) => {
  try {
    const teacherName = String(req.body.teacherName || '').trim();
    const issueText = String(req.body.issue || '').trim();
    const dateBs = String(req.body.dateBs || '').trim();
    const halfLeave = String(req.body.halfLeave || '').toLowerCase() === 'true';
    const fullLeave = String(req.body.fullLeave || '').toLowerCase() === 'true';
    const lateIn = String(req.body.lateIn || '').toLowerCase() === 'true';
    const earlyOut = String(req.body.earlyOut || '').toLowerCase() === 'true';
    const temporaryOut = String(req.body.temporaryOut || '').toLowerCase() === 'true';
    const lateInTime = String(req.body.lateInTime || '').trim();
    const lateInReason = String(req.body.lateInReason || '').trim();
    const earlyOutTime = String(req.body.earlyOutTime || '').trim();
    const earlyOutReason = String(req.body.earlyOutReason || '').trim();
    const outTime = String(req.body.outTime || '').trim();
    const comebackTime = String(req.body.comebackTime || '').trim();
    const outReason = String(req.body.outReason || '').trim();

    const formatTo12Hour = (value) => {
      const match = String(value || '').match(/^([01][0-9]|2[0-3]):([0-5][0-9])$/);
      if (!match) return String(value || '').trim();
      const hoursNum = Number(match[1]);
      const minutes = match[2];
      const period = hoursNum >= 12 ? 'PM' : 'AM';
      const hours12 = hoursNum % 12 || 12;
      return `${hours12}:${minutes}${period}`;
    };

    if (!teacherName || (!issueText && !halfLeave && !fullLeave && !lateIn && !earlyOut && !temporaryOut)) {
      return res.status(400).json({ success: false, message: 'Teacher name and either leave, time exception, temporary out, or issue are required.' });
    }

    if (lateIn && (!lateInTime || !lateInReason)) {
      return res.status(400).json({ success: false, message: 'Late in time and reason are required.' });
    }

    if (earlyOut && (!earlyOutTime || !earlyOutReason)) {
      return res.status(400).json({ success: false, message: 'Early out time and reason are required.' });
    }

    if (temporaryOut && !outReason && !outTime) {
      return res.status(400).json({ success: false, message: 'Temporary out time or reason is required.' });
    }

    const issueEntry = {
      dateBs: dateBs || String(bs.ADToBS(new Date()) || ''),
      halfLeave,
      fullLeave,
      lateIn,
      lateInTime: lateIn ? formatTo12Hour(lateInTime) : '',
      lateInReason,
      earlyOut,
      earlyOutTime: earlyOut ? formatTo12Hour(earlyOutTime) : '',
      earlyOutReason,
      createdAt: new Date()
    };

    if (issueText) {
      issueEntry.issue = issueText;
    }

    // If temporary out fields provided, include
    if (temporaryOut) {
      issueEntry.temporaryOut = true;
      issueEntry.outTime = outTime;
      issueEntry.comebackTime = comebackTime;
      issueEntry.outReason = outReason;
    }

    // Prevent duplicate entry for same teacher and date
    const existing = await TeacherRecord.findOne({ teacherName, 'issues.dateBs': issueEntry.dateBs });
    if (existing) {
      return res.status(400).json({ success: false, message: 'Record for this date already exists.' });
    }

    // Attach information about the user creating this entry if available
    try {
      if (req.user && req.user._id) {
        issueEntry.addedBy = req.user._id;
        issueEntry.addedByName = String(req.user.teacherName || req.user.username || '');
      }
    } catch (e) {}

    await TeacherRecord.updateOne(
      { teacherName },
      {
        $setOnInsert: { teacherName },
        $push: {
          issues: issueEntry
        }
      },
      { upsert: true }
    );

    res.status(200).json({ success: true });
  } catch (error) {
    console.error('Error saving teacher record:', error);
    res.status(500).json({ success: false, message: 'Internal Server Error' });
  }
};

// Update an existing issue (subdocument) by its id
exports.updateTeacherIssue = async (req, res) => {
  try {
    const issueId = req.params.issueId;
    if (!issueId) return res.status(400).json({ success: false, message: 'Issue id required' });

    const update = {};
    const body = req.body || {};

    // populate fields if present in body
    const allowed = ['issue', 'dateBs', 'halfLeave', 'fullLeave', 'lateIn', 'lateInTime', 'lateInReason', 'earlyOut', 'earlyOutTime', 'earlyOutReason', 'temporaryOut', 'outTime', 'comebackTime', 'outReason'];
    allowed.forEach((k) => {
      if (typeof body[k] !== 'undefined') {
        update[`issues.$.${k}`] = body[k];
      }
    });

    const result = await TeacherRecord.updateOne({ 'issues._id': issueId }, { $set: update });
    // Fetch the updated issue to return
    const updated = await TeacherRecord.findOne({ 'issues._id': issueId }, { 'issues.$': 1 }).lean();
    if (!updated || !updated.issues || !updated.issues.length) {
      return res.status(404).json({ success: false, message: 'Issue not found' });
    }

    res.json({ success: true, issue: updated.issues[0] });
  } catch (error) {
    console.error('Error updating issue:', error);
    res.status(500).json({ success: false, message: 'Internal Server Error' });
  }
};

// Return teacher record data as JSON for editing
exports.getTeacherRecordData = async (req, res) => {
  try {
    const teacherName = String(req.query.teacherName || '').trim();
    if (!teacherName) return res.status(400).json({ success: false, message: 'teacherName required' });

    const { employeeCode: requestedCode, name: requestedName } = parseTeacherRecordEmployeeLabel(teacherName);
    const normalizeName = value => String(value || '').trim().replace(/\s+/g, ' ').toLowerCase();
    const profile = requestedCode
      ? await Staff.findOne({ employeeCode: new RegExp(`^${requestedCode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }).select('staffName employeeCode').lean()
      : await Staff.findOne({ staffName: new RegExp(`^${requestedName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }).select('staffName employeeCode').lean();
    const canonicalName = profile?.staffName || requestedName;
    const employeeCode = String(profile?.employeeCode || requestedCode).trim().toUpperCase();
    const escapeRegex = value => String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const recordFilter = employeeCode
      ? { teacherName: new RegExp(`^(?:${escapeRegex(employeeCode)}\\s*-\\s*)?${escapeRegex(canonicalName)}$`, 'i') }
      : { teacherName: new RegExp(`^${escapeRegex(teacherName)}$`, 'i') };
    const records = await TeacherRecord.find(recordFilter).lean();
    const issues = records.flatMap(record => Array.isArray(record.issues) ? record.issues : []);
    const data = { teacherName: canonicalName, issues };

    res.json({ success: true, data });
  } catch (error) {
    console.error('Error fetching teacher record data:', error);
    res.status(500).json({ success: false, message: 'Internal Server Error' });
  }
};
exports.deleteTeacher = async (req, res, next) => {
  try {
    const { teacherId } = req.params;
    if (!teacherId) {
      return res.status(400).send("User ID is required for deletion");
    }
    
    // Find the user to delete
    const userToDelete = await userlist.findById(teacherId);
    if (!userToDelete) {
      return res.status(404).send("User not found");
    }
    
    // Delete the user
    await userlist.findByIdAndDelete(teacherId);

    console.log(`User ${userToDelete.teacherName} deleted successfully`);
    if (String(req.user?._id) === String(userToDelete._id)) {
      res.clearCookie('token');
      return res.redirect("/admin/login");
    }
    res.redirect("/user");

  } catch (err) {
    console.error("Error deleting teacher:", err);
    res.status(500).send("Error deleting teacher: " + err.message);
  }
};

exports.viewFile = async (req, res, next) => {
  try {
    const { filename } = req.params;
    const { rootDir } = require("../utils/path");
    const filePath = path.join(rootDir, 'uploads', filename);
    
    console.log(`🔍 ViewFile Request: ${filename}`);
    console.log(`📁 Root Directory: ${rootDir}`);
    console.log(`📄 Full File Path: ${filePath}`);
    
    // Check if file exists
    if (!fs.existsSync(filePath)) {
      console.error(`❌ File not found: ${filePath}`);
      
      // List all files in uploads directory for debugging
      try {
        const uploadsDir = path.join(rootDir, 'uploads');
        const files = fs.readdirSync(uploadsDir);
        console.log(`📂 Available files in uploads directory:`, files);
      } catch (dirError) {
        console.error(`❌ Error reading uploads directory:`, dirError);
      }
      
      return res.status(404).send('File not found');
    }
    
    // Get file stats for debugging
    const stats = fs.statSync(filePath);
    console.log(`📊 File stats:`, {
      size: stats.size,
      isFile: stats.isFile(),
      created: stats.birthtime,
      modified: stats.mtime
    });
    
    // Get file extension to determine content type
    const ext = path.extname(filename).toLowerCase();
    let contentType = 'application/octet-stream';
    
    console.log(`🎯 File extension: ${ext}`);
    
    // Set appropriate content types for different file formats
    switch (ext) {
      case '.pdf':
        contentType = 'application/pdf';
        break;
      case '.doc':
        contentType = 'application/msword';
        break;
      case '.docx':
        contentType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
        break;
      case '.txt':
        contentType = 'text/plain';
        break;
      case '.jpg':
      case '.jpeg':
        contentType = 'image/jpeg';
        break;
      case '.png':
        contentType = 'image/png';
        break;
      case '.gif':
        contentType = 'image/gif';
        break;
      default:
        contentType = 'application/octet-stream';
        break;
    }
    
    console.log(`📋 Content-Type: ${contentType}`);
    
    // CRITICAL FIX: Set headers to force inline display
    res.setHeader('Content-Type', contentType);
    
    // Only set Content-Disposition for Word docs (force download)
    // For PDFs and images, don't set Content-Disposition at all to allow inline viewing
    if (ext === '.doc' || ext === '.docx') {
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      console.log(`📥 Disposition: attachment (Word document)`);
    } else {
      // For PDFs, images, and other viewable files - NO Content-Disposition header
      console.log(`👁️ No disposition header - allowing inline display`);
    }
    
    res.setHeader('Content-Length', stats.size);
    
    // Add CORS headers for VM environments
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    
    // For PDFs and images, set cache headers for better browser display
    if (ext === '.pdf' || ['.jpg', '.jpeg', '.png', '.gif'].includes(ext)) {
      res.setHeader('Cache-Control', 'public, max-age=300'); // 5 minutes cache
      res.setHeader('X-Content-Type-Options', 'nosniff');
    }
    
    // Additional PDF-specific headers to ensure inline display
    if (ext === '.pdf') {
      res.setHeader('Accept-Ranges', 'bytes');
      console.log(`📄 PDF-specific headers set for inline display`);
    }
    
    console.log(`🚀 Starting file stream for: ${filename}`);
    console.log(`🔧 Headers set:`, {
      'Content-Type': contentType,
      'Content-Length': stats.size,
      'Has-Disposition': (ext === '.doc' || ext === '.docx') ? 'Yes (attachment)' : 'No (inline)'
    });
    
    // Stream the file to the response
    const fileStream = fs.createReadStream(filePath);
    
    fileStream.on('open', () => {
      console.log(`✅ File stream opened successfully for: ${filename}`);
    });
    
    fileStream.on('error', (error) => {
      console.error(`❌ Error streaming file ${filename}:`, error);
      if (!res.headersSent) {
        res.status(500).send('Error displaying file');
      }
    });
    
    fileStream.on('end', () => {
      console.log(`✅ File stream completed for: ${filename}`);
    });
    
    fileStream.pipe(res);
    
  } catch (error) {
    console.error('❌ Error in viewFile:', error);
    console.error('Stack trace:', error.stack);
    res.status(500).send('Error displaying file');
  }
};

// Diagnostic function for VM deployment issues
exports.diagnostics = async (req, res, next) => {
  try {
    const { rootDir } = require("../utils/path");
    const uploadsDir = path.join(rootDir, 'uploads');
    
    const diagnostics = {
      timestamp: new Date().toISOString(),
      environment: {
        platform: process.platform,
        nodeVersion: process.version,
        cwd: process.cwd(),
        rootDir: rootDir
      },
      uploads: {
        directory: uploadsDir,
        exists: fs.existsSync(uploadsDir),
        permissions: null,
        files: []
      }
    };
    
    // Check uploads directory
    try {
      if (fs.existsSync(uploadsDir)) {
        const stats = fs.statSync(uploadsDir);
        diagnostics.uploads.permissions = {
          isDirectory: stats.isDirectory(),
          mode: stats.mode.toString(8),
          uid: stats.uid,
          gid: stats.gid
        };
        
        // List all files
        const files = fs.readdirSync(uploadsDir);
        diagnostics.uploads.files = files.map(file => {
          const filePath = path.join(uploadsDir, file);
          const fileStats = fs.statSync(filePath);
          return {
            name: file,
            size: fileStats.size,
            created: fileStats.birthtime,
            modified: fileStats.mtime,
            isFile: fileStats.isFile(),
            permissions: fileStats.mode.toString(8)
          };
        });
      }
    } catch (error) {
      diagnostics.uploads.error = error.message;
    }
    
    // Check if we're in a development or production environment
    diagnostics.environment.isDevelopment = process.env.NODE_ENV !== 'production';
    diagnostics.environment.port = process.env.PORT || 'not set';
    
    res.json(diagnostics);
    
  } catch (error) {
    console.error('Error in diagnostics:', error);
    res.status(500).json({
      error: 'Diagnostics failed',
      message: error.message,
      stack: error.stack
    });
  }
};

  // to Check if model already exists
    const getSubjectModel = (subjectinput, studentClass, section, terminal) => {
      // to Check if model already exists
      if (mongoose.models[`${subjectinput}_${studentClass}_${section}_${terminal}`]) {
        return mongoose.models[`${subjectinput}_${studentClass}_${section}_${terminal}`];
      }
      // Create and return a new model if it doesn't exist
      return mongoose.model(`${subjectinput}_${studentClass}_${section}_${terminal}`, studentSchema, `${subjectinput}_${studentClass}_${section}_${terminal}`);
      };



exports.marksheet = async (req, res, next) => {
  try {
     const {studentClass,section,terminal,academicYear} = req.query;
    const year = new Date();
    const nepaliYear = academicYear || bs.ADToBS(`${year}`).slice(0, 4);
    // Get sidenav data
    const sidenavData = await getSidenavData(req);
   
    
   const cross=[]
    
    // Render the marksheet page with sidenav data
   
      const subjects = await newsubject.find({forClass:studentClass}, { _id: 0, newsubject: 1,forClass:1, theory: 1, practical: 1, total: 1, passingMarks: 1 });
      console.log("Subjects for class:", studentClass, subjects);
      const subjectlist = subjects.map(sub => sub.newsubject);
    for (const sub of subjectlist) {
      const model = getSubjectModelPractical(sub, studentClass, section, terminal,"thpr",nepaliYear);
      const ledgerData = await model.find({}, { _id: 0,totalmarks:1,theory:1,practical:1,name:1,roll:1 }).lean();
      cross.push({
      
        subject: sub,
        ledgerData: ledgerData
    });
  }
  
let students = {};
  const subjectname = cross.map(c=>c.subject);
cross.forEach(({ subject, ledgerData }) => {
  ledgerData.forEach(student => {
    // Initialize student if not exists
    if (!students[student.name]) {
      students[student.name] = {
        roll: student.roll || null
      };
    }

    // Initialize subject object if not exists
    if (!students[student.name][subject]) {
      students[student.name][subject] = {
        theory: 0,
        practical: 0,
        total: 0
      };
    }

    // Add theory & practical marks
    students[student.name][subject].theory = student.theory || 0;
    students[student.name][subject].practical = student.practical || 0;
    students[student.name][subject].total =
      (student.theory || 0) + (student.practical || 0);
  });
});

console.log("Students data:", students);


    //from subject list collection subject where class


   
    // Create subject configurations for the marksheet

    // If no configurations exist, create defaults
    if (!subjects || subjects.length === 0) {
      subjects = subjectname.map(sub => ({
        subject: sub,
        forClass: studentClass,
        theory: 75,
        practical: 25,
        total: 100,
        passingMarks: 35
      }));
    }
    
    // Create a map of subject configurations
    const subjectConfigs = {};
    subjects.forEach(sub => {
      const subName = sub.subject || sub.newsubject;
      if (subName) {
        // Use more explicit checks for numeric values to handle 0 correctly
        const theory = sub.theory !== undefined && sub.theory !== null ? parseInt(sub.theory) : 75;
        const practical = sub.practical !== undefined && sub.practical !== null ? parseInt(sub.practical) : 25;
        const total = sub.total !== undefined && sub.total !== null ? parseInt(sub.total) : 100;
        const passingMarks = sub.passingMarks !== undefined && sub.passingMarks !== null ? parseInt(sub.passingMarks) : 35;
        
        subjectConfigs[subName] = {
          theory: theory,
          practical: practical,
          total: total,
          passingMarks: passingMarks
        };
      }
    });

    res.render("admin/marksheet", {
      editing: false,
      currentPage: 'marksheet',
      subjectname,
      students,
      terminal: terminal,
      academicYear: nepaliYear,
      studentClass: studentClass,
      section: section,
      subjectConfigs: subjectConfigs || {},
      cross,
      ...sidenavData
    });
  } catch (err) {
    console.error("Error in marksheet controller:", err);
    res.status(500).send("Error loading marksheet page: " + err.message);
  }
};
exports.marksheetprint = async (req, res, next) => {
  try {

     const {studentClass,section,terminal,academicYear} = req.query;
    const year = new Date();
    const nepaliYear = academicYear || bs.ADToBS(`${year}`).slice(0, 4);
    // Get sidenav data
    const sidenavData = await getSidenavData(req);
   
    
   const cross = []
    
    // Get subjects with their configurations for this class
    let subjects = await newsubject.find({forClass: studentClass}, { _id: 0, subject: 1, newsubject: 1, forClass: 1, theory: 1, practical: 1, total: 1, passingMarks: 1 });
    console.log("Found subject configs:", subjects);
    
    // If no subject configuration exists in newsubject collection, use defaults
    if (!subjects || subjects.length === 0) {
      console.log("No subject configurations found, using defaults");
      // Use old subject list if available
      const oldSubjects = await subject.find({forClass: studentClass});
      console.log("Using old subject list:", oldSubjects);
      
      const defaultSubjects = oldSubjects.length > 0 
                            ? oldSubjects.map(s => s.subject) 
                            : ["Nepali", "English", "Mathematics", "Science", "Social Studies"];
      
      // Create default configurations
      subjects = defaultSubjects.map(subName => ({
        subject: subName,
        newsubject: subName, // Include both field names for consistency
        forClass: studentClass,
        theory: 75,
        practical: 25,
        total: 100,
        passingMarks: 35
      }));
    }
    
    // Create a map of subject configurations
    const subjectConfigs = {};
    subjects.forEach(sub => {
      // Handle both possible field names
      const subName = sub.subject || sub.newsubject;
      if (subName) {
        // Use more explicit checks for numeric values to handle 0 correctly
        const theory = sub.theory !== undefined && sub.theory !== null ? parseInt(sub.theory) : 75;
        const practical = sub.practical !== undefined && sub.practical !== null ? parseInt(sub.practical) : 25;
        const total = sub.total !== undefined && sub.total !== null ? parseInt(sub.total) : 100;
        const passingMarks = sub.passingMarks !== undefined && sub.passingMarks !== null ? parseInt(sub.passingMarks) : 35;
        
        subjectConfigs[subName] = {
          theory: theory,
          practical: practical,
          total: total,
          passingMarks: passingMarks
        };
        console.log(`Subject config for ${subName}:`, subjectConfigs[subName]);
      }
    });
    
    const subjectlist = subjects.map(sub => sub.subject || sub.newsubject);
   
    for (const sub of subjectlist) {
      const model = getSubjectModelPractical(sub, studentClass, section, terminal,"thpr",nepaliYear);
      const ledgerData = await model.find({}, { _id: 0,totalmarks:1,theory:1,practical:1,name:1,roll:1 }).lean();
      cross.push({
      
        subject: sub,
        ledgerData: ledgerData
    });
  }
  
let students = {};
  const subjectname = cross.map(c=>c.subject);
cross.forEach(({ subject, ledgerData }) => {
  ledgerData.forEach(student => {
    // Initialize student if not exists
    if (!students[student.name]) {
      students[student.name] = {
        roll: student.roll || null
      };
    }


    // Initialize subject object if not exists
    if (!students[student.name][subject]) {
      students[student.name][subject] = {
        theory: null,
        practical: null,
        total: null
        
      };
    }

    // Add theory & practical marks
    students[student.name][subject].theory = student.theory || null;
    students[student.name][subject].practical = student.practical || null;
    students[student.name][subject].total =
      (student.theory || null) + (student.practical || null);
  });
 
});

console.log("Students data:", students);


    //from subject list collection subject where class


   
    // Make sure we always pass subjectConfigs to the template
    console.log("Subject configs for rendering:", Object.keys(subjectConfigs));
    
    res.render("admin/marksheetprint", {
      editing: false,
      currentPage: 'marksheetprint',
      subjectname,
      students,
      terminal: terminal,
      academicYear: nepaliYear,
      studentClass: studentClass,
      section: section,
      subjectConfigs: subjectConfigs || {}, // Ensure it's never undefined
      cross,
      subjects,
      
      ...sidenavData
    });
  } catch (err) {
    console.error("Error in marksheet controller:", err);
    res.status(500).send("Error loading marksheet page: " + err.message);
  }
    }
exports.marksheetSetupForm = async (req, res) => {
  try {
    const { studentClass } = req.query;
    const sidenavData = await getSidenavData(req);
    
    // Default values for the form
    let formData = {
      schoolName: 'ZENITH SECONDARY SCHOOL',
      schoolAddress: 'Piple, Hetauda-05, Makwanpur',
      schoolLogo: '/public/school.jpg',
      schoolSeal: '',
      schoolSealPosition: 'center',
      terminal: 'FIRST',
      academicYear: new Date().getFullYear() + 56 + '/' + (new Date().getFullYear() + 57),
      classTeacher: '',
      principalName: ''
    };
    
    // If a class is specified, get subject configurations
    if (studentClass) {
      const subjects = await newsubject.find({forClass: studentClass});
      
      if (subjects && subjects.length > 0) {
        formData.subjects = subjects.map(s => s.subject).join(',');
        
        // Use the first subject as a reference for default marks
        formData.fullTheory = subjects[0].theory || 75;
        formData.fullPractical = subjects[0].practical || 25;
        formData.fullMarks = subjects[0].total || 100;
        formData.passingMarks = subjects[0].passingMarks || 35;
      }
    }
    
    res.render('admin/marksheetsetup', {
      ...formData,
      studentClass,
      currentPage: 'marksheetsetup',
      ...sidenavData
    });
  } catch (err) {
    console.error("Error in marksheet setup form:", err);
    res.status(500).send("Error loading marksheet setup: " + err.message);
  }
};

exports.marksheetSetupSave = async (req, res) => {
  try {
    const {
      schoolName, schoolAddress, schoolLogo, schoolSeal, schoolSealPosition,
      subjects, fullTheory, fullPractical, fullMarks, passingMarks,
      terminal, academicYear, classTeacher, principalName, studentClass
    } = req.body;
    
    // Save school settings to a configuration model or file
    // For now, we'll just focus on saving subject configurations
    
    if (subjects && studentClass) {
      // Parse subjects string to array
      const subjectArray = subjects.split(',').map(s => s.trim());
      
      // Delete existing subject configs for this class
      await newsubject.deleteMany({forClass: studentClass});
      
      // Create new subject configurations
      for (const subjectName of subjectArray) {
        await newsubject.create({
          subject: subjectName,
          forClass: studentClass,
          theory: fullTheory,
          practical: fullPractical,
          total: fullMarks,
          passingMarks: passingMarks
        });
      }
      
      res.redirect(`/admin/marksheetsetup?studentClass=${studentClass}`);
    } else {
      res.status(400).send("Missing required fields: subjects and class");
    }
  } catch (err) {
    console.error("Error in marksheet setup save:", err);
    res.status(500).send("Error saving marksheet setup: " + err.message);
  }
};

exports.practicalMarks = async (req, res, next) => {
  try {
    let { subjectinput, studentClass, section, terminal, academicyear } = req.query;

    // ✅ Get sidenav data for dropdowns (always needed)
    const sidenavData = await getSidenavData(req);

    console.log("=== PRACTICAL MARKS REQUEST ===");
    console.log("Query parameters:", req.query);
    console.log("Parameters:", { subjectinput, studentClass, section, terminal, academicyear });
    console.log("===============================");

    // ✅ Case 1: No query yet → just render empty page with selection
    if (!subjectinput || !studentClass || !section || !terminal) {
      console.log("No complete parameters provided - showing selection form");
      
      return res.render("admin/practicalentry", {
        editing: false,
        currentPage: "practicalMarks",
        studentThData: [],   // no table yet
        subjectinput: null,
        studentClass: null,
        section: null,
        terminal: null,
        academicyear: null,
        studentPrData: [],
        ...sidenavData
      });
    }

    // ✅ Case 2: Query exists → proceed to fetch and display marks
    const year = new Date();
    const nepaliYear = academicyear || bs.ADToBS(`${year}`).slice(0, 4);
    console.log("Practical Marks Request:", { subjectinput, studentClass, section, terminal, academicyear: nepaliYear });

    // ✅ Step 1: Get all students for this class and section
    const allStudents = await modal.find(
      { studentClass, section }, 
      { _id: 0, name: 1, roll: 1, studentClass: 1, section: 1 }
    ).lean();

    if (!allStudents || allStudents.length === 0) {
      console.log(`❌ No students found for Class ${studentClass}, Section ${section}`);
      return res.render("admin/practicalentry", {
        editing: false,
        currentPage: "practicalMarks",
        studentThData: [],
        subjectinput,
        studentClass,
        section,
        terminal,
        academicyear: nepaliYear,
        studentPrData: [],
        message: `No students found for Class ${studentClass}, Section ${section}`,
        ...sidenavData
      });
    }

    console.log(`✅ Found ${allStudents.length} students in class ${studentClass}-${section}`);
    console.log("Sample student:", allStudents[0]);

    // ✅ Debug: List all collections to see what actually exists
    try {
      const allCollections = await mongoose.connection.db.listCollections().toArray();
      const relevantCollections = allCollections
        .filter(col => col.name.includes(subjectinput) || col.name.includes(`${studentClass}_${section}`))
        .map(col => col.name);
      
      console.log("🗂️ All relevant collections in database:", relevantCollections);
    } catch (err) {
      console.error("Error listing collections:", err);
    }

    // ✅ Step 2: Try to get theory marks from getSubjectModel collection
    let theoryMarksData = [];
    const theoryModelName = `${subjectinput}_${studentClass}_${section}_${terminal}`;
    
    console.log(`🔍 Looking for theory collection: ${theoryModelName}`);
    
    try {
      // Check if theory collection exists
      const collections = await mongoose.connection.db.listCollections({ name: theoryModelName }).toArray();
      
      if (collections.length > 0) {
        console.log(`✅ Theory collection ${theoryModelName} exists`);
        // Collection exists, create model and fetch data
        const theoryModel = getSubjectModel(subjectinput, studentClass, section, terminal);
        theoryMarksData = await theoryModel.find(
          {},
          { _id: 0, roll: 1, name: 1, totalMarks: 1 }
        ).lean();
        
        console.log(`✅ Found ${theoryMarksData.length} theory records from ${theoryModelName}`);
        if (theoryMarksData.length > 0) {
          console.log("Sample theory record:", theoryMarksData[0]);
        }
      } else {
        console.log(`⚠️ Theory collection ${theoryModelName} does not exist`);
      }
    } catch (error) {
      console.error("❌ Error fetching theory marks:", error);
      theoryMarksData = [];
    }

    // ✅ Step 3: Get practical marks from getSubjectModelPractical collection
    let practicalMarksData = [];
    const practicalModelName = `${subjectinput}_${studentClass}_${section}_${terminal}_thpr_${nepaliYear}`;
    
    console.log(`🔍 Looking for practical collection: ${practicalModelName}`);
    
    try {
      const practicalModel = getSubjectModelPractical(subjectinput, studentClass, section, terminal, "thpr", nepaliYear);
      practicalMarksData = await practicalModel.find(
        {},
        { _id: 0, roll: 1, name: 1, theory: 1, practical: 1, totalmarks: 1 }
      ).lean();
      
      console.log(`✅ Found ${practicalMarksData.length} practical records from ${practicalModelName}`);
      if (practicalMarksData.length > 0) {
        console.log("Sample practical record:", practicalMarksData[0]);
        console.log("All practical records:", practicalMarksData);
      }
    } catch (error) {
      console.error("❌ Error fetching practical marks:", error);
      practicalMarksData = [];
    }

    // ✅ Step 4: Create maps for quick lookup
    const theoryMarksMap = new Map();
    theoryMarksData.forEach(record => {
      theoryMarksMap.set(record.roll, record.totalMarks || 0);
      console.log(`📚 Theory map - Roll ${record.roll}: ${record.totalMarks || 0}`);
    });

    const practicalMarksMap = new Map();
    practicalMarksData.forEach(record => {
      practicalMarksMap.set(record.roll, {
        theory: record.theory || 0,
        practical: record.practical || 0,
        totalmarks: record.totalmarks || 0
      });
      console.log(`🔬 Practical map - Roll ${record.roll}: Theory=${record.theory || 0}, Practical=${record.practical || 0}, Total=${record.totalmarks || 0}`);
    });

    console.log(`📊 Theory map size: ${theoryMarksMap.size}, Practical map size: ${practicalMarksMap.size}`);

    console.log("🚨🚨🚨 NEW MERGING LOGIC STARTING 🚨🚨🚨");
    
    // ✅ Step 5: Merge all data - prioritize practical collection data, then fallback to theory collection
    const mergedStudentData = allStudents.map(student => {
      const roll = student.roll;
      
      // Get theory marks: First try from practical collection (which has saved marks), then from theory collection
      let theoryMarks = 0;
      console.log(`🔍 DEBUG - Roll ${roll} (type: ${typeof roll}) practical data lookup in map with keys:`, Array.from(practicalMarksMap.keys()));
      
      if (practicalMarksMap.has(roll)) {
        const practicalData = practicalMarksMap.get(roll);
        console.log(`🔍 DEBUG - Roll ${roll} practical data:`, practicalData);
        
        if (practicalData && practicalData.theory !== undefined) {
          theoryMarks = Number(practicalData.theory) || 0;
          console.log(`✅ Theory from practical collection for roll ${roll}: ${theoryMarks}`);
        } else {
          console.log(`⚠️ No theory data in practical collection for roll ${roll}`);
        }
      } else {
        console.log(`❌ Roll ${roll} NOT FOUND in practical map. Checking with string conversion...`);
        if (practicalMarksMap.has(String(roll))) {
          const practicalData = practicalMarksMap.get(String(roll));
          console.log(`🔍 Found with string conversion - Roll ${String(roll)} practical data:`, practicalData);
          if (practicalData && practicalData.theory !== undefined) {
            theoryMarks = Number(practicalData.theory) || 0;
            console.log(`✅ Theory from practical collection for roll ${String(roll)}: ${theoryMarks}`);
          }
        }
      }
      
      if (theoryMarks === 0 && theoryMarksMap.has(roll)) {
        theoryMarks = Number(theoryMarksMap.get(roll)) || 0;
        console.log(`📚 Theory from theory collection for roll ${roll}: ${theoryMarks}`);
      }

      // Get practical marks from practical collection
      let practicalMarks = 0;
      if (practicalMarksMap.has(roll)) {
        practicalMarks = Number(practicalMarksMap.get(roll).practical) || 0;
        console.log(`🔬 Practical for roll ${roll}: ${practicalMarks}`);
      } else if (practicalMarksMap.has(String(roll))) {
        practicalMarks = Number(practicalMarksMap.get(String(roll)).practical) || 0;
        console.log(`🔬 Practical for roll ${String(roll)} (string): ${practicalMarks}`);
      }

      // Get total marks from practical collection if available, otherwise calculate
      let totalMarks = 0;
      if (practicalMarksMap.has(roll)) {
        totalMarks = Number(practicalMarksMap.get(roll).totalmarks) || (theoryMarks + practicalMarks);
      } else if (practicalMarksMap.has(String(roll))) {
        totalMarks = Number(practicalMarksMap.get(String(roll)).totalmarks) || (theoryMarks + practicalMarks);
      } else {
        totalMarks = theoryMarks + practicalMarks;
      }

      const studentData = {
        roll: roll,
        name: student.name,
        studentClass: student.studentClass,
        section: student.section,
        theory: theoryMarks,
        practical: practicalMarks,
        totalmarks: totalMarks
      };
      
      console.log(`Merged data for Roll ${roll}:`, studentData);
      return studentData;
    });

    // Sort by roll number
    mergedStudentData.sort((a, b) => parseInt(a.roll) - parseInt(b.roll));

    console.log(`Final merged data for ${mergedStudentData.length} students:`);
    mergedStudentData.forEach(student => {
      console.log(`Roll ${student.roll}: Theory=${student.theory}, Practical=${student.practical}, Total=${student.totalmarks}`);
    });

    // ✅ Step 6: Render the page with merged data
    console.log("\n=== FINAL RENDER DATA ===");
    console.log(`Rendering with ${mergedStudentData.length} students`);
    console.log("Sample student data:", mergedStudentData.length > 0 ? mergedStudentData[0] : "No students");
    console.log("Render parameters:", {
      subjectinput,
      studentClass,
      section,
      terminal,
      academicyear: nepaliYear,
      hasStudentData: mergedStudentData.length > 0
    });
    console.log("=========================\n");

    res.render("admin/practicalentry", {
      editing: false,
      currentPage: "practicalMarks",
      studentThData: mergedStudentData, // Send merged data with existing marks
      subjectinput,
      studentClass,
      section,
      terminal,
      academicyear: nepaliYear,
      studentPrData: [], // Keep for compatibility
      ...sidenavData
    });

  } catch (err) {
    console.error("Error in practicalMarks controller:", err);
    return res.status(500).send("Error loading practical marks page: " + err.message);
  }
};

exports.autoSavePracticalMarks = async (req, res, next) => {
  try {
    const { subjectinput, studentClass, section, terminal, roll, theory, practical, academicyear } = req.body;
    
    // Validate required fields
    if (!subjectinput || !studentClass || !section || !terminal || !roll) {
      return res.status(400).json({ 
        success: false, 
        error: "Missing required fields: subject, class, section, terminal, or roll number" 
      });
    }
    
    // Convert to numbers and handle missing values
    const theoryValue = Number(theory) || 0;
    const practicalValue = Number(practical) || 0;
    const totalmarks = theoryValue + practicalValue;
    
    // Get current year for academic year if not provided
    const year = new Date();
    const nepaliYear = academicyear || bs.ADToBS(`${year}`).slice(0, 4);
    
    console.log(`Auto-saving practical marks: Roll: ${roll}, Subject: ${subjectinput}, Theory: ${theoryValue}, Practical: ${practicalValue}, Total: ${totalmarks}`);

    // Get student name from the student collection
    let studentName = '';
    try {
      const studentData = await modal.findOne({ studentClass, section, roll }, { _id: 0, name: 1 }).lean();
      if (studentData) {
        studentName = studentData.name;
      } else {
        console.warn(`Student not found for roll: ${roll} in class ${studentClass}-${section}`);
        studentName = `Student_${roll}`; // Fallback name
      }
    } catch (err) {
      console.error("Error fetching student name:", err);
      studentName = `Student_${roll}`; // Fallback name
    }
    
    // Get the correct model dynamically for practical marks
    const practicalModelName = `${subjectinput}_${studentClass}_${section}_${terminal}_thpr_${nepaliYear}`;
    const model = getSubjectModelPractical(subjectinput, studentClass, section, terminal, "thpr", nepaliYear);
    
    if (!model) {
      return res.status(404).json({ 
        success: false, 
        error: `Unable to get or create model for ${practicalModelName}` 
      });
    }
    
    // Prepare the document data
    const documentData = {
      roll,
      name: studentName,
      subject: subjectinput,
      studentClass,
      section,
      terminal,
      theory: theoryValue,
      practical: practicalValue,
      totalmarks,
      academicYear: nepaliYear,
      lastUpdated: new Date()
    };
    
    // Use findOneAndUpdate with upsert to create or update the record
    try {
      const result = await model.findOneAndUpdate(
        { roll }, // Find by roll number
        { $set: documentData }, // Update all fields
        { 
          upsert: true, // Create if doesn't exist
          new: true, // Return updated document
          runValidators: true // Run schema validations
        }
      );
      
      if (!result) {
        return res.status(500).json({ 
          success: false, 
          error: `Failed to save marks for roll ${roll}` 
        });
      }
      
      console.log(`✅ Successfully saved marks for Roll ${roll}:`, {
        theory: theoryValue,
        practical: practicalValue,
        total: totalmarks,
        name: studentName
      });
      
      // Return success with all saved data
      res.json({ 
        success: true, 
        roll,
        name: studentName,
        subject: subjectinput,
        theory: theoryValue,
        practical: practicalValue, 
        totalmarks,
        studentClass,
        section,
        terminal,
        academicYear: nepaliYear,
        message: `All marks saved successfully for ${studentName} (Roll: ${roll})` 
      });
      
    } catch (saveErr) {
      console.error("Error saving practical marks:", saveErr);
      return res.status(500).json({ 
        success: false, 
        error: `Error saving marks: ${saveErr.message}` 
      });
    }

  } catch (err) {
    console.error("Auto-save error:", err);
    res.status(500).json({ success: false, error: err.message });
  }
};
exports.editTeacher = async (req, res, next) => {
  try {
    const user = req.user;
    const { userId } = req.params;
    const { editing } = req.query;
    const classlist = await studentClass.find({}).lean();
    const userData = await userlist.findOne({ _id: userId }).lean();
    const [users, employeeProfiles] = await Promise.all([
      userlist.find({}).lean(),
      Staff.find({ employeeCode: { $exists: true, $ne: '' } })
        .select('employeeCode staffName designation department branchName mobileNumber officeContact permanentAddress address employeePhoto.url')
        .sort({ staffName: 1 })
        .lean()
    ]);
    
    if (!userData) {
      return res.status(404).send("User not found");
    }
    
    // Get sidenav data
    const sidenavData = await getSidenavData(req);
    
    res.render("admin/user", {
      editing,
      userId,
      userData,
      userlist:users,
      employeeProfiles,
      classlist,
      ...sidenavData
    });
  } catch (err) {
    console.error("Error in editTeacher:", err);
    res.status(500).send("Error loading teacher edit form: " + err.message);
  }
};

// Secure password reset controller
exports.resetPassword = async (req, res, next) => {
  try {
    const { userId, newPassword } = req.body;
    if (!userId || !newPassword) {
      return res.status(400).json({ message: "User ID and new password are required" });
    }
    const bcrypt = require("bcrypt");
    const hashedPassword = await bcrypt.hash(newPassword, 10);
    const userlist = require("mongoose").model("userlist", require("../model/admin").teacherSchema, "users");
    const updatedUser = await userlist.findByIdAndUpdate(
      userId,
      { password: hashedPassword, $inc: { tokenVersion: 1 } },
      { new: true }
    );
   
    if (!updatedUser) {
      return res.status(404).json({ message: "User not found" });
    }
    return res.render("./partials/success",{message: "Password reset successful",redirectUrl:"/user"} )
  } catch (err) {
    console.error("Error resetting password:", err);
    res.status(500).json({ message: "Error resetting password: " + err.message });
  }
};
exports.subjectlistcheck = async (req, res, next) => {
  try
  {
    const {subjectinput, forClass,forTerminal} = req.query;
    console.log("Checking subject list for:", { subjectinput, forClass, forTerminal });
    const exist = await subject.findOne({ subject: subjectinput, forClass: forClass,forTerminal:forTerminal });
    if (exist) {
      res.json({exists: true, message: `Subject ${subjectinput} already exists for class ${forClass}-${forTerminal}.` });
      return true;
    }
    else {
      res.json({exists: false, message: `Subject ${subjectinput} does not exist for class ${forClass}-${forTerminal}.` });
      return false;
    }
   
  }catch(err)
  {
    console.error("Error in subjectlistcheck:", err);
    res.status(500).send("Error checking subject list: " + err.message);
  }
}
exports.report = async (req, res, next) => {
  try {
    // Get sidenav data
    const sidenavData = await getSidenavData(req);
    
    res.render("admin/reportprint", {
      currentPage: 'report',
      ...sidenavData
    });
  } catch (err) {
    console.error("Error in report controller:", err);
    res.status(500).send("Error loading report page: " + err.message);
  }
};

exports.comparisionPrint = async (req, res) => {
  try {
    const classDocs = await studentClass.find({}).lean();
    const terminalDocs = await terminal.find({}).lean();
    const classSections = classDocs
      .filter((item) => item.studentClass && item.section)
      .map((item) => ({
        value: `${item.studentClass}|${item.section}`,
        label: `${item.studentClass} - ${item.section}`,
        studentClass: String(item.studentClass),
        section: String(item.section)
      }))
      .sort((a, b) => Number(a.studentClass) - Number(b.studentClass) || a.section.localeCompare(b.section));
    const terminalNames = [...new Set(terminalDocs.map((item) => item.terminalName || item.name || item.term || item.terminal).filter(Boolean))];
    const selectedClassSection = String(req.query.classSection || classSections[0]?.value || '');
    const [selectedClass, selectedSection] = selectedClassSection.split('|');
    const subjects = selectedClass
      ? [...new Set((await subject.find({ forClass: selectedClass }, { subject: 1 }).lean()).map((item) => item.subject).filter(Boolean))]
      : [];
    const subjectReports = [];

    for (const subjectName of subjects) {
      const terminalResults = {};
      const chapterNames = new Set();

      for (const terminalName of terminalNames) {
        const subjectDetails = await getSubjectData(subjectName, selectedClass, terminalName, null);
        const model = getSubjectModel(subjectName, selectedClass, selectedSection, terminalName);
        const records = subjectDetails ? await model.find({
          subject: subjectName,
          studentClass: selectedClass,
          section: selectedSection,
          terminal: terminalName
        }).lean() : [];
        const chapterMap = {};

        (subjectDetails?.chapter || []).forEach((chapter) => {
          const chapterName = chapter.chapterName || 'Uncategorized';
          chapterMap[chapterName] = { totalObtained: 0, totalPossible: 0 };
          chapterNames.add(chapterName);
          (chapter.questions || []).forEach((question) => {
            const marks = Number(subjectDetails[question] || subjectDetails[`${question}_marks_per_sub`] || 0);
            if (!marks) return;
            records.forEach((record) => {
              chapterMap[chapterName].totalObtained += Number(record[question] || 0);
              chapterMap[chapterName].totalPossible += marks;
            });
          });
        });

        terminalResults[terminalName] = Object.fromEntries(Object.entries(chapterMap).map(([chapterName, totals]) => [
          chapterName,
          totals.totalPossible > 0 ? ((totals.totalPossible - totals.totalObtained) / totals.totalPossible) * 100 : null
        ]));
      }

      const firstTerminal = terminalNames[0];
      const sortedChapters = [...chapterNames].sort((chapterA, chapterB) => {
        const errorA = terminalResults[firstTerminal]?.[chapterA];
        const errorB = terminalResults[firstTerminal]?.[chapterB];
        const hasErrorA = typeof errorA === 'number';
        const hasErrorB = typeof errorB === 'number';

        if (hasErrorA !== hasErrorB) return hasErrorA ? -1 : 1;
        if (hasErrorA && errorA !== errorB) return errorB - errorA;
        return chapterA.localeCompare(chapterB);
      });

      subjectReports.push({
        subject: subjectName,
        chapters: sortedChapters,
        terminalResults
      });
    }

    return res.render('admin/comparisionprint', {
      ...(await getSidenavData(req)),
      classSections,
      terminalNames,
      subjectReports,
      selectedClassSection
    });
  } catch (error) {
    console.error('Error generating chapter comparison report:', error);
    return res.status(500).send(`Error generating chapter comparison report: ${error.message}`);
  }
};

const getSubjectData = async (subjectinput, forClass, forTerminal, res) => {
  try {
    // First try exact match
    let currentSubject = await subject.find({'subject': `${subjectinput}`, forClass: forClass, forTerminal: forTerminal})
    
    // If no results, try case-insensitive search
    if (!currentSubject || currentSubject.length === 0) {
      // Try case-insensitive search using a regular expression
      currentSubject = await subject.find({
        'subject': { $regex: new RegExp(`^${subjectinput}$`, 'i') }, forClass: forClass
      });
    }
    
    if (!currentSubject || currentSubject.length === 0) {
      // Check if any subjects exist at all
      const allSubjects = await subjectlist.find({}).lean();
      const subjectsList = allSubjects.map(s => s.subject).join(', ');
      
      if (res) {
        res.status(404).render('404', {
          errorMessage: `Subject '${subjectinput}' not found in the database. Available subjects: ${subjectsList || 'None'}`,
          currentPage: 'teacher'
        });
      }
      return null;
    }
    return currentSubject[0];
  } catch (err) {
    console.error(`Error in getSubjectData: ${err.message}`);
    if (res) {
      res.status(500).render('404', {
        errorMessage: `Server error while looking up subject '${subjectinput}': ${err.message}`,
        currentPage: 'teacher'
      });
    }
    return null;
  }
};

exports.reportprint = async (req, res, next) => {
  try {
    const { subjectinput, studentClass, section, terminal, academicYear } = req.query;
    console.log("Report print request:", { subjectinput, studentClass, section, terminal, academicYear });
    const year = new Date();
    const nepaliYear = academicYear || bs.ADToBS(`${year}`).slice(0, 4);
    
    // Get sidenav data
    const sidenavData = await getSidenavData(req);
    const reportofClass = [];

    // Find all subjects for this class and terminal
    const subjectlistFromDb = await subject.find({
        forClass: studentClass,
        forTerminal: terminal
    }, { _id: 0, subject: 1, forClass: 1, forTerminal: 1 }).lean();

    // Deduplicate subjects
    const subjectMap = new Map();
    subjectlistFromDb.forEach(item => {
        subjectMap.set(`${item.subject}-${item.forClass}-${item.forTerminal}`, item);
    });
    const uniqueSubjects = Array.from(subjectMap.values());
    
    console.log(`Found ${uniqueSubjects.length} subjects for Class ${studentClass} Terminal ${terminal}`);
    const terminalDocs = await mongoose.models.terminal.find({}).lean();
    const comparisonTerminalNames = [...new Set(terminalDocs
      .map(item => item.terminalName || item.name || item.term || item.terminal)
      .filter(Boolean))];
    if (terminal && !comparisonTerminalNames.includes(terminal)) {
      comparisonTerminalNames.push(terminal);
    }

    for (const subItem of uniqueSubjects) {
         // Use logic from findData
         const subjectName = subItem.subject;
         let result = [];
         let total = [];
         
         // Use getSubjectData to get chapter info and marks structure
         // Pass null for res to avoid auto-rendering error pages inside loop
         const subjectDetails = await getSubjectData(subjectName, studentClass, terminal, null);
         
         if (!subjectDetails) {
             console.log(`Skipping ${subjectName} - no detailed config found`);
             continue;
         }
 
         const model = getSubjectModel(subjectName, studentClass, section, terminal);
         
         // 1. Get total students count
         const totalStudentParams = await model.aggregate([
             {
                 $match: {
                     $and: [{ section: `${section}` }, { terminal: `${terminal}` }, { studentClass: `${studentClass}` }],
                 },
             },
             { $count: "count" },
         ]);
         
         const totalStudent = totalStudentParams.length > 0 && totalStudentParams[0].count ? totalStudentParams[0].count : 0;
         
         // 2. Get obtained marks for all students to calculate totals
         let subData = await model.find({ 
             subject: `${subjectName}`, 
             studentClass: `${studentClass}`, 
             section: `${section}`, 
             terminal: `${terminal}` 
         }, { _id: 0, __v: 0 }).lean();
         
         if (subData && subData.length > 0) {
             // Calculate total obtained marks for each question across all students
              total = Object.keys(subData[0]).slice(7).map(qno=>
             {
             const t = subData.reduce((sum,obtainedmarks)=>{
                 return sum + (obtainedmarks[qno] == null ? 0 : obtainedmarks[qno]);
             },0)
             return {qno,t};
             }
 
             );
         }
 
         // 3. Process keyValues (marks per question) and Chapters from subjectDetails
         const keyValues = {};
         const questionToChapter = {};
         const roman = ['i','ii','iii','iv','v','vi','vii','viii','ix','x'];
         
         // Create chapter mapping
         if (subjectDetails.chapter && Array.isArray(subjectDetails.chapter)) {
             subjectDetails.chapter.forEach(chap => {
                 if (chap.questions && Array.isArray(chap.questions)) {
                     chap.questions.forEach(q => {
                         questionToChapter[q] = chap.chapterName;
                     });
                 }
             });
         }
         
         // Create marks mapping
         for (const key in subjectDetails) {
             if (/^q\d+[a-z]$/.test(key)) {
                 const hasSubparts = subjectDetails[`${key}_has_subparts`] === "on" || subjectDetails[`${key}_has_subparts`] === true;
                 const subpartsCount = parseInt(subjectDetails[`${key}_subparts_count`] || 0);
                 const marksPerSubpart = parseFloat(subjectDetails[`${key}_marks_per_subpart`] || 0);
                 const marks = parseFloat(subjectDetails[key] || 0);
 
                 if (hasSubparts && subpartsCount > 0 && !isNaN(marksPerSubpart) && marksPerSubpart > 0) {
                     for (let i = 0; i < subpartsCount; i++) {
                         const subKey = `${key}_${roman[i]}`;
                         keyValues[subKey] = marksPerSubpart;
                     }
                 } else if (!hasSubparts && !isNaN(marks) && marks > 0) {
                     keyValues[key] = marks;
                 }
                 // Skip any keys that don't have valid marks to avoid NaN errors
             }
         }
 
         // 4. Generate stats for each question
         for (const key in keyValues) {
             const questionKey = key;
             const fullMarks = keyValues[key];
 
             if (isNaN(fullMarks) || fullMarks <= 0) continue;
             
             // Get total marks for this question
             const questionTotal = total.find(t => t.qno === questionKey);
             const totalMarksForQuestion = questionTotal ? questionTotal.t : 0;
             
             const averagePercentage = totalStudent > 0 ? (totalMarksForQuestion / (totalStudent * fullMarks)) * 100 : 0;
             
             const correctCount = await model.countDocuments({
                 subject: `${subjectName}`, studentClass: `${studentClass}`, section: `${section}`, terminal: `${terminal}`,
                 [questionKey]: fullMarks
             });
             
             const incorrectCount = await model.countDocuments({
                 subject: `${subjectName}`, studentClass: `${studentClass}`, section: `${section}`, terminal: `${terminal}`,
                 [questionKey]: 0
             });
             
             const fiftyCount = await model.countDocuments({
                 subject: `${subjectName}`, studentClass: `${studentClass}`, section: `${section}`, terminal: `${terminal}`,
                 [questionKey]: 0.5 * fullMarks
             });
             
             const above50Count = await model.countDocuments({
                 subject: `${subjectName}`, studentClass: `${studentClass}`, section: `${section}`, terminal: `${terminal}`,
                 [questionKey]: { $gt: 0.5 * fullMarks, $lt: fullMarks }
             });
             
             const below50Count = await model.countDocuments({
                 subject: `${subjectName}`, studentClass: `${studentClass}`, section: `${section}`, terminal: `${terminal}`,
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

         const terminalResults = {};
         const chapterNames = new Set();

         for (const terminalName of comparisonTerminalNames) {
           const details = terminalName === terminal
             ? subjectDetails
             : await getSubjectData(subjectName, studentClass, terminalName, null);
           if (!details) {
             terminalResults[terminalName] = {};
             continue;
           }

           const questionToChapter = {};
           (details.chapter || []).forEach(chapter => {
             const chapterName = chapter.chapterName || 'Uncategorized';
             (chapter.questions || []).forEach(question => {
               questionToChapter[question] = chapterName;
             });
           });

           const questionMarks = {};
           for (const key in details) {
             if (!/^q\d+[a-z]$/.test(key)) continue;
             const hasSubparts = details[`${key}_has_subparts`] === 'on' || details[`${key}_has_subparts`] === true;
             const subpartsCount = parseInt(details[`${key}_subparts_count`] || 0, 10);
             const marksPerSubpart = parseFloat(details[`${key}_marks_per_subpart`] || 0);
             const marks = parseFloat(details[key] || 0);

             if (hasSubparts && subpartsCount > 0 && marksPerSubpart > 0) {
               for (let index = 0; index < subpartsCount; index += 1) {
                 const subQuestion = `${key}_${roman[index]}`;
                 questionMarks[subQuestion] = marksPerSubpart;
                 questionToChapter[subQuestion] = questionToChapter[key] || 'Uncategorized';
               }
             } else if (!hasSubparts && marks > 0) {
               questionMarks[key] = marks;
             }
           }

           const model = getSubjectModel(subjectName, studentClass, section, terminalName);
           const records = await model.find({
             subject: subjectName,
             studentClass,
             section,
             terminal: terminalName
           }).lean();
           const chapterTotals = {};

           Object.entries(questionMarks).forEach(([question, fullMarks]) => {
             const chapterName = questionToChapter[question] || 'Uncategorized';
             chapterNames.add(chapterName);
             if (!chapterTotals[chapterName]) {
               chapterTotals[chapterName] = { totalObtained: 0, totalPossible: 0 };
             }
             records.forEach(record => {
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

         const chapters = [...chapterNames].sort((chapterA, chapterB) => {
           const errorA = terminalResults[terminal]?.[chapterA]?.errorRate;
           const errorB = terminalResults[terminal]?.[chapterB]?.errorRate;
           const hasErrorA = typeof errorA === 'number';
           const hasErrorB = typeof errorB === 'number';
           if (hasErrorA !== hasErrorB) return hasErrorA ? -1 : 1;
           if (hasErrorA && errorA !== errorB) return errorB - errorA;
           return chapterA.localeCompare(chapterB);
         });

         reportofClass.push(
         {
         subject: subjectName,
         totalStudents: totalStudent,
         results: result,
         terminalChapterComparison: {
           terminalNames: comparisonTerminalNames,
           chapters,
           terminalResults
         }
         }
         );
    }
    
    return res.render("admin/finalreportprint", {
      currentPage: 'reportprint',
      reportofClass,
      studentClass,
      section,
      terminal,
      academicYear: nepaliYear,
      ...sidenavData
    });
  } catch (err) {
    console.error("Error in report print controller:", err);
    console.error("Error details:", {
      message: err.message,
      stack: err.stack,
      params: { subjectinput, studentClass, section, terminal, academicYear }
    });
    res.status(500).send("Error generating report: " + err.message);
  }
}

exports.showmarksheetSetupForm = async (req, res) => {
  try {
    // Get sidenav data
    const sidenavData = await getSidenavData(req);
    
    // Debug: Check the collection name and connection
    console.log("=== MARKSHEET SETUP DEBUG ===");
    console.log("Model collection name:", marksheetSetup.collection.name);
    console.log("Database name:", mongoose.connection.db.databaseName);
    
    // Try to get collection directly
    const db = mongoose.connection.db;
    const collections = await db.listCollections().toArray();
    console.log("Available collections:", collections.map(c => c.name));
    
    // Fetch all existing marksheet configurations
    const marksheetData = await marksheetSetup.find({}).lean();
    console.log("Number of records found:", marksheetData.length);
    console.log("Marksheet data:", JSON.stringify(marksheetData, null, 2));
    
    // Also try querying the collection directly
    const directQuery = await db.collection('marksheetSetting').find({}).toArray();
    console.log("Direct query results:", directQuery.length);
    console.log("Direct query data:", JSON.stringify(directQuery, null, 2));
    
    // Check if we're in edit mode
    let editData = null;
    if (req.query.edit === 'true' && req.query.id) {
      editData = await marksheetSetup.findById(req.query.id).lean();
      console.log("Edit data:", editData);
    }
    
    res.render("admin/marksheetsetup", {
      currentPage: 'marksheetsetup',
      marksheetData: marksheetData,
      editData: editData,
      previewVersion: Date.now(),
      ...sidenavData
    });
  } catch (err) {
    console.error("Error in showmarksheetSetupForm:", err);
    res.status(500).send("Error loading marksheet setup: " + err.message);
  }
};
exports.savemarksheetSetupForm = async (req, res) => {
  try {
    const total = req.body.totalTerminals;
    const terminals = [];

    const files = req.files || {};
    const hasSchoolImage = Array.isArray(files.schoolImage) && files.schoolImage.length > 0;
    const hasSchoolLogo = Array.isArray(files.schoolLogo) && files.schoolLogo.length > 0;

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
      const existingSetup = await marksheetSetup.findById(req.query.id).lean();

      const updatePayload = {
        schoolName: req.body.schoolName,
        address: req.body.address,
        phone: req.body.phone,
        email: req.body.email,
        website: req.body.website,
        academicYear: req.body.academicYear,
        totalTerminals: total,
        terminals,
        schoolImage: hasSchoolImage ? '/school.jpg' : (existingSetup && existingSetup.schoolImage ? existingSetup.schoolImage : '/school.jpg'),
        schoolLogo: hasSchoolLogo ? '/image.png' : (existingSetup && existingSetup.schoolLogo ? existingSetup.schoolLogo : '/image.png')
      };

      // Update existing setup
      await marksheetSetup.findByIdAndUpdate(req.query.id, updatePayload);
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
        terminals,
        schoolImage: '/school.jpg',
        schoolLogo: '/image.png'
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
