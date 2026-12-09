import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDeleteGroupDialogCopy,
  buildDeleteTransactionDialogCopy,
  extractMutationErrorMessage,
  resolveGroupsViewState,
} from '../src/utils/groupDialogHelpers.js';

test('buildDeleteGroupDialogCopy identifies group and explains transaction preservation', () => {
  const copy = buildDeleteGroupDialogCopy({ title: 'Goa Trip', transactionCount: 3 });
  assert.equal(copy.title, 'Delete "Goa Trip"?');
  assert.match(copy.description, /3 associated transactions/);
  assert.match(copy.description, /Personal Expenses \(ungrouped\)/);
  assert.equal(copy.confirmLabel, 'Delete Group');
});

test('buildDeleteGroupDialogCopy handles singular transaction count and missing title', () => {
  const copy = buildDeleteGroupDialogCopy({ transactionCount: 1 });
  assert.equal(copy.title, 'Delete "this group"?');
  assert.match(copy.description, /1 associated transaction /);
});

test('buildDeleteTransactionDialogCopy identifies transaction title and formatted amount', () => {
  const copy = buildDeleteTransactionDialogCopy(
    { title: 'Dinner', amount: 450 },
    (n) => `₹${n}`
  );
  assert.equal(copy.title, 'Delete "Dinner"?');
  assert.match(copy.description, /"Dinner" \(₹450\)/);
  assert.equal(copy.confirmLabel, 'Delete Transaction');
});

test('extractMutationErrorMessage returns trimmed message or fallback', () => {
  assert.equal(extractMutationErrorMessage({ message: '  Network timeout  ' }, 'Fallback'), 'Network timeout');
  assert.equal(extractMutationErrorMessage({}, 'Fallback'), 'Fallback');
  assert.equal(extractMutationErrorMessage(null, 'Fallback'), 'Fallback');
});

test('resolveGroupsViewState distinguishes loading, initial error, empty, and ready states', () => {
  assert.equal(resolveGroupsViewState({ loading: true, error: '', groupCount: 0 }), 'loading');
  assert.equal(resolveGroupsViewState({ loading: false, error: 'Network error', groupCount: 0 }), 'error');
  assert.equal(resolveGroupsViewState({ loading: false, error: '', groupCount: 0 }), 'empty');
  assert.equal(resolveGroupsViewState({ loading: true, error: '', groupCount: 2 }), 'ready');
  assert.equal(resolveGroupsViewState({ loading: false, error: 'Refresh failed', groupCount: 2 }), 'ready');
});
