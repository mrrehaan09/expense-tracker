import { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  Search,
  X,
  MessageSquare,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  RotateCw,
  CheckCircle2,
  Bug,
  Lightbulb,
  LifeBuoy,
  MessageCircle,
} from 'lucide-react';
import { fetchAdminFeedback, updateAdminFeedback } from '../../api/adminApi';
import { formatAdminDate } from '../../utils/formatters';
import AdminConfirmModal from '../../components/admin/AdminConfirmModal';
import { TableRowSkeleton } from '../../components/LoadingSkeleton';

const STATUS_STYLES = {
  open: 'bg-[#D9822B]/10 text-[#D9822B] border-[#D9822B]/25',
  in_progress: 'bg-[#2563EB]/10 text-[#2563EB] border-[#2563EB]/25',
  resolved: 'bg-[#1E8E5A]/10 text-[#1E8E5A] border-[#1E8E5A]/25',
  closed: 'bg-[#F7F5F1] text-[#5C6672] border-[#263238]/[0.09]',
};

const TYPE_META = {
  bug: { label: 'Bug', icon: Bug, cls: 'text-[#D94E5A] bg-[#D94E5A]/10 border-[#D94E5A]/25' },
  feature: {
    label: 'Feature',
    icon: Lightbulb,
    cls: 'text-[#C85D1A] bg-[#FFF4EA] border-[#F2A65A]/35',
  },
  support: {
    label: 'Support',
    icon: LifeBuoy,
    cls: 'text-[#2563EB] bg-[#2563EB]/10 border-[#2563EB]/25',
  },
  feedback: {
    label: 'Feedback',
    icon: MessageCircle,
    cls: 'text-[#1E8E5A] bg-[#1E8E5A]/10 border-[#1E8E5A]/25',
  },
};

