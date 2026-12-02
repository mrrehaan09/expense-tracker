/**
 * Pure chart data transformation helpers for Financial Analytics views.
 * Keeps calculations deterministic and aligned with backend ledger summaries.
 */

export function calculateSavingsRate(totalIncome, totalExpense) {
  const income = Number(totalIncome) || 0;
  const expense = Number(totalExpense) || 0;
  if (income <= 0) return 0;
  return Math.max(0, Math.round(((income - expense) / income) * 100));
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
