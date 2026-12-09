/**
 * Formats a number to Indian Rupee (₹) currency with Indian number grouping
 * Example: 125000 -> "₹1,25,000.00"
 */
export const formatINR = (amount = 0) => {
  const num = Number(amount) || 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
};

export const formatAdminDate = (value, withTime = false) => {
  if (!value) return 'Never';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  }).format(date);
};

const parseValidDate = (value) => {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' && !value.trim()) return null;
  if (!(value instanceof Date) && typeof value !== 'string' && typeof value !== 'number') {
    return null;
  }
  if (typeof value === 'number' && !Number.isFinite(value)) return null;
  const parsed = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

export const formatTransactionDate = (
  primaryDate,
  fallbackDate = null,
  fallbackLabel = 'Date unavailable'
) => {
  const validDate = parseValidDate(primaryDate) || parseValidDate(fallbackDate);
  if (!validDate) return fallbackLabel;
  return validDate.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
};

/**
 * Compact Indian currency formatting for charts/axes
 * Example: 150000 -> "₹1.5L", 25000 -> "₹25k"
 */
export const formatCompactINR = (amount = 0) => {
  const num = Number(amount) || 0;
  if (Math.abs(num) >= 10000000) {
    return `₹${(num / 10000000).toFixed(1)}Cr`;
  }
  if (Math.abs(num) >= 100000) {
    return `₹${(num / 100000).toFixed(1)}L`;
  }
  if (Math.abs(num) >= 1000) {
    return `₹${(num / 1000).toFixed(0)}k`;
  }
  return `₹${num}`;
};

/**
 * Light Glassmorphism Theme: Payment method badge styling
 * Provides refined translucent light pills with subtle semantic borders
 */
export const getPaymentBadge = (method = 'Other') => {
  if (method.includes('PhonePe')) {
    return 'bg-[#F5F3FF] text-[#6D28D9] border-[#DDD6FE]';
  }
  if (method.includes('Paytm')) {
    return 'bg-[#F0F9FF] text-[#0369A1] border-[#BAE6FD]';
  }
  if (method.includes('Google Pay')) {
    return 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]';
  }
  if (method.includes('UPI')) {
    return 'bg-[#EEF2FF] text-[#4338CA] border-[#C7D2FE]';
  }
  if (method === 'Cash') {
    return 'bg-[#ECFDF5] text-[#1E8E5A] border-[#A7F3D0]';
  }
  if (method.includes('Card')) {
    return 'bg-[#FFF5EB] text-[#C85D1A] border-[#F2A65A]/40';
  }
  if (method.includes('Bank') || method.includes('Net Banking')) {
    return 'bg-[#F0FDFA] text-[#0F766E] border-[#99F6E4]';
  }
  return 'bg-[#F1EEE8] text-[#5C6672] border-[#263238]/10';
};

export const EXPENSE_CATEGORIES = [
  'Food & Dining',
  'Groceries',
  'Shopping',
  'Travel & Transport',
  'Bills & Utilities',
  'Rent',
  'Healthcare',
  'Education',
  'Entertainment',
  'Personal Care',
  'Other',
];

export const PAYMENT_METHODS = [
  'Cash',
  'UPI - Paytm',
  'UPI - PhonePe',
  'UPI - Google Pay',
  'Other UPI',
  'Debit Card',
  'Credit Card',
  'Bank Transfer',
  'Net Banking',
  'Wallet',
  'Other',
];

export const INCOME_CATEGORIES = [
  'Salary & Wages',
  'Freelance & Consulting',
  'Investments & Dividends',
  'Business Revenue',
  'Gifts & Bonuses',
  'Other Income',
];
