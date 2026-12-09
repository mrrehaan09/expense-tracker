import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createEmptyExplorerFilters,
  validateExplorerFilters,
  countActiveExplorerFilters,
  areExplorerFiltersEqual,
  getExplorerPresetRange,
  getExplorerDateRangeLabel,
  getCategoryOptionsForType,
  resolveCategoryForTypeChange,
  getTransactionsLoadingState,
  getClampedPage,
  applyTopBarSearchState,
  clearSearchFilterState,
  isValidCalendarDateStr,
  buildTransactionsUrl,
  buildMonthTransactionsUrl,
  parseExplorerFiltersFromSearchParams,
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

test('getClampedPage corrects out-of-range page after deletions and handles empty datasets', () => {
  const PAGE_SIZE = 15;
  const calcTotalPages = (total) => Math.max(1, Math.ceil(total / PAGE_SIZE));

  // 1. 16 records -> delete the only record on page 2 (total becomes 15, totalPages = 1)
  assert.equal(getClampedPage(2, calcTotalPages(15)), 1);

  // 2. 31 records -> delete the last record on page 3 (total becomes 30, totalPages = 2; stays on page 2, not 1)
  assert.equal(getClampedPage(3, calcTotalPages(30)), 2);

  // 3. Normal deletion when current page remains valid (17 -> 16 records on page 2, or 20 -> 19 on page 1)
  assert.equal(getClampedPage(2, calcTotalPages(16)), 2);
  assert.equal(getClampedPage(1, calcTotalPages(19)), 1);

  // 4. Empty dataset behavior & malformed bounds
  assert.equal(getClampedPage(1, calcTotalPages(0)), 1);
  assert.equal(getClampedPage(2, calcTotalPages(0)), 1);
  assert.equal(getClampedPage(0, 0), 1);
  assert.equal(getClampedPage(NaN, undefined), 1);
});

test('resolveCategoryForTypeChange preserves valid legacy and standard categories across type switches', () => {
  const sampleTxs = [
    { type: 'expense', category: 'Legacy Travel' },
    { type: 'income', category: 'Legacy Bonus' },
  ];

  // Legacy expense category preserved when switching to expense
  assert.equal(resolveCategoryForTypeChange('Legacy Travel', 'expense', sampleTxs), 'Legacy Travel');
  assert.ok(getCategoryOptionsForType('expense', sampleTxs).includes('Legacy Travel'));

  // Legacy income category preserved when switching to income
  assert.equal(resolveCategoryForTypeChange('Legacy Bonus', 'income', sampleTxs), 'Legacy Bonus');
  assert.ok(getCategoryOptionsForType('income', sampleTxs).includes('Legacy Bonus'));

  // Incompatible categories cleared safely to 'all'
  assert.equal(resolveCategoryForTypeChange('Legacy Travel', 'income', sampleTxs), 'all');
  assert.equal(resolveCategoryForTypeChange('Legacy Bonus', 'expense', sampleTxs), 'all');
  assert.equal(resolveCategoryForTypeChange('Groceries', 'income', sampleTxs), 'all');
  assert.equal(resolveCategoryForTypeChange('Salary & Wages', 'expense', sampleTxs), 'all');

  // Standard categories preserved for matching types and when switching to 'all'
  assert.equal(resolveCategoryForTypeChange('Groceries', 'expense', sampleTxs), 'Groceries');
  assert.equal(resolveCategoryForTypeChange('Salary & Wages', 'income', sampleTxs), 'Salary & Wages');
  assert.equal(resolveCategoryForTypeChange('Legacy Travel', 'all', sampleTxs), 'Legacy Travel');
  assert.equal(resolveCategoryForTypeChange('all', 'expense', sampleTxs), 'all');
});

