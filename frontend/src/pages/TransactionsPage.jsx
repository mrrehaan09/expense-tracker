import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useExpenses } from '../context/ExpenseContext';
import api from '../api/axiosInstance';
import { TableRowSkeleton } from '../components/LoadingSkeleton';
import {
  ArrowUpRight,
  ArrowDownLeft,
  Trash2,
  Search,
  CalendarRange,
  Tag,
  CreditCard,
  SlidersHorizontal,
  Receipt,
  X,
  FileDown,
  FileSpreadsheet,
  Plus,
  Users,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  AlertCircle,
  RotateCw,
  Pencil,
  Eye,
  ArrowUpDown,
  IndianRupee,
  TrendingUp,
  TrendingDown,
  Wallet,
  Hash,
} from 'lucide-react';
import {
  formatINR,
  EXPENSE_CATEGORIES,
  PAYMENT_METHODS,
  INCOME_CATEGORIES,
  getPaymentBadge,
} from '../utils/formatters';
import {
  DATE_PRESETS,
  SUGGESTED_TAGS,
  createEmptyExplorerFilters,
  validateExplorerFilters,
  countActiveExplorerFilters,
  areExplorerFiltersEqual,
  getExplorerPresetRange,
  downloadTransactionsCsv,
} from '../utils/explorerHelpers';
import { exportTransactionsPDF } from '../utils/pdfExport';

const PAGE_SIZE = 15;

