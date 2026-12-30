const mongoose = require('mongoose');

const examAnalysisSubjectSchema = new mongoose.Schema({
  studentClass: { type: String, required: true, trim: true },
  subject: { type: String, required: true, trim: true },
  examMode: { type: String, enum: ['THEORY_ONLY', 'THEORY_PRACTICAL'], required: true }
}, { _id: false });

const examConfigurationSchema = new mongoose.Schema({
  organizationId: { type: String, required: true, trim: true },
  academicYear: { type: String, required: true, trim: true },
  terminal: { type: String, required: true, trim: true },
  examAnalysis: { type: [examAnalysisSubjectSchema], default: [] },
  cas: {
    convertedMarksValue: { type: Number, min: 0, default: 0 },
    attendanceMarksEnabled: { type: Boolean, default: false },
    attendanceConvertedMarksValue: { type: Number, min: 0, default: 0 },
    hamroSeroferoType: { type: String, enum: ['NORMAL', 'SAME_AS_MATH'], default: 'NORMAL' }
  },
  exam: {
    manualTerminalMarksEntry: { type: Boolean, default: false }
  }
}, { timestamps: true, collection: 'examConfigurations' });

examConfigurationSchema.index(
  { organizationId: 1, academicYear: 1, terminal: 1 },
  { unique: true }
);

module.exports = mongoose.models.examConfiguration
  || mongoose.model('examConfiguration', examConfigurationSchema);