export default function SuperAdminFeedbackPage() {
  const outletContext = useOutletContext() || {};
  const { refreshTrigger = 0, setIsRefreshing } = outletContext;

  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selectedItem, setSelectedItem] = useState(null);
  const [pendingStatus, setPendingStatus] = useState(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [updateLoading, setUpdateLoading] = useState(false);
  const [updateError, setUpdateError] = useState('');
  const [toastMsg, setToastMsg] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadFeedback = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) {
        setIsRefreshing?.(true);
      } else {
        setLoading(true);
      }
      setError('');

      try {
        const params = {
          page,
          limit: 10,
          status: statusFilter,
          type: typeFilter,
        };
        if (debouncedSearch) params.search = debouncedSearch;

        const data = await fetchAdminFeedback(params);
        if (data?.success) {
          setItems(data.feedback || []);
          setPagination(data.pagination || { page: 1, limit: 10, total: 0, totalPages: 1 });
        } else {
          setError('Unexpected response from feedback endpoint.');
        }
      } catch (err) {
        setError(
          err.response?.data?.message ||
            'Unable to load feedback entries. Please verify backend connectivity.'
        );
      } finally {
        setLoading(false);
        setIsRefreshing?.(false);
      }
    },
    [page, debouncedSearch, statusFilter, typeFilter, setIsRefreshing]
  );

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) loadFeedback(refreshTrigger > 0);
    });
    return () => {
      active = false;
    };
  }, [loadFeedback, refreshTrigger]);

  const handleOpenUpdateConfirm = (targetStatus) => {
    setPendingStatus(targetStatus);
    setUpdateError('');
    setConfirmOpen(true);
  };

  const handleConfirmUpdate = async (adminNotes) => {
    if (!selectedItem || !pendingStatus) return;
    setUpdateLoading(true);
    setUpdateError('');

    try {
      const payload = { status: pendingStatus };
      if (adminNotes) payload.adminNotes = adminNotes;

      const data = await updateAdminFeedback(selectedItem._id, payload);
      if (data?.success && data?.feedback) {
        setItems((prev) =>
          prev.map((item) =>
            item._id === selectedItem._id ? { ...item, ...data.feedback } : item
          )
        );
        setSelectedItem((prev) => (prev ? { ...prev, ...data.feedback } : prev));
        setToastMsg(`Feedback marked as "${pendingStatus.replace('_', ' ')}".`);
        setConfirmOpen(false);
      }
    } catch (err) {
      setUpdateError(err.response?.data?.message || 'Failed to update feedback status.');
    } finally {
      setUpdateLoading(false);
    }
  };

  const hasFilters = Boolean(debouncedSearch || statusFilter !== 'all' || typeFilter !== 'all');

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header & Filters */}
      <div className="glass-surface rounded-2xl p-4 sm:p-5 border border-[#263238]/[0.09] shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#263238]">User Feedback &amp; Bug Reports</h2>
            <p className="text-xs text-[#5C6672]">
              Review submissions, inspect user context, and triage resolution status
            </p>
          </div>
          <span className="self-start sm:self-auto text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-[#F7F5F1] border border-[#263238]/[0.09] text-[#C85D1A]">
            {pagination.total.toLocaleString('en-IN')} Total
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-6 relative">
            <Search className="w-4 h-4 text-[#5C6672] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search subject, message, or user email…"
              aria-label="Search feedback"
              className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-[#F7F5F1] border border-[#263238]/[0.09] focus:border-[#E87935] text-xs text-[#263238] placeholder-[#7B8490] outline-none transition"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#5C6672] hover:text-[#263238] cursor-pointer"
                aria-label="Clear feedback search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="md:col-span-3">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by feedback status"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F5F1] border border-[#263238]/[0.09] focus:border-[#E87935] text-xs text-[#263238] outline-none transition cursor-pointer"
            >
              <option value="all">All Statuses</option>
              <option value="open">Open</option>
              <option value="in_progress">In Progress</option>
              <option value="resolved">Resolved</option>
              <option value="closed">Closed</option>
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by feedback type"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F5F1] border border-[#263238]/[0.09] focus:border-[#E87935] text-xs text-[#263238] outline-none transition cursor-pointer"
            >
              <option value="all">All Categories</option>
              <option value="bug">Bug Report</option>
              <option value="feature">Feature Request</option>
              <option value="support">Support</option>
              <option value="feedback">General Feedback</option>
            </select>
          </div>
        </div>
      </div>

      {/* Success Toast */}
      {toastMsg && (
        <div className="p-3.5 rounded-xl bg-[#1E8E5A]/10 border border-[#1E8E5A]/30 text-[#263238] text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#1E8E5A]" />
            <span>{toastMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setToastMsg('')}
            className="text-[#5C6672] hover:text-[#263238] cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Error Banner */}
      {error && (
        <div className="p-4 rounded-2xl bg-[#D94E5A]/10 border border-[#D94E5A]/30 text-[#D94E5A] text-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => loadFeedback(false)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D94E5A]/20 text-[#263238] font-bold cursor-pointer"
          >
            <RotateCw className="w-3 h-3" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* Loading */}
      {loading && (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <TableRowSkeleton key={i} />
          ))}
        </div>
      )}

      {/* Empty State */}
      {!loading && !error && items.length === 0 && (
        <div className="glass-surface rounded-2xl p-10 border border-[#263238]/[0.09] text-center space-y-3">
          <MessageSquare className="w-6 h-6 text-[#5C6672] mx-auto" />
          <div className="space-y-1">
            <p className="text-sm font-bold text-[#263238]">No feedback entries found</p>
            <p className="text-xs text-[#5C6672]">
              {hasFilters
                ? 'Try clearing your active status, category, or search filters.'
                : 'User bug reports and feedback submissions will appear here.'}
            </p>
          </div>
          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchInput('');
                setDebouncedSearch('');
                setStatusFilter('all');
                setTypeFilter('all');
                setPage(1);
              }}
              className="px-4 py-2 rounded-xl bg-[#E87935] text-white text-xs font-bold cursor-pointer"
            >
              Reset Filters
            </button>
          )}
        </div>
      )}

      {/* Listing + Detail Split View */}
      {!loading && items.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Feedback List */}
          <div
            className={`${
              selectedItem ? 'lg:col-span-7' : 'lg:col-span-12'
            } glass-surface rounded-2xl border border-[#263238]/[0.09] shadow-xs overflow-hidden`}
          >
            <div className="divide-y divide-[#263238]/[0.08]">
              {items.map((item) => {
                const typeInfo = TYPE_META[item.type] || TYPE_META.feedback;
                const TypeIcon = typeInfo.icon;
                const isSelected = selectedItem?._id === item._id;

                return (
                  <button
                    key={item._id}
                    type="button"
                    onClick={() => setSelectedItem(item)}
                    className={`w-full text-left p-4 sm:p-5 transition-colors cursor-pointer space-y-2 ${
                      isSelected ? 'bg-[#F7F5F1] border-l-2 border-l-[#E87935]' : 'hover:bg-[#F7F5F1]/80'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase border shrink-0 ${typeInfo.cls}`}
                        >
                          <TypeIcon className="w-3 h-3" />
                          <span>{typeInfo.label}</span>
                        </span>
                        <h3 className="text-xs sm:text-sm font-bold text-[#263238] truncate">
                          {item.subject}
                        </h3>
                      </div>

                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase border shrink-0 ${
                          STATUS_STYLES[item.status] || STATUS_STYLES.open
                        }`}
                      >
                        {item.status?.replace('_', ' ')}
                      </span>
                    </div>

                    <p className="text-xs text-[#5C6672] line-clamp-2">{item.message}</p>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#7B8490] pt-1">
                      <span>
                        {item.user?.name || item.name || 'Anonymous'} (
                        {item.user?.email || item.email || 'no email'})
                      </span>
                      <span>{formatAdminDate(item.createdAt, true)}</span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Pagination */}
            <div className="px-4 sm:px-5 py-3.5 border-t border-[#263238]/[0.09] bg-[#F7F5F1]/80 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
              <span className="text-[#5C6672]">
                Page <strong className="text-[#263238]">{pagination.page}</strong> of{' '}
                <strong className="text-[#263238]">{pagination.totalPages}</strong>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={pagination.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#F7F5F1] text-[#263238] border border-[#263238]/[0.09] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Prev</span>
                </button>
                <button
                  type="button"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#F7F5F1] text-[#263238] border border-[#263238]/[0.09] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Feedback Detail Panel */}
          {selectedItem && (
            <div className="lg:col-span-5 glass-surface rounded-2xl p-5 sm:p-6 border border-[#263238]/[0.09] shadow-xs space-y-5 self-start lg:sticky lg:top-24">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#C85D1A]">
                    Feedback Detail
                  </span>
                  <h3 className="text-base font-bold text-[#263238]">{selectedItem.subject}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedItem(null)}
                  className="p-1.5 rounded-lg text-[#5C6672] hover:text-[#263238] hover:bg-[#F7F5F1] cursor-pointer"
                  aria-label="Close feedback detail"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-3.5 rounded-xl bg-[#F7F5F1] border border-[#263238]/[0.09] text-xs text-[#263238] leading-relaxed whitespace-pre-wrap">
                {selectedItem.message}
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-[#5C6672]">Submitted By</span>
                  <span className="font-semibold text-[#263238] text-right">
                    {selectedItem.user?.name || selectedItem.name || 'Anonymous'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#5C6672]">Email</span>
                  <span className="text-[#263238] truncate">
                    {selectedItem.user?.email || selectedItem.email || '—'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#5C6672]">Submitted At</span>
                  <span className="text-[#263238]">
                    {formatAdminDate(selectedItem.createdAt, true)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#5C6672]">Priority</span>
                  <span className="uppercase font-bold text-[#C85D1A]">{selectedItem.priority}</span>
                </div>
                {selectedItem.adminNotes && (
                  <div className="pt-2 border-t border-[#263238]/[0.09]">
                    <span className="text-[#5C6672] block mb-1">Admin Notes</span>
                    <p className="text-[#263238] bg-[#F7F5F1] p-2.5 rounded-lg border border-[#263238]/[0.09]">
                      {selectedItem.adminNotes}
                    </p>
                  </div>
                )}
              </div>

              {/* Status Triage Buttons */}
              <div className="pt-3 border-t border-[#263238]/[0.09] space-y-2.5">
                <span className="block text-[11px] font-bold uppercase tracking-wider text-[#5C6672]">
                  Update Triage Status
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { key: 'open', label: 'Mark Open' },
                    { key: 'in_progress', label: 'In Progress' },
                    { key: 'resolved', label: 'Resolve' },
                    { key: 'closed', label: 'Close' },
                  ].map((btn) => (
                    <button
                      key={btn.key}
                      type="button"
                      disabled={selectedItem.status === btn.key}
                      onClick={() => handleOpenUpdateConfirm(btn.key)}
                      className={`px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                        btn.key === 'resolved'
                          ? 'bg-[#1E8E5A]/15 hover:bg-[#1E8E5A]/25 text-[#1E8E5A] border-[#1E8E5A]/30'
                          : 'bg-[#F7F5F1] hover:bg-[#EFECE6] text-[#263238] border-[#263238]/[0.09]'
                      }`}
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      <AdminConfirmModal
        isOpen={confirmOpen}
        title={`Update feedback to "${pendingStatus?.replace('_', ' ')}"?`}
        description="This updates the feedback triage status and records the action in the Super Admin Audit Log."
        confirmLabel="Update Feedback"
        tone={pendingStatus === 'resolved' ? 'emerald' : 'gold'}
        reasonLabel="Resolution / Admin Notes (optional)"
        reasonPlaceholder="Add triage notes for this submission…"
        defaultReason={selectedItem?.adminNotes || ''}
        loading={updateLoading}
        error={updateError}
        onClose={() => !updateLoading && setConfirmOpen(false)}
        onConfirm={handleConfirmUpdate}
      />
    </div>
  );
}
