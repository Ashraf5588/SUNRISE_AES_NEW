const mongoose = require('mongoose');

const homeworkCheckRegisterSchema = new mongoose.Schema({
	entryDateBs: { type: String, required: true, trim: true },
	entryDateAd: { type: String, required: true, trim: true },
	studentClass: { type: String, required: true, trim: true },
	section: { type: String, required: true, trim: true },
	subject: { type: String, required: true, trim: true },
	copiesChecked: { type: Number, required: true, min: 0 },
	totalStudents: { type: Number, required: true, min: 0 },
	homeworkGivenDates: { type: [String], required: true, validate: dates => dates.length > 0 },
	absentStudents: [{
		studentRecordId: { type: mongoose.Schema.Types.ObjectId, required: true },
		reg: { type: String, default: '' },
		name: { type: String, required: true, trim: true },
		roll: { type: mongoose.Schema.Types.Mixed, default: null }
	}],
	absentCount: { type: Number, required: true, min: 0 },
	remarks: { type: String, trim: true, maxlength: 1000, default: '' },
	teacherId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
	teacherName: { type: String, required: true, trim: true },
	verified: { type: Boolean, default: false, index: true },
	verifiedBy: { type: mongoose.Schema.Types.ObjectId, default: null },
	verifierName: { type: String, trim: true, default: '' },
	verifiedAt: { type: Date, default: null },
	deletedAt: { type: Date, default: null },
	deletedBy: { type: mongoose.Schema.Types.ObjectId, default: null },
	deletedByName: { type: String, trim: true, default: '' }
}, { timestamps: true });

homeworkCheckRegisterSchema.index(
	{ entryDateBs: 1, studentClass: 1, section: 1, subject: 1, teacherId: 1 },
	{ unique: true, name: 'unique_homework_check_entry_per_teacher_day', partialFilterExpression: { deletedAt: null } }
);
homeworkCheckRegisterSchema.index({ entryDateAd: -1, createdAt: -1 });
homeworkCheckRegisterSchema.index({ studentClass: 1, section: 1, subject: 1, entryDateBs: -1 });

module.exports = mongoose.models.HomeworkCheckRegister
	|| mongoose.model('HomeworkCheckRegister', homeworkCheckRegisterSchema, 'homeworkcheckregisters');
