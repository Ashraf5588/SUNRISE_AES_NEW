const assert = require('node:assert/strict');
const {
  canManageChapterGroup,
  filterChapterGroupsForUser,
  filterClassRecordsForSubject,
  getAllowedClassesForSubject
} = require('../utils/chapterAccess');

const teacher = {
  role: 'TEACHER',
  allowedSubjects: [
    { subject: 'Science', studentClass: '4', section: 'A' },
    { subject: 'SCIENCE', studentClass: '5', section: 'B' },
    { subject: 'Math', studentClass: '4', section: 'A' }
  ]
};

const groups = [
  { _id: 'accessible', subject: 'Science', forClass: ['4'], chapters: ['A'] },
  { _id: 'mixed', subject: 'Science', forClass: ['4', '6'], chapters: ['B'] },
  { _id: 'hidden', subject: 'Science', forClass: ['6'], chapters: ['C'] },
  { _id: 'other-subject', subject: 'Math', forClass: ['4'], chapters: ['D'] }
];

assert.deepStrictEqual(getAllowedClassesForSubject(teacher, 'science'), ['4', '5']);
assert.deepStrictEqual(
  filterClassRecordsForSubject(teacher, 'Science', [
    { studentClass: '4', section: 'A' },
    { studentClass: '4', section: 'C' },
    { studentClass: '5', section: 'B' },
    { studentClass: '6', section: 'A' }
  ]),
  [
    { studentClass: '4', section: 'A' },
    { studentClass: '4', section: 'C' },
    { studentClass: '5', section: 'B' }
  ]
);

const visibleGroups = filterChapterGroupsForUser(teacher, 'Science', groups);
assert.deepStrictEqual(visibleGroups.map(group => group._id), ['accessible', 'mixed']);
assert.deepStrictEqual(visibleGroups[1].forClass, ['4']);
assert.equal(visibleGroups[0].canManage, true);
assert.equal(visibleGroups[1].canManage, false);
assert.equal(canManageChapterGroup(teacher, groups[1]), false);
assert.equal(canManageChapterGroup({ role: 'ADMIN' }, groups[1]), true);
