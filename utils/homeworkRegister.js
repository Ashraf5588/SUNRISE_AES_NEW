const bs = require('./bikramSambat');

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const weekDayName = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const normalize = value => String(value ?? '').trim();

const parseNepaliDate = value => {
	const dateBs = normalize(value);
	if (!datePattern.test(dateBs)) return null;
	try {
		const dateAd = normalize(bs.BSToAD(dateBs));
		return datePattern.test(dateAd) && normalize(bs.ADToBS(new Date(`${dateAd}T12:00:00Z`))) === dateBs
			? { dateBs, dateAd }
			: null;
	} catch (error) {
		return null;
	}
};

const getWeekday = dateBs => {
	const converted = parseNepaliDate(dateBs);
	return converted ? weekDayName[new Date(`${converted.dateAd}T12:00:00Z`).getUTCDay()] : '';
};

const buildAbsentSnapshots = (submittedIds, roster) => {
	const values = Array.isArray(submittedIds) ? submittedIds : [submittedIds].filter(Boolean);
	const ids = [...new Set(values.map(normalize).filter(Boolean))];
	const rosterById = new Map(roster.map(student => [String(student._id), student]));
	if (ids.some(id => !rosterById.has(id))) return { error: 'The absent student selection is not valid for this class and section.' };
	const absentStudents = ids.map(id => {
		const student = rosterById.get(id);
		return {
			studentRecordId: student._id,
			reg: normalize(student.reg),
			name: normalize(student.name) || 'Unnamed student',
			roll: student.roll ?? null
		};
	});
	return { absentStudents, absentCount: absentStudents.length };
};

const classSectionKey = (studentClass, section) =>
	JSON.stringify([normalize(studentClass).toLocaleLowerCase(), normalize(section).toLocaleLowerCase()]);

const buildTodaySummary = (classOptions, groupedEntries) => {
	const groupedByClassSection = new Map(groupedEntries.map(entry => [
		classSectionKey(entry._id.studentClass, entry._id.section),
		entry
	]));
	const includedKeys = new Set();
	const rows = classOptions.flatMap(classOption => classOption.sections.map(section => {
		const key = classSectionKey(classOption.studentClass, section.name);
		includedKeys.add(key);
		const entry = groupedByClassSection.get(key);
		return {
			studentClass: classOption.studentClass,
			section: section.name,
			totalCopiesChecked: entry?.totalCopiesChecked || 0,
			absentCount: entry?.absentCount || 0,
			totalEntries: entry?.totalEntries || 0,
			verifiedCount: entry?.verifiedCount || 0,
			pendingCount: entry?.pendingCount || 0
		};
	}));
	groupedEntries.forEach(entry => {
		const key = classSectionKey(entry._id.studentClass, entry._id.section);
		if (includedKeys.has(key)) return;
		rows.push({
			studentClass: normalize(entry._id.studentClass),
			section: normalize(entry._id.section),
			totalCopiesChecked: entry.totalCopiesChecked || 0,
			absentCount: entry.absentCount || 0,
			totalEntries: entry.totalEntries || 0,
			verifiedCount: entry.verifiedCount || 0,
			pendingCount: entry.pendingCount || 0
		});
	});
	return {
		rows,
		totals: rows.reduce((totals, row) => ({
			copiesChecked: totals.copiesChecked + row.totalCopiesChecked,
			verified: totals.verified + row.verifiedCount,
			pending: totals.pending + row.pendingCount
		}), { copiesChecked: 0, verified: 0, pending: 0 })
	};
};

module.exports = { parseNepaliDate, getWeekday, buildAbsentSnapshots, buildTodaySummary };
