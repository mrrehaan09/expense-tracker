import { useMemo } from 'react';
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
} from 'lucide-react';
import { formatINR, formatCompactINR } from '../utils/formatters';
import {
  buildIncomeCategoryStats,
  buildMonthlyTrendData,
  buildPaymentMethodStats,
  calculateSavingsRate,
  getExpensePaymentChannels,
  normalizeExpenseCategories,
} from '../utils/analyticsHelpers';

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
    return (
      <div className="glass-elevated text-[#263238] p-3 rounded-xl text-xs space-y-1.5 min-w-[150px]">
        {label && (
          <div className="text-[#5C6672] font-semibold border-b border-[#263238]/[0.10] pb-1">
            {label}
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
              {formatINR(item.value)}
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
    summary,
    categoryBreakdown,
    monthlyStats,
    transactions,
    setIsExportModalOpen,
  } = useExpenses();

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

  // 5. Monthly Trend Data with Net Savings
  const monthlyTrendData = useMemo(
    () => buildMonthlyTrendData(monthlyStats),
    [monthlyStats]
  );

  const hasData = transactions.length > 0;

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
              Real MongoDB Sync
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
      {!hasData && !loading ? (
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
                {loading ? (
                  <ChartSkeleton height="h-72" />
                ) : (
                  <ResponsiveContainer width="100%" height={288} minWidth={0}>
                    <BarChart
                      data={monthlyTrendData}
                      margin={CHART_MARGIN}
                      barGap={6}
                    >
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(38,50,56,0.09)" />
                      <XAxis
                        dataKey="month"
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
                      />
                      <Bar
                        name="Expenses"
                        dataKey="expense"
                        fill="#D94E5A"
                        radius={BAR_RADIUS}
                        maxBarSize={28}
                        minPointSize={getMinBarPointSize}
                        isAnimationActive={false}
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
                  Monthly retained savings balance progression
                </p>
              </div>

              <div className="h-72 w-full min-w-0">
                {loading ? (
                  <ChartSkeleton height="h-72" />
                ) : (
                  <ResponsiveContainer width="100%" height={288} minWidth={0}>
                    <AreaChart
                      data={monthlyTrendData}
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
                        dataKey="month"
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
                      <Area
                        type="monotone"
                        name="Net Savings"
                        dataKey="netSavings"
                        stroke="#E87935"
                        strokeWidth={2}
                        dot={AREA_DOT_STYLE}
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
