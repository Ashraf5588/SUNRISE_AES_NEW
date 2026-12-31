const bs = require('./bikramSambat');

function isTerminalResultPublished(currentNepaliDate, resultPublishDate) {
  const publishDate = String(resultPublishDate || '').trim();
  if (!publishDate) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(publishDate) || !bs.BSToAD(publishDate)) return false;

  const today = String(currentNepaliDate || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) {
    throw new Error('A valid current Nepali date is required to check result publishing.');
  }

  return today >= publishDate;
}

module.exports = { isTerminalResultPublished };
