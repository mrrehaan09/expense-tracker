export const SUGGESTED_TAGS = [
  'Office',
  'Vacation',
  'Emergency',
  'Personal',
  'Reimbursement',
  'Subscription',
  'Family',
  'Business',
];

export const MAX_TAGS_PER_TRANSACTION = 10;
export const MAX_TAG_LENGTH = 24;

export const DATE_PRESETS = [
  { key: 'all', label: 'All Time' },
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: 'last_7_days', label: 'Last 7 Days' },
  { key: 'last_30_days', label: 'Last 30 Days' },
  { key: 'this_week', label: 'This Week' },
  { key: 'last_week', label: 'Last Week' },
  { key: 'this_month', label: 'This Month' },
  { key: 'last_month', label: 'Last Month' },
  { key: 'last_3_months', label: 'Last 3 Months' },
  { key: 'last_6_months', label: 'Last 6 Months' },
  { key: 'this_year', label: 'This Year' },
  { key: 'last_year', label: 'Last Year' },
  { key: 'custom', label: 'Custom Range' },
];

export function formatLocalYYYYMMDD(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Computes startDate / endDate (local calendar YYYY-MM-DD) for all 13 quick presets + custom.
 * Week boundaries: Monday -> Sunday.
 * Month/Year boundaries: exact calendar months/years.
 */
export function getExplorerPresetRange(presetKey, referenceDate = new Date()) {
  const now = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
  const todayStr = formatLocalYYYYMMDD(now);

  switch (presetKey) {
    case 'today':
      return { startDate: todayStr, endDate: todayStr, label: 'Today' };

    case 'yesterday': {
      const yest = new Date(now);
      yest.setDate(yest.getDate() - 1);
      const yStr = formatLocalYYYYMMDD(yest);
      return { startDate: yStr, endDate: yStr, label: 'Yesterday' };
    }

    case 'last_7_days': {
      const start = new Date(now);
      start.setDate(start.getDate() - 6);
      return { startDate: formatLocalYYYYMMDD(start), endDate: todayStr, label: 'Last 7 Days' };
    }

    case 'last_30_days': {
      const start = new Date(now);
      start.setDate(start.getDate() - 29);
      return { startDate: formatLocalYYYYMMDD(start), endDate: todayStr, label: 'Last 30 Days' };
    }

    case 'this_week': {
      const day = now.getDay();
      const diffToMonday = day === 0 ? 6 : day - 1;
      const monday = new Date(now);
      monday.setDate(monday.getDate() - diffToMonday);
      const sunday = new Date(monday);
      sunday.setDate(sunday.getDate() + 6);
      return {
        startDate: formatLocalYYYYMMDD(monday),
        endDate: formatLocalYYYYMMDD(sunday),
        label: 'This Week',
      };
    }

    case 'last_week': {
      const day = now.getDay();
      const diffToMonday = day === 0 ? 6 : day - 1;
      const thisMonday = new Date(now);
      thisMonday.setDate(thisMonday.getDate() - diffToMonday);
      const lastMonday = new Date(thisMonday);
      lastMonday.setDate(lastMonday.getDate() - 7);
      const lastSunday = new Date(lastMonday);
      lastSunday.setDate(lastSunday.getDate() + 6);
      return {
        startDate: formatLocalYYYYMMDD(lastMonday),
        endDate: formatLocalYYYYMMDD(lastSunday),
        label: 'Last Week',
      };
    }

    case 'this_month': {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      return {
        startDate: formatLocalYYYYMMDD(start),
        endDate: formatLocalYYYYMMDD(end),
        label: 'This Month',
      };
    }

    case 'last_month': {
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const end = new Date(now.getFullYear(), now.getMonth(), 0);
      return {
        startDate: formatLocalYYYYMMDD(start),
        endDate: formatLocalYYYYMMDD(end),
        label: 'Last Month',
      };
    }

    case 'last_3_months': {
      const start = new Date(now.getFullYear(), now.getMonth() - 2, 1);
      return {
        startDate: formatLocalYYYYMMDD(start),
        endDate: todayStr,
        label: 'Last 3 Months',
      };
    }

    case 'last_6_months': {
      const start = new Date(now.getFullYear(), now.getMonth() - 5, 1);
      return {
        startDate: formatLocalYYYYMMDD(start),
        endDate: todayStr,
        label: 'Last 6 Months',
      };
    }

    case 'this_year': {
      const start = new Date(now.getFullYear(), 0, 1);
      const end = new Date(now.getFullYear(), 11, 31);
      return {
        startDate: formatLocalYYYYMMDD(start),
        endDate: formatLocalYYYYMMDD(end),
        label: 'This Year',
      };
    }

    case 'last_year': {
      const start = new Date(now.getFullYear() - 1, 0, 1);
      const end = new Date(now.getFullYear() - 1, 11, 31);
      return {
        startDate: formatLocalYYYYMMDD(start),
        endDate: formatLocalYYYYMMDD(end),
        label: 'Last Year',
      };
    }

    case 'all':
    default:
      return { startDate: '', endDate: '', label: 'All Time' };
  }
}

export function validateTagCandidate(rawTag, existingTags = []) {
  const trimmed = String(rawTag || '').trim().replace(/\s+/g, ' ');
  if (!trimmed) {
    return { valid: false, error: 'Tag cannot be empty' };
  }
  if (trimmed.length > MAX_TAG_LENGTH) {
    return { valid: false, error: `Tag must be ${MAX_TAG_LENGTH} characters or fewer` };
  }
  if (existingTags.length >= MAX_TAGS_PER_TRANSACTION) {
    return {
      valid: false,
      error: `Maximum of ${MAX_TAGS_PER_TRANSACTION} tags allowed per transaction`,
    };
  }
  const lower = trimmed.toLowerCase();
  if (existingTags.some((t) => t.toLowerCase() === lower)) {
    return { valid: false, error: `"${trimmed}" is already added` };
  }
  return { valid: true, tag: trimmed };
}

export function escapeCsvField(value) {
  const str = value === undefined || value === null ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildTransactionsCsv(transactions = []) {
  const headers = [
    'Date',
    'Title',
    'Description',
    'Type',
    'Category',
    'Group',
    'Tags',
    'Payment Method',
    'Amount',
    'Notes',
  ];

  const rows = transactions.map((tx) => {
    const rawDate = tx.date || tx.createdAt;
    const d = rawDate ? new Date(rawDate).toISOString().slice(0, 10) : '';
    const groupLabel = tx.group?.title || 'Personal Transaction';
    const tagsLabel = Array.isArray(tx.tags) ? tx.tags.join('; ') : '';
    const noteText = tx.note || '';
    return [
      d,
      tx.title || '',
      tx.description || noteText,
      tx.type === 'income' ? 'Income' : 'Expense',
      tx.category || 'Other',
      groupLabel,
      tagsLabel,
      tx.paymentMethod || 'Other',
      Number(tx.amount || 0).toFixed(2),
      noteText,
    ]
      .map(escapeCsvField)
      .join(',');
  });

  return `\uFEFF${headers.join(',')}\r\n${rows.join('\r\n')}`;
}

export const DEFAULT_EXPLORER_FILTERS = {
  search: '',
  datePreset: 'all',
  startDate: '',
  endDate: '',
  type: 'all',
  category: 'all',
  group: 'all',
  paymentMethod: 'all',
  tags: [],
  minAmount: '',
  maxAmount: '',
};

export function createEmptyExplorerFilters() {
  return { ...DEFAULT_EXPLORER_FILTERS, tags: [] };
}

export function validateExplorerFilters(filters = {}) {
  const { startDate = '', endDate = '', minAmount = '', maxAmount = '' } = filters;
  if (startDate && endDate && endDate < startDate) {
    return 'End Date cannot be earlier than Start Date.';
  }
  if (minAmount !== '' && (Number.isNaN(Number(minAmount)) || Number(minAmount) < 0)) {
    return 'Minimum amount cannot be negative.';
  }
  if (maxAmount !== '' && (Number.isNaN(Number(maxAmount)) || Number(maxAmount) < 0)) {
    return 'Maximum amount cannot be negative.';
  }
  if (minAmount !== '' && maxAmount !== '' && Number(maxAmount) < Number(minAmount)) {
    return 'Maximum amount cannot be smaller than Minimum amount.';
  }
  return '';
}

export function countActiveExplorerFilters(filters = {}) {
  let count = 0;
  if (String(filters.search || '').trim()) count++;
  if (filters.type && filters.type !== 'all') count++;
  if (filters.category && filters.category !== 'all') count++;
  if (filters.group && filters.group !== 'all') count++;
  if (filters.paymentMethod && filters.paymentMethod !== 'all') count++;
  if (Array.isArray(filters.tags) && filters.tags.length > 0) count++;
  if (filters.startDate || filters.endDate) count++;
  if (filters.minAmount !== '' && filters.minAmount !== undefined) count++;
  else if (filters.maxAmount !== '' && filters.maxAmount !== undefined) count++;
  return count;
}

export function areExplorerFiltersEqual(a = {}, b = {}) {
  const tagsA = Array.isArray(a.tags) ? a.tags.join('\u0000') : '';
  const tagsB = Array.isArray(b.tags) ? b.tags.join('\u0000') : '';
  return (
    String(a.search || '') === String(b.search || '') &&
    (a.datePreset || 'all') === (b.datePreset || 'all') &&
    (a.startDate || '') === (b.startDate || '') &&
    (a.endDate || '') === (b.endDate || '') &&
    (a.type || 'all') === (b.type || 'all') &&
    (a.category || 'all') === (b.category || 'all') &&
    (a.group || 'all') === (b.group || 'all') &&
    (a.paymentMethod || 'all') === (b.paymentMethod || 'all') &&
    String(a.minAmount ?? '') === String(b.minAmount ?? '') &&
    String(a.maxAmount ?? '') === String(b.maxAmount ?? '') &&
    tagsA === tagsB
  );
}

export function downloadTransactionsCsv(transactions = [], filenameSlug = '') {
  const csv = buildTransactionsCsv(transactions);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const dateTag = formatLocalYYYYMMDD(new Date());
  const safeSlug = filenameSlug ? `_${filenameSlug.replace(/[^a-zA-Z0-9_-]+/g, '_')}` : '';
  link.href = url;
  link.setAttribute('download', `FinTrack_Transactions${safeSlug}_${dateTag}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
