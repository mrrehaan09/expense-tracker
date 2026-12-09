import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildIncomeCategoryStats,
  buildMonthlyTrendData,
  buildPaymentMethodStats,
  calculateSavingsRate,
  createEmptyMonthlyAnalyticsState,
  fetchMonthlyAnalyticsRequest,
  formatMoMComparisonBadge,
  formatMonthlyPeriodLabel,
  getDefaultMonthlyPeriodKey,
  getExpensePaymentChannels,
  getSavingsStatus,
  normalizeExpenseCategories,
  normalizeMonthlyAnalyticsResponse,
  normalizeSelectedMonthlyYear,
  resolveSelectedMonthlyKey,
  selectMonthlyPeriodByKey,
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
  assert.equal(calculateSavingsRate(1000, 1500), -50);
});

test('calculateSavingsRate and getSavingsStatus handle positive, zero-income, zero-expense, and deficit cases', () => {
  // Positive savings (strong vs moderate)
  const strongRate = calculateSavingsRate(10000, 6000);
  assert.equal(strongRate, 40);
  assert.equal(getSavingsStatus(strongRate), 'Strong Savings');

  const moderateRate = calculateSavingsRate(10000, 9000);
  assert.equal(moderateRate, 10);
  assert.equal(getSavingsStatus(moderateRate), 'Moderate');

  // Zero income (safe without NaN or Infinity)
  const zeroIncomeRate = calculateSavingsRate(0, 500);
  assert.equal(zeroIncomeRate, 0);
  assert.equal(Number.isFinite(zeroIncomeRate), true);
  assert.equal(getSavingsStatus(zeroIncomeRate), 'Moderate');
  assert.equal(calculateSavingsRate(0, 0), 0);

  // Zero expenses
  const zeroExpenseRate = calculateSavingsRate(10000, 0);
  assert.equal(zeroExpenseRate, 100);
  assert.equal(getSavingsStatus(zeroExpenseRate), 'Strong Savings');

  // Expenses exceeding income (negative savings rate and label)
  const deficitRate = calculateSavingsRate(1000, 1500);
  assert.equal(deficitRate, -50);
  assert.equal(getSavingsStatus(deficitRate), 'Negative Savings');

  // Small deficit rounding to 0 should not produce -0
  assert.equal(Object.is(calculateSavingsRate(1000, 1004), 0), true);
});

test('normalizeSelectedMonthlyYear, formatMonthlyPeriodLabel, and selectMonthlyPeriodByKey handle valid and invalid inputs', () => {
  assert.equal(normalizeSelectedMonthlyYear(2026), 2026);
  assert.equal(normalizeSelectedMonthlyYear('2025'), 2025);
  assert.equal(normalizeSelectedMonthlyYear('ALL'), 'all');
  assert.equal(normalizeSelectedMonthlyYear('all'), 'all');
  assert.equal(normalizeSelectedMonthlyYear(''), null);
  assert.equal(normalizeSelectedMonthlyYear(null), null);
  assert.equal(normalizeSelectedMonthlyYear('abc'), null);
  assert.equal(normalizeSelectedMonthlyYear(1800), null);
  assert.equal(normalizeSelectedMonthlyYear(2026.5), null);

  assert.equal(formatMonthlyPeriodLabel({ year: 2026, month: 2 }), 'Feb 2026');
  assert.equal(formatMonthlyPeriodLabel({ key: '2025-12' }), 'Dec 2025');
  assert.equal(formatMonthlyPeriodLabel({ fullLabel: 'Jan 2026' }), 'Jan 2026');
  assert.equal(formatMonthlyPeriodLabel(null), '');

  const months = [{ key: '2026-01', income: 100 }, { key: '2026-02', income: 200 }];
  assert.deepEqual(selectMonthlyPeriodByKey(months, '2026-02'), { key: '2026-02', income: 200 });
  assert.equal(selectMonthlyPeriodByKey(months, '2026-03'), null);
  assert.equal(selectMonthlyPeriodByKey(months, ''), null);
});

test('normalizeMonthlyAnalyticsResponse handles year=all, empty years, negative savings, zero income, and malformed payloads', () => {
  assert.deepEqual(normalizeMonthlyAnalyticsResponse(null), createEmptyMonthlyAnalyticsState());

  const normalized = normalizeMonthlyAnalyticsResponse({
    selectedYear: 'all',
    availableYears: [2024, 2026, 2025, 'bad'],
    totals: { income: 20000, expense: 31500, transactionCount: 3 },
    months: [
      {
        key: '2026-01',
        year: 2026,
        month: 1,
        label: 'Jan',
        income: 20000,
        expense: 30000,
        savings: -10000,
        savingsRate: -50,
        transactionCount: 2,
        comparison: {
          previousKey: '2025-12',
          incomeDelta: -30000,
          incomeDeltaPct: -60,
          expenseDelta: -10000,
          expenseDeltaPct: -25,
          savingsDelta: -20000,
        },
      },
      {
        key: '2026-02',
        year: 2026,
        month: 2,
        label: 'Feb',
        income: 0,
        expense: 1500,
        transactionCount: 1,
        comparison: {
          previousKey: '2026-01',
          incomeDelta: -20000,
          incomeDeltaPct: null,
          expenseDelta: -28500,
          expenseDeltaPct: -95,
          savingsDelta: 8500,
        },
      },
    ],
  });

  assert.equal(normalized.selectedYear, 'all');
  assert.deepEqual(normalized.availableYears, [2026, 2025, 2024]);
  assert.equal(normalized.totals.savings, -11500);
  assert.equal(normalized.totals.savingsRate, -57);
  assert.equal(normalized.months[0].savings, -10000);
  assert.equal(normalized.months[0].savingsRate, -50);
  assert.equal(normalized.months[1].savings, -1500);
  assert.equal(normalized.months[1].savingsRate, 0);
  assert.equal(normalized.months[1].comparison.incomeDeltaPct, null);
});

