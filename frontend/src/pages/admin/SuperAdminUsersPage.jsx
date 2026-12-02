import { useState, useEffect, useCallback } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import {
  Search,
  X,
  Users,
  ChevronLeft,
  ChevronRight,
  ArrowUpRight,
  AlertCircle,
  RotateCw,
  Filter,
} from 'lucide-react';
import { fetchAdminUsers } from '../../api/adminApi';
import { RoleBadge, StatusBadge } from '../../components/admin/AdminBadges';
import { formatAdminDate } from '../../utils/formatters';
import { TableRowSkeleton } from '../../components/LoadingSkeleton';

export default function SuperAdminUsersPage() {
  const outletContext = useOutletContext() || {};
  const { refreshTrigger = 0, setIsRefreshing } = outletContext;

  const [users, setUsers] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadUsers = useCallback(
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
          role: roleFilter,
          status: statusFilter,
        };
        if (debouncedSearch) {
          params.search = debouncedSearch;
        }

        const data = await fetchAdminUsers(params);
        if (data?.success) {
          setUsers(data.users || []);
          setPagination(data.pagination || { page: 1, limit: 10, total: 0, totalPages: 1 });
        } else {
          setError('Unexpected response format from users directory endpoint.');
        }
      } catch (err) {
        setError(
          err.response?.data?.message ||
            'Unable to fetch users directory. Please verify backend connectivity.'
        );
      } finally {
        setLoading(false);
        setIsRefreshing?.(false);
      }
    },
    [page, debouncedSearch, roleFilter, statusFilter, setIsRefreshing]
  );

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) loadUsers(refreshTrigger > 0);
    });
    return () => {
      active = false;
    };
  }, [loadUsers, refreshTrigger]);

  const handleRoleChange = (value) => {
    setRoleFilter(value);
    setPage(1);
  };

  const handleStatusChange = (value) => {
    setStatusFilter(value);
    setPage(1);
  };

  const clearFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setRoleFilter('all');
    setStatusFilter('all');
    setPage(1);
  };

  const hasActiveFilters = Boolean(debouncedSearch || roleFilter !== 'all' || statusFilter !== 'all');

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header & Filter Bar */}
      <div className="glass-surface rounded-2xl p-4 sm:p-5 border border-[#263238]/[0.09] shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#263238]">Registered Accounts Directory</h2>
            <p className="text-xs text-[#5C6672]">
              Search, filter, and inspect individual user dossiers and security controls
            </p>
          </div>
          <span className="self-start sm:self-auto text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-[#F7F5F1] border border-[#263238]/[0.09] text-[#C85D1A]">
            {pagination.total.toLocaleString('en-IN')} Total {pagination.total === 1 ? 'User' : 'Users'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          {/* Search Input */}
          <div className="md:col-span-6 relative">
            <Search className="w-4 h-4 text-[#5C6672] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by name or email…"
              aria-label="Search users by name or email"
              className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-[#F7F5F1] border border-[#263238]/[0.09] focus:border-[#E87935] text-xs text-[#263238] placeholder-[#7B8490] outline-none transition"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-[#5C6672] hover:text-[#263238] cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Role Filter */}
          <div className="md:col-span-3 relative">
            <Filter className="w-3.5 h-3.5 text-[#5C6672] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              value={roleFilter}
              onChange={(e) => handleRoleChange(e.target.value)}
              aria-label="Filter by role"
              className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#F7F5F1] border border-[#263238]/[0.09] focus:border-[#E87935] text-xs text-[#263238] outline-none transition cursor-pointer"
            >
              <option value="all">All Roles</option>
              <option value="user">User</option>
              <option value="admin">Admin</option>
              <option value="superadmin">Super Admin</option>
            </select>
          </div>

          {/* Status Filter */}
          <div className="md:col-span-3">
            <select
              value={statusFilter}
              onChange={(e) => handleStatusChange(e.target.value)}
              aria-label="Filter by account status"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F5F1] border border-[#263238]/[0.09] focus:border-[#E87935] text-xs text-[#263238] outline-none transition cursor-pointer"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
              <option value="disabled">Disabled</option>
            </select>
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
            onClick={() => loadUsers(false)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D94E5A]/20 hover:bg-[#D94E5A]/30 text-[#263238] font-bold cursor-pointer transition shrink-0"
          >
            <RotateCw className="w-3 h-3" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* Loading Skeletons */}
      {loading && (
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <TableRowSkeleton key={i} />
          ))}
        </div>
      )}

      {/* Empty State */}
      {!loading && !error && users.length === 0 && (
        <div className="glass-surface rounded-2xl p-10 border border-[#263238]/[0.09] text-center space-y-3">
          <div className="w-11 h-11 rounded-2xl bg-[#F7F5F1] border border-[#263238]/[0.09] flex items-center justify-center mx-auto text-[#5C6672]">
            <Users className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-bold text-[#263238]">No matching accounts found</p>
            <p className="text-xs text-[#5C6672]">
              {hasActiveFilters
                ? 'Try adjusting your search query or role/status filters.'
                : 'Registered users will appear here once accounts exist.'}
            </p>
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="px-4 py-2 rounded-xl glass-btn-primary text-xs font-bold transition cursor-pointer"
            >
              Reset Filters
            </button>
          )}
        </div>
      )}

      {/* Users Directory: Desktop Table + Mobile Cards */}
      {!loading && users.length > 0 && (
        <div className="glass-surface rounded-2xl border border-[#263238]/[0.09] shadow-xs overflow-hidden">
          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#263238]/[0.09] bg-[#F7F5F1]/80 text-[10px] uppercase tracking-wider text-[#5C6672]">
                  <th className="py-3.5 px-5 font-bold">User</th>
                  <th className="py-3.5 px-4 font-bold">Role</th>
                  <th className="py-3.5 px-4 font-bold">Status</th>
                  <th className="py-3.5 px-4 font-bold">Registered</th>
                  <th className="py-3.5 px-4 font-bold text-right">Records</th>
                  <th className="py-3.5 px-5 font-bold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#263238]/[0.07]">
                {users.map((u) => (
                  <tr key={u._id} className="hover:bg-[#F7F5F1]/80 transition-colors">
                    <td className="py-3.5 px-5">
                      <div className="min-w-0">
                        <p className="font-bold text-[#263238] truncate">{u.name}</p>
                        <p className="text-[11px] text-[#5C6672] truncate">{u.email}</p>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <RoleBadge role={u.role} />
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusBadge status={u.status} />
                    </td>
                    <td className="py-3.5 px-4 text-[#5C6672] whitespace-nowrap">
                      {formatAdminDate(u.createdAt)}
                    </td>
                    <td className="py-3.5 px-4 text-right text-[#263238] font-semibold whitespace-nowrap">
                      {(u.transactionCount ?? 0).toLocaleString('en-IN')} tx
                    </td>
                    <td className="py-3.5 px-5 text-right whitespace-nowrap">
                      <Link
                        to={`/admin/users/${u._id}`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#F7F5F1] hover:bg-[#E87935] text-[#263238] hover:text-white border border-[#263238]/[0.09] hover:border-[#E87935] text-[11px] font-bold transition"
                      >
                        <span>Inspect</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden divide-y divide-[#263238]/[0.08]">
            {users.map((u) => (
              <div key={u._id} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#263238] truncate">{u.name}</p>
                    <p className="text-[11px] text-[#5C6672] truncate">{u.email}</p>
                  </div>
                  <StatusBadge status={u.status} />
                </div>

                <div className="flex items-center justify-between text-[11px] text-[#5C6672]">
                  <div className="flex items-center gap-2">
                    <RoleBadge role={u.role} />
                    <span>· {formatAdminDate(u.createdAt)}</span>
                  </div>
                  <span className="font-semibold text-[#263238]">
                    {u.transactionCount ?? 0} tx
                  </span>
                </div>

                <Link
                  to={`/admin/users/${u._id}`}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#F7F5F1] hover:bg-[#E87935] text-[#263238] hover:text-white border border-[#263238]/[0.09] text-xs font-bold transition"
                >
                  <span>Open User Dossier</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            ))}
          </div>

          {/* Server-Side Pagination Footer */}
          <div className="px-4 sm:px-5 py-3.5 border-t border-[#263238]/[0.09] bg-[#F7F5F1]/80 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
            <span className="text-[#5C6672]">
              Page <strong className="text-[#263238]">{pagination.page}</strong> of{' '}
              <strong className="text-[#263238]">{pagination.totalPages}</strong> (
              {pagination.total.toLocaleString('en-IN')} accounts)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={pagination.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#F7F5F1] hover:bg-[#EFECE6] text-[#263238] border border-[#263238]/[0.09] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Prev</span>
              </button>
              <button
                type="button"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#F7F5F1] hover:bg-[#EFECE6] text-[#263238] border border-[#263238]/[0.09] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
