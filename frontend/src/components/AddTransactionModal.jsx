import { useState, useEffect, useCallback } from 'react';
import api from '../api/axiosInstance';
import {
  X,
  Plus,
  Pencil,
  AlertCircle,
  IndianRupee,
  Tag,
  CreditCard,
  Calendar,
  FileText,
  Users,
  Check,
  ChevronDown,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  EXPENSE_CATEGORIES,
  PAYMENT_METHODS,
  INCOME_CATEGORIES,
} from '../utils/formatters';
import { useExpenses } from '../context/ExpenseContext';
import {
  getInitialTransactionFormState,
  getTodayDateStr,
} from '../utils/transactionFormState';
import {
  SUGGESTED_TAGS,
  MAX_TAGS_PER_TRANSACTION,
  validateTagCandidate,
} from '../utils/explorerHelpers';

const PRESET_COLORS = [
  '#E87935', // Orange
  '#6366f1', // Indigo
  '#0ea5e9', // Sky
  '#10b981', // Emerald
  '#f59e0b', // Amber
  '#ec4899', // Pink
  '#8b5cf6', // Purple
  '#f43f5e', // Rose
  '#14b8a6', // Teal
];

export default function AddTransactionModal({
  isOpen,
  onClose,
  onSuccess,
  defaultGroupId = '',
  editingTransaction = null,
}) {
  const { groups = [], createGroup, updateTransaction } = useExpenses();
  const isEditing = Boolean(editingTransaction?._id);

  const initialState = getInitialTransactionFormState({
    editingTransaction,
    defaultGroupId,
    todayStr: getTodayDateStr(),
  });

  const [type, setType] = useState(initialState.type);
  const [title, setTitle] = useState(initialState.title);
  const [amount, setAmount] = useState(initialState.amount);
  const [category, setCategory] = useState(initialState.category);
  const [paymentMethod, setPaymentMethod] = useState(initialState.paymentMethod);
  const [date, setDate] = useState(initialState.date);
  const [note, setNote] = useState(initialState.note);
  const [selectedGroup, setSelectedGroup] = useState(initialState.selectedGroup);
  const [tags, setTags] = useState(initialState.tags);
  const [tagInput, setTagInput] = useState('');
  const [tagError, setTagError] = useState('');

  // Inline group creation state
  const [showInlineGroupCreate, setShowInlineGroupCreate] = useState(false);
  const [newGroupTitle, setNewGroupTitle] = useState('');
  const [newGroupColor, setNewGroupColor] = useState(PRESET_COLORS[0]);
  const [groupCreateLoading, setGroupCreateLoading] = useState(false);
  const [groupCreateError, setGroupCreateError] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const resetFormState = useCallback(
    (txToLoad = null) => {
      const next = getInitialTransactionFormState({
        editingTransaction: txToLoad,
        defaultGroupId,
        todayStr: getTodayDateStr(),
      });
      setType(next.type);
      setTitle(next.title);
      setAmount(next.amount);
      setCategory(next.category);
      setPaymentMethod(next.paymentMethod);
      setDate(next.date);
      setNote(next.note);
      setSelectedGroup(next.selectedGroup);
      setTags(next.tags || []);
      setTagInput('');
      setTagError('');
      setShowInlineGroupCreate(false);
      setNewGroupTitle('');
      setNewGroupColor(PRESET_COLORS[0]);
      setGroupCreateError('');
      setError('');
    },
    [defaultGroupId]
  );

  useEffect(() => {
    if (isOpen) {
      resetFormState(editingTransaction);
    }
  }, [isOpen, editingTransaction, resetFormState]);

  const handleClose = useCallback(() => {
    if (loading) return;
    resetFormState(null);
    onClose();
  }, [loading, resetFormState, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !loading) {
        handleClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, loading, handleClose]);

  if (!isOpen) return null;

  const handleTypeChange = (newType) => {
    setType(newType);
    const nextCategories =
      newType === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;
    if (!nextCategories.includes(category)) {
      setCategory(nextCategories[0]);
    }
  };

  const handleInlineCreateGroup = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    setGroupCreateError('');

    if (!newGroupTitle.trim()) {
      setGroupCreateError('Please enter a group title');
      return;
    }

    setGroupCreateLoading(true);
    try {
      const res = await createGroup({
        title: newGroupTitle.trim(),
        color: newGroupColor,
      });

      if (res && res.success && res.group) {
        setSelectedGroup(res.group._id);
        setShowInlineGroupCreate(false);
        setNewGroupTitle('');
      } else {
        setGroupCreateError(res?.message || 'Failed to create group');
      }
    } catch (err) {
      setGroupCreateError(err.message || 'Error creating group');
    } finally {
      setGroupCreateLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!title.trim()) {
      return setError('Please enter a descriptive title for this transaction.');
    }

    const numAmount = parseFloat(amount);
    if (isNaN(numAmount) || numAmount <= 0) {
      return setError('Please enter a valid amount greater than ₹0.00.');
    }

    const payload = {
      title: title.trim(),
      amount: numAmount,
      type,
      category,
      paymentMethod,
      date: date || new Date().toISOString(),
      note: note.trim(),
      group: selectedGroup && selectedGroup !== '' ? selectedGroup : null,
      tags,
    };

    setLoading(true);
    try {
      if (isEditing) {
        const res = await updateTransaction(editingTransaction._id, payload);
        if (!res?.success) {
          setError(res?.message || 'Failed to update transaction. Please try again.');
          return;
        }
      } else {
        await api.post('/expenses', payload);
      }

      resetFormState(null);
      if (onSuccess) onSuccess();
      onClose();
    } catch (err) {
      setError(
        err.response?.data?.message ||
          `Failed to ${isEditing ? 'update' : 'record'} transaction. Please try again.`
      );
    } finally {
      setLoading(false);
    }
  };

  const handleAddTag = (candidate) => {
    setTagError('');
    const result = validateTagCandidate(candidate, tags);
    if (!result.valid) {
      setTagError(result.error);
      return;
    }
    setTags((prev) => [...prev, result.tag]);
    setTagInput('');
  };

  const handleRemoveTag = (tagToRemove) => {
    setTagError('');
    setTags((prev) => prev.filter((t) => t !== tagToRemove));
  };

  const baseCategories = type === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;
  const categories =
    category && !baseCategories.includes(category)
      ? [category, ...baseCategories]
      : baseCategories;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-tx-modal-title"
    >
      {/* Translucent Ambient Backdrop */}
      <div
        className="fixed inset-0 glass-dialog-backdrop transition-opacity"
        onClick={handleClose}
      />

      {/* Floating Liquid Glass Modal */}
      <div className="relative w-full max-w-lg glass-dialog rounded-3xl overflow-hidden z-10 animate-scale-in my-auto flex flex-col max-h-[calc(100dvh-1.5rem)] sm:max-h-[94vh]">
        {/* Layered Glass Header */}
        <div className="px-5 sm:px-6 py-3.5 glass-modal-header flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl glass-secondary flex items-center justify-center text-[#E87935] shadow-xs">
              {isEditing ? <Pencil className="w-4 h-4" /> : <Plus className="w-4.5 h-4.5" />}
            </div>
            <div>
              <h3
                id="add-tx-modal-title"
                className="font-bold text-sm sm:text-base text-[#1F2933] tracking-tight"
              >
                {isEditing ? 'Edit Transaction' : 'New Transaction'}
              </h3>
              <p className="text-[11px] font-medium text-[#525E6B]">
                {isEditing
                  ? 'Update details in Indian Rupees (₹ INR)'
                  : 'Record in Indian Rupees (₹ INR)'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={handleClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-xl glass-btn-secondary flex items-center justify-center text-[#525E6B] hover:text-[#1F2933] cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex flex-col min-h-0 flex-1">
          <div className="p-4 sm:p-5 space-y-3 sm:space-y-3.5 overflow-y-auto flex-1">
            {error && (
              <div className="p-3 bg-[#D94E5A]/15 border border-[#D94E5A]/30 text-[#B42333] text-xs font-semibold rounded-2xl flex items-center gap-2 backdrop-blur-sm">
                <AlertCircle className="w-4 h-4 shrink-0 text-[#D94E5A]" />
                <span>{error}</span>
              </div>
            )}

            {/* Glass Segmented Type Toggle */}
            <div>
              <label className="block text-[10.5px] font-bold text-[#525E6B] uppercase tracking-wider mb-1.5">
                Transaction Type
              </label>
              <div className="grid grid-cols-2 gap-1.5 p-1.5 glass-secondary rounded-2xl">
                <button
                  type="button"
                  onClick={() => handleTypeChange('expense')}
                  className={`py-2 px-3 text-xs font-bold rounded-xl transition-all duration-200 cursor-pointer flex items-center justify-center gap-1.5 ${type === 'expense'
                    ? 'bg-gradient-to-b from-[#EE5D6C] to-[#D94E5A] text-white border border-white/40 shadow-[0_6px_16px_-4px_rgba(217,78,90,0.45),inset_0_1px_0_rgba(255,255,255,0.45)]'
                    : 'text-[#525E6B] hover:text-[#1F2933] hover:bg-white/45 border border-transparent'
                    }`}
                >
                  <TrendingDown className="w-3.5 h-3.5" />
                  <span>Expense (-)</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleTypeChange('income')}
                  className={`py-2 px-3 text-xs font-bold rounded-xl transition-all duration-200 cursor-pointer flex items-center justify-center gap-1.5 ${type === 'income'
                    ? 'bg-gradient-to-b from-[#29A86D] to-[#1E8E5A] text-white border border-white/40 shadow-[0_6px_16px_-4px_rgba(30,142,90,0.45),inset_0_1px_0_rgba(255,255,255,0.45)]'
                    : 'text-[#525E6B] hover:text-[#1F2933] hover:bg-white/45 border border-transparent'
                    }`}
                >
                  <TrendingUp className="w-3.5 h-3.5" />
                  <span>Income (+)</span>
                </button>
              </div>
            </div>

            {/* Title & Amount Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-3.5">
              <div>
                <label
                  htmlFor="tx-title-input"
                  className="block text-xs font-bold text-[#1F2933] mb-1.5"
                >
                  Description / Title *
                </label>
                <input
                  id="tx-title-input"
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Groceries, Fuel, Rent"
                  className="w-full px-3.5 py-2 text-xs glass-input rounded-xl text-[#1F2933] placeholder-[#7B8490] font-medium"
                />
              </div>

              <div>
                <label
                  htmlFor="tx-amount-input"
                  className="text-xs font-bold text-[#1F2933] mb-1.5 flex items-center gap-1.5"
                >
                  <IndianRupee className="w-3.5 h-3.5 text-[#E87935]" />
                  <span>Amount (₹ INR) *</span>
                </label>
                <input
                  id="tx-amount-input"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3.5 py-2 text-xs glass-input rounded-xl font-bold text-[#1F2933] placeholder-[#7B8490] tabular-nums"
                />
              </div>
            </div>

            {/* Group Selector & Inline Group Creation */}
            <div className="p-3 glass-secondary rounded-2xl space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="tx-group-select"
                  className="text-xs font-bold text-[#1F2933] flex items-center gap-1.5"
                >
                  <Users className="w-3.5 h-3.5 text-[#E87935]" />
                  <span>Assign to Group (Optional)</span>
                </label>
                <button
                  type="button"
                  onClick={() => setShowInlineGroupCreate(!showInlineGroupCreate)}
                  className="text-[11px] font-bold text-[#C85D1A] hover:text-[#E87935] bg-white/55 hover:bg-white/80 border border-white/80 px-2.5 py-1 rounded-lg transition cursor-pointer flex items-center gap-1 shadow-2xs whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3 h-3" />
                  <span>{showInlineGroupCreate ? 'Cancel New Group' : 'New Group'}</span>
                </button>
              </div>

              <div className="relative">
                <select
                  id="tx-group-select"
                  value={selectedGroup}
                  onChange={(e) => setSelectedGroup(e.target.value)}
                  className="w-full appearance-none px-3.5 py-2 pr-9 text-xs glass-input rounded-xl text-[#1F2933] font-medium cursor-pointer"
                >
                  <option value="">Personal Transaction (No Group)</option>
                  {groups.map((grp) => (
                    <option key={grp._id} value={grp._id}>
                      {grp.title} {grp.color ? `(${grp.color})` : ''}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="w-4 h-4 text-[#7B8490] pointer-events-none absolute right-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
              </div>

              {/* Inline New Group Box */}
              {showInlineGroupCreate && (
                <div className="mt-2 p-3 glass-primary rounded-xl space-y-2.5 animate-fade-in">
                  <div className="text-[11px] font-bold text-[#C85D1A]">
                    Quick Group Creation
                  </div>

                  {groupCreateError && (
                    <div className="text-[11px] text-[#B42333] bg-[#D94E5A]/15 p-2 rounded-lg border border-[#D94E5A]/30 font-medium">
                      {groupCreateError}
                    </div>
                  )}

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newGroupTitle}
                      onChange={(e) => setNewGroupTitle(e.target.value)}
                      placeholder="Group title (e.g. Goa Trip, Birthday)"
                      aria-label="New group title"
                      className="flex-1 px-3 py-2 text-xs glass-input rounded-xl text-[#1F2933] placeholder-[#7B8490]"
                    />
                    <button
                      type="button"
                      onClick={handleInlineCreateGroup}
                      disabled={groupCreateLoading || !newGroupTitle.trim()}
                      className="px-3.5 py-2 glass-btn-primary text-xs font-bold rounded-xl disabled:opacity-50 cursor-pointer shrink-0"
                    >
                      {groupCreateLoading ? 'Creating...' : 'Create'}
                    </button>
                  </div>

                  {/* Color Selector */}
                  <div>
                    <span className="block text-[10px] font-semibold text-[#525E6B] mb-1.5">
                      Group Color Theme:
                    </span>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {PRESET_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setNewGroupColor(c)}
                          aria-label={`Select color ${c}`}
                          className={`w-5 h-5 rounded-full transition-transform cursor-pointer flex items-center justify-center ${newGroupColor === c
                            ? 'scale-125 ring-2 ring-[#E87935] ring-offset-1 ring-offset-white/80'
                            : 'hover:scale-110'
                            }`}
                          style={{ backgroundColor: c }}
                        >
                          {newGroupColor === c && <Check className="w-3 h-3 text-white" />}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Category & Payment Method Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-3.5">
              <div>
                <label
                  htmlFor="tx-category-select"
                  className="text-xs font-bold text-[#1F2933] mb-1.5 flex items-center gap-1.5"
                >
                  <Tag className="w-3.5 h-3.5 text-[#E87935]" />
                  <span>Category *</span>
                </label>
                <div className="relative">
                  <select
                    id="tx-category-select"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full appearance-none px-3.5 py-2 pr-9 text-xs glass-input rounded-xl text-[#1F2933] font-medium cursor-pointer"
                  >
                    {categories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    className="w-4 h-4 text-[#7B8490] pointer-events-none absolute right-3 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="tx-payment-select"
                  className="text-xs font-bold text-[#1F2933] mb-1.5 flex items-center gap-1.5"
                >
                  <CreditCard className="w-3.5 h-3.5 text-[#E87935]" />
                  <span>Payment Method *</span>
                </label>
                <div className="relative">
                  <select
                    id="tx-payment-select"
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="w-full appearance-none px-3.5 py-2 pr-9 text-xs glass-input rounded-xl text-[#1F2933] font-medium cursor-pointer"
                  >
                    {PAYMENT_METHODS.map((method) => (
                      <option key={method} value={method}>
                        {method}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    className="w-4 h-4 text-[#7B8490] pointer-events-none absolute right-3 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                </div>
              </div>
            </div>

            {/* Date & Note Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-3.5">
              <div>
                <label
                  htmlFor="tx-date-input"
                  className="text-xs font-bold text-[#1F2933] mb-1.5 flex items-center gap-1.5"
                >
                  <Calendar className="w-3.5 h-3.5 text-[#E87935]" />
                  <span>Transaction Date</span>
                </label>
                <input
                  id="tx-date-input"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs glass-input rounded-xl text-[#1F2933] font-medium [color-scheme:light]"
                />
              </div>

              <div>
                <label
                  htmlFor="tx-note-input"
                  className="text-xs font-bold text-[#1F2933] mb-1.5 flex items-center gap-1.5"
                >
                  <FileText className="w-3.5 h-3.5 text-[#E87935]" />
                  <span>Note / Remark (Optional)</span>
                </label>
                <input
                  id="tx-note-input"
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g. UPI Ref, remarks"
                  className="w-full px-3.5 py-2 text-xs glass-input rounded-xl text-[#1F2933] placeholder-[#7B8490] font-medium"
                />
              </div>
            </div>

            {/* Custom Transaction Tags */}
            <div className="p-3 glass-secondary rounded-2xl space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="tx-tag-input"
                  className="text-xs font-bold text-[#1F2933] flex items-center gap-1.5"
                >
                  <Tag className="w-3.5 h-3.5 text-[#E87935]" />
                  <span>Custom Tags (Optional)</span>
                </label>
                <span className="text-[10.5px] font-semibold text-[#525E6B]">
                  {tags.length}/{MAX_TAGS_PER_TRANSACTION}
                </span>
              </div>

              {tagError && (
                <div className="text-[11px] text-[#B42333] bg-[#D94E5A]/15 px-2.5 py-1.5 rounded-lg border border-[#D94E5A]/30 font-medium">
                  {tagError}
                </div>
              )}

              <div className="flex gap-2">
                <input
                  id="tx-tag-input"
                  type="text"
                  value={tagInput}
                  onChange={(e) => {
                    setTagInput(e.target.value);
                    if (tagError) setTagError('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddTag(tagInput);
                    }
                  }}
                  placeholder="Add tag (e.g. Office, Vacation) & press Enter"
                  className="flex-1 px-3 py-2 text-xs glass-input rounded-xl text-[#1F2933] placeholder-[#7B8490]"
                />
                <button
                  type="button"
                  onClick={() => handleAddTag(tagInput)}
                  disabled={!tagInput.trim() || tags.length >= MAX_TAGS_PER_TRANSACTION}
                  className="px-3 py-2 glass-btn-secondary text-xs font-bold rounded-xl cursor-pointer disabled:opacity-45 shrink-0"
                >
                  Add
                </button>
              </div>

              {/* Active Tags */}
              {tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {tags.map((t) => (
                    <span
                      key={t}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[#FFF4EA] text-[#C85D1A] border border-[#F2A65A]/45"
                    >
                      <span>#{t}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveTag(t)}
                        aria-label={`Remove tag ${t}`}
                        className="hover:text-[#D94E5A] cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              {/* Suggested Tags */}
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-[10px] font-semibold text-[#525E6B] mr-0.5">Suggestions:</span>
                {SUGGESTED_TAGS.filter(
                  (st) => !tags.some((existing) => existing.toLowerCase() === st.toLowerCase())
                )
                  .slice(0, 6)
                  .map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      disabled={tags.length >= MAX_TAGS_PER_TRANSACTION}
                      onClick={() => handleAddTag(suggestion)}
                      className="text-[10.5px] font-medium px-2 py-0.5 rounded-md bg-white/55 hover:bg-white/85 text-[#525E6B] hover:text-[#1F2933] border border-white/80 transition cursor-pointer disabled:opacity-40"
                    >
                      + {suggestion}
                    </button>
                  ))}
              </div>
            </div>
          </div>

          {/* Glass Footer Actions */}
          <div className="px-5 sm:px-6 py-3.5 glass-modal-footer flex items-center justify-end gap-2.5 shrink-0">
            <button
              type="button"
              disabled={loading}
              onClick={handleClose}
              className="px-4 py-2 text-xs font-semibold glass-btn-secondary rounded-xl cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className={`px-5 py-2 text-xs font-bold rounded-xl transition-all duration-200 cursor-pointer disabled:opacity-50 text-white border border-white/35 ${type === 'expense'
                ? 'bg-gradient-to-b from-[#EE5D6C] to-[#D94E5A] hover:brightness-105 shadow-[0_8px_20px_-5px_rgba(217,78,90,0.48),inset_0_1.5px_0_rgba(255,255,255,0.45)]'
                : 'bg-gradient-to-b from-[#29A86D] to-[#1E8E5A] hover:brightness-105 shadow-[0_8px_20px_-5px_rgba(30,142,90,0.48),inset_0_1.5px_0_rgba(255,255,255,0.45)]'
                }`}
            >
              {loading
                ? isEditing
                  ? 'Saving...'
                  : 'Recording...'
                : isEditing
                ? 'Save Changes'
                : type === 'expense'
                ? 'Record Expense'
                : 'Record Income'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