test('fetchMonthlyAnalyticsRequest sends year, tzOffset, and signal and rejects failed payloads', async () => {
  const calls = [];
  const controller = new AbortController();
  const mockApi = {
    async get(url, config) {
      calls.push({ url, config });
      return {
        data: {
          success: true,
          selectedYear: 2026,
          availableYears: [2026],
          totals: { income: 1000, expense: 400, savings: 600, savingsRate: 60, transactionCount: 2 },
          months: [],
        },
      };
    },
  };

  const res = await fetchMonthlyAnalyticsRequest({
    apiClient: mockApi,
    year: 2026,
    tzOffset: -330,
    signal: controller.signal,
  });

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/expenses/monthly');
  assert.deepEqual(calls[0].config.params, { tzOffset: -330, year: 2026 });
  assert.equal(calls[0].config.signal, controller.signal);
  assert.equal(res.selectedYear, 2026);
  assert.equal(res.totals.savingsRate, 60);

  // Invalid year is omitted rather than sent
  await fetchMonthlyAnalyticsRequest({
    apiClient: mockApi,
    year: 'invalid-year',
    tzOffset: 0,
  });
  assert.deepEqual(calls[1].config.params, { tzOffset: 0 });

  await assert.rejects(
    () =>
      fetchMonthlyAnalyticsRequest({
        apiClient: {
          async get() {
            return { data: { success: false, message: 'Server error' } };
          },
        },
        year: 'all',
        tzOffset: 0,
      }),
    /Server error/
  );
});

test('resolveSelectedMonthlyKey and formatMoMComparisonBadge handle month selection and positive/negative/inverted deltas', () => {
  const months = [
    { key: '2026-01', transactionCount: 2 },
    { key: '2026-02', transactionCount: 0 },
    { key: '2026-03', transactionCount: 3 },
  ];

  // Current calendar month match
  assert.equal(getDefaultMonthlyPeriodKey(months, new Date(2026, 1, 15)), '2026-02');
  // Fallback to latest active month when current month is outside dataset
  assert.equal(getDefaultMonthlyPeriodKey(months, new Date(2027, 0, 1)), '2026-03');
  // Preserves requestedKey when present, otherwise resets deterministically
  assert.equal(resolveSelectedMonthlyKey(months, '2026-01', new Date(2027, 0, 1)), '2026-01');
  assert.equal(resolveSelectedMonthlyKey(months, '2025-12', new Date(2027, 0, 1)), '2026-03');
  assert.equal(resolveSelectedMonthlyKey([], '2026-01'), '');

  // MoM badges (standard vs inverted expense semantics)
  assert.equal(formatMoMComparisonBadge(null, null), null);
  assert.deepEqual(formatMoMComparisonBadge(5000, 10), {
    delta: 5000,
    deltaPct: 10,
    pctText: '+10%',
    direction: 'up',
    tone: 'positive',
  });
  assert.deepEqual(formatMoMComparisonBadge(-2000, null, { invertColors: true }), {
    delta: -2000,
    deltaPct: null,
    pctText: null,
    direction: 'down',
    tone: 'positive',
  });
  assert.deepEqual(formatMoMComparisonBadge(1500, 25, { invertColors: true }), {
    delta: 1500,
    deltaPct: 25,
    pctText: '+25%',
    direction: 'up',
    tone: 'negative',
  });

  // All-Years continuous zero-filled response normalization
  const continuousAll = normalizeMonthlyAnalyticsResponse({
    selectedYear: 'all',
    availableYears: [2026, 2025],
    totals: { income: 10000, expense: 4000, savings: 6000, savingsRate: 60, transactionCount: 2 },
    months: [
      { key: '2025-11', year: 2025, month: 11, income: 10000, expense: 0, transactionCount: 1 },
      { key: '2025-12', year: 2025, month: 12, income: 0, expense: 0, transactionCount: 0 },
      { key: '2026-01', year: 2026, month: 1, income: 0, expense: 4000, transactionCount: 1 },
    ],
  });
  assert.equal(continuousAll.months.length, 3);
  assert.equal(continuousAll.months[1].fullLabel, 'Dec 2025');
  assert.equal(continuousAll.months[1].savings, 0);
  assert.equal(continuousAll.months[2].savingsRate, 0);
});

test('resolveAnalyticsLedgerState distinguishes loading, initial error, empty, and ready states', async () => {
  const { resolveAnalyticsLedgerState } = await import('../src/utils/analyticsHelpers.js');
  assert.equal(resolveAnalyticsLedgerState({ loading: true, error: '', hasData: false }), 'loading');
  assert.equal(resolveAnalyticsLedgerState({ loading: false, error: 'Network error', hasData: false }), 'error');
  assert.equal(resolveAnalyticsLedgerState({ loading: false, error: '', hasData: false }), 'empty');
  assert.equal(resolveAnalyticsLedgerState({ loading: false, error: 'Refresh error', hasData: true }), 'ready');
  assert.equal(resolveAnalyticsLedgerState({ loading: false, error: '', hasData: true }), 'ready');
});
