function resolveComparisonPassMarks(record, subjectConfig) {
  const recordPassMarks = Number(record?.passMarks);
  if (Number.isFinite(recordPassMarks) && recordPassMarks > 0) return recordPassMarks;

  const configuredPassMarks = Number(subjectConfig?.passingMarks);
  return Number.isFinite(configuredPassMarks) && configuredPassMarks > 0
    ? configuredPassMarks
    : null;
}

function hasPassedComparisonTheory(record, theoryMarks, passMarks) {
  const rawTheoryMarks = Number(record?.theorymarks);
  const isAbsent = String(record?.status || '').trim().toUpperCase() === 'ABSENT'
    || (Number.isFinite(rawTheoryMarks) && Math.abs(rawTheoryMarks - 0.000001) < 0.0000001);

  return !isAbsent
    && Number.isFinite(theoryMarks)
    && Number.isFinite(passMarks)
    && theoryMarks >= passMarks;
}

module.exports = {
  hasPassedComparisonTheory,
  resolveComparisonPassMarks
};
