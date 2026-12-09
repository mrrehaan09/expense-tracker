import test from 'node:test';
import assert from 'node:assert/strict';
import { formatTransactionDate } from '../src/utils/formatters.js';

test('formatTransactionDate preserves en-IN formatting for valid dates and falls back safely', () => {
  const validIso = '2026-03-15T10:30:00.000Z';
  const expectedValid = new Date(validIso).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  // Valid transaction date (ISO string and Date object)
  assert.equal(formatTransactionDate(validIso), expectedValid);
  assert.equal(formatTransactionDate(new Date(validIso)), expectedValid);

  // Valid fallback createdAt when primary date is unavailable or malformed
  assert.equal(formatTransactionDate(undefined, validIso), expectedValid);
  assert.equal(formatTransactionDate('', validIso), expectedValid);
  assert.equal(formatTransactionDate(null, validIso), expectedValid);
  assert.equal(formatTransactionDate('not-a-date', validIso), expectedValid);

  // Missing, empty, null, and malformed dates without valid fallback
  assert.equal(formatTransactionDate(undefined), 'Date unavailable');
  assert.equal(formatTransactionDate(''), 'Date unavailable');
  assert.equal(formatTransactionDate('   '), 'Date unavailable');
  assert.equal(formatTransactionDate(null), 'Date unavailable');
  assert.equal(formatTransactionDate('not-a-date'), 'Date unavailable');
  assert.equal(formatTransactionDate('2026-99-99'), 'Date unavailable');

  // Both primary and fallback dates invalid
  assert.equal(formatTransactionDate('bad-primary', 'bad-fallback'), 'Date unavailable');
  assert.equal(formatTransactionDate(null, undefined), 'Date unavailable');
  assert.equal(formatTransactionDate('', '   '), 'Date unavailable');
});
