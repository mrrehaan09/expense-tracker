import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  PAYMENT_METHODS,
} from './formatters.js';

export const getTodayDateStr = () => new Date().toISOString().split('T')[0];

/**
 * Computes the initial (or reset) form state for AddTransactionModal.
 * - When `editingTransaction` is provided, prepopulates all fields cleanly.
 * - Otherwise, returns a clean default Expense form state.
 */
export function getInitialTransactionFormState({
  editingTransaction = null,
  defaultGroupId = '',
  todayStr = getTodayDateStr(),
} = {}) {
  if (editingTransaction) {
    const type = editingTransaction.type === 'income' ? 'income' : 'expense';
    const categories = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    const rawDate = editingTransaction.date || editingTransaction.createdAt;
    const formattedDate =
      typeof rawDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(rawDate)
        ? rawDate.slice(0, 10)
        : rawDate instanceof Date && !isNaN(rawDate.getTime())
        ? rawDate.toISOString().split('T')[0]
        : todayStr;

    const groupId =
      editingTransaction.group && typeof editingTransaction.group === 'object'
        ? editingTransaction.group._id || ''
        : editingTransaction.group || '';

    return {
      type,
      title: editingTransaction.title || '',
      amount:
        editingTransaction.amount !== undefined && editingTransaction.amount !== null
          ? String(editingTransaction.amount)
          : '',
      category: editingTransaction.category || categories[0],
      paymentMethod: editingTransaction.paymentMethod || PAYMENT_METHODS[0],
      date: formattedDate,
      note: editingTransaction.note || '',
      selectedGroup: groupId,
      tags: Array.isArray(editingTransaction.tags) ? [...editingTransaction.tags] : [],
    };
  }

  return {
    type: 'expense',
    title: '',
    amount: '',
    category: EXPENSE_CATEGORIES[0],
    paymentMethod: PAYMENT_METHODS[0],
    date: todayStr,
    note: '',
    selectedGroup: defaultGroupId || '',
    tags: [],
  };
}
