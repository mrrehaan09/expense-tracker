import { useEffect, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useExpenses } from '../context/ExpenseContext';
import { ChartSkeleton, StatCardSkeleton } from '../components/LoadingSkeleton';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
  ReferenceLine,
} from 'recharts';
import {
  TrendingUp,
  Wallet,
  ArrowUpRight,
  ArrowDownLeft,
  PieChart as PieIcon,
  CreditCard,
  Percent,
  FileDown,
  CalendarRange,
  ChevronDown,
  AlertCircle,
  RotateCw,
} from 'lucide-react';
import { formatINR, formatCompactINR } from '../utils/formatters';
import {
  buildIncomeCategoryStats,
  buildPaymentMethodStats,
  calculateSavingsRate,
  formatMoMComparisonBadge,
  getExpensePaymentChannels,
  normalizeExpenseCategories,
  resolveAnalyticsLedgerState,
} from '../utils/analyticsHelpers';
import { buildMonthTransactionsUrl } from '../utils/explorerHelpers';

const PIE_COLORS = [
  '#E87935', // Primary Gold
  '#1E8E5A', // Emerald
  '#D94E5A', // Rose
  '#38BDF8', // Sky
  '#F59E0B', // Amber
  '#A78BFA', // Violet
  '#2DD4BF', // Teal
  '#B89455', // Secondary Gold
  '#FB7185', // Coral
  '#64748B', // Slate
  '#EF4444', // Red
  '#FF5733', // Orange
  '#3498DB', // Blue
  '#8A2BE2', // Violet
  '#FFD700', // Gold
  '#00FF00', // Green
  '#00FFFF', // Cyan
  '#FF00FF', // Magenta
  '#FFA500', // Orange
  '#808080', // Gray
];

const CHART_MARGIN = { top: 10, right: 10, left: -10, bottom: 0 };
const HORIZONTAL_CHART_MARGIN = { top: 5, right: 20, left: 20, bottom: 5 };
const AXIS_LINE_STYLE = { stroke: 'rgba(38,50,56,0.09)' };
const AXIS_TICK_STYLE = { fill: '#7B8490', fontSize: 11 };
const HORIZONTAL_X_TICK_STYLE = { fill: '#7B8490', fontSize: 10 };
const HORIZONTAL_Y_TICK_STYLE = { fill: '#7B8490', fontSize: 11, fontWeight: 500 };
const LEGEND_WRAPPER_STYLE = { paddingBottom: '12px', fontSize: '12px', color: '#5C6672' };
const BAR_RADIUS = [4, 4, 0, 0];
const HORIZONTAL_BAR_RADIUS = [0, 4, 4, 0];
const AREA_DOT_STYLE = { r: 3.5, fill: '#E87935', stroke: '#FFFFFF', strokeWidth: 1.5 };

const getMinBarPointSize = (value) => (Number(value) > 0 ? 3 : 0);

// Custom Tooltip for Recharts matching Light Glassmorphism + Warm Orange
function AnalyticsTooltip({ active, payload, label }) {
  if (active && payload && payload.length) {
    const displayLabel = payload[0]?.payload?.fullLabel || label;
    return (
      <div className="glass-elevated text-[#263238] p-3 rounded-xl text-xs space-y-1.5 min-w-[150px]">
        {displayLabel && (
          <div className="text-[#5C6672] font-semibold border-b border-[#263238]/[0.10] pb-1">
            {displayLabel}
          </div>
        )}
        {payload.map((item, index) => (
          <div key={index} className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-1.5">
              <span
                className="w-2 h-2 rounded-full"
                style={{ backgroundColor: item.color || item.payload?.fill }}
              />
              <span className="capitalize text-[#5C6672] text-[11px]">
                {item.name}:
              </span>
            </span>
            <span className="font-bold text-[#263238] tracking-tight">
              {item.dataKey === 'savingsRate' ? `${item.value}%` : formatINR(item.value)}
            </span>
          </div>
        ))}
      </div>
    );
  }
  return null;
}

