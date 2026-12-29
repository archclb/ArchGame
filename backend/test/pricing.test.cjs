const test = require('node:test');
const assert = require('node:assert/strict');
const { calculateUsageCharge } = require('../dist/billing/pricing');

test('bills any started minute as a complete minute', () => {
  const rate = 120000;
  assert.deepEqual(calculateUsageCharge(rate, 0), {
    durationSeconds: 0, billableMinutes: 0, usageAmount: 0,
  });
  assert.equal(calculateUsageCharge(rate, 1).billableMinutes, 1);
  assert.equal(calculateUsageCharge(rate, 1).usageAmount, 2000);
  assert.equal(calculateUsageCharge(rate, 60).usageAmount, 2000);
  assert.equal(calculateUsageCharge(rate, 61).billableMinutes, 2);
  assert.equal(calculateUsageCharge(rate, 61).usageAmount, 4000);
  assert.equal(calculateUsageCharge(rate, 3750).billableMinutes, 63);
  assert.equal(calculateUsageCharge(rate, 3750).usageAmount, 126000);
});

test('rounds each minute charge upward to an integer currency unit', () => {
  assert.equal(calculateUsageCharge(100000, 60).usageAmount, 1667);
  assert.equal(calculateUsageCharge(100000, 120).usageAmount, 3334);
});

test('rejects invalid input', () => {
  assert.throws(() => calculateUsageCharge(-1, 60), RangeError);
  assert.throws(() => calculateUsageCharge(1000, -1), RangeError);
  assert.throws(() => calculateUsageCharge(1.5, 60), RangeError);
});
