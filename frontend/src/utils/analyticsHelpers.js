/**
 * Pure chart data transformation helpers for Financial Analytics views.
 * Keeps calculations deterministic and aligned with backend ledger summaries.
 */

export function calculateSavingsRate(totalIncome, totalExpense) {
  const income = Number(totalIncome);
  const expense = Number(totalExpense);
  const safeIncome = Number.isFinite(income) ? income : 0;
  const safeExpense = Number.isFinite(expense) ? expense : 0;
  if (safeIncome <= 0) return 0;
  const rate = Math.round(((safeIncome - safeExpense) / safeIncome) * 100);
  return rate === 0 ? 0 : rate;
}

export function getSavingsStatus(savingsRate) {
  const rate = Number(savingsRate);
  const safeRate = Number.isFinite(rate) ? rate : 0;
  if (safeRate < 0) return 'Negative Savings';
  if (safeRate >= 20) return 'Strong Savings';
  return 'Moderate';
}

export function buildMonthlyTrendData(monthlyStats = []) {
  if (!Array.isArray(monthlyStats)) return [];
  return monthlyStats.map((item) => {
    const income = Number(item?.income) || 0;
    const expense = Number(item?.expense) || 0;
    return {
      ...item,
      month: item?.month || item?.key || '',
      income,
      expense,
      netSavings: income - expense,
    };
  });
}

export function normalizeExpenseCategories(categoryBreakdown = [], totalExpense = 0) {
  if (!Array.isArray(categoryBreakdown)) return [];

  const valid = categoryBreakdown
    .map((cat) => ({
      name: cat?.name || 'Other',
      amount: Number(cat?.amount) || 0,
      percentage: Number.isFinite(Number(cat?.percentage)) ? Number(cat.percentage) : null,
    }))
    .filter((cat) => cat.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  const fallbackTotal = valid.reduce((sum, cat) => sum + cat.amount, 0);
  const denominator = Number(totalExpense) > 0 ? Number(totalExpense) : fallbackTotal;

  return valid.map((cat) => ({
    name: cat.name,
    amount: cat.amount,
    percentage:
      denominator > 0
        ? Math.round((cat.amount / denominator) * 100)
        : cat.percentage ?? 0,
  }));
}

export function buildPaymentMethodStats(transactions = []) {
  if (!Array.isArray(transactions)) return [];
  const map = {};
  transactions.forEach((tx) => {
    const pm = tx?.paymentMethod || 'Other';
    const amt = Number(tx?.amount) || 0;
    if (!map[pm]) {
      map[pm] = { name: pm, amount: 0, count: 0, expense: 0, income: 0 };
    }
    map[pm].count += 1;
    map[pm].amount += amt;
    if (tx?.type === 'income') map[pm].income += amt;
    else map[pm].expense += amt;
  });

  return Object.values(map).sort((a, b) => b.expense - a.expense);
}

export function getExpensePaymentChannels(paymentMethodStats = []) {
  if (!Array.isArray(paymentMethodStats)) return [];
  return paymentMethodStats
    .filter((pm) => (Number(pm?.expense) || 0) > 0)
    .sort((a, b) => (Number(b.expense) || 0) - (Number(a.expense) || 0));
}

export function buildIncomeCategoryStats(transactions = [], totalIncome = 0) {
  if (!Array.isArray(transactions)) return [];
  const map = {};
  let computedTotal = 0;

  transactions
    .filter((tx) => tx?.type === 'income')
    .forEach((tx) => {
      const cat = tx?.category || 'Other Income';
      const amt = Number(tx?.amount) || 0;
      if (amt > 0) {
        map[cat] = (map[cat] || 0) + amt;
        computedTotal += amt;
      }
    });

  const denominator = Number(totalIncome) > 0 ? Number(totalIncome) : computedTotal;

  return Object.keys(map)
    .map((cat) => ({
      name: cat,
      amount: map[cat],
      percentage: denominator > 0 ? Math.round((map[cat] / denominator) * 100) : 0,
    }))
    .sort((a, b) => b.amount - a.amount);
}

const MONTH_SHORT_LABELS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function createEmptyMonthlyAnalyticsState() {
  return {
    selectedYear: null,
    availableYears: [],
    totals: {
      income: 0,
      expense: 0,
      savings: 0,
      savingsRate: 0,
      transactionCount: 0,
    },
    months: [],
  };
}

export function normalizeSelectedMonthlyYear(year) {
  if (year === null || year === undefined) return null;
  const raw = String(year).trim().toLowerCase();
  if (!raw) return null;
  if (raw === 'all') return 'all';
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1970 || parsed > 2100) {
    return null;
  }
  return parsed;
}

