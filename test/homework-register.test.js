const assert = require('node:assert/strict');
const test = require('node:test');
const { ADToBS } = require('../utils/bikramSambat');
const { parseNepaliDate, getWeekday, buildAbsentSnapshots, buildTodaySummary } = require('../utils/homeworkRegister');

test('Nepali dates must round-trip and expose the matching weekday', () => {
	const todayBs = ADToBS(new Date()).slice(0, 10);
	const converted = parseNepaliDate(todayBs);
	assert.equal(converted.dateBs, todayBs);
	assert.match(converted.dateAd, /^\d{4}-\d{2}-\d{2}$/);
	assert.ok(getWeekday(todayBs));
	assert.equal(parseNepaliDate('2083-13-01'), null);
	assert.equal(parseNepaliDate('2083-09-99'), null);
	assert.equal(getWeekday('not-a-date'), '');
});

test('absent snapshots are restricted to the selected roster and counted on the server', () => {
	const roster = [
		{ _id: 'student-1', reg: 'R1', name: 'Asha', roll: 1 },
		{ _id: 'student-2', reg: 'R2', name: 'Bikash', roll: 2 }
	];
	const result = buildAbsentSnapshots(['student-1', 'student-1'], roster);
	assert.equal(result.absentCount, 1);
	assert.equal(result.absentStudents[0].name, 'Asha');
	assert.match(buildAbsentSnapshots(['not-in-roster'], roster).error, /not valid/);
	assert.equal(buildAbsentSnapshots([], roster).absentCount, 0);
});

test('today summary includes empty class sections and totals grouped entries', () => {
	const summary = buildTodaySummary([
		{ studentClass: 'Nursery', sections: [{ name: 'Apple' }, { name: 'Orange' }] }
	], [
		{
			_id: { studentClass: 'Nursery', section: 'Apple' },
			totalCopiesChecked: 20,
			absentCount: 3,
			totalEntries: 2,
			verifiedCount: 1,
			pendingCount: 1
		},
		{
			_id: { studentClass: 'Old class', section: 'A' },
			totalCopiesChecked: 8,
			absentCount: 1,
			totalEntries: 1,
			verifiedCount: 1,
			pendingCount: 0
		}
	]);
	assert.equal(summary.rows.length, 3);
	assert.equal(summary.rows[1].section, 'Orange');
	assert.equal(summary.rows[1].totalEntries, 0);
	assert.deepEqual(summary.totals, { copiesChecked: 28, verified: 2, pending: 1 });
});
