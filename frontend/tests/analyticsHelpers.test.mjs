import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildIncomeCategoryStats,
  buildMonthlyTrendData,
  buildPaymentMethodStats,
  calculateSavingsRate,
  getExpensePaymentChannels,
  normalizeExpenseCategories,
} from '../src/utils/analyticsHelpers.js';

test('normalizeExpenseCategories keeps all 7 categories including 1% tail and preserves total percentages', () => {
  const rawCategories = [
    { name: 'Rent', amount: 6736, percentage: 27 },
    { name: 'Groceries', amount: 7229, percentage: 29 },
    { name: 'Other', amount: 5634, percentage: 23 },
    { name: 'Shopping', amount: 2150, percentage: 9 },
    { name: 'Travel & Transport', amount: 1540, percentage: 6 },
    { name: 'Food & Dining', amount: 1165, percentage: 5 },
    { name: 'Bills & Utilities', amount: 349, percentage: 1 },
  ];

  const normalized = normalizeExpenseCategories(rawCategories, 24803);

  assert.equal(normalized.length, 7);
  assert.equal(normalized[0].name, 'Groceries');
  assert.equal(normalized[6].name, 'Bills & Utilities');
  assert.equal(normalized[6].amount, 349);
  assert.equal(normalized[6].percentage, 1);

  const percentageSum = normalized.reduce((sum, item) => sum + item.percentage, 0);
  const amountSum = normalized.reduce((sum, item) => sum + item.amount, 0);
  assert.equal(percentageSum, 100);
  assert.equal(amountSum, 24803);
});

test('normalizeExpenseCategories filters non-positive amounts and recomputes percentage if missing', () => {
  const normalized = normalizeExpenseCategories([
    { name: 'Housing', amount: '1500' },
    { name: 'Zeroed', amount: 0 },
    { name: 'Utilities', amount: 500 },
  ]);

  assert.deepEqual(normalized, [
    { name: 'Housing', amount: 1500, percentage: 75 },
    { name: 'Utilities', amount: 500, percentage: 25 },
  ]);
});

test('buildMonthlyTrendData computes netSavings cleanly for surplus and deficit periods', () => {
  const trend = buildMonthlyTrendData([
    { key: '2026-11', month: 'Nov', income: 25000, expense: 24768 },
    { key: '2026-12', month: 'Dec', income: 0, expense: 35 },
  ]);

  assert.equal(trend.length, 2);
  assert.deepEqual(
    trend.map((m) => ({ month: m.month, netSavings: m.netSavings })),
    [
      { month: 'Nov', netSavings: 232 },
      { month: 'Dec', netSavings: -35 },
    ]
  );
});

test('buildPaymentMethodStats and getExpensePaymentChannels sort outflows descending and exclude zero-expense channels', () => {
  const txs = [
    { type: 'income', paymentMethod: 'Bank Transfer', amount: 25000 },
    { type: 'expense', paymentMethod: 'Other UPI', amount: 12000 },
    { type: 'expense', paymentMethod: 'Other UPI', amount: 6000 },
    { type: 'expense', paymentMethod: 'Cash', amount: 6669 },
    { type: 'expense', paymentMethod: 'Other', amount: 134 },
  ];

  const allStats = buildPaymentMethodStats(txs);
  assert.equal(allStats.length, 4);

  const outflowChannels = getExpensePaymentChannels(allStats);
  assert.deepEqual(
    outflowChannels.map((c) => ({ name: c.name, expense: c.expense })),
    [
      { name: 'Other UPI', expense: 18000 },
      { name: 'Cash', expense: 6669 },
      { name: 'Other', expense: 134 },
    ]
  );
});

test('buildIncomeCategoryStats and calculateSavingsRate match ledger summary rules', () => {
  const txs = [
    { type: 'income', category: 'Salary & Wages', amount: 20000 },
    { type: 'income', category: 'Freelance & Consulting', amount: 5000 },
    { type: 'expense', category: 'Rent', amount: 24803 },
  ];

  assert.deepEqual(buildIncomeCategoryStats(txs, 25000), [
    { name: 'Salary & Wages', amount: 20000, percentage: 80 },
    { name: 'Freelance & Consulting', amount: 5000, percentage: 20 },
  ]);
  assert.equal(calculateSavingsRate(25000, 24803), 1);
  assert.equal(calculateSavingsRate(0, 500), 0);
  assert.equal(calculateSavingsRate(1000, 1500), 0);
});