export function formatMonthlyPeriodLabel(period) {
  if (!period || typeof period !== 'object') return '';
  if (typeof period.fullLabel === 'string' && period.fullLabel.trim()) {
    return period.fullLabel.trim();
  }
  const year = Number(period.year);
  const month = Number(period.month);
  if (Number.isInteger(year) && Number.isInteger(month) && month >= 1 && month <= 12) {
    return `${MONTH_SHORT_LABELS[month - 1]} ${year}`;
  }
  if (typeof period.key === 'string' && /^\d{4}-\d{2}$/.test(period.key)) {
    const [yStr, mStr] = period.key.split('-');
    const m = Number(mStr);
    if (m >= 1 && m <= 12) {
      return `${MONTH_SHORT_LABELS[m - 1]} ${yStr}`;
    }
  }
  return typeof period.label === 'string' ? period.label.trim() : '';
}

export function selectMonthlyPeriodByKey(months = [], key = '') {
  if (!Array.isArray(months) || typeof key !== 'string' || !key.trim()) return null;
  const target = key.trim();
  return months.find((m) => m?.key === target) || null;
}

export function getDefaultMonthlyPeriodKey(months = [], referenceDate = new Date()) {
  if (!Array.isArray(months) || months.length === 0) return '';
  const refYear = referenceDate.getFullYear();
  const refMonth = String(referenceDate.getMonth() + 1).padStart(2, '0');
  const currentKey = `${refYear}-${refMonth}`;

  if (months.some((m) => m?.key === currentKey)) {
    return currentKey;
  }

  for (let i = months.length - 1; i >= 0; i--) {
    if ((Number(months[i]?.transactionCount) || 0) > 0 && months[i]?.key) {
      return months[i].key;
    }
  }

  return months[months.length - 1]?.key || '';
}

export function resolveSelectedMonthlyKey(months = [], requestedKey = '', referenceDate = new Date()) {
  if (requestedKey && selectMonthlyPeriodByKey(months, requestedKey)) {
    return requestedKey;
  }
  return getDefaultMonthlyPeriodKey(months, referenceDate);
}

export function formatMoMComparisonBadge(delta, deltaPct, { invertColors = false } = {}) {
  if (delta === null || delta === undefined || !Number.isFinite(Number(delta))) {
    return null;
  }
  const numDelta = Number(delta);
  const direction = numDelta > 0 ? 'up' : numDelta < 0 ? 'down' : 'flat';
  const hasPct =
    deltaPct !== null && deltaPct !== undefined && Number.isFinite(Number(deltaPct));
  const numPct = hasPct ? Number(deltaPct) : null;
  const pctText = hasPct ? `${numPct > 0 ? '+' : ''}${numPct}%` : null;

  let tone = 'neutral';
  if (numDelta !== 0) {
    const isGood = invertColors ? numDelta < 0 : numDelta > 0;
    tone = isGood ? 'positive' : 'negative';
  }

  return {
    delta: numDelta,
    deltaPct: numPct,
    pctText,
    direction,
    tone,
  };
}

const toFiniteOrZero = (value) => {
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
};

const toFiniteOrNull = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
};