export default function AnalyticsPage() {
  const {
    loading,
    error,
    fetchExpenses,
    summary,
    categoryBreakdown,
    transactions,
    monthlyAnalytics,
    selectedMonthlyYear,
    setSelectedMonthlyYear,
    availableMonthlyYears,
    monthlyLoading,
    monthlyError,
    refreshMonthlyAnalytics,
    setIsExportModalOpen,
  } = useExpenses();

  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    if (location.hash === '#historical-monthly-analysis') {
      const targetEl = document.getElementById('historical-monthly-analysis');
      if (targetEl && typeof targetEl.scrollIntoView === 'function') {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }, [location.hash, loading]);
  const handleMonthDrillDown = (period) => {
    const url = buildMonthTransactionsUrl(period);
    if (url) navigate(url);
  };
  const handleChartBarClick = (barData) => {
    const payload = barData?.payload || barData;
    if (payload?.startDate && payload?.endDate) {
      handleMonthDrillDown(payload);
    }
  };

  // 1. Savings rate calculation
  const savingsRate = calculateSavingsRate(summary.totalIncome, summary.totalExpense);

  // 2. Compute Payment Method distribution for expense outflows from real MongoDB transactions
  const paymentMethodStats = useMemo(
    () => getExpensePaymentChannels(buildPaymentMethodStats(transactions)).slice(0, 7),
    [transactions]
  );

  // 3. Normalized expense categories (keeps all positive categories consistent across pie & legend)
  const expenseCategories = useMemo(
    () => normalizeExpenseCategories(categoryBreakdown, summary.totalExpense),
    [categoryBreakdown, summary.totalExpense]
  );

  // 4. Compute Income streams breakdown from real transactions
  const incomeCategoryStats = useMemo(
    () => buildIncomeCategoryStats(transactions, summary.totalIncome),
    [transactions, summary.totalIncome]
  );

  // 5. Historical Monthly Analytics Data (timezone-aware from backend)
  const monthlyPeriods = monthlyAnalytics?.months || [];
  const monthlyTotals = monthlyAnalytics?.totals || {
    income: 0,
    expense: 0,
    savings: 0,
    savingsRate: 0,
    transactionCount: 0,
  };
  const activeYearValue =
    selectedMonthlyYear !== null
      ? String(selectedMonthlyYear)
      : String(monthlyAnalytics?.selectedYear ?? '');
  const monthlyXAxisKey = activeYearValue === 'all' ? 'fullLabel' : 'label';

  const hasData = transactions.length > 0 || monthlyPeriods.length > 0;
  const ledgerState = resolveAnalyticsLedgerState({ loading, error, hasData });

  return (
    <div className="space-y-6">
      {/* ── Page Header Banner ────────────────────────────────────── */}
      <div className="animate-section-1 bg-white rounded-2xl p-5 sm:p-6 border border-[#263238]/[0.10] shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4 minimal-card">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h2 className="text-xl sm:text-2xl font-bold text-[#263238] tracking-tight">
              Financial Analytics & Trends
            </h2>
            <span className="text-xs font-semibold text-[#1E8E5A] bg-[#1E8E5A]/15 border border-[#1E8E5A]/30 px-2.5 py-0.5 rounded-full flex items-center gap-1">
              <TrendingUp className="w-3 h-3 text-[#1E8E5A]" />
              Real Time Sync
            </span>
          </div>
          <p className="text-[#5C6672] text-xs sm:text-sm">
            Deep-dive visual analysis of cash flows, category spending distributions, and payment habits.
          </p>
        </div>

        <button
          onClick={() => setIsExportModalOpen(true)}
          disabled={!hasData}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#F7F5F1] hover:bg-[#EFECE6] active:bg-[#F7F5F1] text-[#263238] text-xs font-semibold rounded-xl shadow-xs transition cursor-pointer border border-[#263238]/[0.10] hover:border-[#F2A65A]/50 disabled:opacity-40 self-start sm:self-auto shrink-0"
        >
          <FileDown className="w-3.5 h-3.5 text-[#E87935]" />
          <span>Export Analytics PDF</span>
        </button>
      </div>

      {/* ── Executive Financial Metrics (4 Cards) ─────────────────── */}
      <div className="animate-section-2 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5 items-stretch">
        {loading ? (
          <>
            <StatCardSkeleton />
            <StatCardSkeleton />
            <StatCardSkeleton />
            <StatCardSkeleton />
          </>
        ) : (
          <>
            <div className="bg-white rounded-2xl p-5 sm:p-6 border border-[#263238]/[0.10] hover:border-[#263238]/[0.18] transition-all duration-200 shadow-xs minimal-card flex flex-col justify-between">
              <div className="flex items-center justify-between mb-3">
                <span className="text-[11px] font-bold text-[#5C6672] uppercase tracking-wider">
                  Total Income
                </span>
                <div className="w-9 h-9 rounded-xl flex items-center justify-center bg-[#1E8E5A]/15 text-[#1E8E5A] border border-[#1E8E5A]/30">
                  <ArrowUpRight className="w-4 h-4" />
                </div>
              </div>
              <div className="space-y-1">
                <div className="text-2xl sm:text-3xl font-black text-[#263238] tracking-tight font-sans">
                  {formatINR(summary.totalIncome)}
                </div>
                <p className="text-xs text-[#5C6672]">Gross recorded inflows</p>
              </div>
            </div>

            <div className="bg-white rounded-2xl p-5 sm:p-6 border border-[#263238]/[0.10] hover:border-[#263238]/[0.18] transition-all duration-200 shadow-xs minimal-card flex flex-col justify-between">
              <div className="flex items-center justify-between mb-3">
                <span className="text-[11px] font-bold text-[#5C6672] uppercase tracking-wider">
                  Total Outflow
                </span>
                <div className="w-9 h-9 rounded-xl flex items-center justify-center bg-[#D94E5A]/15 text-[#D94E5A] border border-[#D94E5A]/30">
                  <ArrowDownLeft className="w-4 h-4" />
                </div>
              </div>
              <div className="space-y-1">
                <div className="text-2xl sm:text-3xl font-black text-[#D94E5A] tracking-tight font-sans">
                  {formatINR(summary.totalExpense)}
                </div>
                <p className="text-xs text-[#5C6672]">Total recorded expenses</p>
              </div>
            </div>

            <div className="bg-white rounded-2xl p-5 sm:p-6 border border-[#263238]/[0.10] hover:border-[#263238]/[0.18] transition-all duration-200 shadow-xs minimal-card flex flex-col justify-between">
              <div className="flex items-center justify-between mb-3">
                <span className="text-[11px] font-bold text-[#5C6672] uppercase tracking-wider">
                  Net Savings
                </span>
                <div className="w-9 h-9 rounded-xl flex items-center justify-center bg-[#FFF4EA] text-[#E87935] border border-[#F2A65A]/40">
                  <Wallet className="w-4 h-4" />
                </div>
              </div>
              <div className="space-y-1">
                <div
                  className={`text-2xl sm:text-3xl font-black tracking-tight font-sans ${summary.totalBalance >= 0 ? 'text-[#1E8E5A]' : 'text-[#D94E5A]'
                    }`}
                >
                  {formatINR(summary.totalBalance)}
                </div>
                <p className="text-xs text-[#5C6672]">Retained cash flow</p>
              </div>
            </div>

            <div className="bg-white rounded-2xl p-5 sm:p-6 border border-[#263238]/[0.10] hover:border-[#263238]/[0.18] transition-all duration-200 shadow-xs minimal-card flex flex-col justify-between">
              <div className="flex items-center justify-between mb-3">
                <span className="text-[11px] font-bold text-[#5C6672] uppercase tracking-wider">
                  Savings Rate
                </span>
                <div className="w-9 h-9 rounded-xl flex items-center justify-center bg-[#38BDF8]/15 text-[#38BDF8] border border-[#38BDF8]/30">
                  <Percent className="w-4 h-4" />
                </div>
              </div>
              <div className="space-y-1">
                <div className="text-2xl sm:text-3xl font-black text-[#263238] tracking-tight font-sans">
                  {savingsRate}%
                </div>
                <p className="text-xs text-[#5C6672]">Of total income saved</p>
              </div>
            </div>
          </>
        )}
      </div>

      {/* ── Main Charts Grid ──────────────────────────────────────── */}
      {ledgerState === 'ready' && error && (
        <div
          role="alert"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs sm:text-sm text-amber-900"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => fetchExpenses?.()}
            className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white border border-amber-300 text-xs font-bold text-amber-900 hover:bg-amber-100 transition cursor-pointer shrink-0 self-start sm:self-auto inline-flex items-center gap-1.5"
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {ledgerState === 'error' ? (
        <div
          role="alert"
          className="glass-panel rounded-2xl p-8 sm:p-10 text-center border border-red-200 bg-red-50/70"
        >
          <div className="w-12 h-12 rounded-2xl bg-red-100 text-red-600 flex items-center justify-center mx-auto mb-3 border border-red-200">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-[#263238] mb-1">
            Unable to Load Analytics Data
          </h3>
          <p className="text-xs sm:text-sm text-[#5C6672] max-w-md mx-auto mb-4">
            {error}
          </p>
          <button
            type="button"
            onClick={() => fetchExpenses?.()}
            className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#263238] hover:bg-[#1a2327] text-white text-xs font-bold transition shadow-sm cursor-pointer"
          >
            <RotateCw className="w-4 h-4" />
            <span>Retry</span>
          </button>
        </div>
      ) : ledgerState === 'empty' ? (
        <div className="text-center py-16 px-4 bg-white rounded-2xl border border-dashed border-[#263238]/[0.10]">
          <PieIcon className="w-12 h-12 text-[#7B8490] mx-auto mb-3" />
          <h3 className="text-base font-bold text-[#263238]">
            No financial analytics available
          </h3>
          <p className="text-xs text-[#5C6672] max-w-sm mx-auto mt-1 leading-relaxed">
            Analytics require at least one transaction in your database. Add income or expenses to generate automated charts and breakdowns.
          </p>
        </div>
      ) : (
        <>
          {/* Historical Monthly Analysis Controls & Period Totals */}
          <div
            id="historical-monthly-analysis"
            className="glass-surface rounded-2xl p-4 sm:p-6 minimal-card space-y-4 scroll-mt-24"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="w-8 h-8 rounded-lg bg-[#FFF4EA] text-[#E87935] flex items-center justify-center border border-[#F2A65A]/40 shrink-0">
                    <CalendarRange className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <h3 className="text-base font-bold text-[#263238]">
                    Historical Monthly Analysis
                  </h3>
                  {monthlyLoading && monthlyPeriods.length > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#FFF4EA] text-[#C85D1A] border border-[#F2A65A]/45">
                      <RotateCw className="w-2.5 h-2.5 animate-spin text-[#E87935]" aria-hidden="true" />
                      Updating...
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#5C6672] mt-1">
                  {activeYearValue === 'all'
                    ? 'Showing all historically active months'
                    : `Showing 12-month performance for ${activeYearValue || 'current year'}`}
                  {' · '}
                  {monthlyTotals.transactionCount} transaction{monthlyTotals.transactionCount === 1 ? '' : 's'}
                </p>
              </div>

              <div className="relative self-start sm:self-auto shrink-0">
                <select
                  value={activeYearValue}
                  onChange={(e) => setSelectedMonthlyYear(e.target.value)}
                  aria-label="Select analytics year"
                  className="appearance-none pl-3 pr-8 py-2 text-xs glass-input rounded-xl text-[#1F2933] font-semibold cursor-pointer min-h-[38px]"
                >
                  {activeYearValue &&
                    activeYearValue !== 'all' &&
                    !availableMonthlyYears.includes(Number(activeYearValue)) && (
                      <option value={activeYearValue}>{activeYearValue}</option>
                    )}
                  {availableMonthlyYears.map((yr) => (
                    <option key={yr} value={String(yr)}>
                      Year {yr}
                    </option>
                  ))}
                  <option value="all">All Years</option>
                </select>
                <ChevronDown
                  className="w-3.5 h-3.5 text-[#7B8490] pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
              </div>
            </div>

            {monthlyError && (
              <div
                role="alert"
                className="p-3 bg-[#D94E5A]/15 border border-[#D94E5A]/30 text-[#B42333] text-xs font-semibold rounded-xl flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 break-words">{monthlyError}</span>
                </div>
                <button
                  type="button"
                  onClick={refreshMonthlyAnalytics}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white/80 hover:bg-white rounded-lg text-[11px] font-bold shrink-0 cursor-pointer"
                >
                  <RotateCw className="w-3 h-3" aria-hidden="true" />
                  <span>Retry</span>
                </button>
              </div>
            )}

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
              <div className="p-3 glass-secondary rounded-xl">
                <span className="block text-[10px] font-bold text-[#7B8490] uppercase">Period Income</span>
                <span className="text-sm sm:text-base font-black text-[#1E8E5A]">
                  +{formatINR(monthlyTotals.income)}
                </span>
              </div>
              <div className="p-3 glass-secondary rounded-xl">
                <span className="block text-[10px] font-bold text-[#7B8490] uppercase">Period Expenses</span>
                <span className="text-sm sm:text-base font-black text-[#D94E5A]">
                  -{formatINR(monthlyTotals.expense)}
                </span>
              </div>
              <div className="p-3 glass-secondary rounded-xl">
                <span className="block text-[10px] font-bold text-[#7B8490] uppercase">Period Net Savings</span>
                <span
                  className={`text-sm sm:text-base font-black ${
                    monthlyTotals.savings < 0 ? 'text-[#D94E5A]' : 'text-[#263238]'
                  }`}
                >
                  {formatINR(monthlyTotals.savings)}
                </span>
              </div>
              <div className="p-3 glass-secondary rounded-xl">
                <span className="block text-[10px] font-bold text-[#7B8490] uppercase">Period Savings Rate</span>
                <span
                  className={`text-sm sm:text-base font-black ${
                    monthlyTotals.savingsRate < 0 ? 'text-[#D94E5A]' : 'text-[#263238]'
                  }`}
                >
                  {monthlyTotals.savingsRate}%
                </span>
              </div>
            </div>
          </div>

          {/* Chart Row 1: Income vs Expenses & Net Cash Flow Trend */}
          <div className="animate-section-3 grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
            {/* Chart 1: Income vs Expense Monthly Comparative */}
            <div className="glass-primary rounded-2xl p-5 sm:p-6 shadow-xs minimal-card flex flex-col justify-between min-w-0">
              <div className="mb-5">
                <h3 className="text-base font-bold text-[#263238]">
                  Income vs. Expense Trend
                </h3>
                <p className="text-xs text-[#5C6672] mt-0.5">
                  Monthly comparative inflow and outflow performance
                </p>
              </div>

              <div className="h-72 w-full min-w-0">
                {monthlyLoading && monthlyPeriods.length === 0 ? (
                  <ChartSkeleton height="h-72" />
                ) : (
                  <ResponsiveContainer width="100%" height={288} minWidth={0}>
                    <BarChart
                      data={monthlyPeriods}
                      margin={CHART_MARGIN}
                      barGap={6}
                    >
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(38,50,56,0.09)" />
                      <XAxis
                        dataKey={monthlyXAxisKey}
                        tickLine={false}
                        axisLine={AXIS_LINE_STYLE}
                        tick={AXIS_TICK_STYLE}
                      />
                      <YAxis
                        tickLine={false}
                        axisLine={false}
                        tick={AXIS_TICK_STYLE}
                        tickFormatter={(val) => formatCompactINR(val)}
                      />
                      <Tooltip content={<AnalyticsTooltip />} />
                      <Legend
                        verticalAlign="top"
                        align="right"
                        iconType="circle"
                        wrapperStyle={LEGEND_WRAPPER_STYLE}
                      />
                      <Bar
                        name="Income"
                        dataKey="income"
                        fill="#1E8E5A"
                        radius={BAR_RADIUS}
                        maxBarSize={28}
                        minPointSize={getMinBarPointSize}
                        isAnimationActive={false}
                        className="cursor-pointer"
                        onClick={handleChartBarClick}
                      />
                      <Bar
                        name="Expenses"
                        dataKey="expense"
                        fill="#D94E5A"
                        radius={BAR_RADIUS}
                        maxBarSize={28}
                        minPointSize={getMinBarPointSize}
                        isAnimationActive={false}
                        className="cursor-pointer"
                        onClick={handleChartBarClick}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* Chart 2: Net Savings & Cash Flow Trend (Area Chart) */}
            <div className="glass-primary rounded-2xl p-5 sm:p-6 shadow-xs minimal-card flex flex-col justify-between min-w-0">
              <div className="mb-5">
                <h3 className="text-base font-bold text-[#263238]">
                  Net Savings & Cash Flow
                </h3>
                <p className="text-xs text-[#5C6672] mt-0.5">
                  Monthly retained savings balance progression (including deficits below ₹0)
                </p>
              </div>

              <div className="h-72 w-full min-w-0">
                {monthlyLoading && monthlyPeriods.length === 0 ? (
                  <ChartSkeleton height="h-72" />
                ) : (
                  <ResponsiveContainer width="100%" height={288} minWidth={0}>
                    <AreaChart
                      data={monthlyPeriods}
                      margin={CHART_MARGIN}
                    >
                      <defs>
                        <linearGradient id="colorNetSavings" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#E87935" stopOpacity={0.3} />
                          <stop offset="95%" stopColor="#E87935" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(38,50,56,0.09)" />
                      <XAxis
                        dataKey={monthlyXAxisKey}
                        tickLine={false}
                        axisLine={AXIS_LINE_STYLE}
                        tick={AXIS_TICK_STYLE}
                      />
                      <YAxis
                        tickLine={false}
                        axisLine={false}
                        tick={AXIS_TICK_STYLE}
                        tickFormatter={(val) => formatCompactINR(val)}
                      />
                      <ReferenceLine y={0} stroke="rgba(217, 78, 90, 0.45)" strokeDasharray="3 3" />
                      <Tooltip content={<AnalyticsTooltip />} />
                      <Area
                        type="monotone"
                        name="Net Savings"
                        dataKey="savings"
                        stroke="#E87935"
                        strokeWidth={2}
                        dot={AREA_DOT_STYLE}
                        activeDot={{
                          r: 5,
                          fill: '#E87935',
                          stroke: '#FFFFFF',
                          strokeWidth: 2,
                          cursor: 'pointer',
                          onClick: (_, event) => {
                            const payload = event?.payload;
                            if (payload?.startDate && payload?.endDate) {
                              handleMonthDrillDown(payload);
                            }
                          },
                        }}
                        fillOpacity={1}
                        fill="url(#colorNetSavings)"
                        isAnimationActive={false}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </div>

          {/* Chart Row 1B: Monthly Savings Rate (%) Trend & Breakdown */}
          <div className="glass-primary rounded-2xl p-5 sm:p-6 shadow-xs minimal-card space-y-5 min-w-0">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-[#263238]">
                  Savings Rate Trend & Monthly Breakdown
                </h3>
                <p className="text-xs text-[#5C6672] mt-0.5">
                  Monthly savings percentage, transaction count, and month-over-month changes
                </p>
              </div>
            </div>

            <div className="h-64 w-full min-w-0">
              {monthlyLoading && monthlyPeriods.length === 0 ? (
                <ChartSkeleton height="h-64" />
              ) : (
                <ResponsiveContainer width="100%" height={256} minWidth={0}>
                  <BarChart data={monthlyPeriods} margin={CHART_MARGIN}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(38,50,56,0.09)" />
                    <XAxis
                      dataKey={monthlyXAxisKey}
                      tickLine={false}
                      axisLine={AXIS_LINE_STYLE}
                      tick={AXIS_TICK_STYLE}
                    />
                    <YAxis
                      tickLine={false}
                      axisLine={false}
                      tick={AXIS_TICK_STYLE}
                      tickFormatter={(val) => `${val}%`}
                    />
                    <ReferenceLine y={0} stroke="rgba(38,50,56,0.25)" />
                    <Tooltip content={<AnalyticsTooltip />} />
                    <Bar
                      name="Savings Rate"
                      dataKey="savingsRate"
                      radius={BAR_RADIUS}
                      maxBarSize={28}
                      isAnimationActive={false}
                      className="cursor-pointer"
                      onClick={handleChartBarClick}
                    >
                      {monthlyPeriods.map((entry) => (
                        <Cell
                          key={entry.key}
                          fill={entry.savingsRate < 0 ? '#D94E5A' : '#1E8E5A'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>

            {monthlyPeriods.length > 0 && (
              <>
                {/* Mobile Monthly Cards */}
                <div className="md:hidden space-y-2.5">
                  {monthlyPeriods.map((m) => {
                    const savingsMoM = formatMoMComparisonBadge(m.comparison?.savingsDelta, null);
                    return (
                      <div
                        key={`m-${m.key}`}
                        role="button"
                        tabIndex={0}
                        onClick={() => handleMonthDrillDown(m)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleMonthDrillDown(m);
                          }
                        }}
                        aria-label={`View transactions for ${m.fullLabel}`}
                        className="p-3.5 glass-secondary rounded-xl space-y-2 text-xs cursor-pointer hover:bg-[#FFF4EA]/70 active:scale-[0.99] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E87935]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-[#263238]">{m.fullLabel}</span>
                          <span className="text-[11px] text-[#5C6672] font-medium">
                            {m.transactionCount} tx{m.transactionCount === 1 ? '' : 's'}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <span className="block text-[10px] text-[#7B8490] uppercase font-bold">Income</span>
                            <span className="font-bold text-[#1E8E5A]">+{formatINR(m.income)}</span>
                          </div>
                          <div>
                            <span className="block text-[10px] text-[#7B8490] uppercase font-bold">Expenses</span>
                            <span className="font-bold text-[#D94E5A]">-{formatINR(m.expense)}</span>
                          </div>
                          <div>
                            <span className="block text-[10px] text-[#7B8490] uppercase font-bold">Net Savings</span>
                            <span className={`font-bold ${m.savings < 0 ? 'text-[#D94E5A]' : 'text-[#263238]'}`}>
                              {formatINR(m.savings)}
                            </span>
                          </div>
                          <div>
                            <span className="block text-[10px] text-[#7B8490] uppercase font-bold">Rate</span>
                            <span className={`font-bold ${m.savingsRate < 0 ? 'text-[#D94E5A]' : 'text-[#1E8E5A]'}`}>
                              {m.savingsRate}%
                            </span>
                          </div>
                        </div>
                        {savingsMoM && (
                          <div className="text-[11px] pt-1 border-t border-[#263238]/[0.06]">
                            <span className="text-[#7B8490]">MoM Savings: </span>
                            <span
                              className={
                                savingsMoM.tone === 'positive'
                                  ? 'font-semibold text-[#1E8E5A]'
                                  : savingsMoM.tone === 'negative'
                                  ? 'font-semibold text-[#D94E5A]'
                                  : 'font-semibold text-[#5C6672]'
                              }
                            >
                              {savingsMoM.delta >= 0 ? '+' : ''}
                              {formatINR(savingsMoM.delta)}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Monthly Table */}
                <div className="hidden md:block overflow-x-auto rounded-xl border border-[#263238]/[0.08] bg-white/55">
                  <table className="w-full text-left border-collapse text-xs min-w-[680px]">
                    <thead>
                      <tr className="bg-[#F7F5F1] text-[#5C6672] border-b border-[#263238]/[0.08] text-[11px] font-bold uppercase tracking-wider">
                        <th className="py-2.5 px-3.5">Month</th>
                        <th className="py-2.5 px-3.5 text-right">Income</th>
                        <th className="py-2.5 px-3.5 text-right">Expenses</th>
                        <th className="py-2.5 px-3.5 text-right">Net Savings</th>
                        <th className="py-2.5 px-3.5 text-right">Rate</th>
                        <th className="py-2.5 px-3.5 text-right">Txns</th>
                        <th className="py-2.5 px-3.5 text-right">MoM Savings</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#263238]/[0.06]">
                      {monthlyPeriods.map((m) => {
                        const savingsMoM = formatMoMComparisonBadge(m.comparison?.savingsDelta, null);
                        return (
                          <tr
                            key={m.key}
                            role="button"
                            tabIndex={0}
                            onClick={() => handleMonthDrillDown(m)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                handleMonthDrillDown(m);
                              }
                            }}
                            aria-label={`View transactions for ${m.fullLabel}`}
                            className="hover:bg-[#FFF4EA]/60 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#E87935]"
                          >
                            <td className="py-2.5 px-3.5 font-bold text-[#263238] whitespace-nowrap">
                              {m.fullLabel}
                            </td>
                            <td className="py-2.5 px-3.5 text-right font-semibold text-[#1E8E5A] whitespace-nowrap">
                              +{formatINR(m.income)}
                            </td>
                            <td className="py-2.5 px-3.5 text-right font-semibold text-[#D94E5A] whitespace-nowrap">
                              -{formatINR(m.expense)}
                            </td>
                            <td
                              className={`py-2.5 px-3.5 text-right font-bold whitespace-nowrap ${
                                m.savings < 0 ? 'text-[#D94E5A]' : 'text-[#263238]'
                              }`}
                            >
                              {formatINR(m.savings)}
                            </td>
                            <td
                              className={`py-2.5 px-3.5 text-right font-bold whitespace-nowrap ${
                                m.savingsRate < 0 ? 'text-[#D94E5A]' : 'text-[#1E8E5A]'
                              }`}
                            >
                              {m.savingsRate}%
                            </td>
                            <td className="py-2.5 px-3.5 text-right text-[#5C6672] font-medium">
                              {m.transactionCount}
                            </td>
                            <td className="py-2.5 px-3.5 text-right whitespace-nowrap font-semibold">
                              {savingsMoM ? (
                                <span
                                  className={
                                    savingsMoM.tone === 'positive'
                                      ? 'text-[#1E8E5A]'
                                      : savingsMoM.tone === 'negative'
                                      ? 'text-[#D94E5A]'
                                      : 'text-[#7B8490]'
                                  }
                                >
                                  {savingsMoM.delta >= 0 ? '+' : ''}
                                  {formatINR(savingsMoM.delta)}
                                </span>
                              ) : (
                                <span className="text-[#7B8490]">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>

          {/* Chart Row 2: Category Breakdown (Donut) & Payment Channel Breakdown */}
          <div className="animate-section-4 grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
            {/* Chart 3: Category Breakdown Donut + List */}
            <div className="glass-primary rounded-2xl p-5 sm:p-6 shadow-xs minimal-card flex flex-col justify-between min-w-0">
              <div className="flex items-center justify-between mb-5">
                <div>
                  <h3 className="text-base font-bold text-[#263238]">
                    Expense Categories Share
                  </h3>
                  <p className="text-xs text-[#5C6672] mt-0.5">
                    Spending proportion across categories
                  </p>
                </div>
                <span className="text-xs font-semibold px-2.5 py-0.5 bg-[#F7F5F1] text-[#5C6672] border border-[#263238]/[0.10] rounded-md shrink-0">
                  {expenseCategories.length} Categories
                </span>
              </div>

              {expenseCategories.length === 0 ? (
                <div className="h-64 flex items-center justify-center text-center text-xs text-[#5C6672]">
                  No expense records logged yet.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center min-w-0">
                  <div className="h-60 w-full min-w-0">
                    <ResponsiveContainer width="100%" height={240} minWidth={0}>
                      <PieChart>
                        <Pie
                          data={expenseCategories}
                          dataKey="amount"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={50}
                          outerRadius={80}
                          paddingAngle={3}
                          minAngle={4}
                          stroke="#FFFFFF"
                          strokeWidth={2}
                          isAnimationActive={false}
                        >
                          {expenseCategories.map((entry, index) => (
                            <Cell
                              key={entry.name}
                              fill={PIE_COLORS[index % PIE_COLORS.length]}
                            />
                          ))}
                        </Pie>
                        <Tooltip content={<AnalyticsTooltip />} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>

                  {/* All expense categories legend list */}
                  <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1 min-w-0">
                    {expenseCategories.map((cat, idx) => {
                      const color = PIE_COLORS[idx % PIE_COLORS.length];
                      return (
                        <div key={cat.name} className="flex items-center justify-between gap-2 text-xs">
                          <span className="flex items-center gap-2 truncate min-w-0">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: color }}
                            />
                            <span className="text-[#5C6672] font-medium truncate">
                              {cat.name}
                            </span>
                          </span>
                          <span className="font-bold text-[#263238] font-sans shrink-0">
                            {formatINR(cat.amount)}{' '}
                            <span className="text-[11px] text-[#7B8490] font-normal">
                              ({cat.percentage}%)
                            </span>
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Chart 4: Payment Channels Breakdown */}
            <div className="glass-primary rounded-2xl p-5 sm:p-6 shadow-xs minimal-card flex flex-col justify-between min-w-0">
              <div className="flex items-center justify-between mb-5">
                <div>
                  <h3 className="text-base font-bold text-[#263238]">
                    Payment Method Volume
                  </h3>
                  <p className="text-xs text-[#5C6672] mt-0.5">
                    Distribution of expense outflows across payment channels
                  </p>
                </div>
                <CreditCard className="w-4 h-4 text-[#5C6672]" />
              </div>

              {paymentMethodStats.length === 0 ? (
                <div className="h-64 flex items-center justify-center text-center text-xs text-[#5C6672]">
                  No payment data available.
                </div>
              ) : (
                <div className="h-64 w-full min-w-0">
                  <ResponsiveContainer width="100%" height={256} minWidth={0}>
                    <BarChart
                      data={paymentMethodStats}
                      layout="vertical"
                      margin={HORIZONTAL_CHART_MARGIN}
                    >
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="rgba(38,50,56,0.09)" />
                      <XAxis
                        type="number"
                        tickLine={false}
                        axisLine={false}
                        tick={HORIZONTAL_X_TICK_STYLE}
                        tickFormatter={(val) => formatCompactINR(val)}
                      />
                      <YAxis
                        type="category"
                        dataKey="name"
                        tickLine={false}
                        axisLine={false}
                        tick={HORIZONTAL_Y_TICK_STYLE}
                        width={90}
                      />
                      <Tooltip content={<AnalyticsTooltip />} />
                      <Bar
                        name="Outflow"
                        dataKey="expense"
                        fill="#E87935"
                        radius={HORIZONTAL_BAR_RADIUS}
                        maxBarSize={18}
                        minPointSize={getMinBarPointSize}
                        isAnimationActive={false}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {/* Row 3: Income Streams Distribution (if any income recorded) */}
          {incomeCategoryStats.length > 0 && (
            <div className="glass-primary rounded-2xl p-5 sm:p-6 shadow-xs minimal-card">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-base font-bold text-[#263238]">
                    Income Streams Breakdown
                  </h3>
                  <p className="text-xs text-[#5C6672] mt-0.5">
                    Distribution of all earned inflows by category
                  </p>
                </div>
                <span className="text-xs font-semibold px-2.5 py-0.5 bg-[#1E8E5A]/15 text-[#1E8E5A] border border-[#1E8E5A]/30 rounded-md">
                  {formatINR(summary.totalIncome)} Total
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-1">
                {incomeCategoryStats.map((item) => (
                  <div
                    key={item.name}
                    className="p-3.5 bg-[#F7F5F1] rounded-xl border border-[#263238]/[0.10] space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-[#263238] truncate">
                        {item.name}
                      </span>
                      <span className="text-[11px] font-bold text-[#1E8E5A] bg-[#1E8E5A]/15 border border-[#1E8E5A]/30 px-1.5 py-0.5 rounded">
                        {item.percentage}%
                      </span>
                    </div>
                    <div className="text-base font-extrabold text-[#1E8E5A] font-sans">
                      +{formatINR(item.amount)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
