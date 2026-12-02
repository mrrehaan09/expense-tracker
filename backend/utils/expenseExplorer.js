import mongoose from 'mongoose';

export const MAX_TAGS_PER_TRANSACTION = 10;
export const MAX_TAG_LENGTH = 24;
export const MAX_EXPORT_LIMIT = 5000;

export function escapeRegex(value = '') {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Validates and normalizes custom transaction tags.
 * - Accepts array of strings (or comma-separated string).
 * - Trims whitespace, deduplicates case-insensitively, enforces max length & max count.
 */
export function normalizeTags(rawTags) {
  if (rawTags === undefined || rawTags === null) {
    return { valid: true, tags: [] };
  }

  let list;
  if (Array.isArray(rawTags)) {
    list = rawTags;
  } else if (typeof rawTags === 'string') {
    list = rawTags.trim() ? rawTags.split(',') : [];
  } else {
    return { valid: false, tags: [], error: 'Tags must be an array of strings' };
  }

  const normalized = [];
  const seenLower = new Set();

  for (const item of list) {
    if (typeof item !== 'string') {
      return { valid: false, tags: [], error: 'Each tag must be a string' };
    }
    const trimmed = item.trim().replace(/\s+/g, ' ');
    if (!trimmed) continue;

    if (trimmed.length > MAX_TAG_LENGTH) {
      return {
        valid: false,
        tags: [],
        error: `Each tag must be ${MAX_TAG_LENGTH} characters or fewer`,
      };
    }

    const lower = trimmed.toLowerCase();
    if (!seenLower.has(lower)) {
      seenLower.add(lower);
      normalized.push(trimmed);
    }

    if (normalized.length > MAX_TAGS_PER_TRANSACTION) {
      return {
        valid: false,
        tags: [],
        error: `A maximum of ${MAX_TAGS_PER_TRANSACTION} tags is allowed per transaction`,
      };
    }
  }

  return { valid: true, tags: normalized };
}

/**
 * Parses a strict YYYY-MM-DD local calendar date into a UTC Date boundary.
 * Rejects invalid calendar dates (e.g. 2025-02-29, 2026-04-31).
 */
export function parseCalendarDate(dateStr, isEndOfDay = false, tzOffsetMinutes = 0) {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim())) {
    return null;
  }
  const [y, m, d] = dateStr.trim().split('-').map(Number);
  const check = new Date(Date.UTC(y, m - 1, d));
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== m - 1 ||
    check.getUTCDate() !== d
  ) {
    return null;
  }

  const offsetMs = Number.isFinite(tzOffsetMinutes) ? tzOffsetMinutes * 60 * 1000 : 0;
  const utcMs = isEndOfDay
    ? Date.UTC(y, m - 1, d, 23, 59, 59, 999) + offsetMs
    : Date.UTC(y, m - 1, d, 0, 0, 0, 0) + offsetMs;

  return new Date(utcMs);
}

/**
 * Builds a safe, user-scoped MongoDB query object from Smart Transaction Explorer params.
 */
