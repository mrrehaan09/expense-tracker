import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createEmptyExplorerFilters,
  validateExplorerFilters,
  countActiveExplorerFilters,
  areExplorerFiltersEqual,
  getExplorerPresetRange,
  validateTagCandidate,
  buildTransactionsCsv,
} from '../src/utils/explorerHelpers.js';

test('computes all 13 quick date presets accurately including week/month/year boundaries', () => {
  // Wednesday, 2026-03-04
  const ref = new Date(2026, 2, 4);

  assert.deepEqual(getExplorerPresetRange('today', ref), {
    startDate: '2026-03-04',
    endDate: '2026-03-04',
    label: 'Today',
  });
  assert.deepEqual(getExplorerPresetRange('yesterday', ref), {
    startDate: '2026-03-03',
    endDate: '2026-03-03',
    label: 'Yesterday',
  });
  assert.deepEqual(getExplorerPresetRange('last_7_days', ref), {
    startDate: '2026-02-26',
    endDate: '2026-03-04',
    label: 'Last 7 Days',
  });
  assert.deepEqual(getExplorerPresetRange('last_30_days', ref), {
    startDate: '2026-02-03',
    endDate: '2026-03-04',
    label: 'Last 30 Days',
  });
  assert.deepEqual(getExplorerPresetRange('this_week', ref), {
    startDate: '2026-03-02',
    endDate: '2026-03-08',
    label: 'This Week',
  });
  assert.deepEqual(getExplorerPresetRange('last_week', ref), {
    startDate: '2026-02-23',
    endDate: '2026-03-01',
    label: 'Last Week',
  });
  assert.deepEqual(getExplorerPresetRange('this_month', ref), {
    startDate: '2026-03-01',
    endDate: '2026-03-31',
    label: 'This Month',
  });
  assert.deepEqual(getExplorerPresetRange('last_month', ref), {
    startDate: '2026-02-01',
    endDate: '2026-02-28',
    label: 'Last Month',
  });
  assert.deepEqual(getExplorerPresetRange('last_3_months', ref), {
    startDate: '2026-01-01',
    endDate: '2026-03-04',
    label: 'Last 3 Months',
  });
  assert.deepEqual(getExplorerPresetRange('last_6_months', ref), {
    startDate: '2025-10-01',
    endDate: '2026-03-04',
    label: 'Last 6 Months',
  });
  assert.deepEqual(getExplorerPresetRange('this_year', ref), {
    startDate: '2026-01-01',
    endDate: '2026-12-31',
    label: 'This Year',
  });
  assert.deepEqual(getExplorerPresetRange('last_year', ref), {
    startDate: '2025-01-01',
    endDate: '2025-12-31',
    label: 'Last Year',
  });
  assert.deepEqual(getExplorerPresetRange('all', ref), {
    startDate: '',
    endDate: '',
    label: 'All Time',
  });
});

test('validates custom tags: trims, prevents case-insensitive duplicates, enforces max length & count', () => {
  assert.equal(validateTagCandidate('   ', []).valid, false);
  assert.equal(validateTagCandidate('Office', ['office']).valid, false);
  assert.equal(validateTagCandidate('a'.repeat(25), []).valid, false);
  assert.equal(
    validateTagCandidate('Extra', ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']).valid,
    false
  );
  assert.deepEqual(validateTagCandidate('  Vacation  ', ['Office']), {
    valid: true,
    tag: 'Vacation',
  });
});

test('builds UTF-8 CSV with proper escaping for commas, quotes, and newlines', () => {
  const csv = buildTransactionsCsv([
    {
      date: '2026-01-15T10:00:00.000Z',
      title: 'Fuel, "Shell"',
      type: 'expense',
      category: 'Travel & Transport',
      group: null,
      tags: ['Office', 'Reimbursement'],
      paymentMethod: 'UPI - Google Pay',
      amount: 1200.5,
      note: 'Line 1\nLine 2',
    },
  ]);

  assert.ok(csv.startsWith('\uFEFFDate,Title,Description,Type,Category,Group,Tags,Payment Method,Amount,Notes'));
  assert.ok(csv.includes('"Fuel, ""Shell"""'));
  assert.ok(csv.includes('Personal Transaction'));
  assert.ok(csv.includes('Office; Reimbursement'));
  assert.ok(csv.includes('"Line 1\nLine 2"'));
  assert.ok(csv.includes('1200.50'));
});

test('counts active filters, validates ranges, and compares draft vs applied filter state', () => {
  const empty = createEmptyExplorerFilters();
  assert.equal(countActiveExplorerFilters(empty), 0);
  assert.equal(validateExplorerFilters(empty), '');

  const draft = {
    ...empty,
    search: 'Petrol',
    type: 'expense',
    tags: ['Office'],
    startDate: '2026-01-01',
    endDate: '2026-01-31',
    minAmount: '500',
  };
  assert.equal(countActiveExplorerFilters(draft), 5);
  assert.equal(areExplorerFiltersEqual(draft, empty), false);

  assert.equal(
    validateExplorerFilters({ ...empty, startDate: '2026-02-01', endDate: '2026-01-01' }),
    'End Date cannot be earlier than Start Date.'
  );
  assert.equal(
    validateExplorerFilters({ ...empty, minAmount: '1000', maxAmount: '500' }),
    'Maximum amount cannot be smaller than Minimum amount.'
  );
});
