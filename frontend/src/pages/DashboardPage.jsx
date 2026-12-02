import { Link } from 'react-router-dom';
import { useExpenses } from '../context/ExpenseContext';
import StatCard from '../components/StatCard';
import MonthlyChart from '../components/MonthlyChart';
import CategoryBreakdown from '../components/CategoryBreakdown';
import { StatCardSkeleton, ChartSkeleton } from '../components/LoadingSkeleton';
import {
  FileDown,
  Plus,
  ArrowRight,
  TrendingUp,
  Receipt,
  ArrowUpRight,
  ArrowDownLeft,
  CreditCard,
  Tag,
  Sparkles,
  Users,
  AlertCircle,
  RotateCw,
  Pencil,
} from 'lucide-react';
import { formatINR, getPaymentBadge } from '../utils/formatters';

export default function DashboardPage() {
  const {
    user,
    loading,
    error,
    fetchExpenses,
    summary,
    categoryBreakdown,
    monthlyStats,
    transactions,
    openCreateTransactionModal,
    openEditTransactionModal,
    setIsExportModalOpen,
  } = useExpenses();

  const savingsRate =
    summary.totalIncome > 0
      ? Math.max(0, Math.round(((summary.totalIncome - summary.totalExpense) / summary.totalIncome) * 100))
      : 0;

  const recentTransactions = transactions.slice(0, 6);

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* ── Section 1: Welcome Header Banner ──────────────────────── */}
      <div className="animate-section-1 glass-surface rounded-xl sm:rounded-2xl p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-4 minimal-card">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-lg sm:text-2xl font-bold text-[#263238] tracking-tight truncate">
              Welcome back, {user?.name || 'User'}
            </h2>
            <span className="text-[11px] sm:text-xs font-semibold text-[#C85D1A] bg-[#FFF4EA] border border-[#F2A65A]/40 px-2 sm:px-2.5 py-0.5 rounded-full flex items-center gap-1 shrink-0">
              <Sparkles className="w-3 h-3 text-[#E87935]" />
              Live Overview
            </span>
          </div>
          <p className="text-[#7B8490] text-xs sm:text-sm">
            Financial snapshot in Indian Rupees (₹). Track daily income, expenses, and download statements.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 sm:gap-2.5 w-full sm:w-auto shrink-0">
          <button
            type="button"
            onClick={() => setIsExportModalOpen(true)}
            disabled={transactions.length === 0}
            className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 glass-btn-secondary text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-40 whitespace-nowrap"
          >
            <FileDown className="w-3.5 h-3.5 text-[#E87935] shrink-0" />
            <span>Export Statement</span>
          </button>
          <button
            type="button"
            onClick={openCreateTransactionModal}
            className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 glass-btn-primary text-xs font-bold rounded-xl cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5 stroke-[2.5] shrink-0" />
            <span>New Transaction</span>
          </button>
        </div>
      </div>

      {/* ── Section 2: Stat Cards (4 KPI metrics) ────────────────── */}
      <div className="animate-section-2 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-5 items-stretch">
        {loading ? (
          <>
            <StatCardSkeleton />
            <StatCardSkeleton />
            <StatCardSkeleton />
            <StatCardSkeleton />
          </>
        ) : (
          <>
            <StatCard
              type="balance"
              title="Net Balance"
              amount={summary.totalBalance}
              subtitle="Available Cash Flow"
            />
            <StatCard
              type="income"
              title="Total Income"
              amount={summary.totalIncome}
              subtitle="All Recorded Inflows"
            />
            <StatCard
              type="expense"
              title="Total Expenses"
              amount={summary.totalExpense}
              subtitle="All Recorded Outflows"
            />
            {/* Card 4: Savings Rate */}
            <div className="glass-surface rounded-xl sm:rounded-2xl p-4 sm:p-6 minimal-card flex flex-col justify-between">
              <div className="flex items-center justify-between mb-3 sm:mb-4">
                <span className="text-[10px] sm:text-[11px] font-bold text-[#7B8490] uppercase tracking-wider">
                  Savings Rate
                </span>
                <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center bg-[#FFF4EA] text-[#E87935] border border-[#F2A65A]/40">
                  <TrendingUp className="w-4 h-4 text-[#E87935]" />
                </div>
              </div>
              <div className="space-y-1.5 sm:space-y-2">
                <div className="text-xl sm:text-3xl font-black text-[#263238] tracking-tight font-sans">
                  {savingsRate}%
                </div>
                <div className="flex items-center gap-2 pt-0.5">
                  <span className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-bold px-2 py-0.5 rounded-full border bg-[#FFF4EA] text-[#C85D1A] border-[#F2A65A]/40">
                    {savingsRate >= 20 ? 'Strong Savings' : 'Moderate'}
                  </span>
                  <span className="text-[11px] sm:text-xs text-[#7B8490] font-medium truncate">
                    of total income
                  </span>
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      {/* ── Section 3: Charts Row ─── */}
      <div className="animate-section-3 grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6 items-stretch">
        <div className="lg:col-span-2 flex flex-col min-w-0">
          {loading ? (
            <ChartSkeleton height="h-80" />
          ) : (
            <MonthlyChart data={monthlyStats} />
          )}
        </div>
        <div className="lg:col-span-1 flex flex-col min-w-0">
          {loading ? (
            <ChartSkeleton height="h-80" />
          ) : (
            <CategoryBreakdown categories={categoryBreakdown} />
          )}
        </div>
      </div>

      {/* ── Section 4: Recent Transactions Snapshot ──────────────── */}
      <div className="animate-section-4 glass-primary rounded-xl sm:rounded-2xl p-3.5 sm:p-6 minimal-card space-y-3.5 sm:space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-[#263238]/[0.09] gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#FFF4EA] text-[#E87935] flex items-center justify-center border border-[#F2A65A]/40 shrink-0">
              <Receipt className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-[#263238] truncate">
                Recent Activity
              </h2>
              <p className="text-[11px] sm:text-xs text-[#7B8490] truncate">
                Latest transactions from your live ledger
              </p>
            </div>
          </div>

          <Link
            to="/transactions"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#C85D1A] hover:text-[#E87935] transition shrink-0 whitespace-nowrap"
          >
            <span>View All ({transactions.length})</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {recentTransactions.length === 0 ? (
          error ? (
            <div className="text-center py-10 px-4 border border-dashed border-[#FECACA] rounded-xl sm:rounded-2xl bg-[#FEF2F2]">
              <AlertCircle className="w-8 h-8 text-[#D94E5A] mx-auto mb-2" />
              <p className="text-xs font-bold text-[#263238]">Unable to load recent activity</p>
              <p className="text-[11px] text-[#7B8490] max-w-xs mx-auto mt-1">{error}</p>
              <button
                type="button"
                onClick={() => fetchExpenses()}
                className="mt-3.5 inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-[#D94E5A] bg-white hover:bg-[#FEF2F2] border border-[#FECACA] rounded-lg transition cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>Retry Connection</span>
              </button>
            </div>
          ) : (
            <div className="text-center py-10 px-4 rounded-xl sm:rounded-2xl glass-secondary">
              <Receipt className="w-8 h-8 text-[#7B8490] mx-auto mb-2" />
              <p className="text-xs font-bold text-[#263238]">No activity recorded yet</p>
              <p className="text-[11px] text-[#7B8490] max-w-xs mx-auto mt-1">
                Add your first transaction to populate your dashboard and financial analytics.
              </p>
              <button
                type="button"
                onClick={openCreateTransactionModal}
                className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-[#C85D1A] glass-btn-secondary rounded-xl cursor-pointer"
              >
                <Plus className="w-3 h-3 text-[#E87935]" /> Add Transaction
              </button>
            </div>
          )
        ) : (
          <div className="space-y-3">
            {/* Mobile Card View */}
            <div className="md:hidden space-y-2.5">
              {recentTransactions.map((tx) => {
                const isIncome = tx.type === 'income';
                const txDate = new Date(tx.date || tx.createdAt);
                const formattedDate = txDate.toLocaleDateString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                });

                return (
                  <div
                    key={`m-recent-${tx._id}`}
                    className="p-3 bg-[#F7F5F1]/80 rounded-xl border border-[#263238]/[0.09] hover:border-[#F2A65A]/50 transition space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <div
                          className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border mt-0.5 ${isIncome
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
                        <div className="min-w-0 flex-1">
                          <p className="font-bold text-[#263238] text-xs leading-snug break-words">
                            {tx.title}
                          </p>
                          <p className="text-[11px] text-[#7B8490] mt-0.5">{formattedDate}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`font-black text-xs sm:text-sm font-sans tracking-tight block ${isIncome ? 'text-[#1E8E5A]' : 'text-[#263238]'
                            }`}
                        >
                          {isIncome ? '+' : '-'}
                          {formatINR(tx.amount)}
                        </span>
                        <button
                          type="button"
                          onClick={() => openEditTransactionModal(tx)}
                          title="Edit transaction"
                          aria-label={`Edit ${tx.title}`}
                          className="p-1.5 text-[#7B8490] hover:text-[#E87935] hover:bg-[#FFF4EA] rounded-lg transition-colors border border-transparent hover:border-[#F2A65A]/40 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap text-[10px] pt-1.5 border-t border-[#263238]/[0.07]">
                      {tx.group && (
                        <span
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-bold border shrink-0"
                          style={{
                            backgroundColor: tx.group.color ? `${tx.group.color}15` : '#FFF4EA',
                            color: tx.group.color || '#C85D1A',
                            borderColor: tx.group.color ? `${tx.group.color}35` : '#F2A65A55',
                          }}
                        >
                          <Users className="w-2.5 h-2.5 shrink-0" />
                          <span className="truncate max-w-[110px]">{tx.group.title}</span>
                        </span>
                      )}

                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white text-[#263238] border border-[#263238]/10 font-medium shrink-0">
                        <Tag className="w-2.5 h-2.5 text-[#E87935] shrink-0" />
                        <span className="truncate max-w-[110px]">{tx.category || 'General'}</span>
                      </span>

                      <span
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border font-semibold shrink-0 ${getPaymentBadge(
                          tx.paymentMethod
                        )}`}
                      >
                        <CreditCard className="w-2.5 h-2.5 opacity-80 shrink-0" />
                        <span className="truncate max-w-[100px]">{tx.paymentMethod || 'Other'}</span>
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table View (Crisp readable surface) */}
            <div className="hidden md:block overflow-x-auto rounded-xl border border-[#263238]/[0.09]">
              <table className="w-full text-left border-collapse min-w-[560px]">
                <thead className="bg-[#F7F5F1] text-[#5C6672] text-[11px] font-bold uppercase tracking-wider border-b border-[#263238]/[0.09]">
                  <tr>
                    <th className="py-3 px-4">Transaction / Group</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4">Payment Channel</th>
                    <th className="py-3 px-4 text-right">Amount</th>
                    <th className="py-3 px-3 text-center w-14">Edit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#263238]/[0.07] text-sm bg-white">
                  {recentTransactions.map((tx) => {
                    const isIncome = tx.type === 'income';
                    const txDate = new Date(tx.date || tx.createdAt);
                    const formattedDate = txDate.toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    });

                    return (
                      <tr
                        key={tx._id}
                        className="group hover:bg-[#F7F5F1]/70 transition-colors duration-150"
                      >
                        <td className="py-3 px-4 max-w-[240px]">
                          <div className="flex items-center gap-3">
                            <div
                              className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border ${isIncome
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
                              <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                                <span className="text-[11px] text-[#7B8490]">{formattedDate}</span>
                                {tx.group && (
                                  <span
                                    className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.2 rounded border"
                                    style={{
                                      backgroundColor: tx.group.color ? `${tx.group.color}15` : '#FFF4EA',
                                      color: tx.group.color || '#C85D1A',
                                      borderColor: tx.group.color ? `${tx.group.color}35` : '#F2A65A55',
                                    }}
                                  >
                                    <Users className="w-2.5 h-2.5" />
                                    {tx.group.title}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-[#F7F5F1] text-[#263238] border border-[#263238]/10">
                            <Tag className="w-3 h-3 text-[#E87935]" />
                            {tx.category || 'General'}
                          </span>
                        </td>

                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold ${getPaymentBadge(
                              tx.paymentMethod
                            )}`}
                          >
                            <CreditCard className="w-3 h-3 opacity-80" />
                            <span>{tx.paymentMethod || 'Other'}</span>
                          </span>
                        </td>

                        <td className="py-3 px-4 text-right">
                          <span
                            className={`font-black text-sm whitespace-nowrap font-sans tracking-tight ${isIncome ? 'text-[#1E8E5A]' : 'text-[#263238]'
                              }`}
                          >
                            {isIncome ? '+' : '-'}
                            {formatINR(tx.amount)}
                          </span>
                        </td>

                        <td className="py-3 px-3 text-center">
                          <button
                            type="button"
                            onClick={() => openEditTransactionModal(tx)}
                            title="Edit transaction"
                            aria-label={`Edit ${tx.title}`}
                            className="p-1.5 text-[#7B8490] hover:text-[#E87935] hover:bg-[#FFF4EA] rounded-lg transition-colors border border-transparent hover:border-[#F2A65A]/40 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
