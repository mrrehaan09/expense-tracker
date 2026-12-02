import { useState, useEffect, useCallback, useMemo } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts';
import {
  Users,
  UserCheck,
  UserX,
  TrendingUp,
  TrendingDown,
  Activity,
  AlertCircle,
  RotateCw,
  Layers,
  MessageSquare,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { fetchAdminMetrics } from '../../api/adminApi';
import { StatCardSkeleton, ChartSkeleton } from '../../components/LoadingSkeleton';
import { formatINR, formatCompactINR } from '../../utils/formatters';

function formatMonthLabel(ym) {
  if (!ym || typeof ym !== 'string' || !ym.includes('-')) return ym || '—';
  const [year, month] = ym.split('-');
  const date = new Date(Number(year), Number(month) - 1, 1);
  if (Number.isNaN(date.getTime())) return ym;
  return new Intl.DateTimeFormat('en-IN', { month: 'short', year: '2-digit' }).format(date);
}

function AdminChartTooltip({ active, payload, label, currency = false }) {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div className="glass-elevated text-[#263238] p-3 rounded-xl text-xs space-y-1.5 min-w-[155px]">
      {label && (
        <div className="text-[#5C6672] font-semibold border-b border-[#263238]/[0.09] pb-1">
          {label}
        </div>
      )}
      {payload.map((entry, idx) => (
        <div key={idx} className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-1.5">
            <span
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: entry.color || '#E87935' }}
            />
            <span className="text-[#5C6672] capitalize text-[11px]">{entry.name}:</span>
          </span>
          <span className="font-bold text-[#263238] tracking-tight">
            {currency ? formatINR(entry.value) : Number(entry.value || 0).toLocaleString('en-IN')}
          </span>
        </div>
      ))}
    </div>
  );
}

