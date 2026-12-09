const MONTH_LABELS = [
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

const roundCurrency = (value) => {
  const rounded = Math.round((Number(value) || 0) * 100) / 100;
  return rounded === 0 ? 0 : rounded;
};

export function calculateMonthlySavingsRate(income, expense) {
  const safeIncome = Number(income) || 0;
  const safeExpense = Number(expense) || 0;
  if (safeIncome <= 0) return 0;
  const rate = Math.round(((safeIncome - safeExpense) / safeIncome) * 100);
  return rate === 0 ? 0 : rate;
}

export function validateMonthlyQueryParams(query = {}) {
  let tzOffset = 0;
  if (query.tzOffset !== undefined && String(query.tzOffset).trim() !== '') {
    const parsedTz = Number(query.tzOffset);
    if (!Number.isFinite(parsedTz) || parsedTz < -840 || parsedTz > 840) {
      return { valid: false, error: 'Invalid timezone offset' };
    }
    tzOffset = parsedTz;
  }

  let yearFilter = null; // null = default (latest available year), 'all' = all years, number = specific year
  if (query.year !== undefined && String(query.year).trim() !== '') {
    const rawYear = String(query.year).trim().toLowerCase();
    if (rawYear === 'all') {
      yearFilter = 'all';
    } else {
      const parsedYear = Number(rawYear);
      if (!Number.isInteger(parsedYear) || parsedYear < 1970 || parsedYear > 2100) {
        return { valid: false, error: 'Invalid year parameter (expected 1970-2100 or "all")' };
      }
      yearFilter = parsedYear;
    }
  }

  return { valid: true, tzOffset, yearFilter };
}

function getPreviousCalendarMonth(year, month) {
  if (month === 1) {
    return { year: year - 1, month: 12 };
  }
  return { year, month: month - 1 };
}

function getMonthDateRange(year, month) {
  const paddedMonth = String(month).padStart(2, '0');
  const key = `${year}-${paddedMonth}`;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    key,
    startDate: `${key}-01`,
    endDate: `${key}-${String(lastDay).padStart(2, '0')}`,
  };
}

function computeDeltaPct(current, previous) {
  if (!previous) return null;
  const pct = Math.round(((current - previous) / previous) * 1000) / 10;
  return pct === 0 ? 0 : pct;
}

/**
 * Transforms MongoDB $group rows ({ _id: { year, month, type }, total, count })
 * into deterministic monthly analytics with MoM comparisons and zero-month filling.
 */
export function buildMonthlyAnalyticsResponse(aggRows = [], { yearFilter = null, tzOffset = 0 } = {}) {
  const bucketMap = new Map();
  const yearSet = new Set();

  for (const row of aggRows) {
    const y = Number(row?._id?.year);
    const m = Number(row?._id?.month);
    const type = row?._id?.type;
    if (!Number.isInteger(y) || !Number.isInteger(m) || m < 1 || m > 12) continue;

    yearSet.add(y);
    const key = `${y}-${String(m).padStart(2, '0')}`;
    if (!bucketMap.has(key)) {
      bucketMap.set(key, { year: y, month: m, income: 0, expense: 0, transactionCount: 0 });
    }
    const bucket = bucketMap.get(key);
    const amt = Number(row.total) || 0;
    const cnt = Number(row.count) || 0;
    bucket.transactionCount += cnt;
    if (type === 'income') {
      bucket.income = roundCurrency(bucket.income + amt);
    } else {
      bucket.expense = roundCurrency(bucket.expense + amt);
    }
  }

  const availableYears = Array.from(yearSet).sort((a, b) => b - a);
  const localNow = new Date(Date.now() - tzOffset * 60 * 1000);
  const currentLocalYear = localNow.getUTCFullYear();

  const selectedYear =
    yearFilter === 'all'
      ? 'all'
      : yearFilter !== null
      ? yearFilter
      : availableYears[0] ?? currentLocalYear;

  const targetPeriods = [];
  if (selectedYear === 'all') {
    const sortedKeys = Array.from(bucketMap.keys()).sort();
    if (sortedKeys.length > 0) {
      const first = bucketMap.get(sortedKeys[0]);
      const last = bucketMap.get(sortedKeys[sortedKeys.length - 1]);
      let y = first.year;
      let m = first.month;
      while (y < last.year || (y === last.year && m <= last.month)) {
        targetPeriods.push({ year: y, month: m });
        m += 1;
        if (m > 12) {
          m = 1;
          y += 1;
        }
      }
    }
  } else {
    for (let m = 1; m <= 12; m++) {
      targetPeriods.push({ year: selectedYear, month: m });
    }
  }

  let totalIncome = 0;
  let totalExpense = 0;
  let totalTransactions = 0;

  const months = targetPeriods.map(({ year, month }) => {
    const { key, startDate, endDate } = getMonthDateRange(year, month);
    const current = bucketMap.get(key) || { income: 0, expense: 0, transactionCount: 0 };

    const income = roundCurrency(current.income);
    const expense = roundCurrency(current.expense);
    const savings = roundCurrency(income - expense);
    const savingsRate = calculateMonthlySavingsRate(income, expense);
    const transactionCount = current.transactionCount;

    totalIncome = roundCurrency(totalIncome + income);
    totalExpense = roundCurrency(totalExpense + expense);
    totalTransactions += transactionCount;

    const prevCal = getPreviousCalendarMonth(year, month);
    const prevKey = `${prevCal.year}-${String(prevCal.month).padStart(2, '0')}`;
    const prevBucket = bucketMap.get(prevKey) || { income: 0, expense: 0 };
    const prevIncome = roundCurrency(prevBucket.income);
    const prevExpense = roundCurrency(prevBucket.expense);
    const prevSavings = roundCurrency(prevIncome - prevExpense);

    const label = MONTH_LABELS[month - 1];

    return {
      key,
      year,
      month,
      label,
      fullLabel: `${label} ${year}`,
      startDate,
      endDate,
      income,
      expense,
      savings,
      savingsRate,
      transactionCount,
      comparison: {
        previousKey: prevKey,
        incomeDelta: roundCurrency(income - prevIncome),
        incomeDeltaPct: computeDeltaPct(income, prevIncome),
        expenseDelta: roundCurrency(expense - prevExpense),
        expenseDeltaPct: computeDeltaPct(expense, prevExpense),
        savingsDelta: roundCurrency(savings - prevSavings),
      },
    };
  });

  const totalSavings = roundCurrency(totalIncome - totalExpense);

  return {
    selectedYear,
    availableYears,
    totals: {
      income: totalIncome,
      expense: totalExpense,
      savings: totalSavings,
      savingsRate: calculateMonthlySavingsRate(totalIncome, totalExpense),
      transactionCount: totalTransactions,
    },
    months,
  };
}
