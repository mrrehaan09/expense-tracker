import { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  Search,
  X,
  FileText,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  RotateCw,
  ShieldCheck,
  Calendar,
} from 'lucide-react';
import { fetchAdminAuditLogs } from '../../api/adminApi';
import { formatAdminDate } from '../../utils/formatters';
import { TableRowSkeleton } from '../../components/LoadingSkeleton';

export default function SuperAdminAuditLogsPage() {
  const outletContext = useOutletContext() || {};
  const { refreshTrigger = 0, setIsRefreshing } = outletContext;

  const [logs, setLogs] = useState([]);
  const [actions, setActions] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });

  const [actionFilter, setActionFilter] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(1);

  const [selectedLog, setSelectedLog] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadLogs = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) {
        setIsRefreshing?.(true);
      } else {
        setLoading(true);
      }
      setError('');

      try {
        const params = { page, limit: 15 };
        if (actionFilter !== 'all') params.action = actionFilter;
        if (debouncedSearch) params.search = debouncedSearch;
        if (startDate) params.startDate = startDate;
        if (endDate) params.endDate = endDate;

        const data = await fetchAdminAuditLogs(params);
        if (data?.success) {
          setLogs(data.auditLogs || []);
          setActions(data.actions || []);
          setPagination(data.pagination || { page: 1, limit: 15, total: 0, totalPages: 1 });
        } else {
          setError('Unexpected response format from audit logs endpoint.');
        }
      } catch (err) {
        setError(
          err.response?.data?.message ||
            'Unable to fetch audit logs. Please verify backend connectivity.'
        );
      } finally {
        setLoading(false);
        setIsRefreshing?.(false);
      }
    },
    [page, actionFilter, debouncedSearch, startDate, endDate, setIsRefreshing]
  );

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) loadLogs(refreshTrigger > 0);
    });
    return () => {
      active = false;
    };
  }, [loadLogs, refreshTrigger]);

  const hasFilters = Boolean(
    debouncedSearch || actionFilter !== 'all' || startDate || endDate
  );

  const clearFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setActionFilter('all');
    setStartDate('');
    setEndDate('');
    setPage(1);
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Filter Bar */}
      <div className="glass-surface rounded-2xl p-4 sm:p-5 border border-[#263238]/[0.09] shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#263238]">Immutable Security Audit Trail</h2>
            <p className="text-xs text-[#5C6672]">
              Read-only ledger of administrative inspections, status changes, and password resets
            </p>
          </div>
          <span className="self-start sm:self-auto text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-[#F7F5F1] border border-[#263238]/[0.09] text-[#C85D1A]">
            {pagination.total.toLocaleString('en-IN')} Events
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-4 relative">
            <Search className="w-4 h-4 text-[#5C6672] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search target email or action…"
              aria-label="Search audit logs"
              className="w-full pl-10 pr-8 py-2.5 rounded-xl bg-[#F7F5F1] border border-[#263238]/[0.09] focus:border-[#E87935] text-xs text-[#263238] placeholder-[#7B8490] outline-none transition"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#5C6672] hover:text-[#263238] cursor-pointer"
                aria-label="Clear audit search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="md:col-span-4">
            <select
              value={actionFilter}
              onChange={(e) => {
                setActionFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by audit action"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F5F1] border border-[#263238]/[0.09] focus:border-[#E87935] text-xs text-[#263238] outline-none transition cursor-pointer"
            >
              <option value="all">All Actions</option>
              {actions.map((act) => (
                <option key={act} value={act}>
                  {act}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2 relative">
            <Calendar className="w-3.5 h-3.5 text-[#5C6672] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setPage(1);
              }}
              aria-label="Start date"
              className="w-full pl-8 pr-2.5 py-2.5 rounded-xl bg-[#F7F5F1] border border-[#263238]/[0.09] focus:border-[#E87935] text-xs text-[#263238] outline-none transition"
            />
          </div>

          <div className="md:col-span-2 relative">
            <Calendar className="w-3.5 h-3.5 text-[#5C6672] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setPage(1);
              }}
              aria-label="End date"
              className="w-full pl-8 pr-2.5 py-2.5 rounded-xl bg-[#F7F5F1] border border-[#263238]/[0.09] focus:border-[#E87935] text-xs text-[#263238] outline-none transition"
            />
          </div>
        </div>
      </div>

      {/* Error Banner */}
      {error && (
        <div className="p-4 rounded-2xl bg-[#D94E5A]/10 border border-[#D94E5A]/30 text-[#D94E5A] text-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => loadLogs(false)}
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
          {Array.from({ length: 5 }).map((_, i) => (
            <TableRowSkeleton key={i} />
          ))}
        </div>
      )}

      {/* Empty */}
      {!loading && !error && logs.length === 0 && (
        <div className="glass-surface rounded-2xl p-10 border border-[#263238]/[0.09] text-center space-y-3">
          <FileText className="w-6 h-6 text-[#5C6672] mx-auto" />
          <div className="space-y-1">
            <p className="text-sm font-bold text-[#263238]">No audit events found</p>
            <p className="text-xs text-[#5C6672]">
              {hasFilters
                ? 'Try adjusting your action, search, or date range filters.'
                : 'Administrative audit records will appear here as actions occur.'}
            </p>
          </div>
          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="px-4 py-2 rounded-xl bg-[#E87935] text-white text-xs font-bold cursor-pointer"
            >
              Reset Filters
            </button>
          )}
        </div>
      )}

      {/* Table + Detail Inspection Panel */}
      {!loading && logs.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div
            className={`${
              selectedLog ? 'lg:col-span-7' : 'lg:col-span-12'
            } glass-surface rounded-2xl border border-[#263238]/[0.09] shadow-xs overflow-hidden`}
          >
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#263238]/[0.09] bg-[#F7F5F1]/80 text-[10px] uppercase tracking-wider text-[#5C6672]">
                    <th className="py-3 px-4 font-bold">Action</th>
                    <th className="py-3 px-4 font-bold">Actor</th>
                    <th className="py-3 px-4 font-bold">Target</th>
                    <th className="py-3 px-4 font-bold">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#263238]/[0.07]">
                  {logs.map((log) => {
                    const isSelected = selectedLog?._id === log._id;
                    return (
                      <tr
                        key={log._id}
                        onClick={() => setSelectedLog(log)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-[#F7F5F1]' : 'hover:bg-[#F7F5F1]/80'
                        }`}
                      >
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded bg-[#FFF4EA] border border-[#F2A65A]/35 text-[#C85D1A] font-mono text-[10px] font-bold">
                            {log.action}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-[#263238] truncate max-w-[160px]">
                            {log.admin?.name || 'System / User'}
                          </p>
                          <p className="text-[11px] text-[#5C6672] truncate max-w-[160px]">
                            {log.admin?.email || 'Self-service'}
                          </p>
                        </td>
                        <td className="py-3 px-4">
                          <p className="text-[#263238] truncate max-w-[170px]">
                            {log.targetUser?.name || log.targetEmail || '—'}
                          </p>
                          {log.targetEmail && (
                            <p className="text-[11px] text-[#5C6672] truncate max-w-[170px]">
                              {log.targetEmail}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 text-[#5C6672] whitespace-nowrap">
                          {formatAdminDate(log.createdAt, true)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile List */}
            <div className="md:hidden divide-y divide-[#263238]/[0.08]">
              {logs.map((log) => (
                <button
                  key={log._id}
                  type="button"
                  onClick={() => setSelectedLog(log)}
                  className="w-full text-left p-4 space-y-2 hover:bg-[#F7F5F1]/80 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2 py-0.5 rounded bg-[#FFF4EA] border border-[#F2A65A]/35 text-[#C85D1A] font-mono text-[10px] font-bold">
                      {log.action}
                    </span>
                    <span className="text-[11px] text-[#5C6672]">
                      {formatAdminDate(log.createdAt, true)}
                    </span>
                  </div>
                  <p className="text-xs text-[#263238]">
                    Actor: <span className="font-semibold">{log.admin?.email || 'Self-service'}</span>
                  </p>
                  <p className="text-[11px] text-[#5C6672] truncate">
                    Target: {log.targetEmail || log.targetUser?.email || '—'}
                  </p>
                </button>
              ))}
            </div>

            {/* Pagination */}
            <div className="px-4 sm:px-5 py-3.5 border-t border-[#263238]/[0.09] bg-[#F7F5F1]/80 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
              <span className="text-[#5C6672]">
                Page <strong className="text-[#263238]">{pagination.page}</strong> of{' '}
                <strong className="text-[#263238]">{pagination.totalPages}</strong> (
                {pagination.total.toLocaleString('en-IN')} events)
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

          {/* Audit Detail Inspection Panel */}
          {selectedLog && (
            <div className="lg:col-span-5 glass-surface rounded-2xl p-5 sm:p-6 border border-[#263238]/[0.09] shadow-xs space-y-4 self-start lg:sticky lg:top-24">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#C85D1A]">
                    Event Inspection
                  </span>
                  <h3 className="text-sm font-mono font-bold text-[#263238]">
                    {selectedLog.action}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedLog(null)}
                  className="p-1.5 rounded-lg text-[#5C6672] hover:text-[#263238] hover:bg-[#F7F5F1] cursor-pointer"
                  aria-label="Close event inspection"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-[#5C6672]">Timestamp</span>
                  <span className="text-[#263238]">
                    {formatAdminDate(selectedLog.createdAt, true)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#5C6672]">Acting Admin</span>
                  <span className="text-[#263238] text-right">
                    {selectedLog.admin
                      ? `${selectedLog.admin.name} (${selectedLog.admin.email})`
                      : 'System / One-Time Token'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#5C6672]">Target Account</span>
                  <span className="text-[#263238] text-right">
                    {selectedLog.targetUser?.name
                      ? `${selectedLog.targetUser.name} (${selectedLog.targetEmail || selectedLog.targetUser.email})`
                      : selectedLog.targetEmail || '—'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#5C6672]">IP Address</span>
                  <span className="font-mono text-[#263238]">
                    {selectedLog.ipAddress || 'Unknown'}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#5C6672]">
                  Sanitized Metadata
                </span>
                <pre className="p-3.5 rounded-xl bg-[#F7F5F1] border border-[#263238]/[0.09] text-[11px] font-mono text-[#263238] overflow-x-auto break-words whitespace-pre-wrap">
                  {JSON.stringify(selectedLog.details || {}, null, 2)}
                </pre>
              </div>

              <div className="p-3 rounded-xl bg-[#FFF4EA] border border-[#F2A65A]/35 flex items-center gap-2 text-[11px] text-[#5C6672]">
                <ShieldCheck className="w-4 h-4 text-[#C85D1A] shrink-0" />
                <span>Audit records are append-only and cannot be edited or deleted.</span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
