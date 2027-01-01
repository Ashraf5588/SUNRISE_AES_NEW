const mongoose = require('mongoose');
const bs = require('../../utils/bikramSambat');
const { parseNepaliDate, getWeekday, buildAbsentSnapshots, buildTodaySummary } = require('../../utils/homeworkRegister');
const { studentrecordschema, subjectSchema } = require('../../model/adminschema');
const { marksheetsetupschemaForAdmin } = require('../../model/marksheetschema');
const homeworkController = require('./homeworkcontroller');
const HomeworkCheckRegister = require('../../model/homeworkschema/homeworkcheckregisterschema');

const StudentRecord = mongoose.models.studentRecord
	|| mongoose.model('studentRecord', studentrecordschema, 'studentrecord');
const SubjectList = mongoose.models.subjectlist || mongoose.model('subjectlist', subjectSchema, 'subjectlist');
const MarksheetSetup = mongoose.models.marksheetSetup
	|| mongoose.model('marksheetSetup', marksheetsetupschemaForAdmin, 'marksheetSetup');

const normalize = value => String(value ?? '').trim();
const normalizeKey = value => normalize(value).toLocaleLowerCase();
const isAdmin = user => String(user?.role || '').trim().toUpperCase() === 'ADMIN';
const personName = user => normalize(user?.teacherName || user?.username || user?.name) || 'Staff member';
const getAllowedSelection = (classOptions, studentClass, section, subject) => {
	const classOption = classOptions.find(option => normalizeKey(option.studentClass) === normalizeKey(studentClass));
	const sectionOption = classOption?.sections.find(option => normalizeKey(option.name) === normalizeKey(section));
	const allowedSubject = sectionOption?.subjects.find(value => normalizeKey(value) === normalizeKey(subject));
	return classOption && sectionOption && allowedSubject
		? { studentClass: classOption.studentClass, section: sectionOption.name, subject: allowedSubject }
		: null;
};
const REGISTER_PAGE_SIZE = 100;