export function normalizeMonthlyAnalyticsResponse(payload) {
  if (!payload || typeof payload !== 'object') {
    return createEmptyMonthlyAnalyticsState();
  }

  const availableYears = Array.isArray(payload.availableYears)
    ? Array.from(
        new Set(
          payload.availableYears
            .map((y) => Number(y))
            .filter((y) => Number.isInteger(y) && y >= 1970 && y <= 2100)
        )
      ).sort((a, b) => b - a)
    : [];

  const selectedYear = normalizeSelectedMonthlyYear(payload.selectedYear);

  const rawTotals = payload.totals && typeof payload.totals === 'object' ? payload.totals : {};
  const totalIncome = toFiniteOrZero(rawTotals.income);
  const totalExpense = toFiniteOrZero(rawTotals.expense);
  const totalSavings =
    toFiniteOrNull(rawTotals.savings) !== null
      ? toFiniteOrNull(rawTotals.savings)
      : totalIncome - totalExpense;
  const totalSavingsRate =
    toFiniteOrNull(rawTotals.savingsRate) !== null
      ? toFiniteOrNull(rawTotals.savingsRate)
      : calculateSavingsRate(totalIncome, totalExpense);

  const months = Array.isArray(payload.months)
    ? payload.months
        .filter((m) => m && typeof m === 'object' && typeof m.key === 'string')
        .map((m) => {
          const income = toFiniteOrZero(m.income);
          const expense = toFiniteOrZero(m.expense);
          const savings = toFiniteOrNull(m.savings) !== null ? toFiniteOrNull(m.savings) : income - expense;
          const savingsRate =
            toFiniteOrNull(m.savingsRate) !== null
              ? toFiniteOrNull(m.savingsRate)
              : calculateSavingsRate(income, expense);
          const comp = m.comparison && typeof m.comparison === 'object' ? m.comparison : {};

          return {
            key: m.key,
            year: Number.isInteger(Number(m.year)) ? Number(m.year) : null,
            month: Number.isInteger(Number(m.month)) ? Number(m.month) : null,
            label: typeof m.label === 'string' ? m.label : '',
            fullLabel: formatMonthlyPeriodLabel(m),
            startDate: typeof m.startDate === 'string' ? m.startDate : '',
            endDate: typeof m.endDate === 'string' ? m.endDate : '',
            income,
            expense,
            savings,
            savingsRate,
            transactionCount: Math.max(0, Math.trunc(toFiniteOrZero(m.transactionCount))),
            comparison: {
              previousKey: typeof comp.previousKey === 'string' ? comp.previousKey : '',
              incomeDelta: toFiniteOrNull(comp.incomeDelta),
              incomeDeltaPct: toFiniteOrNull(comp.incomeDeltaPct),
              expenseDelta: toFiniteOrNull(comp.expenseDelta),
              expenseDeltaPct: toFiniteOrNull(comp.expenseDeltaPct),
              savingsDelta: toFiniteOrNull(comp.savingsDelta),
            },
          };
        })
    : [];

  return {
    selectedYear,
    availableYears,
    totals: {
      income: totalIncome,
      expense: totalExpense,
      savings: totalSavings,
      savingsRate: totalSavingsRate,
      transactionCount: Math.max(0, Math.trunc(toFiniteOrZero(rawTotals.transactionCount))),
    },
    months,
  };
}

export async function fetchMonthlyAnalyticsRequest({
  apiClient,
  year = null,
  tzOffset = new Date().getTimezoneOffset(),
  signal,
} = {}) {
  if (!apiClient || typeof apiClient.get !== 'function') {
    throw new Error('Valid API client is required');
  }
  const params = { tzOffset };
  const normalizedYear = normalizeSelectedMonthlyYear(year);
  if (normalizedYear !== null) {
    params.year = normalizedYear;
  }
  const res = await apiClient.get('/expenses/monthly', { params, signal });
  if (!res?.data?.success) {
    throw new Error(res?.data?.message || 'Failed to fetch monthly analytics');
  }
  return normalizeMonthlyAnalyticsResponse(res.data);
}

export function resolveAnalyticsLedgerState({ loading, error, hasData }) {
  if (loading && !hasData) return 'loading';
  if (error && !hasData) return 'error';
  if (!hasData) return 'empty';
  return 'ready';
}
