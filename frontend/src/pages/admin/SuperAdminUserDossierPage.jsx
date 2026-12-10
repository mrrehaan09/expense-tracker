import { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate, useParams, useOutletContext } from 'react-router-dom';
import api from '../../api/axiosInstance';
import {
  ArrowLeft,
  UserCheck,
  UserX,
  Ban,
  KeyRound,
  Trash2,
  Wallet,
  TrendingUp,
  TrendingDown,
  Receipt,
  Layers,
  Clock,
  ShieldAlert,
  AlertCircle,
  CheckCircle2,
  MailWarning,
  RotateCw,
  Search,
  ChevronLeft,
  ChevronRight,
  ArrowUpRight,
  ArrowDownLeft,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  fetchAdminUserById,
  fetchAdminUserTransactions,
  updateAdminUserStatus,
  resetAdminUserPassword,
} from '../../api/adminApi';
import { RoleBadge, StatusBadge } from '../../components/admin/AdminBadges';
import AdminConfirmModal from '../../components/admin/AdminConfirmModal';
import { StatCardSkeleton, TableRowSkeleton } from '../../components/LoadingSkeleton';
import { formatINR, formatAdminDate } from '../../utils/formatters';

export default function SuperAdminUserDossierPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user: currentUser } = useAuth();
  const outletContext = useOutletContext() || {};
  const { refreshTrigger = 0, setIsRefreshing } = outletContext;

  const [dossier, setDossier] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Paginated transaction ledger state
  const [transactions, setTransactions] = useState([]);
  const [txPagination, setTxPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });
  const [txPage, setTxPage] = useState(1);
  const [txType, setTxType] = useState('all');
  const [txSearch, setTxSearch] = useState('');
  const [debouncedTxSearch, setDebouncedTxSearch] = useState('');
  const [txLoading, setTxLoading] = useState(true);
  const [txError, setTxError] = useState('');

  // Action modal & feedback state
  const [confirmAction, setConfirmAction] = useState(null); // { type: 'status' | 'reset', targetStatus?: string }
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState('');
  const [actionBanner, setActionBanner] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedTxSearch(txSearch.trim());
      setTxPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [txSearch]);

  const loadDossier = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) {
        setIsRefreshing?.(true);
      } else {
        setLoading(true);
      }
      setError('');

      try {
        const data = await fetchAdminUserById(id);
        if (data?.success && data?.user) {
          setDossier(data.user);
        } else {
          setError('Unexpected response format from user dossier endpoint.');
        }
      } catch (err) {
        setError(
          err.response?.data?.message ||
            'Unable to load user dossier. Please verify the account ID and backend connectivity.'
        );
      } finally {
        setLoading(false);
        setIsRefreshing?.(false);
      }
    },
    [id, setIsRefreshing]
  );

  const loadTransactions = useCallback(async () => {
    setTxLoading(true);
    setTxError('');
    try {
      const params = { page: txPage, limit: 10 };
      if (txType !== 'all') params.type = txType;
      if (debouncedTxSearch) params.search = debouncedTxSearch;

      const data = await fetchAdminUserTransactions(id, params);
      if (data?.success) {
        setTransactions(data.transactions || []);
        setTxPagination(data.pagination || { page: 1, limit: 10, total: 0, totalPages: 1 });
      } else {
        setTxError('Unexpected response from transactions endpoint.');
      }
    } catch (err) {
      setTxError(err.response?.data?.message || 'Failed to load transaction history.');
    } finally {
      setTxLoading(false);
    }
  }, [id, txPage, txType, debouncedTxSearch]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) loadDossier(refreshTrigger > 0);
    });
    return () => {
      active = false;
    };
  }, [loadDossier, refreshTrigger]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) loadTransactions();
    });
    return () => {
      active = false;
    };
  }, [loadTransactions, refreshTrigger]);

  const isSelfAccount = Boolean(
    dossier?._id && currentUser?.id && dossier._id.toString() === currentUser.id.toString()
  );

  const handleConfirmAction = async (reason) => {
    if (!confirmAction) return;
    setActionLoading(true);
    setActionError('');

    try {
      if (confirmAction.type === 'status') {
        const res = await updateAdminUserStatus(id, {
          status: confirmAction.targetStatus,
          reason: reason || undefined,
        });
        setDossier((prev) =>
          prev
            ? {
                ...prev,
                status: res.user?.status ?? confirmAction.targetStatus,
                tokenVersion: res.user?.tokenVersion ?? prev.tokenVersion,
              }
            : prev
        );
        setActionBanner({
          tone: 'success',
          title: `Account status updated to ${confirmAction.targetStatus}`,
          detail: res.message,
        });
        setConfirmAction(null);
      } else if (confirmAction.type === 'reset') {
        const res = await resetAdminUserPassword(id, {
          reason: reason || undefined,
        });
        setActionBanner({
          tone: res.emailDispatched ? 'success' : 'warning',
          title: res.emailDispatched
            ? 'Password reset instructions dispatched'
            : 'Reset token generated — SMTP email delivery unavailable',
          detail: res.message,
          emailStatus: res.emailStatus,
          emailDispatched: res.emailDispatched,
        });
      } else if (confirmAction.type === 'delete') {
        const { data } = await api.delete(`/admin/users/${id}`);
        setConfirmAction(null);
        navigate('/admin/users', {
          replace: true,
          state: {
            notice:
              data?.message ||
              `User ${dossier?.email || ''} and associated data permanently deleted.`,
          },
        });
      }
    } catch (err) {
      setActionError(
        err.response?.data?.message || 'Administrative action failed. Please try again.'
      );
    } finally {
      setActionLoading(false);
    }
  };

  if (loading && !dossier) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-40 bg-white rounded-xl animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <StatCardSkeleton key={i} />
          ))}
        </div>
        <TableRowSkeleton />
        <TableRowSkeleton />
      </div>
    );
  }

  if (error && !dossier) {
    return (
      <div className="space-y-4">
        <Link
          to="/admin/users"
          className="inline-flex items-center gap-2 text-xs font-semibold text-[#5C6672] hover:text-[#C85D1A] transition"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to User Management</span>
        </Link>
        <div className="bg-white border border-[#D94E5A]/30 rounded-2xl p-8 text-center max-w-lg mx-auto space-y-4">
          <AlertCircle className="w-8 h-8 text-[#D94E5A] mx-auto" />
          <div className="space-y-1">
            <h2 className="text-base font-bold text-[#263238]">Unable to Load User Dossier</h2>
            <p className="text-xs text-[#5C6672]">{error}</p>
          </div>
          <button
            type="button"
            onClick={() => loadDossier(false)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl glass-btn-primary text-xs font-bold cursor-pointer transition"
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      </div>
    );
  }

  const summary = dossier?.financialSummary || {
    totalIncome: 0,
    totalExpense: 0,
    netBalance: 0,
    transactionCount: 0,
  };
  const recentTransactions = dossier?.recentTransactions || [];
  const recentLogins = dossier?.recentLogins || [];
  const groups = dossier?.groups || [];

  const modalConfig =
    confirmAction?.type === 'status'
      ? {
          title:
            confirmAction.targetStatus === 'active'
              ? `Reactivate ${dossier?.name}?`
              : `${confirmAction.targetStatus === 'suspended' ? 'Suspend' : 'Disable'} ${dossier?.name}?`,
          description:
            confirmAction.targetStatus === 'active'
              ? 'This will restore login access for this account immediately.'
              : `This will set the account status to "${confirmAction.targetStatus}" and immediately revoke all active JWT sessions.`,
          confirmLabel:
            confirmAction.targetStatus === 'active'
              ? 'Reactivate Account'
              : confirmAction.targetStatus === 'suspended'
                ? 'Suspend Account'
                : 'Disable Account',
          tone: confirmAction.targetStatus === 'active' ? 'emerald' : 'danger',
        }
      : confirmAction?.type === 'reset'
        ? {
            title: `Initiate Password Reset for ${dossier?.name}?`,
            description:
              'Generates a single-use 15-minute SHA-256 reset token, revokes all active user sessions, and dispatches reset instructions via the configured email service. No raw tokens or passwords are shown to admins.',
            confirmLabel: 'Generate Reset Link',
            tone: 'gold',
          }
        : null;

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Top Back Navigation */}
      <div className="flex items-center justify-between gap-3">
        <Link
          to="/admin/users"
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white hover:bg-[#F7F5F1] border border-[#263238]/[0.09] text-xs font-semibold text-[#5C6672] hover:text-[#263238] transition"
        >
          <ArrowLeft className="w-3.5 h-3.5 text-[#C85D1A]" />
          <span>Back to Directory</span>
        </Link>
        <span className="text-[11px] font-mono text-[#7B8490] hidden sm:inline">
          ID: {dossier?._id}
        </span>
      </div>

      {/* Action Outcome Banner (Status or Password Reset Delivery Status) */}
      {actionBanner && (
        <div
          className={`p-4 rounded-2xl border text-xs flex items-start justify-between gap-3 ${
            actionBanner.tone === 'success'
              ? 'bg-[#1E8E5A]/10 border-[#1E8E5A]/30 text-[#263238]'
              : 'bg-[#FFF4EA] border-[#F2A65A]/45 text-[#263238]'
          }`}
        >
          <div className="flex items-start gap-3">
            {actionBanner.tone === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-[#1E8E5A] shrink-0 mt-0.5" />
            ) : (
              <MailWarning className="w-4 h-4 text-[#C85D1A] shrink-0 mt-0.5" />
            )}
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-bold">{actionBanner.title}</p>
                {actionBanner.emailStatus && (
                  <span className="px-2 py-0.5 rounded bg-[#F7F5F1] border border-[#263238]/[0.09] font-mono text-[10px] text-[#C85D1A]">
                    {actionBanner.emailStatus}
                  </span>
                )}
              </div>
              <p className="text-[#5C6672] leading-relaxed">{actionBanner.detail}</p>
              {actionBanner.emailDispatched === false && (
                <p className="text-[11px] text-[#C85D1A]">
                  SMTP is not configured on the backend server (`SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`). The reset token was stored securely as a SHA-256 hash and existing sessions were revoked, but no email could be sent.
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActionBanner(null)}
            className="text-[#5C6672] hover:text-[#263238] text-[11px] font-semibold cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 1. User Profile Header & Administrative Controls */}
      <section className="glass-surface rounded-2xl p-5 sm:p-6 border border-[#263238]/[0.09] shadow-xs space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex items-start gap-4 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-[#F7F5F1] border border-[#F2A65A]/45 flex items-center justify-center text-base font-black text-[#C85D1A] shrink-0">
              {dossier?.name?.slice(0, 2).toUpperCase() || 'US'}
            </div>
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-black text-[#263238] truncate">{dossier?.name}</h2>
                <RoleBadge role={dossier?.role} />
                <StatusBadge status={dossier?.status} />
              </div>
              <p className="text-xs text-[#5C6672] truncate">{dossier?.email}</p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#5C6672] pt-0.5">
                <span>Registered: {formatAdminDate(dossier?.createdAt)}</span>
                <span>Last Login: {formatAdminDate(dossier?.lastLoginAt, true)}</span>
              </div>
            </div>
          </div>

          {/* Account & Password Controls */}
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {dossier?.status !== 'active' && (
              <button
                type="button"
                disabled={isSelfAccount}
                onClick={() => {
                  setActionError('');
                  setConfirmAction({ type: 'status', targetStatus: 'active' });
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1E8E5A]/15 hover:bg-[#1E8E5A]/25 text-[#1E8E5A] border border-[#1E8E5A]/30 text-xs font-bold transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>Reactivate</span>
              </button>
            )}

            {dossier?.status !== 'suspended' && (
              <button
                type="button"
                disabled={isSelfAccount}
                onClick={() => {
                  setActionError('');
                  setConfirmAction({ type: 'status', targetStatus: 'suspended' });
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#D9822B]/10 hover:bg-[#D9822B]/20 text-[#D9822B] border border-[#D9822B]/30 text-xs font-bold transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <UserX className="w-3.5 h-3.5" />
                <span>Suspend</span>
              </button>
            )}

            {dossier?.status !== 'disabled' && (
              <button
                type="button"
                disabled={isSelfAccount}
                onClick={() => {
                  setActionError('');
                  setConfirmAction({ type: 'status', targetStatus: 'disabled' });
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#D94E5A]/10 hover:bg-[#D94E5A]/20 text-[#D94E5A] border border-[#D94E5A]/30 text-xs font-bold transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Ban className="w-3.5 h-3.5" />
                <span>Disable</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setActionError('');
                setConfirmAction({ type: 'reset' });
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl glass-btn-primary text-xs font-bold transition cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Reset Password</span>
            </button>

            {!isSelfAccount && (
              <button
                type="button"
                onClick={() => {
                  setActionError('');
                  setConfirmAction({ type: 'delete' });
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Account</span>
              </button>
            )}
          </div>
        </div>

        {isSelfAccount && (
          <div className="p-3 rounded-xl bg-[#F7F5F1] border border-[#263238]/[0.09] flex items-center gap-2 text-[11px] text-[#5C6672]">
            <ShieldAlert className="w-4 h-4 text-[#C85D1A] shrink-0" />
            <span>
              Self-protection active: You cannot suspend or disable your own Super Administrator account.
            </span>
          </div>
        )}
      </section>

      {/* 2. Financial Summary Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-surface rounded-2xl p-5 border border-[#263238]/[0.09] space-y-2">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#5C6672]">
            <span>Net Balance</span>
            <Wallet className="w-4 h-4 text-[#C85D1A]" />
          </div>
          <p className="text-xl font-black text-[#263238]">{formatINR(summary.netBalance)}</p>
        </div>

        <div className="glass-surface rounded-2xl p-5 border border-[#263238]/[0.09] space-y-2">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#5C6672]">
            <span>Total Income</span>
            <TrendingUp className="w-4 h-4 text-[#1E8E5A]" />
          </div>
          <p className="text-xl font-black text-[#1E8E5A]">{formatINR(summary.totalIncome)}</p>
        </div>

        <div className="glass-surface rounded-2xl p-5 border border-[#263238]/[0.09] space-y-2">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#5C6672]">
            <span>Total Expenses</span>
            <TrendingDown className="w-4 h-4 text-[#D94E5A]" />
          </div>
          <p className="text-xl font-black text-[#D94E5A]">{formatINR(summary.totalExpense)}</p>
        </div>

        <div className="glass-surface rounded-2xl p-5 border border-[#263238]/[0.09] space-y-2">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#5C6672]">
            <span>Records &amp; Groups</span>
            <Layers className="w-4 h-4 text-[#C85D1A]" />
          </div>
          <p className="text-xl font-black text-[#263238]">
            {summary.transactionCount} tx · {groups.length} grp
          </p>
        </div>
      </section>

      {/* 3. Account Telemetry: Recent Transactions Snapshot + Recent Logins */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Transactions Snapshot */}
        <div className="glass-surface rounded-2xl p-5 sm:p-6 border border-[#263238]/[0.09] space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#263238]">Recent Transactions</h3>
            <span className="text-[11px] text-[#5C6672]">Latest 5 entries</span>
          </div>

          {recentTransactions.length === 0 ? (
            <p className="text-xs text-[#5C6672] py-6 text-center glass-secondary rounded-xl">
              No transactions recorded for this user.
            </p>
          ) : (
            <div className="space-y-2.5">
              {recentTransactions.map((tx) => {
                const isIncome = tx.type === 'income';
                return (
                  <div
                    key={tx._id}
                    className="p-3 rounded-xl glass-secondary flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                          isIncome
                            ? 'bg-[#1E8E5A]/10 text-[#1E8E5A]'
                            : 'bg-[#D94E5A]/10 text-[#D94E5A]'
                        }`}
                      >
                        {isIncome ? (
                          <ArrowDownLeft className="w-3.5 h-3.5" />
                        ) : (
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-[#263238] truncate">{tx.title}</p>
                        <p className="text-[11px] text-[#5C6672] truncate">
                          {tx.category} · {formatAdminDate(tx.date || tx.createdAt)}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`font-bold shrink-0 ${
                        isIncome ? 'text-[#1E8E5A]' : 'text-[#D94E5A]'
                      }`}
                    >
                      {isIncome ? '+' : '-'}
                      {formatINR(tx.amount)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Recent Login Telemetry */}
        <div className="glass-surface rounded-2xl p-5 sm:p-6 border border-[#263238]/[0.09] space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#263238] flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#C85D1A]" />
              <span>Account Login History</span>
            </h3>
            <span className="text-[11px] text-[#5C6672]">Latest 5 events</span>
          </div>

          {recentLogins.length === 0 ? (
            <p className="text-xs text-[#5C6672] py-6 text-center glass-secondary rounded-xl">
              No login history recorded for this account.
            </p>
          ) : (
            <div className="space-y-2.5">
              {recentLogins.map((log) => (
                <div
                  key={log._id}
                  className="p-3 rounded-xl glass-secondary flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[#263238] truncate">
                      {log.reason || (log.status === 'success' ? 'Successful login' : 'Failed attempt')}
                    </p>
                    <p className="text-[11px] text-[#5C6672] truncate">
                      {formatAdminDate(log.createdAt, true)} · IP: {log.ipAddress || 'Unknown'}
                    </p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase border shrink-0 ${
                      log.status === 'success'
                        ? 'bg-[#1E8E5A]/10 text-[#1E8E5A] border-[#1E8E5A]/25'
                        : 'bg-[#D94E5A]/10 text-[#D94E5A] border-[#D94E5A]/25'
                    }`}
                  >
                    {log.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 4. Full Paginated Transaction Ledger */}
      <section className="glass-surface rounded-2xl border border-[#263238]/[0.09] shadow-xs overflow-hidden">
        <div className="p-5 sm:p-6 border-b border-[#263238]/[0.09] flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#FFF4EA] border border-[#F2A65A]/35 flex items-center justify-center">
              <Receipt className="w-4 h-4 text-[#C85D1A]" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#263238]">Complete Transaction History</h3>
              <p className="text-xs text-[#5C6672]">
                Server-paginated ledger inspected under audit logging
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#5C6672] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={txSearch}
                onChange={(e) => setTxSearch(e.target.value)}
                placeholder="Search title or category…"
                aria-label="Search user transactions"
                className="w-full sm:w-52 pl-8 pr-3 py-2 rounded-xl bg-[#F7F5F1] border border-[#263238]/[0.09] focus:border-[#E87935] text-xs text-[#263238] placeholder-[#7B8490] outline-none transition"
              />
            </div>

            <select
              value={txType}
              onChange={(e) => {
                setTxType(e.target.value);
                setTxPage(1);
              }}
              aria-label="Filter transactions by type"
              className="px-3 py-2 rounded-xl bg-[#F7F5F1] border border-[#263238]/[0.09] focus:border-[#E87935] text-xs text-[#263238] outline-none transition cursor-pointer"
            >
              <option value="all">All Types</option>
              <option value="income">Income</option>
              <option value="expense">Expense</option>
            </select>
          </div>
        </div>

        {txError && (
          <div className="m-4 p-3 rounded-xl bg-[#D94E5A]/10 border border-[#D94E5A]/30 text-[#D94E5A] text-xs flex items-center justify-between">
            <span>{txError}</span>
            <button
              type="button"
              onClick={loadTransactions}
              className="px-3 py-1 rounded-lg bg-[#D94E5A]/20 text-[#263238] font-bold cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {txLoading ? (
          <div className="p-4 space-y-2.5">
            {Array.from({ length: 4 }).map((_, i) => (
              <TableRowSkeleton key={i} />
            ))}
          </div>
        ) : transactions.length === 0 ? (
          <div className="p-10 text-center text-xs text-[#5C6672]">
            No transactions match the current filters.
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#263238]/[0.09] bg-[#F7F5F1]/80 text-[10px] uppercase tracking-wider text-[#5C6672]">
                    <th className="py-3 px-5 font-bold">Title</th>
                    <th className="py-3 px-4 font-bold">Category</th>
                    <th className="py-3 px-4 font-bold">Type</th>
                    <th className="py-3 px-4 font-bold">Date</th>
                    <th className="py-3 px-5 font-bold text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#263238]/[0.07]">
                  {transactions.map((tx) => {
                    const isIncome = tx.type === 'income';
                    return (
                      <tr key={tx._id} className="hover:bg-[#F7F5F1]/80 transition-colors">
                        <td className="py-3 px-5">
                          <p className="font-semibold text-[#263238]">{tx.title}</p>
                          {tx.group?.title && (
                            <span className="text-[10px] text-[#C85D1A]">
                              Group: {tx.group.title}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-[#5C6672]">{tx.category}</td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase border ${
                              isIncome
                                ? 'bg-[#1E8E5A]/10 text-[#1E8E5A] border-[#1E8E5A]/25'
                                : 'bg-[#D94E5A]/10 text-[#D94E5A] border-[#D94E5A]/25'
                            }`}
                          >
                            {tx.type}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-[#5C6672] whitespace-nowrap">
                          {formatAdminDate(tx.date || tx.createdAt)}
                        </td>
                        <td
                          className={`py-3 px-5 text-right font-bold whitespace-nowrap ${
                            isIncome ? 'text-[#1E8E5A]' : 'text-[#D94E5A]'
                          }`}
                        >
                          {isIncome ? '+' : '-'}
                          {formatINR(tx.amount)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="px-5 py-3.5 border-t border-[#263238]/[0.09] bg-[#F7F5F1]/80 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
              <span className="text-[#5C6672]">
                Page <strong className="text-[#263238]">{txPagination.page}</strong> of{' '}
                <strong className="text-[#263238]">{txPagination.totalPages}</strong> (
                {txPagination.total.toLocaleString('en-IN')} transactions)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={txPagination.page <= 1}
                  onClick={() => setTxPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#F7F5F1] text-[#263238] border border-[#263238]/[0.09] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Prev</span>
                </button>
                <button
                  type="button"
                  disabled={txPagination.page >= txPagination.totalPages}
                  onClick={() => setTxPage((p) => Math.min(txPagination.totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#F7F5F1] text-[#263238] border border-[#263238]/[0.09] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </>
        )}
      </section>

      {/* Confirmation Modal */}
      {modalConfig && (
        <AdminConfirmModal
          isOpen={Boolean(confirmAction)}
          title={modalConfig.title}
          description={modalConfig.description}
          confirmLabel={modalConfig.confirmLabel}
          tone={modalConfig.tone}
          loading={actionLoading}
          error={actionError}
          onClose={() => !actionLoading && setConfirmAction(null)}
          onConfirm={handleConfirmAction}
        />
      )}
    </div>
  );
}
