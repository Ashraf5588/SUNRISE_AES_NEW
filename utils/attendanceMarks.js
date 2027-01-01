const MAIN_ATTENDANCE_SUBJECTS = new Set([
  'NEPALI',
  'ENGLISH',
  'SOCIAL',
  'SCIENCE',
  'MATHEMATICS',
  'HEALTH',
  'HAMRO HETAUDA'
]);

const calculateAttendanceMarks = ({
  attendance,
  workingDays,
  subject,
  theoryFullMarks,
  convertedMarksValue
}) => {
  const daysPresent = Number(attendance) || 0;
  const daysInTerm = Number(workingDays) || 0;
  const fullMarks = Number(theoryFullMarks) || 0;
  const configuredMaximum = Number(convertedMarksValue);
  const hasConfiguredMaximum = convertedMarksValue !== undefined && Number.isFinite(configuredMaximum);
  if (!daysInTerm || (!hasConfiguredMaximum && !fullMarks)) return 0;

  const attendancePercent = Math.min(100, (daysPresent / daysInTerm) * 100);
  const isMainSubject = MAIN_ATTENDANCE_SUBJECTS.has(String(subject || '').trim().toUpperCase());
  const lowerScale = isMainSubject || fullMarks <= 25;
  const maximumMarks = hasConfiguredMaximum ? configuredMaximum : lowerScale ? 2 : 4;

  if (attendancePercent >= 90) return maximumMarks;
  if (attendancePercent >= 80) return maximumMarks * 0.75;
  if (attendancePercent >= 70) return maximumMarks * 0.5;
  if (attendancePercent >= 60) return maximumMarks * 0.25;
  return 0;
};

module.exports = { calculateAttendanceMarks };