test('applyTopBarSearchState resets page on search change and protects independent draft search', () => {
  const baseApplied = { ...createEmptyExplorerFilters(), search: '' };
  const baseDraft = { ...createEmptyExplorerFilters(), search: '' };

  // 1. Search change on page 2 resets currentPage to 1 and syncs aligned draft
  const res1 = applyTopBarSearchState(
    { appliedFilters: baseApplied, draftFilters: baseDraft, currentPage: 2 },
    '  coffee  '
  );
  assert.equal(res1.changed, true);
  assert.equal(res1.appliedFilters.search, 'coffee');
  assert.equal(res1.draftFilters.search, 'coffee');
  assert.equal(res1.currentPage, 1);

  // 2. Unchanged search on page 2 does not reset currentPage
  const resUnchanged = applyTopBarSearchState(
    {
      appliedFilters: { ...baseApplied, search: 'coffee' },
      draftFilters: { ...baseDraft, search: 'coffee' },
      currentPage: 2,
    },
    'coffee'
  );
  assert.equal(resUnchanged.changed, false);
  assert.equal(resUnchanged.currentPage, 2);

  // 3. Independent unsaved draft search is preserved when top-bar search updates
  const independentDraft = { ...baseDraft, search: 'Rent' };
  const resProtected = applyTopBarSearchState(
    { appliedFilters: baseApplied, draftFilters: independentDraft, currentPage: 3 },
    'Fuel'
  );
  assert.equal(resProtected.changed, true);
  assert.equal(resProtected.appliedFilters.search, 'Fuel');
  assert.equal(resProtected.draftFilters.search, 'Rent');
  assert.equal(resProtected.currentPage, 1);
});

test('clearSearchFilterState clears searchInput, appliedFilters.search, draftFilters.search, and resets page', () => {
  const cleared = clearSearchFilterState({
    appliedFilters: { ...createEmptyExplorerFilters(), search: 'Fuel', type: 'expense' },
    draftFilters: { ...createEmptyExplorerFilters(), search: 'Rent', type: 'expense' },
  });

  assert.equal(cleared.searchInput, '');
  assert.equal(cleared.appliedFilters.search, '');
  assert.equal(cleared.draftFilters.search, '');
  assert.equal(cleared.appliedFilters.type, 'expense');
  assert.equal(cleared.currentPage, 1);
});

test('getExplorerDateRangeLabel handles custom empty, single-bound, dual-bound, All Time, and presets', () => {
  assert.equal(
    getExplorerDateRangeLabel({ datePreset: 'custom', startDate: '', endDate: '' }),
    'All Time'
  );
  assert.equal(
    getExplorerDateRangeLabel({ datePreset: 'custom', startDate: '2026-03-01', endDate: '' }),
    'From 2026-03-01'
  );
  assert.equal(
    getExplorerDateRangeLabel({ datePreset: 'custom', startDate: '', endDate: '2026-03-31' }),
    'Up to 2026-03-31'
  );
  assert.equal(
    getExplorerDateRangeLabel({
      datePreset: 'custom',
      startDate: '2026-03-01',
      endDate: '2026-03-31',
    }),
    '2026-03-01 to 2026-03-31'
  );
  assert.equal(
    getExplorerDateRangeLabel({ datePreset: 'all', startDate: '', endDate: '' }),
    'All Time'
  );
  assert.equal(
    getExplorerDateRangeLabel({
      datePreset: 'this_month',
      startDate: '2026-03-01',
      endDate: '2026-03-31',
    }),
    'This Month (2026-03-01 to 2026-03-31)'
  );
  assert.equal(
    getExplorerDateRangeLabel({
      datePreset: 'last_month',
      startDate: '2026-02-01',
      endDate: '2026-02-28',
    }),
    'Last Month (2026-02-01 to 2026-02-28)'
  );
});

test('getTransactionsLoadingState distinguishes initial loading from background refresh without duplicates', () => {
  // Initial load (no existing rows)
  assert.deepEqual(
    getTransactionsLoadingState({ contextLoading: true, explorerLoading: false, rowCount: 0 }),
    { isLoading: true, isInitialLoading: true, isRefreshingResults: false }
  );
  assert.deepEqual(
    getTransactionsLoadingState({ contextLoading: false, explorerLoading: true, rowCount: 0 }),
    { isLoading: true, isInitialLoading: true, isRefreshingResults: false }
  );

  // Subsequent fetch (rows already displayed): preserves rows, activates subtle refresh state
  assert.deepEqual(
    getTransactionsLoadingState({ contextLoading: false, explorerLoading: true, rowCount: 15 }),
    { isLoading: true, isInitialLoading: false, isRefreshingResults: true }
  );

  // Idle after completion or error
  assert.deepEqual(
    getTransactionsLoadingState({ contextLoading: false, explorerLoading: false, rowCount: 15 }),
    { isLoading: false, isInitialLoading: false, isRefreshingResults: false }
  );
  assert.deepEqual(
    getTransactionsLoadingState({ contextLoading: false, explorerLoading: false, rowCount: 0 }),
    { isLoading: false, isInitialLoading: false, isRefreshingResults: false }
  );
});

