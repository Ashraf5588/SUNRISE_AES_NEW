function calculateFourFiveTotalPracticalMarks({
  practicalMarks,
  attendanceMarks,
  participationMarks,
  terminalMarks,
  manualTerminalMarksEntry
}) {
  const practical = Math.ceil(Number(practicalMarks) || 0);
  const terminal = manualTerminalMarksEntry ? Number(terminalMarks) || 0 : 0;
  return Number((
    practical
    + (Number(attendanceMarks) || 0)
    + (Number(participationMarks) || 0)
    + terminal
  ).toFixed(2));
}

module.exports = { calculateFourFiveTotalPracticalMarks };