export default function SuperAdminDashboardPage() {
  const outletContext = useOutletContext() || {};
  const { refreshTrigger = 0, setIsRefreshing } = outletContext;

  const [metrics, setMetrics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadMetrics = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setIsRefreshing?.(true);
    } else {
      setLoading(true);
    }
    setError('');

    try {
      const data = await fetchAdminMetrics();
      if (data?.success && data?.metrics) {
        setMetrics(data.metrics);
      } else {
        setError('Unexpected response format from administrative metrics endpoint.');
      }
    } catch (err) {
      const status = err.response?.status;
      if (status === 403) {
        setError('Access denied. Super Administrator privileges are required.');
      } else {
        setError(
          err.response?.data?.message ||
          'Unable to load platform metrics. Please verify backend connectivity.'
        );
      }
    } finally {
      setLoading(false);
      setIsRefreshing?.(false);
    }
  }, [setIsRefreshing]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) loadMetrics(refreshTrigger > 0);
    });
    return () => {
      active = false;
    };
  }, [loadMetrics, refreshTrigger]);

  // Derived chart datasets
  const userGrowthData = useMemo(() => {
    const raw = metrics?.users?.monthlyRegistrations || [];
    return raw.map((item) => ({
      month: formatMonthLabel(item._id),
      rawMonth: item._id,
      registrations: item.count || 0,
    }));
  }, [metrics]);

  const financialChartData = useMemo(() => {
    const raw = metrics?.financials?.monthlyTrends || [];
    return raw.map((item) => ({
      month: formatMonthLabel(item.month),
      income: item.income || 0,
      expense: item.expense || 0,
      count: item.count || 0,
    }));
  }, [metrics]);

  const recentLoginRows = useMemo(() => {
    return (metrics?.activity?.dailyLogins || []).slice(0, 8);
  }, [metrics]);

  if (loading && !metrics) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <StatCardSkeleton key={i} />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <ChartSkeleton height="h-80" />
          <ChartSkeleton height="h-80" />
        </div>
      </div>
    );
  }

  if (error && !metrics) {
    return (
      <div className="bg-white border border-[#D94E5A]/30 rounded-2xl p-8 text-center max-w-lg mx-auto my-8 space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-[#D94E5A]/10 border border-[#D94E5A]/25 flex items-center justify-center mx-auto text-[#D94E5A]">
          <AlertCircle className="w-6 h-6" />
        </div>
        <div className="space-y-1">
          <h2 className="text-base font-bold text-[#263238]">Failed to Load Admin Metrics</h2>
          <p className="text-xs text-[#5C6672]">{error}</p>
        </div>
        <button
          onClick={() => loadMetrics(false)}
          className="inline-flex items-center gap-2 px-4 py-2 glass-btn-primary text-xs font-bold rounded-xl transition cursor-pointer"
        >
          <RotateCw className="w-3.5 h-3.5" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  const totalUsers = metrics?.users?.total ?? 0;
  const activeUsers = metrics?.users?.byStatus?.active ?? 0;
  const suspendedUsers = metrics?.users?.byStatus?.suspended ?? 0;
  const disabledUsers = metrics?.users?.byStatus?.disabled ?? 0;
  const totalIncome = metrics?.financials?.totalIncome ?? 0;
  const totalExpense = metrics?.financials?.totalExpense ?? 0;
  const netBalance = metrics?.financials?.netBalance ?? 0;
  const totalTransactions = metrics?.financials?.totalTransactions ?? 0;
  const totalGroups = metrics?.financials?.totalGroups ?? 0;
  const activeRatio = totalUsers > 0 ? Math.round((activeUsers / totalUsers) * 100) : 0;

  const feedbackStats = metrics?.feedback || {
    open: 0,
    in_progress: 0,
    resolved: 0,
    closed: 0,
  };

  const metricCards = [
    {
      label: 'Total Users',
      value: totalUsers.toLocaleString('en-IN'),
      sub: `${metrics?.users?.byRole?.superadmin ?? 0} superadmin · ${metrics?.users?.byRole?.user ?? 0} users`,
      icon: Users,
      accent: 'text-[#C85D1A]',
      iconBg: 'bg-[#FFF4EA] border-[#F2A65A]/35',
    },
    {
      label: 'Active Users',
      value: activeUsers.toLocaleString('en-IN'),
      sub: `${activeRatio}% of registered accounts`,
      icon: UserCheck,
      accent: 'text-[#1E8E5A]',
      iconBg: 'bg-[#1E8E5A]/10 border-[#1E8E5A]/25',
    },
    {
      label: 'Suspended Users',
      value: suspendedUsers.toLocaleString('en-IN'),
      sub: `${disabledUsers.toLocaleString('en-IN')} disabled accounts`,
      icon: UserX,
      accent: 'text-[#D94E5A]',
      iconBg: 'bg-[#D94E5A]/10 border-[#D94E5A]/25',
    },
    {
      label: 'Total Income',
      value: formatINR(totalIncome),
      sub: 'System-wide aggregated inflows',
      icon: TrendingUp,
      accent: 'text-[#1E8E5A]',
      iconBg: 'bg-[#1E8E5A]/10 border-[#1E8E5A]/25',
    },
    {
      label: 'Total Expenses',
      value: formatINR(totalExpense),
      sub: `${totalTransactions.toLocaleString('en-IN')} total records`,
      icon: TrendingDown,
      accent: 'text-[#D94E5A]',
      iconBg: 'bg-[#D94E5A]/10 border-[#D94E5A]/25',
    },
  ];

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Inline non-blocking error banner if refresh failed while cached metrics exist */}
      {error && metrics && (
        <div className="p-3.5 rounded-xl bg-[#D94E5A]/10 border border-[#D94E5A]/25 text-[#D94E5A] text-xs flex items-center justify-between font-medium">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            onClick={() => loadMetrics(true)}
            className="px-3 py-1 rounded-lg bg-[#D94E5A]/20 hover:bg-[#D94E5A]/30 text-[#263238] font-bold cursor-pointer transition"
          >
            Retry
          </button>
        </div>
      )}

      {/* 1. Primary Executive Metric Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4 animate-section-1">
        {metricCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="glass-surface rounded-2xl p-5 border border-[#263238]/[0.09] shadow-xs minimal-card flex flex-col justify-between gap-4"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#5C6672]">
                  {card.label}
                </span>
                <div
                  className={`w-8 h-8 rounded-xl border flex items-center justify-center ${card.iconBg}`}
                >
                  <Icon className={`w-4 h-4 ${card.accent}`} />
                </div>
              </div>
              <div>
                <p className="text-xl sm:text-2xl font-black text-[#263238] tracking-tight truncate">
                  {card.value}
                </p>
                <p className="text-[11px] text-[#5C6672] mt-1 truncate">{card.sub}</p>
              </div>
            </div>
          );
        })}
      </section>

      {/* 2. Analytics Charts: User Growth + Financial Overview */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6 animate-section-2">
        {/* User Growth Chart */}
        <div className="glass-surface rounded-2xl p-5 sm:p-6 border border-[#263238]/[0.09] shadow-xs">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="text-sm font-bold text-[#263238]">User Growth Analytics</h2>
              <p className="text-xs text-[#5C6672] mt-0.5">
                Monthly account registrations across FinTrack
              </p>
            </div>
            <span className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-[#FFF4EA] text-[#C85D1A] border border-[#F2A65A]/35 whitespace-nowrap shrink-0">
              {userGrowthData.length} {userGrowthData.length === 1 ? 'Month' : 'Months'}
            </span>
          </div>

          {userGrowthData.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center glass-secondary rounded-2xl p-6">
              <Users className="w-6 h-6 text-[#5C6672]/60 mb-2" />
              <p className="text-xs font-semibold text-[#263238]">No registration history yet</p>
              <p className="text-[11px] text-[#5C6672] mt-1">
                Monthly growth trends will appear as users register.
              </p>
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={userGrowthData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <defs>
                    <linearGradient id="goldGrowthGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#E87935" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#E87935" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(38,50,56,0.09)" vertical={false} />
                  <XAxis
                    dataKey="month"
                    stroke="#7B8490"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    stroke="#7B8490"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    allowDecimals={false}
                  />
                  <Tooltip content={<AdminChartTooltip />} />
                  <Area
                    type="monotone"
                    dataKey="registrations"
                    name="New Users"
                    stroke="#E87935"
                    strokeWidth={2.5}
                    fill="url(#goldGrowthGrad)"
                    isAnimationActive={false}
                    activeDot={{ r: 5, fill: '#E87935', stroke: '#FFFFFF', strokeWidth: 2 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* System-Wide Financial Overview Chart */}
        <div className="glass-surface rounded-2xl p-5 sm:p-6 border border-[#263238]/[0.09] shadow-xs">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="text-sm font-bold text-[#263238]">Financial Overview</h2>
              <p className="text-xs text-[#5C6672] mt-0.5">
                Monthly aggregated income vs. expenses
              </p>
            </div>
            <span className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-[#F7F5F1] text-[#263238] border border-[#263238]/[0.09]">
              Net: {formatCompactINR(netBalance)}
            </span>
          </div>

          {financialChartData.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center glass-secondary rounded-xl p-6">
              <Wallet className="w-6 h-6 text-[#5C6672]/60 mb-2" />
              <p className="text-xs font-semibold text-[#263238]">No financial ledger activity</p>
              <p className="text-[11px] text-[#5C6672] mt-1">
                Monthly income and expense bars will populate from user transactions.
              </p>
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={financialChartData} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(38,50,56,0.09)" vertical={false} />
                  <XAxis
                    dataKey="month"
                    stroke="#7B8490"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    stroke="#7B8490"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v) => formatCompactINR(v)}
                  />
                  <Tooltip content={<AdminChartTooltip currency />} />
                  <Legend
                    wrapperStyle={{ fontSize: '11px', color: '#7B8490', paddingTop: '8px' }}
                  />
                  <Bar
                    dataKey="income"
                    name="Income"
                    fill="#1E8E5A"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={32}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="expense"
                    name="Expenses"
                    fill="#D94E5A"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={32}
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </section>

      {/* 3. Platform Telemetry & Recent Authentication Activity */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6 animate-section-3">
        {/* Recent Login Telemetry (from LoginHistory via /api/admin/metrics) */}
        <div className="lg:col-span-2 glass-surface rounded-2xl p-5 sm:p-6 border border-[#263238]/[0.09] shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-[#FFF4EA] border border-[#F2A65A]/35 flex items-center justify-center">
                <Activity className="w-4 h-4 text-[#C85D1A]" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-[#263238]">Recent Authentication Activity</h2>
                <p className="text-xs text-[#5C6672]">
                  Daily login success &amp; failure telemetry
                </p>
              </div>
            </div>
          </div>

          {recentLoginRows.length === 0 ? (
            <div className="py-10 text-center glass-secondary rounded-xl">
              <p className="text-xs font-semibold text-[#263238]">No login telemetry recorded</p>
              <p className="text-[11px] text-[#5C6672] mt-1">
                Daily authentication events will appear here once users sign in.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#263238]/[0.09] text-[10px] uppercase tracking-wider text-[#5C6672]">
                    <th className="py-2.5 pr-4 font-bold">Date</th>
                    <th className="py-2.5 px-3 font-bold">Total</th>
                    <th className="py-2.5 px-3 font-bold">Succeeded</th>
                    <th className="py-2.5 px-3 font-bold">Failed</th>
                    <th className="py-2.5 pl-3 font-bold text-right">Success Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#263238]/[0.07]">
                  {recentLoginRows.map((row) => {
                    const total = row.totalLogins || 0;
                    const success = row.successCount || 0;
                    const failed = row.failedCount || 0;
                    const rate = total > 0 ? Math.round((success / total) * 100) : 0;

                    return (
                      <tr key={row._id} className="hover:bg-[#F7F5F1]/80 transition-colors">
                        <td className="py-3 pr-4 font-semibold text-[#263238] whitespace-nowrap">
                          {row._id}
                        </td>
                        <td className="py-3 px-3 text-[#5C6672] font-medium">{total}</td>
                        <td className="py-3 px-3 text-[#1E8E5A] font-semibold">{success}</td>
                        <td className="py-3 px-3 text-[#D94E5A] font-semibold">{failed}</td>
                        <td className="py-3 pl-3 text-right">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-[#F7F5F1] border border-[#263238]/[0.09] text-[#C85D1A]">
                            {rate}%
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* System Snapshot & Feedback Queue */}
        <div className="glass-surface rounded-2xl p-5 sm:p-6 border border-[#263238]/[0.09] shadow-xs flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-[#FFF4EA] border border-[#F2A65A]/35 flex items-center justify-center">
                <Layers className="w-4 h-4 text-[#C85D1A]" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-[#263238]">Platform Snapshot</h2>
                <p className="text-xs text-[#5C6672]">Ledger &amp; support posture</p>
              </div>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between p-3 rounded-xl glass-secondary">
                <span className="text-[#5C6672]">Net Platform Balance</span>
                <span className="font-bold text-[#C85D1A]">{formatINR(netBalance)}</span>
              </div>
              <div className="flex items-center justify-between p-3 rounded-xl glass-secondary">
                <span className="text-[#5C6672]">Total Expense Groups</span>
                <span className="font-bold text-[#263238]">
                  {totalGroups.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex items-center justify-between p-3 rounded-xl glass-secondary">
                <span className="text-[#5C6672] flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5 text-[#C85D1A]" />
                  <span>Open Feedback</span>
                </span>
                <span className="font-bold text-[#263238]">{feedbackStats.open}</span>
              </div>
              <div className="flex items-center justify-between p-3 rounded-xl glass-secondary">
                <span className="text-[#5C6672]">Resolved Feedback</span>
                <span className="font-bold text-[#1E8E5A]">{feedbackStats.resolved}</span>
              </div>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-[#FFF4EA] border border-[#F2A65A]/35 flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-[#C85D1A] shrink-0 mt-0.5" />
            <p className="text-[11px] text-[#5C6672] leading-relaxed">
              Live data aggregated from MongoDB via <code className="text-[#C85D1A]">/api/admin/metrics</code>.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
