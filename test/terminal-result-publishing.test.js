const assert = require('assert');
const { isTerminalResultPublished } = require('../utils/terminalResultPublishing');

assert.strictEqual(isTerminalResultPublished('2083-10-08', '2083-10-09'), false);
assert.strictEqual(isTerminalResultPublished('2083-10-09', '2083-10-09'), true);
assert.strictEqual(isTerminalResultPublished('2083-10-10', '2083-10-09'), true);
assert.strictEqual(isTerminalResultPublished('2083-10-08', ''), true);
assert.strictEqual(isTerminalResultPublished('2083-10-08', '2083-13-01'), false);
assert.throws(() => isTerminalResultPublished('', '2083-10-09'), /valid current Nepali date/);

console.log('Terminal result publishing tests passed.');