const findRoster = async (studentClass, section) => StudentRecord.find({
	studentClass: new RegExp(`^${normalize(studentClass).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'),
	section: new RegExp(`^${normalize(section).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i')
}).select('_id reg name roll').sort({ roll: 1, name: 1 }).lean();

const loadPageData = async (req, res, { editing, error = '', success = '' } = {}) => {
	const admin = isAdmin(req.user);
	const [classOptions, allAnalysisSubjects, schoolSetup] = await Promise.all([
		homeworkController.buildClassOptions(req.user),
		SubjectList.find({}).lean(),
		MarksheetSetup.findOne({}).select('schoolName').lean()
	]);
	const allowedSubjects = Array.isArray(req.user.allowedSubjects) ? req.user.allowedSubjects : [];
	const navigationSubjects = admin
		? allAnalysisSubjects
		: allAnalysisSubjects.filter(subject => allowedSubjects.some(access =>
			normalizeKey(access.subject) === normalizeKey(subject.subject)
		));
	const todayBs = normalize(bs.ADToBS(new Date())).slice(0, 10);
	const filters = {
		entryDateBs: normalize(req.query.date),
		studentClass: normalize(req.query.studentClass),
		section: normalize(req.query.section),
		subject: normalize(req.query.subject),
		teacherId: admin ? normalize(req.query.teacherId) : ''
	};
	const query = admin ? { deletedAt: null } : { teacherId: req.user._id, deletedAt: null };
	if (filters.entryDateBs) {
		if (parseNepaliDate(filters.entryDateBs)) query.entryDateBs = filters.entryDateBs;
		else filters.entryDateBs = '';
	}
	if (filters.studentClass) query.studentClass = filters.studentClass;
	if (filters.section) query.section = filters.section;
	if (filters.subject) query.subject = filters.subject;
	if (filters.teacherId && mongoose.isValidObjectId(filters.teacherId)) query.teacherId = filters.teacherId;

	const totalRecords = await HomeworkCheckRegister.countDocuments(query);
	const pageValue = normalize(req.query.page);
	const requestedPage = /^\d+$/.test(pageValue) ? Number(pageValue) : 1;
	const totalPages = Math.max(1, Math.ceil(totalRecords / REGISTER_PAGE_SIZE));
	const currentPage = Number.isSafeInteger(requestedPage) && requestedPage > 0
		? Math.min(requestedPage, totalPages)
		: 1;
	const [records, teacherRows, todayGroupedEntries] = await Promise.all([
		HomeworkCheckRegister.find(query)
			.sort({ entryDateAd: -1, createdAt: -1 })
			.skip((currentPage - 1) * REGISTER_PAGE_SIZE)
			.limit(REGISTER_PAGE_SIZE)
			.lean(),
		admin
			? HomeworkCheckRegister.aggregate([
				{ $match: { deletedAt: null } },
				{ $group: { _id: '$teacherId', name: { $first: '$teacherName' } } },
				{ $sort: { name: 1 } }
			])
			: Promise.resolve([]),
		admin
			? HomeworkCheckRegister.aggregate([
				{ $match: { entryDateBs: todayBs, deletedAt: null } },
				{
					$group: {
						_id: { studentClass: '$studentClass', section: '$section' },
						totalCopiesChecked: { $sum: '$copiesChecked' },
						absentCount: { $sum: '$absentCount' },
						totalEntries: { $sum: 1 },
						verifiedCount: { $sum: { $cond: [{ $eq: ['$verified', true] }, 1, 0] } },
						pendingCount: { $sum: { $cond: [{ $eq: ['$verified', true] }, 0, 1] } }
					}
				},
				{ $sort: { '_id.studentClass': 1, '_id.section': 1 } }
			])
			: Promise.resolve([])
	]);
	if (records.some(record => !Number.isInteger(record.totalStudents))) {
		const countRows = await StudentRecord.aggregate([
			{ $group: { _id: { studentClass: '$studentClass', section: '$section' }, count: { $sum: 1 } } }
		]);
		const countsByClassSection = new Map(countRows.map(row => [
			JSON.stringify([normalizeKey(row._id.studentClass), normalizeKey(row._id.section)]),
			row.count
		]));
		records.forEach(record => {
			if (!Number.isInteger(record.totalStudents)) {
				record.totalStudents = countsByClassSection.get(JSON.stringify([
					normalizeKey(record.studentClass),
					normalizeKey(record.section)
				])) || 0;
			}
		});
	}
	const todaySummary = admin ? buildTodaySummary(classOptions, todayGroupedEntries) : null;
	const paginationQuery = Object.entries({
		date: filters.entryDateBs,
		studentClass: filters.studentClass,
		section: filters.section,
		subject: filters.subject,
		teacherId: filters.teacherId
	}).filter(([, value]) => value).map(([key, value]) =>
		`${encodeURIComponent(key)}=${encodeURIComponent(value)}`
	).join('&');
	const pageStart = Math.max(1, currentPage - 2);
	const pageEnd = Math.min(totalPages, currentPage + 2);
	const safeOptionsJson = JSON.stringify(classOptions).replace(/</g, '\\u003c');
	return res.render('homework/hwregister', {
		admin,
		classOptions,
		classOptionsJson: safeOptionsJson,
		userrole: req.user.role,
		teacherName: personName(req.user),
		schoolName: schoolSetup?.schoolName || 'School',
		subjects: navigationSubjects,
		studentClassdata: classOptions.flatMap(classOption => classOption.sections.map(section => ({
			studentClass: classOption.studentClass,
			section: section.name
		}))),
		userAllowedSubjects: allowedSubjects,
		currentPath: '/homework/register',
		records,
		todaySummary,
		pageSize: REGISTER_PAGE_SIZE,
		totalRecords,
		totalPages,
		currentPage,
		paginationPages: Array.from({ length: pageEnd - pageStart + 1 }, (_, index) => pageStart + index),
		paginationQuery,
		teachers: teacherRows.map(row => ({ id: String(row._id), name: normalize(row.name) || 'Staff member' })),
		currentUserId: String(req.user._id),
		filters,
		editing,
		todayBs,
		todayWeekday: getWeekday(todayBs),
		error,
		success
	});
};

const canManageRecord = (user, record) => isAdmin(user) || String(record.teacherId) === String(user._id);

const parseForm = async (body, classOptions) => {
	const selection = getAllowedSelection(classOptions, body.studentClass, body.section, body.subject);
	if (!selection) return { error: 'Choose a permitted class, section, and subject.' };

	const entryDate = parseNepaliDate(body.entryDateBs);
	if (!entryDate) return { error: 'Choose a valid Nepali register date.' };
	const givenDatesRaw = Array.isArray(body.homeworkGivenDates)
		? body.homeworkGivenDates
		: [body.homeworkGivenDates].filter(Boolean);
	const homeworkGivenDates = [...new Set(givenDatesRaw.map(normalize).filter(Boolean))];
	if (!homeworkGivenDates.length || homeworkGivenDates.length > 12 || homeworkGivenDates.some(date => !parseNepaliDate(date))) {
		return { error: 'Add between 1 and 12 valid Nepali homework-given dates.' };
	}
	const copiesChecked = Number(body.copiesChecked);
	if (!Number.isInteger(copiesChecked) || copiesChecked < 0 || copiesChecked > 1000) {
		return { error: 'Copies checked must be a whole number from 0 to 1000.' };
	}
	const remarks = normalize(body.remarks);
	if (remarks.length > 1000) return { error: 'Remarks must be 1000 characters or fewer.' };

	const roster = await findRoster(selection.studentClass, selection.section);
	const absent = buildAbsentSnapshots(body.absentStudentIds, roster);
	if (absent.error) return absent;
	return {
		value: {
			...selection,
			entryDateBs: entryDate.dateBs,
			entryDateAd: entryDate.dateAd,
			copiesChecked,
			totalStudents: roster.length,
			homeworkGivenDates,
			absentStudents: absent.absentStudents,
			absentCount: absent.absentCount,
			remarks
		}
	};
};

const redirectMessage = (res, kind, message) => res.redirect(`/homework/register?${kind}=${encodeURIComponent(message)}`);

exports.registerPage = async (req, res, next) => {
	try {
		await loadPageData(req, res, {
			error: normalize(req.query.error),
			success: normalize(req.query.success)
		});
	} catch (error) {
		next(error);
	}
};

exports.registerDateInfo = (req, res) => {
	const date = parseNepaliDate(req.query.dateBs);
	if (!date) return res.status(400).json({ message: 'Choose a valid Nepali date.' });
	return res.json({ dateBs: date.dateBs, weekday: getWeekday(date.dateBs) });
};

exports.registerStudents = async (req, res, next) => {
	try {
		const classOptions = await homeworkController.buildClassOptions(req.user);
		const classOption = classOptions.find(option => normalizeKey(option.studentClass) === normalizeKey(req.query.studentClass));
		const sectionOption = classOption?.sections.find(option => normalizeKey(option.name) === normalizeKey(req.query.section));
		if (!classOption || !sectionOption) return res.status(403).json({ message: 'You are not permitted to view this class section.' });
		const students = await findRoster(classOption.studentClass, sectionOption.name);
		return res.json({
			students: students.map(student => ({
				id: String(student._id),
				name: normalize(student.name) || 'Unnamed student',
				reg: normalize(student.reg),
				roll: student.roll ?? ''
			}))
		});
	} catch (error) {
		return next(error);
	}
};

exports.createRegisterEntry = async (req, res, next) => {
	try {
		const classOptions = await homeworkController.buildClassOptions(req.user);
		const parsed = await parseForm(req.body, classOptions);
		if (parsed.error) return redirectMessage(res, 'error', parsed.error);
		await HomeworkCheckRegister.create({
			...parsed.value,
			teacherId: req.user._id,
			teacherName: personName(req.user)
		});
		return redirectMessage(res, 'success', 'Homework checking entry saved.');
	} catch (error) {
		if (error.code === 11000) return redirectMessage(res, 'error', 'An entry for this teacher, class, section, subject, and date already exists.');
		return next(error);
	}
};

exports.editRegisterPage = async (req, res, next) => {
	try {
		if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).send('Register entry not found.');
		const record = await HomeworkCheckRegister.findOne({ _id: req.params.id, deletedAt: null }).lean();
		if (!record) return res.status(404).send('Register entry not found.');
		if (!canManageRecord(req.user, record)) return res.status(403).send('You cannot edit this register entry.');
		if (record.verified) return redirectMessage(res, 'error', 'Verified entries cannot be edited.');
		await loadPageData(req, res, { editing: record });
	} catch (error) {
		next(error);
	}
};

exports.updateRegisterEntry = async (req, res, next) => {
	try {
		if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).send('Register entry not found.');
		const record = await HomeworkCheckRegister.findOne({ _id: req.params.id, deletedAt: null });
		if (!record) return res.status(404).send('Register entry not found.');
		if (!canManageRecord(req.user, record)) return res.status(403).send('You cannot edit this register entry.');
		if (record.verified) return redirectMessage(res, 'error', 'Verified entries cannot be edited.');
		const classOptions = await homeworkController.buildClassOptions(req.user);
		const parsed = await parseForm(req.body, classOptions);
		if (parsed.error) return redirectMessage(res, 'error', parsed.error);
		const updatedRecord = await HomeworkCheckRegister.findOneAndUpdate(
			{ _id: record._id, verified: false, deletedAt: null },
			{ $set: parsed.value },
			{ new: true, runValidators: true }
		);
		if (!updatedRecord) return redirectMessage(res, 'error', 'This entry was verified before the changes could be saved.');
		return redirectMessage(res, 'success', 'Homework checking entry updated.');
	} catch (error) {
		if (error.code === 11000) return redirectMessage(res, 'error', 'Another entry already uses this teacher, class, section, subject, and date.');
		return next(error);
	}
};