export default function TransactionsPage() {
  const {
    user,
    loading: contextLoading,
    error: contextError,
    fetchExpenses,
    transactions: contextTransactions,
    groups,
    deleteTransaction,
    updateTransactionGroup,
    openCreateTransactionModal,
    openEditTransactionModal,
  } = useExpenses();

  // Explorer results & summary from backend
  const [explorerRows, setExplorerRows] = useState([]);
  const [explorerSummary, setExplorerSummary] = useState({
    totalIncome: 0,
    totalExpense: 0,
    netBalance: 0,
    transactionCount: 0,
  });
  const [pagination, setPagination] = useState({
    page: 1,
    limit: PAGE_SIZE,
    total: 0,
    totalPages: 1,
  });
  const [availableTags, setAvailableTags] = useState([]);
  const [explorerLoading, setExplorerLoading] = useState(true);
  const [explorerError, setExplorerError] = useState('');

  // UI & Action State
  const [deletingId, setDeletingId] = useState(null);
  const [reassigningId, setReassigningId] = useState(null);
  const [viewingTx, setViewingTx] = useState(null);
  const [isFilterPopupOpen, setIsFilterPopupOpen] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isExportingCsv, setIsExportingCsv] = useState(false);

  // Separate Applied vs Draft Filter State (closing without Apply preserves draft without applying)
  const [appliedFilters, setAppliedFilters] = useState(createEmptyExplorerFilters);
  const [draftFilters, setDraftFilters] = useState(createEmptyExplorerFilters);
  const [tagFilterInput, setTagFilterInput] = useState('');

  // Top-bar Search & Sort (debounced 250ms -> updates appliedFilters.search)
  const [searchInput, setSearchInput] = useState('');
  const [sortBy, setSortBy] = useState('newest'); // 'newest' | 'oldest' | 'highest' | 'lowest'

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);

  const abortControllerRef = useRef(null);
  const filterButtonRef = useRef(null);
  const [desktopPopoverPos, setDesktopPopoverPos] = useState({
    top: 140,
    right: 24,
    maxHeight: 540,
  });

  const computeDesktopPopoverPos = useCallback(() => {
    const rect = filterButtonRef.current?.getBoundingClientRect();
    if (!rect || typeof window === 'undefined') {
      return { top: 140, right: 24, maxHeight: 540 };
    }
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let top = Math.max(16, Math.round(rect.bottom + 10));
    const right = Math.max(16, Math.round(vw - rect.right));
    let availableBelow = vh - top - 16;
    if (availableBelow < 340) {
      const targetHeight = Math.min(540, vh - 32);
      top = Math.max(16, vh - targetHeight - 16);
      availableBelow = vh - top - 16;
    }
    const maxHeight = Math.max(280, Math.min(Math.round(vh * 0.78), availableBelow));
    return { top, right, maxHeight };
  }, []);

  const handleToggleFilterPopup = useCallback(() => {
    setIsFilterPopupOpen((prev) => {
      const next = !prev;
      if (next) {
        setDesktopPopoverPos(computeDesktopPopoverPos());
      }
      return next;
    });
  }, [computeDesktopPopoverPos]);

  // Sync top-bar search input (debounced 250ms) into applied & draft filters
  useEffect(() => {
    const trimmed = searchInput.trim();
    const timer = setTimeout(() => {
      setAppliedFilters((prev) =>
        prev.search === trimmed ? prev : { ...prev, search: trimmed }
      );
      setDraftFilters((prev) =>
        prev.search === searchInput ? prev : { ...prev, search: searchInput }
      );
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Validation errors on applied & draft filters
  const appliedValidationError = useMemo(
    () => validateExplorerFilters(appliedFilters),
    [appliedFilters]
  );
  const draftValidationError = useMemo(
    () => validateExplorerFilters(draftFilters),
    [draftFilters]
  );

  // Dynamic category list inside Filter Popup based on draft type + legacy categories
  const draftCategoryOptions = useMemo(() => {
    const legacyCategories = contextTransactions
      .filter((tx) => (draftFilters.type === 'all' ? true : tx.type === draftFilters.type))
      .map((tx) => tx.category)
      .filter(Boolean);

    if (draftFilters.type === 'expense') {
      return Array.from(new Set([...EXPENSE_CATEGORIES, ...legacyCategories]));
    }
    if (draftFilters.type === 'income') {
      return Array.from(new Set([...INCOME_CATEGORIES, ...legacyCategories]));
    }
    return Array.from(
      new Set([...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES, ...legacyCategories])
    );
  }, [draftFilters.type, contextTransactions]);

  // Close popup via Escape or outside click (preserves draft without applying)
  const dismissFilterPopup = useCallback((restoreFocus = false) => {
    setIsFilterPopupOpen(false);
    if (restoreFocus) {
      setTimeout(() => filterButtonRef.current?.focus(), 0);
    }
  }, []);

  useEffect(() => {
    if (!isFilterPopupOpen && !viewingTx) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (viewingTx) {
          setViewingTx(null);
        } else if (isFilterPopupOpen) {
          dismissFilterPopup(true);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFilterPopupOpen, viewingTx, dismissFilterPopup]);

  useEffect(() => {
    if (!isFilterPopupOpen) return;
    const syncPosition = () => {
      if (window.innerWidth >= 768) {
        setDesktopPopoverPos(computeDesktopPopoverPos());
      }
    };
    window.addEventListener('resize', syncPosition);
    window.addEventListener('scroll', syncPosition, true);
    return () => {
      window.removeEventListener('resize', syncPosition);
      window.removeEventListener('scroll', syncPosition, true);
    };
  }, [isFilterPopupOpen, computeDesktopPopoverPos]);

  // Draft Filter Updaters
  const handleDraftTypeChange = (nextType) => {
    setDraftFilters((prev) => {
      let nextCategory = prev.category;
      if (nextType !== 'all' && prev.category !== 'all') {
        const validList = nextType === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;
        if (!validList.includes(prev.category)) {
          nextCategory = 'all';
        }
      }
      return { ...prev, type: nextType, category: nextCategory };
    });
  };

  const handleDraftDatePreset = (presetKey) => {
    if (presetKey === 'custom') {
      setDraftFilters((prev) => ({ ...prev, datePreset: 'custom' }));
      return;
    }
    const range = getExplorerPresetRange(presetKey);
    setDraftFilters((prev) => ({
      ...prev,
      datePreset: presetKey,
      startDate: range.startDate,
      endDate: range.endDate,
    }));
  };

  const handleDraftStartDate = (val) => {
    setDraftFilters((prev) => ({
      ...prev,
      startDate: val,
      datePreset: val || prev.endDate ? 'custom' : 'all',
    }));
  };

  const handleDraftEndDate = (val) => {
    setDraftFilters((prev) => ({
      ...prev,
      endDate: val,
      datePreset: prev.startDate || val ? 'custom' : 'all',
    }));
  };

  const toggleDraftTag = (tag) => {
    const clean = String(tag || '').trim();
    if (!clean) return;
    setDraftFilters((prev) => {
      const exists = prev.tags.some((t) => t.toLowerCase() === clean.toLowerCase());
      return {
        ...prev,
        tags: exists
          ? prev.tags.filter((t) => t.toLowerCase() !== clean.toLowerCase())
          : [...prev.tags, clean],
      };
    });
  };

  const handleAddDraftTag = () => {
    const clean = tagFilterInput.trim();
    if (!clean) return;
    setDraftFilters((prev) => {
      if (prev.tags.some((t) => t.toLowerCase() === clean.toLowerCase())) return prev;
      return { ...prev, tags: [...prev.tags, clean] };
    });
    setTagFilterInput('');
  };

  // Apply draft filters -> applied filters
  const handleApplyFilters = (e) => {
    if (e) e.preventDefault();
    if (draftValidationError) return;
    const normalized = {
      ...draftFilters,
      search: String(draftFilters.search || '').trim(),
      tags: [...draftFilters.tags],
    };
    setSearchInput(normalized.search);
    setAppliedFilters(normalized);
    setCurrentPage(1);
    dismissFilterPopup(true);
  };

  // Reset all filters (clears both draft & applied)
  const handleResetAllFilters = () => {
    const empty = createEmptyExplorerFilters();
    setSearchInput('');
    setTagFilterInput('');
    setDraftFilters(empty);
    setAppliedFilters(empty);
    setSortBy('newest');
    setCurrentPage(1);
  };

  // Direct quick-toggle of a tag from table row
  const handleTableTagClick = (tag) => {
    const clean = String(tag || '').trim();
    if (!clean) return;
    const toggle = (list) =>
      list.some((t) => t.toLowerCase() === clean.toLowerCase())
        ? list.filter((t) => t.toLowerCase() !== clean.toLowerCase())
        : [...list, clean];

    setAppliedFilters((prev) => ({ ...prev, tags: toggle(prev.tags) }));
    setDraftFilters((prev) => ({ ...prev, tags: toggle(prev.tags) }));
  };

  // Update a single filter key directly from an Active Filter Chip's "X"
  const removeAppliedFilterField = (updater) => {
    setAppliedFilters(updater);
    setDraftFilters(updater);
  };

  // Build shared query params from APPLIED filters for /explore & /export
  const buildFilterParams = useCallback(
    (includePagination = true) => {
      const params = {
        sort: sortBy,
        tzOffset: new Date().getTimezoneOffset(),
      };
      if (appliedFilters.search) params.search = appliedFilters.search;
      if (appliedFilters.type !== 'all') params.type = appliedFilters.type;
      if (appliedFilters.category !== 'all') params.category = appliedFilters.category;
      if (appliedFilters.group !== 'all') params.group = appliedFilters.group;
      if (appliedFilters.paymentMethod !== 'all') {
        params.paymentMethod = appliedFilters.paymentMethod;
      }
      if (appliedFilters.tags.length > 0) params.tags = appliedFilters.tags.join(',');
      if (appliedFilters.startDate) params.startDate = appliedFilters.startDate;
      if (appliedFilters.endDate) params.endDate = appliedFilters.endDate;
      if (appliedFilters.minAmount !== '') params.minAmount = appliedFilters.minAmount;
      if (appliedFilters.maxAmount !== '') params.maxAmount = appliedFilters.maxAmount;
      if (includePagination) {
        params.page = currentPage;
        params.limit = PAGE_SIZE;
      }
      return params;
    },
    [sortBy, appliedFilters, currentPage]
  );

  // Reset to page 1 when applied filters or sort change
  useEffect(() => {
    setCurrentPage(1);
  }, [appliedFilters, sortBy]);

  // Fetch filtered results + summary from backend
  const fetchExplorer = useCallback(async () => {
    if (!user || appliedValidationError) {
      setExplorerLoading(false);
      return;
    }

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setExplorerLoading(true);
    setExplorerError('');

    try {
      const res = await api.get('/expenses/explore', {
        params: buildFilterParams(true),
        signal: controller.signal,
      });

      if (res.data && res.data.success) {
        setExplorerRows(res.data.transactions || []);
        setExplorerSummary(
          res.data.summary || {
            totalIncome: 0,
            totalExpense: 0,
            netBalance: 0,
            transactionCount: 0,
          }
        );
        setPagination(
          res.data.pagination || {
            page: 1,
            limit: PAGE_SIZE,
            total: 0,
            totalPages: 1,
          }
        );
        setAvailableTags(res.data.availableTags || []);
      }
    } catch (err) {
      if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED') {
        return;
      }
      setExplorerError(
        err.response?.data?.message || 'Unable to load filtered transactions.'
      );
    } finally {
      if (abortControllerRef.current === controller) {
        setExplorerLoading(false);
      }
    }
  }, [user, appliedValidationError, buildFilterParams]);

  // Re-fetch when applied filters, page, or global transactions mutate
  useEffect(() => {
    fetchExplorer();
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [fetchExplorer, contextTransactions]);

  // Delete & Group Reassign Handlers
  const handleDelete = async (id) => {
    if (!window.confirm('Delete this transaction record?')) return;
    setDeletingId(id);
    const res = await deleteTransaction(id);
    if (!res.success) {
      alert(res.message);
    }
    setDeletingId(null);
  };

  const handleGroupReassign = async (txId, newGroupId) => {
    setReassigningId(txId);
    const res = await updateTransactionGroup(txId, newGroupId || null);
    if (!res.success) {
      alert(res.message);
    }
    setReassigningId(null);
  };

  const activeFilterCount = useMemo(
    () => countActiveExplorerFilters(appliedFilters),
    [appliedFilters]
  );
  const hasUnappliedDraftChanges = useMemo(
    () => !areExplorerFiltersEqual(draftFilters, appliedFilters),
    [draftFilters, appliedFilters]
  );

  const currentDateRangeLabel = useMemo(() => {
    const { datePreset, startDate, endDate } = appliedFilters;
    const presetObj = DATE_PRESETS.find((p) => p.key === datePreset);
    if (datePreset === 'custom') {
      if (startDate && endDate) return `${startDate} to ${endDate}`;
      if (startDate) return `From ${startDate}`;
      if (endDate) return `Up to ${endDate}`;
      return 'Custom Range';
    }
    if (presetObj && datePreset !== 'all' && (startDate || endDate)) {
      return `${presetObj.label} (${startDate} to ${endDate})`;
    }
    return 'All Time';
  }, [appliedFilters]);

  const filterDetailsText = useMemo(() => {
    const parts = [];
    if (appliedFilters.search) parts.push(`Search: "${appliedFilters.search}"`);
    if (appliedFilters.type !== 'all') parts.push(`Type: ${appliedFilters.type}`);
    if (appliedFilters.category !== 'all') parts.push(`Category: ${appliedFilters.category}`);
    if (appliedFilters.group === 'personal') {
      parts.push('Group: Personal Only');
    } else if (appliedFilters.group !== 'all') {
      const g = groups.find((grp) => grp._id === appliedFilters.group);
      parts.push(`Group: ${g ? g.title : 'Selected Group'}`);
    }
    if (appliedFilters.paymentMethod !== 'all') {
      parts.push(`Payment: ${appliedFilters.paymentMethod}`);
    }
    if (appliedFilters.tags.length > 0) {
      parts.push(`Tags: ${appliedFilters.tags.map((t) => `#${t}`).join(', ')}`);
    }
    if (appliedFilters.minAmount !== '' || appliedFilters.maxAmount !== '') {
      parts.push(
        `Amount: ${appliedFilters.minAmount !== '' ? `₹${appliedFilters.minAmount}` : '₹0'} - ${
          appliedFilters.maxAmount !== '' ? `₹${appliedFilters.maxAmount}` : 'Any'
        }`
      );
    }
    return parts.join(' | ');
  }, [appliedFilters, groups]);

  // Export ALL filtered transactions as PDF
  const handleExportPdf = async () => {
    if (appliedValidationError || explorerSummary.transactionCount === 0) return;
    setIsExportingPdf(true);
    try {
      const res = await api.get('/expenses/export', {
        params: buildFilterParams(false),
      });
      const rows = res.data?.transactions || [];
      exportTransactionsPDF({
        transactions: rows,
        user,
        scopeTitle: 'Smart Transaction Explorer',
        dateRangeLabel: currentDateRangeLabel,
        filterDetails: filterDetailsText || null,
        preserveOrder: true,
      });
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to export filtered PDF.');
    } finally {
      setIsExportingPdf(false);
    }
  };

  // Export ALL filtered transactions as CSV
  const handleExportCsv = async () => {
    if (appliedValidationError || explorerSummary.transactionCount === 0) return;
    setIsExportingCsv(true);
    try {
      const res = await api.get('/expenses/export', {
        params: buildFilterParams(false),
      });
      const rows = res.data?.transactions || [];
      const slug =
        appliedFilters.datePreset !== 'all' ? appliedFilters.datePreset : 'all_time';
      downloadTransactionsCsv(rows, slug);
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to export filtered CSV.');
    } finally {
      setIsExportingCsv(false);
    }
  };

  const tagFilterOptions = useMemo(() => {
    const map = new Map();
    [...availableTags, ...SUGGESTED_TAGS, ...draftFilters.tags].forEach((t) => {
      if (!t) return;
      const lower = t.toLowerCase();
      if (!map.has(lower)) map.set(lower, t);
    });
    return Array.from(map.values());
  }, [availableTags, draftFilters.tags]);

  const renderFilterSections = (idPrefix) => (
    <div className="space-y-4">
      {/* 1. Quick Date Presets & Custom Start/End Dates */}
      <section className="p-3.5 glass-secondary rounded-2xl space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#525E6B] flex items-center gap-1.5">
            <CalendarRange className="w-3.5 h-3.5 text-[#E87935]" />
            <span>1. Date Range &amp; Presets</span>
          </span>
          {draftFilters.datePreset === 'custom' && (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FFF4EA] text-[#C85D1A] border border-[#F2A65A]/45">
              Custom Range
            </span>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {DATE_PRESETS.filter((p) => p.key !== 'custom').map((preset) => {
            const isActive = draftFilters.datePreset === preset.key;
            return (
              <button
                key={preset.key}
                type="button"
                onClick={() => handleDraftDatePreset(preset.key)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                  isActive
                    ? 'glass-nav-active font-bold'
                    : 'bg-white/55 hover:bg-white/85 text-[#525E6B] hover:text-[#1F2933] border border-white/80'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          <div>
            <label
              htmlFor={`${idPrefix}-exp-draft-start`}
              className="block text-[11px] font-bold text-[#1F2933] mb-1"
            >
              Start Date
            </label>
            <input
              id={`${idPrefix}-exp-draft-start`}
              type="date"
              value={draftFilters.startDate}
              onChange={(e) => handleDraftStartDate(e.target.value)}
              className="w-full px-3 py-2 text-xs glass-input rounded-xl text-[#1F2933] font-medium [color-scheme:light]"
            />
          </div>
          <div>
            <label
              htmlFor={`${idPrefix}-exp-draft-end`}
              className="block text-[11px] font-bold text-[#1F2933] mb-1"
            >
              End Date
            </label>
            <input
              id={`${idPrefix}-exp-draft-end`}
              type="date"
              value={draftFilters.endDate}
              onChange={(e) => handleDraftEndDate(e.target.value)}
              className="w-full px-3 py-2 text-xs glass-input rounded-xl text-[#1F2933] font-medium [color-scheme:light]"
            />
          </div>
        </div>
      </section>

      {/* 2. Search by Name, Description & Notes */}
      <section className="space-y-1.5">
        <label
          htmlFor={`${idPrefix}-exp-draft-search`}
          className="block text-[11px] font-bold uppercase tracking-wider text-[#525E6B]"
        >
          2. Search Name, Description &amp; Notes
        </label>
        <div className="relative">
          <Search
            className="w-3.5 h-3.5 text-[#7B8490] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            id={`${idPrefix}-exp-draft-search`}
            type="text"
            value={draftFilters.search}
            onChange={(e) =>
              setDraftFilters((prev) => ({ ...prev, search: e.target.value }))
            }
            placeholder="Keywords across title, notes, description, tags..."
            className="w-full pl-9 pr-8 py-2 text-xs glass-input rounded-xl text-[#1F2933] placeholder-[#7B8490] font-medium"
          />
          {draftFilters.search && (
            <button
              type="button"
              onClick={() => setDraftFilters((prev) => ({ ...prev, search: '' }))}
              aria-label="Clear search inside filters"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#7B8490] hover:text-[#1F2933] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </section>

      {/* 3. Expense / Income & Category */}
      <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <span className="block text-[11px] font-bold uppercase tracking-wider text-[#525E6B] mb-1.5">
            3. Type
          </span>
          <div className="grid grid-cols-3 gap-1 p-1 glass-secondary rounded-xl">
            {[
              { id: 'all', label: 'All' },
              { id: 'expense', label: 'Expense' },
              { id: 'income', label: 'Income' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => handleDraftTypeChange(t.id)}
                className={`py-1.5 text-[11px] font-bold rounded-lg transition cursor-pointer ${
                  draftFilters.type === t.id
                    ? t.id === 'expense'
                      ? 'bg-[#D94E5A] text-white shadow-xs'
                      : t.id === 'income'
                      ? 'bg-[#1E8E5A] text-white shadow-xs'
                      : 'bg-white text-[#1F2933] shadow-xs'
                    : 'text-[#525E6B] hover:text-[#1F2933]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label
            htmlFor={`${idPrefix}-exp-draft-category`}
            className="block text-[11px] font-bold uppercase tracking-wider text-[#525E6B] mb-1.5"
          >
            Category
          </label>
          <div className="relative">
            <select
              id={`${idPrefix}-exp-draft-category`}
              value={draftFilters.category}
              onChange={(e) =>
                setDraftFilters((prev) => ({ ...prev, category: e.target.value }))
              }
              className="w-full appearance-none px-3 py-2 pr-8 text-xs glass-input rounded-xl text-[#1F2933] font-medium cursor-pointer"
            >
              <option value="all">All Categories</option>
              {draftCategoryOptions.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            <ChevronDown
              className="w-3.5 h-3.5 text-[#7B8490] pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
          </div>
        </div>
      </section>

      {/* 4 & 7. Group/Personal + Payment Method */}
      <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label
            htmlFor={`${idPrefix}-exp-draft-group`}
            className="block text-[11px] font-bold uppercase tracking-wider text-[#525E6B] mb-1.5"
          >
            4. Group / Personal
          </label>
          <div className="relative">
            <select
              id={`${idPrefix}-exp-draft-group`}
              value={draftFilters.group}
              onChange={(e) =>
                setDraftFilters((prev) => ({ ...prev, group: e.target.value }))
              }
              className="w-full appearance-none px-3 py-2 pr-8 text-xs glass-input rounded-xl text-[#1F2933] font-medium cursor-pointer"
            >
              <option value="all">All Transactions</option>
              <option value="personal">Personal Transactions</option>
              {groups.map((grp) => (
                <option key={grp._id} value={grp._id}>
                  Group: {grp.title}
                </option>
              ))}
            </select>
            <ChevronDown
              className="w-3.5 h-3.5 text-[#7B8490] pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor={`${idPrefix}-exp-draft-payment`}
            className="block text-[11px] font-bold uppercase tracking-wider text-[#525E6B] mb-1.5"
          >
            7. Payment Method
          </label>
          <div className="relative">
            <select
              id={`${idPrefix}-exp-draft-payment`}
              value={draftFilters.paymentMethod}
              onChange={(e) =>
                setDraftFilters((prev) => ({ ...prev, paymentMethod: e.target.value }))
              }
              className="w-full appearance-none px-3 py-2 pr-8 text-xs glass-input rounded-xl text-[#1F2933] font-medium cursor-pointer"
            >
              <option value="all">All Payment Methods</option>
              {PAYMENT_METHODS.map((pm) => (
                <option key={pm} value={pm}>
                  {pm}
                </option>
              ))}
            </select>
            <ChevronDown
              className="w-3.5 h-3.5 text-[#7B8490] pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
          </div>
        </div>
      </section>

      {/* 6. Minimum & Maximum Amount */}
      <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label
            htmlFor={`${idPrefix}-exp-draft-min`}
            className="block text-[11px] font-bold uppercase tracking-wider text-[#525E6B] mb-1.5"
          >
            6. Min Amount (₹)
          </label>
          <input
            id={`${idPrefix}-exp-draft-min`}
            type="number"
            min="0"
            step="0.01"
            value={draftFilters.minAmount}
            onChange={(e) =>
              setDraftFilters((prev) => ({ ...prev, minAmount: e.target.value }))
            }
            placeholder="e.g. 500"
            className="w-full px-3 py-2 text-xs glass-input rounded-xl text-[#1F2933] placeholder-[#7B8490] font-medium tabular-nums"
          />
        </div>
        <div>
          <label
            htmlFor={`${idPrefix}-exp-draft-max`}
            className="block text-[11px] font-bold uppercase tracking-wider text-[#525E6B] mb-1.5"
          >
            Max Amount (₹)
          </label>
          <input
            id={`${idPrefix}-exp-draft-max`}
            type="number"
            min="0"
            step="0.01"
            value={draftFilters.maxAmount}
            onChange={(e) =>
              setDraftFilters((prev) => ({ ...prev, maxAmount: e.target.value }))
            }
            placeholder="e.g. 5000"
            className="w-full px-3 py-2 text-xs glass-input rounded-xl text-[#1F2933] placeholder-[#7B8490] font-medium tabular-nums"
          />
        </div>
      </section>

      {/* 5. Custom Tags */}
      <section className="p-3.5 glass-secondary rounded-2xl space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#525E6B] flex items-center gap-1.5">
            <Hash className="w-3.5 h-3.5 text-[#E87935]" />
            <span>5. Custom Tags</span>
          </span>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={tagFilterInput}
              onChange={(e) => setTagFilterInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddDraftTag();
                }
              }}
              placeholder="Type tag & Enter..."
              aria-label="Filter by custom tag"
              className="px-2.5 py-1 text-[11px] glass-input rounded-lg text-[#1F2933] placeholder-[#7B8490] w-36"
            />
            <button
              type="button"
              onClick={handleAddDraftTag}
              disabled={!tagFilterInput.trim()}
              className="px-2.5 py-1 text-[11px] font-bold glass-btn-secondary rounded-lg cursor-pointer disabled:opacity-40"
            >
              Add
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {tagFilterOptions.map((tag) => {
            const isSelected = draftFilters.tags.some(
              (t) => t.toLowerCase() === tag.toLowerCase()
            );
            return (
              <button
                key={tag}
                type="button"
                onClick={() => toggleDraftTag(tag)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                  isSelected
                    ? 'bg-[#E87935] text-white shadow-xs'
                    : 'bg-white/55 hover:bg-white/85 text-[#525E6B] hover:text-[#1F2933] border border-white/80'
                }`}
              >
                #{tag}
              </button>
            );
          })}
        </div>
      </section>

      {draftValidationError && (
        <div className="p-2.5 bg-[#D94E5A]/15 border border-[#D94E5A]/30 text-[#B42333] text-xs font-semibold rounded-xl flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-[#D94E5A]" />
          <span>{draftValidationError}</span>
        </div>
      )}
    </div>
  );

  const isLoading = contextLoading || explorerLoading;

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* ── Compact Filtered Summary Cards (4 KPIs) ────────────────── */}
      <div className="animate-section-1 grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="p-3.5 sm:p-4 glass-primary rounded-2xl minimal-card flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] sm:text-[11px] font-bold text-[#5C6672] uppercase tracking-wider truncate">
              Total Income
            </span>
            <span className="w-7 h-7 rounded-xl bg-[#ECFDF5] text-[#1E8E5A] border border-[#A7F3D0] flex items-center justify-center shrink-0">
              <TrendingUp className="w-3.5 h-3.5" />
            </span>
          </div>
          <div className="text-base sm:text-xl font-black text-[#1E8E5A] tracking-tight font-sans mt-1 truncate">
            +{formatINR(explorerSummary.totalIncome)}
          </div>
        </div>

        <div className="p-3.5 sm:p-4 glass-primary rounded-2xl minimal-card flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] sm:text-[11px] font-bold text-[#5C6672] uppercase tracking-wider truncate">
              Total Expense
            </span>
            <span className="w-7 h-7 rounded-xl bg-[#FEF2F2] text-[#D94E5A] border border-[#FECACA] flex items-center justify-center shrink-0">
              <TrendingDown className="w-3.5 h-3.5" />
            </span>
          </div>
          <div className="text-base sm:text-xl font-black text-[#D94E5A] tracking-tight font-sans mt-1 truncate">
            -{formatINR(explorerSummary.totalExpense)}
          </div>
        </div>

        <div className="p-3.5 sm:p-4 glass-primary rounded-2xl minimal-card flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] sm:text-[11px] font-bold text-[#5C6672] uppercase tracking-wider truncate">
              Net Balance
            </span>
            <span className="w-7 h-7 rounded-xl bg-[#FFF4EA] text-[#E87935] border border-[#F2A65A]/40 flex items-center justify-center shrink-0">
              <Wallet className="w-3.5 h-3.5" />
            </span>
          </div>
          <div
            className={`text-base sm:text-xl font-black tracking-tight font-sans mt-1 truncate ${
              explorerSummary.netBalance >= 0 ? 'text-[#263238]' : 'text-[#D94E5A]'
            }`}
          >
            {formatINR(explorerSummary.netBalance)}
          </div>
        </div>

        <div className="p-3.5 sm:p-4 glass-primary rounded-2xl minimal-card flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] sm:text-[11px] font-bold text-[#5C6672] uppercase tracking-wider truncate">
              Transactions
            </span>
            <span className="w-7 h-7 rounded-xl glass-secondary text-[#525E6B] flex items-center justify-center shrink-0">
              <IndianRupee className="w-3.5 h-3.5" />
            </span>
          </div>
          <div className="text-base sm:text-xl font-black text-[#263238] tracking-tight font-sans mt-1 truncate">
            {explorerSummary.transactionCount}
          </div>
        </div>
      </div>

      {/* ── Main Ledger Surface & Compact Top Toolbar ──────────────── */}
      <div className="animate-section-2 glass-surface rounded-2xl p-4 sm:p-6 space-y-4">
        {/* Top Row: Title + Compact Action Toolbar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-[#263238] truncate">
              Transactions
            </h2>
            <p className="text-xs text-[#7B8490] truncate">
              Search, filter, analyze, and export your ledger · {currentDateRangeLabel}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={isExportingCsv || explorerSummary.transactionCount === 0 || Boolean(appliedValidationError)}
              className="inline-flex items-center gap-1.5 px-2.5 py-2 glass-btn-secondary text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-40 whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#1E8E5A] shrink-0" />
              <span>{isExportingCsv ? 'Exporting...' : 'CSV'}</span>
            </button>

            <button
              type="button"
              onClick={handleExportPdf}
              disabled={isExportingPdf || explorerSummary.transactionCount === 0 || Boolean(appliedValidationError)}
              className="inline-flex items-center gap-1.5 px-2.5 py-2 glass-btn-secondary text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-40 whitespace-nowrap"
            >
              <FileDown className="w-3.5 h-3.5 text-[#E87935] shrink-0" />
              <span>{isExportingPdf ? 'Exporting...' : 'PDF'}</span>
            </button>

            <button
              type="button"
              onClick={openCreateTransactionModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 glass-btn-primary text-xs font-bold rounded-xl cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.5] shrink-0" />
              <span>Add Transaction</span>
            </button>
          </div>
        </div>

        {/* Toolbar Row: Compact Search + Sort + Anchored Filter Button */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          {/* Compact Search Bar */}
          <div className="relative flex-1 min-w-0">
            <Search
              className="w-4 h-4 text-[#7B8490] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search title, notes, or #tags..."
              aria-label="Search transactions"
              className="w-full pl-10 pr-9 py-2 text-xs glass-input rounded-xl text-[#1F2933] placeholder-[#7B8490] font-medium"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-[#7B8490] hover:text-[#1F2933] hover:bg-white/60 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Sort Select */}
            <div className="relative flex-1 sm:flex-none">
              <ArrowUpDown
                className="w-3.5 h-3.5 text-[#7B8490] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                aria-label="Sort transactions"
                className="w-full sm:w-auto appearance-none pl-8 pr-8 py-2 text-xs glass-input rounded-xl text-[#1F2933] font-semibold cursor-pointer"
              >
                <option value="newest">Newest First</option>
                <option value="oldest">Oldest First</option>
                <option value="highest">Highest Amount</option>
                <option value="lowest">Lowest Amount</option>
              </select>
              <ChevronDown
                className="w-3.5 h-3.5 text-[#7B8490] pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
            </div>

            {/* Filter Icon/Button (Desktop Popover & Mobile Bottom Sheet Trigger) */}
            <div className="relative">
              <button
                ref={filterButtonRef}
                type="button"
                onClick={handleToggleFilterPopup}
                aria-expanded={isFilterPopupOpen}
                aria-haspopup="dialog"
                aria-label={`Filters${activeFilterCount > 0 ? ` (${activeFilterCount} active)` : ''}`}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl cursor-pointer whitespace-nowrap transition ${
                  isFilterPopupOpen || activeFilterCount > 0
                    ? 'glass-nav-active'
                    : 'glass-btn-secondary'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#E87935]" />
                <span>Filters</span>
                {activeFilterCount > 0 && (
                  <span className="px-1.5 py-0.2 text-[10px] rounded-full bg-[#E87935] text-white font-bold leading-tight">
                    {activeFilterCount}
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Small Active Filter Chips (only shown when filters are applied) */}
        {activeFilterCount > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold text-[#5C6672] mr-0.5">Active:</span>
            {appliedFilters.search && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-[#FFF4EA] text-[#C85D1A] border border-[#F2A65A]/40">
                &quot;{appliedFilters.search}&quot;
                <button
                  type="button"
                  onClick={() => setSearchInput('')}
                  aria-label="Remove search filter"
                  className="cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
            {(appliedFilters.startDate || appliedFilters.endDate) && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-white/75 text-[#263238] border border-white/90">
                {currentDateRangeLabel}
                <button
                  type="button"
                  onClick={() =>
                    removeAppliedFilterField((prev) => ({
                      ...prev,
                      datePreset: 'all',
                      startDate: '',
                      endDate: '',
                    }))
                  }
                  aria-label="Remove date filter"
                  className="cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
            {appliedFilters.type !== 'all' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-white/75 text-[#263238] border border-white/90 capitalize">
                {appliedFilters.type}
                <button
                  type="button"
                  onClick={() =>
                    removeAppliedFilterField((prev) => ({ ...prev, type: 'all' }))
                  }
                  aria-label="Remove type filter"
                  className="cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
            {appliedFilters.category !== 'all' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-white/75 text-[#263238] border border-white/90">
                {appliedFilters.category}
                <button
                  type="button"
                  onClick={() =>
                    removeAppliedFilterField((prev) => ({ ...prev, category: 'all' }))
                  }
                  aria-label="Remove category filter"
                  className="cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
            {appliedFilters.group !== 'all' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-white/75 text-[#263238] border border-white/90">
                {appliedFilters.group === 'personal'
                  ? 'Personal'
                  : groups.find((g) => g._id === appliedFilters.group)?.title || 'Group'}
                <button
                  type="button"
                  onClick={() =>
                    removeAppliedFilterField((prev) => ({ ...prev, group: 'all' }))
                  }
                  aria-label="Remove group filter"
                  className="cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
            {appliedFilters.paymentMethod !== 'all' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-white/75 text-[#263238] border border-white/90">
                {appliedFilters.paymentMethod}
                <button
                  type="button"
                  onClick={() =>
                    removeAppliedFilterField((prev) => ({ ...prev, paymentMethod: 'all' }))
                  }
                  aria-label="Remove payment filter"
                  className="cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
            {appliedFilters.tags.map((t) => (
              <span
                key={t}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-[#FFF4EA] text-[#C85D1A] border border-[#F2A65A]/40"
              >
                #{t}
                <button
                  type="button"
                  onClick={() => handleTableTagClick(t)}
                  aria-label={`Remove tag ${t}`}
                  className="cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
            {(appliedFilters.minAmount !== '' || appliedFilters.maxAmount !== '') && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-white/75 text-[#263238] border border-white/90">
                {appliedFilters.minAmount !== '' ? `₹${appliedFilters.minAmount}` : '₹0'}–
                {appliedFilters.maxAmount !== '' ? `₹${appliedFilters.maxAmount}` : 'Any'}
                <button
                  type="button"
                  onClick={() =>
                    removeAppliedFilterField((prev) => ({
                      ...prev,
                      minAmount: '',
                      maxAmount: '',
                    }))
                  }
                  aria-label="Remove amount filter"
                  className="cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
            <button
              type="button"
              onClick={handleResetAllFilters}
              className="text-[11px] font-bold text-[#D94E5A] hover:underline px-1.5 py-0.5 cursor-pointer"
            >
              Reset All
            </button>
          </div>
        )}

        {/* API Error Banner */}
        {(explorerError || contextError) && (
          <div className="p-3 bg-[#D94E5A]/15 border border-[#D94E5A]/30 text-[#B42333] text-xs font-semibold rounded-xl flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{explorerError || contextError}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                fetchExpenses(true);
                fetchExplorer();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 bg-white/75 rounded-lg text-[11px] font-bold cursor-pointer"
            >
              <RotateCw className="w-3 h-3" />
              <span>Retry</span>
            </button>
          </div>
        )}

        {/* ── Results Table / Mobile Cards ───────────────────────────── */}
        {isLoading && explorerRows.length === 0 ? (
          <div className="space-y-3 py-2">
            <TableRowSkeleton />
            <TableRowSkeleton />
            <TableRowSkeleton />
          </div>
        ) : explorerRows.length === 0 ? (
          <div className="text-center py-10 px-4 rounded-2xl glass-secondary">
            <Receipt className="w-8 h-8 text-[#7B8490] mx-auto mb-2" />
            <p className="text-sm font-bold text-[#263238]">No matching transactions</p>
            <p className="text-xs text-[#7B8490] max-w-md mx-auto mt-1">
              {activeFilterCount > 0
                ? 'No records matched your active filters. Try clearing or adjusting them.'
                : 'Add your first transaction to start tracking your ledger.'}
            </p>
            <div className="mt-3.5 flex items-center justify-center gap-2">
              {activeFilterCount > 0 ? (
                <button
                  type="button"
                  onClick={handleResetAllFilters}
                  className="px-4 py-2 text-xs font-bold glass-btn-secondary rounded-xl cursor-pointer"
                >
                  Reset All Filters
                </button>
              ) : (
                <button
                  type="button"
                  onClick={openCreateTransactionModal}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold glass-btn-primary rounded-xl cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Transaction</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Mobile Card View */}
            <div className="md:hidden space-y-2.5">
              {explorerRows.map((tx) => {
                const isIncome = tx.type === 'income';
                const txDate = new Date(tx.date || tx.createdAt);
                const formattedDate = txDate.toLocaleDateString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                });
                const currentGroupId =
                  tx.group?._id || (typeof tx.group === 'string' ? tx.group : '');

                return (
                  <div
                    key={`m-${tx._id}`}
                    className="p-3.5 glass-secondary rounded-2xl space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <div
                          className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border ${
                            isIncome
                              ? 'bg-[#ECFDF5] text-[#1E8E5A] border-[#A7F3D0]'
                              : 'bg-[#FEF2F2] text-[#D94E5A] border-[#FECACA]'
                          }`}
                        >
                          {isIncome ? (
                            <ArrowUpRight className="w-4 h-4" />
                          ) : (
                            <ArrowDownLeft className="w-4 h-4" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="font-bold text-[#263238] text-xs leading-snug break-words">
                            {tx.title}
                          </p>
                          <p className="text-[11px] text-[#7B8490] mt-0.5">{formattedDate}</p>
                        </div>
                      </div>
                      <span
                        className={`font-black text-xs font-sans tracking-tight shrink-0 ${
                          isIncome ? 'text-[#1E8E5A]' : 'text-[#263238]'
                        }`}
                      >
                        {isIncome ? '+' : '-'}
                        {formatINR(tx.amount)}
                      </span>
                    </div>

                    {tx.note && (
                      <p className="text-[11px] text-[#5C6672] bg-white/45 px-2.5 py-1 rounded-lg">
                        {tx.note}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/75 text-[#263238] border border-white/90 font-medium">
                        <Tag className="w-2.5 h-2.5 text-[#E87935]" />
                        {tx.category || 'General'}
                      </span>

                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-semibold ${getPaymentBadge(
                          tx.paymentMethod
                        )}`}
                      >
                        <CreditCard className="w-2.5 h-2.5" />
                        {tx.paymentMethod || 'Other'}
                      </span>

                      {tx.group ? (
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-bold border"
                          style={{
                            backgroundColor: tx.group.color ? `${tx.group.color}15` : '#FFF4EA',
                            color: tx.group.color || '#C85D1A',
                            borderColor: tx.group.color ? `${tx.group.color}35` : '#F2A65A55',
                          }}
                        >
                          <Users className="w-2.5 h-2.5" />
                          {tx.group.title}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/55 text-[#5C6672] border border-white/80 font-medium">
                          Personal
                        </span>
                      )}

                      {Array.isArray(tx.tags) &&
                        tx.tags.map((t) => (
                          <span
                            key={t}
                            className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-[#FFF4EA] text-[#C85D1A] border border-[#F2A65A]/40 font-semibold"
                          >
                            #{t}
                          </span>
                        ))}
                    </div>

                    <div className="pt-2 border-t border-white/60 flex items-center justify-between gap-2">
                      <select
                        value={currentGroupId}
                        onChange={(e) => handleGroupReassign(tx._id, e.target.value)}
                        disabled={reassigningId === tx._id}
                        aria-label={`Assign group for ${tx.title}`}
                        className="text-[11px] glass-input rounded-lg px-2 py-1 text-[#263238] max-w-[135px] truncate cursor-pointer"
                      >
                        <option value="">Personal</option>
                        {groups.map((g) => (
                          <option key={g._id} value={g._id}>
                            {g.title}
                          </option>
                        ))}
                      </select>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setViewingTx(tx)}
                          aria-label={`View ${tx.title}`}
                          className="p-1.5 glass-btn-secondary rounded-lg text-[#525E6B] hover:text-[#1F2933] cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditTransactionModal(tx)}
                          aria-label={`Edit ${tx.title}`}
                          className="p-1.5 rounded-lg text-[#C85D1A] bg-[#FFF4EA] border border-[#F2A65A]/40 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(tx._id)}
                          disabled={deletingId === tx._id}
                          aria-label={`Delete ${tx.title}`}
                          className="p-1.5 rounded-lg text-[#D94E5A] bg-[#D94E5A]/10 border border-[#D94E5A]/25 cursor-pointer disabled:opacity-40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table View */}
            <div className="hidden md:block overflow-x-auto rounded-2xl border border-white/80 bg-white/45 backdrop-blur-sm">
              <table className="w-full text-left border-collapse min-w-[780px]">
                <thead>
                  <tr className="bg-white/60 text-[#525E6B] border-b border-[#263238]/[0.08] text-[11px] font-bold uppercase tracking-wider">
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Transaction &amp; Tags</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4">Group</th>
                    <th className="py-3 px-4">Payment</th>
                    <th className="py-3 px-4 text-right">Amount</th>
                    <th className="py-3 px-3 text-center w-28">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#263238]/[0.06] text-xs">
                  {explorerRows.map((tx) => {
                    const isIncome = tx.type === 'income';
                    const txDate = new Date(tx.date || tx.createdAt);
                    const formattedDate = txDate.toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    });
                    const currentGroupId =
                      tx.group?._id || (typeof tx.group === 'string' ? tx.group : '');

                    return (
                      <tr
                        key={tx._id}
                        className="hover:bg-white/65 transition-colors duration-150"
                      >
                        <td className="py-3 px-4 whitespace-nowrap text-[#525E6B] font-medium">
                          {formattedDate}
                        </td>

                        <td className="py-3 px-4 max-w-[260px]">
                          <div className="flex items-start gap-2.5">
                            <div
                              className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border mt-0.5 ${
                                isIncome
                                  ? 'bg-[#ECFDF5] text-[#1E8E5A] border-[#A7F3D0]'
                                  : 'bg-[#FEF2F2] text-[#D94E5A] border-[#FECACA]'
                              }`}
                            >
                              {isIncome ? (
                                <ArrowUpRight className="w-3.5 h-3.5" />
                              ) : (
                                <ArrowDownLeft className="w-3.5 h-3.5" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="font-bold text-[#263238] truncate text-xs sm:text-sm">
                                {tx.title}
                              </p>
                              {tx.note && (
                                <p className="text-[11px] text-[#7B8490] truncate">
                                  {tx.note}
                                </p>
                              )}
                              {Array.isArray(tx.tags) && tx.tags.length > 0 && (
                                <div className="flex flex-wrap gap-1 mt-1">
                                  {tx.tags.map((t) => (
                                    <button
                                      key={t}
                                      type="button"
                                      onClick={() => handleTableTagClick(t)}
                                      className="px-1.5 py-0.2 rounded text-[10px] font-semibold bg-[#FFF4EA] text-[#C85D1A] border border-[#F2A65A]/40 hover:bg-[#FFEAD5] cursor-pointer"
                                    >
                                      #{t}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-white/75 text-[#263238] border border-white/90">
                            <Tag className="w-3 h-3 text-[#E87935]" />
                            {tx.category || 'General'}
                          </span>
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap">
                          <select
                            value={currentGroupId}
                            onChange={(e) => handleGroupReassign(tx._id, e.target.value)}
                            disabled={reassigningId === tx._id}
                            aria-label={`Assign group for ${tx.title}`}
                            className="text-[11px] glass-input rounded-lg px-2 py-1 text-[#263238] max-w-[140px] truncate cursor-pointer"
                          >
                            <option value="">Personal</option>
                            {groups.map((g) => (
                              <option key={g._id} value={g._id}>
                                {g.title}
                              </option>
                            ))}
                          </select>
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold ${getPaymentBadge(
                              tx.paymentMethod
                            )}`}
                          >
                            <CreditCard className="w-3 h-3 opacity-80" />
                            <span>{tx.paymentMethod || 'Other'}</span>
                          </span>
                        </td>

                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <span
                            className={`font-black text-sm font-sans tracking-tight ${
                              isIncome ? 'text-[#1E8E5A]' : 'text-[#263238]'
                            }`}
                          >
                            {isIncome ? '+' : '-'}
                            {formatINR(tx.amount)}
                          </span>
                        </td>

                        <td className="py-3 px-3 text-center whitespace-nowrap">
                          <div className="inline-flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => setViewingTx(tx)}
                              title="View details"
                              aria-label={`View ${tx.title}`}
                              className="p-1.5 text-[#7B8490] hover:text-[#1F2933] hover:bg-white/75 rounded-lg transition-colors cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditTransactionModal(tx)}
                              title="Edit transaction"
                              aria-label={`Edit ${tx.title}`}
                              className="p-1.5 text-[#7B8490] hover:text-[#E87935] hover:bg-[#FFF4EA] rounded-lg transition-colors cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(tx._id)}
                              disabled={deletingId === tx._id}
                              title="Delete transaction"
                              aria-label={`Delete ${tx.title}`}
                              className="p-1.5 text-[#7B8490] hover:text-[#D94E5A] hover:bg-[#D94E5A]/10 rounded-lg transition-colors disabled:opacity-40 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2 text-xs text-[#5C6672]">
              <span>
                Showing{' '}
                <strong className="text-[#263238]">
                  {(pagination.page - 1) * pagination.limit + 1}
                </strong>
                –
                <strong className="text-[#263238]">
                  {Math.min(pagination.page * pagination.limit, pagination.total)}
                </strong>{' '}
                of <strong className="text-[#263238]">{pagination.total}</strong> matching
                transactions
              </span>

              {pagination.totalPages > 1 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    disabled={currentPage <= 1}
                    className="px-3 py-1.5 glass-btn-secondary rounded-xl font-semibold disabled:opacity-40 cursor-pointer inline-flex items-center gap-1"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>Prev</span>
                  </button>
                  <span className="px-2.5 font-semibold text-[#263238]">
                    Page {pagination.page} / {pagination.totalPages}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setCurrentPage((p) => Math.min(pagination.totalPages, p + 1))
                    }
                    disabled={currentPage >= pagination.totalPages}
                    className="px-3 py-1.5 glass-btn-secondary rounded-xl font-semibold disabled:opacity-40 cursor-pointer inline-flex items-center gap-1"
                  >
                    <span>Next</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ── Desktop Portalized Anchored Liquid Glass Popover & Backdrop ── */}
      {isFilterPopupOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <>
            <div
              className="hidden md:block fixed inset-0 z-40 glass-modal-backdrop glass-filter-popover-backdrop transition-opacity"
              onClick={() => dismissFilterPopup(false)}
              aria-hidden="true"
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Explorer Filters"
              style={{
                top: `${desktopPopoverPos.top}px`,
                right: `${desktopPopoverPos.right}px`,
                maxHeight: `${desktopPopoverPos.maxHeight}px`,
              }}
              className="hidden md:flex flex-col fixed z-50 w-[min(90vw,680px)] glass-filter-popover rounded-3xl overflow-hidden animate-scale-in"
            >
              <form onSubmit={handleApplyFilters} className="flex flex-col min-h-0 flex-1">
                <div className="px-5 py-3.5 glass-modal-header flex items-center justify-between shrink-0">
                  <div className="flex items-center gap-2">
                    <SlidersHorizontal className="w-4 h-4 text-[#E87935]" />
                    <h3 className="font-bold text-sm text-[#1F2933]">Filter Transactions</h3>
                    {hasUnappliedDraftChanges && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FFF4EA] text-[#C85D1A] border border-[#F2A65A]/45">
                        Draft not applied
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => dismissFilterPopup(true)}
                    aria-label="Close filter popup"
                    className="w-8 h-8 rounded-xl glass-btn-secondary flex items-center justify-center text-[#525E6B] hover:text-[#1F2933] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-5 overflow-y-auto flex-1">{renderFilterSections('desk')}</div>

                {/* 8. Reset All & Apply Filters */}
                <div className="px-5 py-3.5 glass-modal-footer flex items-center justify-between gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleResetAllFilters}
                    className="px-4 py-2 text-xs font-semibold glass-btn-secondary rounded-xl cursor-pointer"
                  >
                    Reset All
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => dismissFilterPopup(true)}
                      className="px-3.5 py-2 text-xs font-semibold text-[#525E6B] hover:text-[#1F2933] rounded-xl cursor-pointer"
                    >
                      Close
                    </button>
                    <button
                      type="submit"
                      disabled={Boolean(draftValidationError)}
                      className="px-5 py-2 text-xs font-bold glass-btn-primary rounded-xl cursor-pointer disabled:opacity-45"
                    >
                      Apply Filters
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </>,
          document.body
        )}

      {/* ── Mobile Liquid Glass Bottom Sheet / Drawer (375px Safe) ───── */}
      {isFilterPopupOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 flex items-end"
          role="dialog"
          aria-modal="true"
          aria-label="Filter transactions"
        >
          <div
            className="fixed inset-0 glass-modal-backdrop"
            onClick={() => dismissFilterPopup(false)}
          />
          <form
            onSubmit={handleApplyFilters}
            className="relative z-10 w-full max-w-full overflow-x-hidden glass-filter-popover rounded-t-3xl max-h-[86dvh] flex flex-col animate-fade-in-up"
          >
            <div className="px-5 py-4 glass-modal-header flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <SlidersHorizontal className="w-4 h-4 text-[#E87935] shrink-0" />
                <h3 className="font-bold text-sm text-[#1F2933] truncate">Filter Transactions</h3>
              </div>
              <button
                type="button"
                onClick={() => dismissFilterPopup(true)}
                aria-label="Close filters"
                className="w-8 h-8 rounded-xl glass-btn-secondary flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto flex-1">{renderFilterSections('mob')}</div>
            <div className="px-4 py-3.5 glass-modal-footer flex items-center justify-between gap-2 shrink-0">
              <button
                type="button"
                onClick={handleResetAllFilters}
                className="px-3.5 py-2 text-xs font-semibold glass-btn-secondary rounded-xl cursor-pointer"
              >
                Reset All
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => dismissFilterPopup(true)}
                  className="px-3 py-2 text-xs font-semibold text-[#525E6B] hover:text-[#1F2933] rounded-xl cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={Boolean(draftValidationError)}
                  className="px-4 py-2 text-xs font-bold glass-btn-primary rounded-xl cursor-pointer disabled:opacity-45"
                >
                  Apply Filters
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* ── Transaction Detail View Modal ──────────────────────────── */}
      {viewingTx && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Transaction details"
        >
          <div
            className="fixed inset-0 glass-modal-backdrop"
            onClick={() => setViewingTx(null)}
          />
          <div className="relative z-10 w-full max-w-md glass-modal rounded-3xl overflow-hidden animate-scale-in">
            <div className="px-5 py-4 glass-modal-header flex items-center justify-between">
              <h3 className="font-bold text-sm text-[#1F2933]">Transaction Details</h3>
              <button
                type="button"
                onClick={() => setViewingTx(null)}
                aria-label="Close details"
                className="w-8 h-8 rounded-xl glass-btn-secondary flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-base text-[#1F2933]">{viewingTx.title}</span>
                <span
                  className={`font-black text-base ${
                    viewingTx.type === 'income' ? 'text-[#1E8E5A]' : 'text-[#D94E5A]'
                  }`}
                >
                  {viewingTx.type === 'income' ? '+' : '-'}
                  {formatINR(viewingTx.amount)}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2.5 p-3 glass-secondary rounded-2xl">
                <div>
                  <span className="block text-[10px] font-bold text-[#7B8490] uppercase">Type</span>
                  <span className="font-semibold capitalize text-[#1F2933]">{viewingTx.type}</span>
                </div>
                <div>
                  <span className="block text-[10px] font-bold text-[#7B8490] uppercase">Date</span>
                  <span className="font-semibold text-[#1F2933]">
                    {new Date(viewingTx.date || viewingTx.createdAt).toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] font-bold text-[#7B8490] uppercase">Category</span>
                  <span className="font-semibold text-[#1F2933]">{viewingTx.category}</span>
                </div>
                <div>
                  <span className="block text-[10px] font-bold text-[#7B8490] uppercase">Payment</span>
                  <span className="font-semibold text-[#1F2933]">
                    {viewingTx.paymentMethod || 'Other'}
                  </span>
                </div>
                <div className="col-span-2">
                  <span className="block text-[10px] font-bold text-[#7B8490] uppercase">Group</span>
                  <span className="font-semibold text-[#1F2933]">
                    {viewingTx.group?.title || 'Personal Transaction'}
                  </span>
                </div>
                {viewingTx.note && (
                  <div className="col-span-2">
                    <span className="block text-[10px] font-bold text-[#7B8490] uppercase">Notes</span>
                    <span className="text-[#1F2933]">{viewingTx.note}</span>
                  </div>
                )}
                {Array.isArray(viewingTx.tags) && viewingTx.tags.length > 0 && (
                  <div className="col-span-2">
                    <span className="block text-[10px] font-bold text-[#7B8490] uppercase mb-1">
                      Tags
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {viewingTx.tags.map((t) => (
                        <span
                          key={t}
                          className="px-2 py-0.5 rounded-md bg-[#FFF4EA] text-[#C85D1A] border border-[#F2A65A]/40 font-semibold"
                        >
                          #{t}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
            <div className="px-5 py-3.5 glass-modal-footer flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  const target = viewingTx;
                  setViewingTx(null);
                  openEditTransactionModal(target);
                }}
                className="px-4 py-2 text-xs font-bold glass-btn-primary rounded-xl cursor-pointer inline-flex items-center gap-1.5"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Edit</span>
              </button>
              <button
                type="button"
                onClick={() => setViewingTx(null)}
                className="px-4 py-2 text-xs font-semibold glass-btn-secondary rounded-xl cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