test('buildMonthTransactionsUrl and parseExplorerFiltersFromSearchParams handle valid, invalid, missing, and reversed ranges', () => {
  // Valid calendar dates including leap year
  assert.equal(isValidCalendarDateStr('2024-02-29'), true);
  assert.equal(isValidCalendarDateStr('2025-02-29'), false);
  assert.equal(isValidCalendarDateStr('2026-04-31'), false);

  // URL generation from month object
  assert.equal(
    buildMonthTransactionsUrl({ startDate: '2026-01-01', endDate: '2026-01-31' }),
    '/transactions?startDate=2026-01-01&endDate=2026-01-31'
  );
  assert.equal(
    buildMonthTransactionsUrl({ year: 2024, month: 2 }),
    '/transactions?startDate=2024-02-01&endDate=2024-02-29'
  );
  assert.equal(
    buildMonthTransactionsUrl({ startDate: '2026-02-01', endDate: '2026-01-31' }),
    '/transactions'
  );
  assert.equal(buildMonthTransactionsUrl(null), '/transactions');

  // Query param hydration
  const validHydrated = parseExplorerFiltersFromSearchParams(
    '?startDate=2026-01-01&endDate=2026-01-31'
  );
  assert.equal(validHydrated.hasDateRange, true);
  assert.equal(validHydrated.filters.datePreset, 'custom');
  assert.equal(validHydrated.filters.startDate, '2026-01-01');
  assert.equal(validHydrated.filters.endDate, '2026-01-31');

  // Missing endDate, invalid calendar date, and reversed range fall back cleanly
  assert.equal(parseExplorerFiltersFromSearchParams('?startDate=2026-01-01').hasDateRange, false);
  assert.equal(parseExplorerFiltersFromSearchParams('?endDate=2026-01-31').hasDateRange, false);
  assert.equal(
    parseExplorerFiltersFromSearchParams('?startDate=2025-02-29&endDate=2025-03-01').hasDateRange,
    false
  );
  const reversed = parseExplorerFiltersFromSearchParams(
    '?startDate=2026-02-01&endDate=2026-01-31'
  );
  assert.equal(reversed.hasDateRange, false);
  assert.deepEqual(reversed.filters, createEmptyExplorerFilters());

  // Type query parameter building & hydration (Net Balance, Income, Expense, Monthly Income/Expense)
  assert.equal(buildTransactionsUrl(), '/transactions');
  assert.equal(buildTransactionsUrl({ type: 'income' }), '/transactions?type=income');
  assert.equal(buildTransactionsUrl({ type: 'expense' }), '/transactions?type=expense');
  assert.equal(buildTransactionsUrl({ type: 'invalid' }), '/transactions');
  assert.equal(
    buildMonthTransactionsUrl({ startDate: '2026-01-01', endDate: '2026-01-31' }, { type: 'income' }),
    '/transactions?type=income&startDate=2026-01-01&endDate=2026-01-31'
  );
  assert.equal(
    buildMonthTransactionsUrl({ startDate: '2026-01-01', endDate: '2026-01-31' }, { type: 'expense' }),
    '/transactions?type=expense&startDate=2026-01-01&endDate=2026-01-31'
  );

  const incomeOnly = parseExplorerFiltersFromSearchParams('?type=income');
  assert.equal(incomeOnly.hasDateRange, false);
  assert.equal(incomeOnly.filters.type, 'income');

  const monthExpense = parseExplorerFiltersFromSearchParams(
    '?type=expense&startDate=2026-01-01&endDate=2026-01-31'
  );
  assert.equal(monthExpense.hasDateRange, true);
  assert.equal(monthExpense.filters.type, 'expense');
  assert.equal(monthExpense.filters.datePreset, 'custom');

  assert.equal(parseExplorerFiltersFromSearchParams('?type=transfer').filters.type, 'all');
});
