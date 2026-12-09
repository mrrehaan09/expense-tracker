export function buildDeleteGroupDialogCopy(group) {
  const titleText = group?.title?.trim() || 'this group';
  const count = Number(group?.transactionCount) || 0;
  const txWord = count === 1 ? 'transaction' : 'transactions';

  return {
    title: `Delete "${titleText}"?`,
    description: `All ${count} associated ${txWord} will be preserved and automatically moved to your Personal Expenses (ungrouped).`,
    confirmLabel: 'Delete Group',
  };
}

export function buildDeleteTransactionDialogCopy(tx, formatAmount) {
  const titleText = tx?.title?.trim() || 'this transaction';
  const amountText =
    typeof formatAmount === 'function' && tx?.amount !== undefined
      ? ` (${formatAmount(tx.amount)})`
      : '';

  return {
    title: `Delete "${titleText}"?`,
    description: `This will permanently remove "${titleText}"${amountText} from your ledger. This action cannot be undone.`,
    confirmLabel: 'Delete Transaction',
  };
}

export function extractMutationErrorMessage(resultOrError, fallbackMessage) {
  if (typeof resultOrError?.message === 'string' && resultOrError.message.trim()) {
    return resultOrError.message.trim();
  }
  return fallbackMessage;
}

export function resolveGroupsViewState({ loading, error, groupCount }) {
  if (loading && groupCount === 0) return 'loading';
  if (error && groupCount === 0) return 'error';
  if (groupCount === 0) return 'empty';
  return 'ready';
}
