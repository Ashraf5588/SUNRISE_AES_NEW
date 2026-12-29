const mongoose = require('mongoose');

const examSchema = new mongoose.Schema({
 reg: {type: String, required: true},
 roll: {type: String, required: true},
 studentClass: {type: String, required: true},
 section: {type: String, required: true},
 academicYear: {type: String, required: true},
 name: {type: String, required: true},
 gender:{type: String, required:false},
 theorymarks: {type: Number, required: true},
 practicalmarks: {type: Number, required: false},
 participationMarks: {type: Number, required: false},
 totalpracticalmarks: {type: Number, required: false},
  attendance: {type: Number, required: false},
  attendanceMarks: {type: Number, required: false},
  subject: {type: String, required: false},
  questionSet: {type: String, enum: ['A', 'B', 'C', 'D'], default: null},
  terminal: {type: String, required: false},
  theoryfullmarks: {type: Number, required: false},
  passMarks: {type: Number, required: false},
  practicalfullmarks: {type: Number, required: false},
  terminalmarks: {type: Number, required: false},
   totalWorksheet:{type: Number, required: false},
 worksheetGrades: [{ type: String }],
 status: {
  type: String,
  enum: ['PRESENT', 'ABSENT'],
  default: 'PRESENT'
}

});

examSchema.index({ academicYear: 1, terminal: 1 });

module.exports = {examSchema};
 