export function buildExplorerQuery(userId, query = {}) {
  const userObjectId =
    typeof userId === 'string' ? new mongoose.Types.ObjectId(userId) : userId;

  const filter = { user: userObjectId };

  // 1. Search across title, note, tags (and description if present)
  if (typeof query.search === 'string' && query.search.trim()) {
    const safeRegex = new RegExp(escapeRegex(query.search.trim()), 'i');
    filter.$or = [
      { title: safeRegex },
      { note: safeRegex },
      { description: safeRegex },
      { tags: safeRegex },
    ];
  }

  // 2. Transaction Type
  if (query.type && query.type !== 'all') {
    if (query.type !== 'income' && query.type !== 'expense') {
      return { valid: false, error: 'Invalid transaction type filter' };
    }
    filter.type = query.type;
  }

  // 3. Category (exact match, preserves legacy categories)
  if (typeof query.category === 'string' && query.category.trim() && query.category !== 'all') {
    filter.category = query.category.trim();
  }

  // 4. Payment Method
  if (
    typeof query.paymentMethod === 'string' &&
    query.paymentMethod.trim() &&
    query.paymentMethod !== 'all'
  ) {
    filter.paymentMethod = query.paymentMethod.trim();
  }

  // 5. Group or Personal Transaction (group === null)
  if (query.group && query.group !== 'all') {
    if (query.group === 'personal') {
      filter.group = null;
    } else if (mongoose.Types.ObjectId.isValid(query.group)) {
      filter.group = new mongoose.Types.ObjectId(query.group);
    } else {
      return { valid: false, error: 'Invalid group filter ID' };
    }
  }

  // 6. Tags (supports comma-separated string or array; case-insensitive match)
  if (query.tags !== undefined && query.tags !== '') {
    const rawList = Array.isArray(query.tags)
      ? query.tags
      : String(query.tags).split(',');
    const cleanTags = rawList
      .map((t) => String(t).trim())
      .filter(Boolean)
      .slice(0, 20);

    if (cleanTags.length > 0) {
      filter.tags = {
        $in: cleanTags.map((t) => new RegExp(`^${escapeRegex(t)}$`, 'i')),
      };
    }
  }

  // 7. Date Range (Start Date & End Date using local calendar semantics)
  let tzOffset = 0;
  if (query.tzOffset !== undefined && query.tzOffset !== '') {
    const parsedTz = Number(query.tzOffset);
    if (!Number.isFinite(parsedTz) || parsedTz < -840 || parsedTz > 840) {
      return { valid: false, error: 'Invalid timezone offset' };
    }
    tzOffset = parsedTz;
  }

  let startBound = null;
  let endBound = null;

  if (query.startDate && String(query.startDate).trim()) {
    startBound = parseCalendarDate(String(query.startDate), false, tzOffset);
    if (!startBound) {
      return { valid: false, error: 'Invalid startDate format (expected YYYY-MM-DD)' };
    }
  }

  if (query.endDate && String(query.endDate).trim()) {
    endBound = parseCalendarDate(String(query.endDate), true, tzOffset);
    if (!endBound) {
      return { valid: false, error: 'Invalid endDate format (expected YYYY-MM-DD)' };
    }
  }

  if (startBound && endBound && endBound.getTime() < startBound.getTime()) {
    return { valid: false, error: 'End Date cannot be earlier than Start Date' };
  }

  if (startBound || endBound) {
    filter.date = {};
    if (startBound) filter.date.$gte = startBound;
    if (endBound) filter.date.$lte = endBound;
  }

  // 8. Minimum & Maximum Amount
  let minAmt = null;
  let maxAmt = null;

  if (query.minAmount !== undefined && String(query.minAmount).trim() !== '') {
    minAmt = Number(query.minAmount);
    if (!Number.isFinite(minAmt) || minAmt < 0) {
      return { valid: false, error: 'Minimum amount must be a non-negative number' };
    }
  }

  if (query.maxAmount !== undefined && String(query.maxAmount).trim() !== '') {
    maxAmt = Number(query.maxAmount);
    if (!Number.isFinite(maxAmt) || maxAmt < 0) {
      return { valid: false, error: 'Maximum amount must be a non-negative number' };
    }
  }

  if (minAmt !== null && maxAmt !== null && maxAmt < minAmt) {
    return { valid: false, error: 'Maximum amount cannot be smaller than Minimum amount' };
  }

  if (minAmt !== null || maxAmt !== null) {
    filter.amount = {};
    if (minAmt !== null) filter.amount.$gte = minAmt;
    if (maxAmt !== null) filter.amount.$lte = maxAmt;
  }

  return { valid: true, filter };
}

export function getSortSpec(sortKey = 'newest') {
  switch (sortKey) {
    case 'oldest':
      return { date: 1, createdAt: 1 };
    case 'highest':
      return { amount: -1, date: -1, createdAt: -1 };
    case 'lowest':
      return { amount: 1, date: -1, createdAt: -1 };
    case 'newest':
    default:
      return { date: -1, createdAt: -1 };
  }
}
