import test from 'node:test';
import assert from 'node:assert/strict';
import { getInitialTransactionFormState } from '../src/utils/transactionFormState.js';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  PAYMENT_METHODS,
} from '../src/utils/formatters.js';

test('returns clean default state for new transaction / modal reset', () => {
  const state = getInitialTransactionFormState({
    editingTransaction: null,
    defaultGroupId: '',
    todayStr: '2026-12-01',
  });

  assert.equal(state.type, 'expense');
  assert.equal(state.title, '');
  assert.equal(state.amount, '');
  assert.equal(state.category, EXPENSE_CATEGORIES[0]);
  assert.equal(state.paymentMethod, PAYMENT_METHODS[0]);
  assert.equal(state.date, '2026-12-01');
  assert.equal(state.note, '');
  assert.equal(state.selectedGroup, '');
});

test('preserves defaultGroupId when resetting for a group-targeted create modal', () => {
  const state = getInitialTransactionFormState({
    editingTransaction: null,
    defaultGroupId: 'grp_123',
    todayStr: '2026-12-01',
  });

  assert.equal(state.selectedGroup, 'grp_123');
  assert.equal(state.title, '');
  assert.equal(state.amount, '');
});

test('prepopulates all fields cleanly when editing an existing Expense with populated group', () => {
  const state = getInitialTransactionFormState({
    editingTransaction: {
      _id: 'tx_1',
      type: 'expense',
      title: 'Team Lunch',
      amount: 1250.5,
      category: 'Food & Dining',
      paymentMethod: 'UPI - Google Pay',
      date: '2026-11-28T00:00:00.000Z',
      note: 'Split bill',
      group: { _id: 'grp_99', title: 'Office', color: '#E87935' },
    },
    todayStr: '2026-12-01',
  });

  assert.equal(state.type, 'expense');
  assert.equal(state.title, 'Team Lunch');
  assert.equal(state.amount, '1250.5');
  assert.equal(state.category, 'Food & Dining');
  assert.equal(state.paymentMethod, 'UPI - Google Pay');
  assert.equal(state.date, '2026-11-28');
  assert.equal(state.note, 'Split bill');
  assert.equal(state.selectedGroup, 'grp_99');
});

test('prepopulates all fields cleanly when editing an Income without group', () => {
  const state = getInitialTransactionFormState({
    editingTransaction: {
      _id: 'tx_2',
      type: 'income',
      title: 'Freelance Retainer',
      amount: 45000,
      category: INCOME_CATEGORIES[1],
      paymentMethod: 'Bank Transfer / NEFT',
      date: '2026-12-01T10:30:00.000Z',
      note: '',
      group: null,
    },
    todayStr: '2026-12-01',
  });

  assert.equal(state.type, 'income');
  assert.equal(state.title, 'Freelance Retainer');
  assert.equal(state.amount, '45000');
  assert.equal(state.category, INCOME_CATEGORIES[1]);
  assert.equal(state.paymentMethod, 'Bank Transfer / NEFT');
  assert.equal(state.date, '2026-12-01');
  assert.equal(state.note, '');
  assert.equal(state.selectedGroup, '');
});

test('reopening modal after edit with editingTransaction=null clears stale fields', () => {
  const edited = getInitialTransactionFormState({
    editingTransaction: {
      _id: 'tx_3',
      type: 'income',
      title: 'Stale Title',
      amount: 999,
      category: 'Salary & Wages',
      paymentMethod: 'Cash',
      date: '2026-11-15T00:00:00.000Z',
      note: 'Stale note',
      group: 'grp_old',
    },
    todayStr: '2026-12-01',
  });
  assert.equal(edited.title, 'Stale Title');

  const reopened = getInitialTransactionFormState({
    editingTransaction: null,
    defaultGroupId: '',
    todayStr: '2026-12-01',
  });
  assert.equal(reopened.type, 'expense');
  assert.equal(reopened.title, '');
  assert.equal(reopened.amount, '');
  assert.equal(reopened.note, '');
  assert.equal(reopened.selectedGroup, '');
  assert.equal(reopened.date, '2026-12-01');
});