exports.deleteRegisterEntry = async (req, res, next) => {
	try {
		if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).send('Register entry not found.');
		const record = await HomeworkCheckRegister.findOne({ _id: req.params.id, deletedAt: null });
		if (!record) return res.status(404).send('Register entry not found.');
		if (!canManageRecord(req.user, record)) return res.status(403).send('You cannot delete this register entry.');
		if (record.verified) return redirectMessage(res, 'error', 'Verified entries cannot be deleted.');
		const deletedRecord = await HomeworkCheckRegister.findOneAndUpdate(
			{ _id: record._id, verified: false, deletedAt: null },
			{
				$set: {
					deletedAt: new Date(),
					deletedBy: req.user._id,
					deletedByName: personName(req.user)
				}
			}
		);
		if (!deletedRecord) return redirectMessage(res, 'error', 'This entry was verified before it could be deleted.');
		return redirectMessage(res, 'success', 'Entry removed from the active register; its history was retained.');
	} catch (error) {
		next(error);
	}
};

exports.verifyRegisterEntry = async (req, res, next) => {
	try {
		if (!isAdmin(req.user)) return res.status(403).send('Only administrators can verify register entries.');
		if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).send('Register entry not found.');
		const record = await HomeworkCheckRegister.findOne({ _id: req.params.id, deletedAt: null });
		if (!record) return res.status(404).send('Register entry not found.');
		if (record.verified) return redirectMessage(res, 'success', 'This entry has already been verified.');
		const verifiedRecord = await HomeworkCheckRegister.findOneAndUpdate(
			{ _id: record._id, verified: false, deletedAt: null },
			{
				$set: {
					verified: true,
					verifiedBy: req.user._id,
					verifierName: personName(req.user),
					verifiedAt: new Date()
				}
			},
			{ new: true, runValidators: true }
		);
		if (!verifiedRecord) return redirectMessage(res, 'success', 'This entry is no longer pending verification.');
		return redirectMessage(res, 'success', 'Entry verified.');
	} catch (error) {
		next(error);
	}
};
