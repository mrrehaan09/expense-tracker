import { useState, useMemo, useEffect } from 'react';
import {
  X,
  FileDown,
  CheckCircle2,
  Calendar,
  Layers,
  AlertCircle,
  Users,
  CalendarRange,
} from 'lucide-react';
import { exportTransactionsPDF, formatDatePdf } from '../utils/pdfExport';
import { formatINR } from '../utils/formatters';
import { useExpenses } from '../context/ExpenseContext';

// Helper: Format Date object to local YYYY-MM-DD
const toLocalDateString = (d) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

// Helper: Extract YYYY-MM-DD from any date input
export const getTxDateString = (dateVal) => {
  if (!dateVal) return '';
  if (typeof dateVal === 'string' && /^\d{4}-\d{2}-\d{2}/.test(dateVal)) {
    return dateVal.slice(0, 10);
  }
  const d = new Date(dateVal);
  if (isNaN(d.getTime())) return '';
  return toLocalDateString(d);
};

// Presets date calculation
export const getPresetDates = (presetKey) => {
  const now = new Date();
  const todayStr = toLocalDateString(now);

  switch (presetKey) {
    case 'this_month': {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      return {
        startDate: toLocalDateString(start),
        endDate: toLocalDateString(end),
        label: 'This Month',
      };
    }
    case 'last_month': {
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const end = new Date(now.getFullYear(), now.getMonth(), 0);
      return {
        startDate: toLocalDateString(start),
        endDate: toLocalDateString(end),
        label: 'Last Month',
      };
    }
    case 'last_30_days': {
      const start = new Date(now.getTime() - 29 * 24 * 60 * 60 * 1000);
      return {
        startDate: toLocalDateString(start),
        endDate: todayStr,
        label: 'Last 30 Days',
      };
    }
    case 'this_week': {
      const day = now.getDay();
      const diffToMonday = day === 0 ? 6 : day - 1;
      const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - diffToMonday);
      const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
      return {
        startDate: toLocalDateString(monday),
        endDate: toLocalDateString(sunday),
        label: 'This Week',
      };
    }
    case 'all': {
      return {
        startDate: '',
        endDate: '',
        label: 'All Time',
      };
    }
    case 'custom':
    default: {
      return {
        startDate: '',
        endDate: '',
        label: 'Custom Range',
      };
    }
  }
};

const PRESET_OPTIONS = [
  { key: 'this_month', label: 'This Month' },
  { key: 'last_month', label: 'Last Month' },
  { key: 'last_30_days', label: 'Last 30 Days' },
  { key: 'this_week', label: 'This Week' },
  { key: 'all', label: 'All Time' },
  { key: 'custom', label: 'Custom Range' },
];

export default function ExportPdfModal({
  isOpen,
  onClose,
  allTransactions: propsAllTransactions = null,
  filteredTransactions: _ignoredFiltered = null,
  groups: propsGroups = null,
  user: propsUser = null,
  defaultPreset = 'this_month',
  initialStartDate = '',
  initialEndDate = '',
  initialGroup = 'all',
  pageFilters = null,
  currentFilterLabel = '',
  filterDetails = '',
}) {
  const expenseCtx = useExpenses();
  const rawTransactions = propsAllTransactions || expenseCtx?.transactions || [];
  const groups = propsGroups || expenseCtx?.groups || [];
  const user = propsUser || expenseCtx?.user || null;

  // Selected preset state
  const [selectedPreset, setSelectedPreset] = useState(defaultPreset);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedGroup, setSelectedGroup] = useState(initialGroup || 'all'); // 'all' | 'personal' | groupId
  const [includePageFilters, setIncludePageFilters] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportSuccess, setExportSuccess] = useState('');

  // Sync state whenever modal opens
  useEffect(() => {
    if (isOpen) {
      const preset = defaultPreset || 'this_month';
      setSelectedPreset(preset);

      if (preset === 'custom' && initialStartDate && initialEndDate) {
        setStartDate(initialStartDate);
        setEndDate(initialEndDate);
      } else {
        const dates = getPresetDates(preset);
        setStartDate(dates.startDate);
        setEndDate(dates.endDate);
      }

      setSelectedGroup(initialGroup || 'all');

      // Check if page has active filters
      const hasPageFilters = Boolean(
        pageFilters &&
          ((pageFilters.type && pageFilters.type !== 'all') ||
            (pageFilters.category && pageFilters.category !== 'all') ||
            (pageFilters.paymentMethod && pageFilters.paymentMethod !== 'all') ||
            (pageFilters.search && pageFilters.search.trim().length > 0))
      );
      setIncludePageFilters(hasPageFilters);
      setExportSuccess('');
      setIsExporting(false);
    }
  }, [isOpen, defaultPreset, initialStartDate, initialEndDate, initialGroup, pageFilters]);

  // Handle Preset Button Click
  const handlePresetSelect = (presetKey) => {
    setSelectedPreset(presetKey);
    const dates = getPresetDates(presetKey);
    setStartDate(dates.startDate);
    setEndDate(dates.endDate);
  };

  // Handle Manual Date Picker Changes
  const handleStartDateChange = (val) => {
    setStartDate(val);
    setSelectedPreset('custom');
  };

  const handleEndDateChange = (val) => {
    setEndDate(val);
    setSelectedPreset('custom');
  };

  // Date Validation
  const dateValidationError = useMemo(() => {
    if (selectedPreset === 'all') return null;
    if (!startDate || !endDate) {
      return 'Please specify both Start Date and End Date.';
    }
    if (startDate > endDate) {
      return 'Start Date cannot be later than End Date.';
    }
    return null;
  }, [selectedPreset, startDate, endDate]);

  // Filtered dataset strictly shared by live preview AND PDF export
  const filteredTransactions = useMemo(() => {
    if (!rawTransactions || rawTransactions.length === 0) return [];
    if (dateValidationError) return [];

    return rawTransactions.filter((tx) => {
      // 1. Date Filter (inclusive of both calendar dates)
      if (selectedPreset !== 'all') {
        if (!startDate || !endDate) return false;
        const txDateStr = getTxDateString(tx.date || tx.createdAt);
        if (!txDateStr) return false;
        if (txDateStr < startDate || txDateStr > endDate) return false;
      }

      // 2. Group Filter
      if (selectedGroup === 'personal') {
        if (tx.group) return false;
      } else if (selectedGroup !== 'all') {
        const txGroupId = tx.group?._id || (typeof tx.group === 'string' ? tx.group : null);
        if (txGroupId !== selectedGroup) return false;
      }

      // 3. Active Page Filters (if user opted to include them)
      if (includePageFilters && pageFilters) {
        if (pageFilters.type && pageFilters.type !== 'all' && tx.type !== pageFilters.type) {
          return false;
        }
        if (pageFilters.category && pageFilters.category !== 'all' && tx.category !== pageFilters.category) {
          return false;
        }
        if (
          pageFilters.paymentMethod &&
          pageFilters.paymentMethod !== 'all' &&
          (tx.paymentMethod || 'Other') !== pageFilters.paymentMethod
        ) {
          return false;
        }
        if (pageFilters.search && pageFilters.search.trim()) {
          const q = pageFilters.search.trim().toLowerCase();
          const match =
            (tx.title && tx.title.toLowerCase().includes(q)) ||
            (tx.category && tx.category.toLowerCase().includes(q)) ||
            (tx.paymentMethod && tx.paymentMethod.toLowerCase().includes(q)) ||
            (tx.note && tx.note.toLowerCase().includes(q));
          if (!match) return false;
        }
      }

      return true;
    });
  }, [
    rawTransactions,
    selectedPreset,
    startDate,
    endDate,
    dateValidationError,
    selectedGroup,
    includePageFilters,
    pageFilters,
  ]);

  // Live preview metrics (strictly matching filtered dataset)
  const { previewIncome, previewExpense, previewBalance, previewCount } = useMemo(() => {
    let inc = 0;
    let exp = 0;
    filteredTransactions.forEach((tx) => {
      const amt = Number(tx.amount) || 0;
      if (tx.type === 'income') inc += amt;
      else exp += amt;
    });
    return {
      previewIncome: inc,
      previewExpense: exp,
      previewBalance: inc - exp,
      previewCount: filteredTransactions.length,
    };
  }, [filteredTransactions]);

  if (!isOpen) return null;

  // Active group details for headline
  const activeGroupObj =
    selectedGroup !== 'all' && selectedGroup !== 'personal'
      ? groups.find((g) => g._id === selectedGroup)
      : null;

  // Handle PDF Export
  const handleExport = async () => {
    if (dateValidationError || filteredTransactions.length === 0) return;

    setIsExporting(true);
    setExportSuccess('');

    try {
      await new Promise((resolve) => setTimeout(resolve, 150));

      // 1. Date Range Label
      let dateRangeLabel = 'All Time';
      if (selectedPreset === 'this_month') {
        dateRangeLabel = `This Month (${formatDatePdf(startDate)} - ${formatDatePdf(endDate)})`;
      } else if (selectedPreset === 'last_month') {
        dateRangeLabel = `Last Month (${formatDatePdf(startDate)} - ${formatDatePdf(endDate)})`;
      } else if (selectedPreset === 'last_30_days') {
        dateRangeLabel = `Last 30 Days (${formatDatePdf(startDate)} - ${formatDatePdf(endDate)})`;
      } else if (selectedPreset === 'this_week') {
        dateRangeLabel = `This Week (${formatDatePdf(startDate)} - ${formatDatePdf(endDate)})`;
      } else if (selectedPreset === 'custom') {
        dateRangeLabel = `${formatDatePdf(startDate)} to ${formatDatePdf(endDate)}`;
      }

      // 2. Scope & Group Titles
      let groupTitle = null;
      let scopeTitle = 'Financial Statement';
      if (selectedGroup === 'personal') {
        scopeTitle = 'Personal Transactions';
      } else if (activeGroupObj) {
        groupTitle = activeGroupObj.title;
        scopeTitle = `Group: ${activeGroupObj.title}`;
      }

      // 3. Optional Filter Details Subtitle
      let filterDetailsText = null;
      if (includePageFilters && pageFilters) {
        const parts = [];
        if (pageFilters.type && pageFilters.type !== 'all') parts.push(`Type: ${pageFilters.type}`);
        if (pageFilters.category && pageFilters.category !== 'all') parts.push(`Category: ${pageFilters.category}`);
        if (pageFilters.paymentMethod && pageFilters.paymentMethod !== 'all') parts.push(`Payment: ${pageFilters.paymentMethod}`);
        if (pageFilters.search && pageFilters.search.trim()) parts.push(`Search: "${pageFilters.search.trim()}"`);
        if (parts.length > 0) filterDetailsText = parts.join(' | ');
      } else if (filterDetails && includePageFilters) {
        filterDetailsText = filterDetails;
      }

      const res = exportTransactionsPDF({
        transactions: filteredTransactions,
        user,
        scopeTitle,
        dateRangeLabel,
        filterDetails: filterDetailsText,
        groupTitle,
      });

      if (res?.success) {
        setExportSuccess(`Successfully downloaded: ${res.fileName}`);
        setTimeout(() => {
          setExportSuccess('');
          onClose();
        }, 1600);
      }
    } catch (err) {
      console.error('PDF generation error:', err);
      alert('Failed to generate PDF. Please try again.');
    } finally {
      setIsExporting(false);
    }
  };

  const hasPageFilters = Boolean(
    pageFilters &&
      ((pageFilters.type && pageFilters.type !== 'all') ||
        (pageFilters.category && pageFilters.category !== 'all') ||
        (pageFilters.paymentMethod && pageFilters.paymentMethod !== 'all') ||
        (pageFilters.search && pageFilters.search.trim().length > 0))
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto" role="dialog" aria-modal="true">
      {/* Backdrop */}
      <div
        className="fixed inset-0 glass-dialog-backdrop transition-opacity"
        onClick={onClose}
      />

      {/* Modal Dialog */}
      <div className="relative w-full max-w-xl glass-dialog rounded-3xl overflow-hidden z-10 flex flex-col max-h-[92vh] animate-scale-in">
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 glass-modal-header flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-2xl glass-secondary text-[#E87935] flex items-center justify-center">
              <FileDown className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-sm sm:text-base text-[#1F2933]">
                Export Financial Statement (PDF)
              </h3>
              <p className="text-xs text-[#525E6B]">
                Professional ledger formatted in Indian Rupees (Rs.)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export modal"
            className="w-8 h-8 rounded-xl glass-btn-secondary flex items-center justify-center text-[#525E6B] hover:text-[#1F2933] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 sm:p-6 space-y-5 overflow-y-auto flex-1">
          {/* Success Banner */}
          {exportSuccess && (
            <div className="p-3 bg-[#1E8E5A]/15 border border-[#1E8E5A]/30 text-[#1E8E5A] text-xs font-semibold rounded-xl flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#1E8E5A] flex-shrink-0" />
              <span>{exportSuccess}</span>
            </div>
          )}

          {/* Date Range Presets */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-bold text-[#263238] uppercase tracking-wider flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#E87935]" />
                Select Date Range Preset
              </label>
              <span className="text-[11px] text-[#5C6672] font-medium">
                {selectedPreset === 'all'
                  ? 'Complete history'
                  : selectedPreset === 'custom'
                  ? 'Custom calendar dates'
                  : 'Automatic range'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {PRESET_OPTIONS.map((opt) => {
                const isActive = selectedPreset === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => handlePresetSelect(opt.key)}
                    className={`px-3 py-2 text-xs font-bold rounded-xl border transition-all text-center cursor-pointer ${
                      isActive
                        ? 'bg-[#E87935] text-white border-[#E87935] shadow-xs'
                        : 'bg-[#F7F5F1] hover:bg-[#F7F5F1] text-[#5C6672] hover:text-[#263238] border-[#263238]/[0.10]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Start and End Date Inputs */}
          <div className="p-3.5 bg-[#F7F5F1] rounded-xl border border-[#263238]/[0.10] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#263238] flex items-center gap-1.5">
                <CalendarRange className="w-3.5 h-3.5 text-[#E87935]" />
                Timeframe Boundaries
              </span>
              {selectedPreset !== 'all' && selectedPreset !== 'custom' && (
                <span className="text-[10px] bg-[#F7F5F1] text-[#E87935] border border-[#263238]/[0.10] px-2 py-0.5 rounded-md font-semibold">
                  Preset Applied
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#5C6672] mb-1">
                  Start Date (Inclusive)
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => handleStartDateChange(e.target.value)}
                  disabled={selectedPreset === 'all'}
                  className="w-full px-3 py-1.5 bg-[#F7F5F1] border border-[#263238]/[0.10] rounded-lg text-xs font-medium text-[#263238] focus:outline-none focus:border-[#E87935] disabled:bg-[#F7F5F1]/90 disabled:text-[#7B8490] disabled:border-[#24211D] disabled:cursor-not-allowed"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#5C6672] mb-1">
                  End Date (Inclusive)
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => handleEndDateChange(e.target.value)}
                  disabled={selectedPreset === 'all'}
                  className="w-full px-3 py-1.5 bg-[#F7F5F1] border border-[#263238]/[0.10] rounded-lg text-xs font-medium text-[#263238] focus:outline-none focus:border-[#E87935] disabled:bg-[#F7F5F1]/90 disabled:text-[#7B8490] disabled:border-[#24211D] disabled:cursor-not-allowed"
                />
              </div>
            </div>

            {/* Date Validation Alert */}
            {dateValidationError && (
              <div className="p-2.5 bg-[#D94E5A]/15 border border-[#D94E5A]/30 text-[#D94E5A] text-xs font-medium rounded-lg flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-[#D94E5A] flex-shrink-0" />
                <span>{dateValidationError}</span>
              </div>
            )}
          </div>

          {/* Group Filter Selection */}
          <div>
            <label className="block text-xs font-bold text-[#263238] uppercase tracking-wider mb-2 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-[#E87935]" />
              Filter by Expense Group
            </label>
            <div className="relative">
              <select
                value={selectedGroup}
                onChange={(e) => setSelectedGroup(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[#F7F5F1] border border-[#263238]/[0.10] rounded-xl text-xs font-semibold text-[#263238] focus:outline-none focus:border-[#E87935] cursor-pointer"
              >
                <option value="all">All Transactions (Personal & All Groups)</option>
                <option value="personal">Personal Transactions Only (No Group)</option>
                {groups.length > 0 && (
                  <optgroup label="Expense Groups">
                    {groups.map((grp) => (
                      <option key={grp._id} value={grp._id}>
                        Group: {grp.title} {grp.color ? `(${grp.color})` : ''}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>
            {activeGroupObj && (
              <p className="mt-1.5 text-[11px] text-[#E87935] font-medium">
                Export will prominently display group &ldquo;{activeGroupObj.title}&rdquo; in the PDF report header.
              </p>
            )}
          </div>

          {/* Include Active Page Filters (if applicable) */}
          {hasPageFilters && (
            <div className="p-3 bg-[#F7F5F1] rounded-xl border border-[#263238]/[0.10] flex items-start gap-2.5">
              <input
                type="checkbox"
                id="includePageFilters"
                checked={includePageFilters}
                onChange={(e) => setIncludePageFilters(e.target.checked)}
                className="mt-0.5 rounded border-[#263238]/[0.10] text-[#E87935] focus:ring-[#E87935] cursor-pointer accent-[#E87935]"
              />
              <label htmlFor="includePageFilters" className="text-xs text-[#5C6672] cursor-pointer">
                <span className="font-bold text-[#263238]">Include active table filters: </span>
                <span className="text-[#5C6672]">
                  {currentFilterLabel ? `${currentFilterLabel} ` : ''}
                  {filterDetails ? `(${filterDetails})` : ''}
                </span>
              </label>
            </div>
          )}

          {/* Live Preview Summary (Mathematically identical to exported rows) */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-bold text-[#263238] uppercase tracking-wider flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-[#E87935]" />
                Live Statement Preview
              </label>
              <span className="text-[11px] font-bold text-[#E87935]">
                {previewCount} transaction{previewCount === 1 ? '' : 's'} selected
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="p-3 rounded-xl bg-[#F7F5F1] border border-[#263238]/[0.10]">
                <div className="text-[10px] font-bold text-[#5C6672] uppercase tracking-wider">
                  Records
                </div>
                <div className="text-sm sm:text-base font-extrabold text-[#263238] mt-1">
                  {previewCount}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[#1E8E5A]/10 border border-[#1E8E5A]/30">
                <div className="text-[10px] font-bold text-[#1E8E5A] uppercase tracking-wider">
                  Total Income
                </div>
                <div className="text-sm sm:text-base font-extrabold text-[#1E8E5A] mt-1">
                  +{formatINR(previewIncome)}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[#D94E5A]/10 border border-[#D94E5A]/30">
                <div className="text-[10px] font-bold text-[#D94E5A] uppercase tracking-wider">
                  Total Expenses
                </div>
                <div className="text-sm sm:text-base font-extrabold text-[#D94E5A] mt-1">
                  -{formatINR(previewExpense)}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[#F7F5F1] border border-[#263238]/[0.10]">
                <div className="text-[10px] font-bold text-[#5C6672] uppercase tracking-wider">
                  Net Balance
                </div>
                <div
                  className={`text-sm sm:text-base font-extrabold mt-1 ${
                    previewBalance >= 0 ? 'text-[#1E8E5A]' : 'text-[#D94E5A]'
                  }`}
                >
                  {formatINR(previewBalance)}
                </div>
              </div>
            </div>

            {previewCount === 0 && !dateValidationError && (
              <p className="mt-2.5 text-xs text-[#F59E0B] bg-[#F59E0B]/15 p-2.5 rounded-lg border border-[#F59E0B]/30 font-medium">
                No transactions match this timeframe and filter combination. Please select a broader date range.
              </p>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-5 sm:px-6 py-4 glass-modal-footer flex items-center justify-end gap-3 flex-shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold glass-btn-secondary rounded-xl cursor-pointer"
          >
            Cancel
          </button>

          <button
            type="button"
            onClick={handleExport}
            disabled={isExporting || Boolean(dateValidationError) || previewCount === 0}
            className="inline-flex items-center gap-2 px-5 py-2 glass-btn-primary text-xs font-bold rounded-xl shadow-sm transition disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            {isExporting ? (
              <>
                <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                <span>Generating PDF...</span>
              </>
            ) : (
              <>
                <FileDown className="w-4 h-4" />
                <span>Download PDF Statement ({previewCount})</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
