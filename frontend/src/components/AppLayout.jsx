import { useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { useExpenses } from '../context/ExpenseContext';
import { useTheme } from '../context/ThemeContext';
import Sidebar from './Sidebar';
import Footer from './Footer';
import AddTransactionModal from './AddTransactionModal';
import ExportPdfModal from './ExportPdfModal';
import AccountSecurityModal from './AccountSecurityModal';
import {
  Menu,
  Plus,
  RotateCw,
  Calendar,
  AlertCircle,
  FileDown,
  Sun,
  Moon,
} from 'lucide-react';

export default function AppLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isSecurityModalOpen, setIsSecurityModalOpen] = useState(false);
  const location = useLocation();
  const { isDark, toggleTheme } = useTheme();

  const {
    user,
    loading,
    isRefreshing,
    error,
    transactions,
    groups,
    fetchExpenses,
    isModalOpen,
    editingTransaction,
    openCreateTransactionModal,
    closeTransactionModal,
    isExportModalOpen,
    setIsExportModalOpen,
  } = useExpenses();

  const pageTitle =
    {
      '/dashboard': 'Financial Dashboard',
      '/transactions': 'Transaction Ledger',
      '/groups': 'Expense Groups',
      '/analytics': 'Analytics & Insights',
      '/settings': 'Account Settings',
    }[location.pathname] || 'FinTrack';

  const [todayFormatted] = useState(() =>
    new Intl.DateTimeFormat('en-IN', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(new Date())
  );

  return (
    <div className="min-h-screen liquid-canvas text-[#263238] flex">
      {/* 1. Sidebar */}
      <Sidebar
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        onOpenSecurity={() => {
          setSidebarOpen(false);
          setIsSecurityModalOpen(true);
        }}
      />

      {/* 2. Main Content Container */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Floating Frosted Glass Top Navbar */}
        <header className="sticky top-3 z-10 glass-header mx-4 sm:mx-6 lg:mx-8 mt-3 lg:mt-4 rounded-2xl px-4 sm:px-6 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 mr-2">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-xl text-[#5C6672] hover:text-[#263238] hover:bg-[#F7F5F1] transition border border-transparent hover:border-[#263238]/10 shrink-0"
              aria-label="Open sidebar"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h1 className="text-sm sm:text-base lg:text-lg font-black text-[#263238] tracking-tight truncate">
                  {pageTitle}
                </h1>
                <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-semibold bg-[#ECFDF5] text-[#1E8E5A] border border-[#A7F3D0] px-2.5 py-0.5 rounded-full shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#1E8E5A] animate-pulse" />
                  Live Sync
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-[#7B8490] mt-0.5 truncate">
                <Calendar className="w-3.5 h-3.5 text-[#7B8490] shrink-0" />
                <span className="truncate">{todayFormatted}</span>
              </div>
            </div>
          </div>

          {/* Action buttons in header */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <button
              onClick={() => setIsExportModalOpen(true)}
              disabled={transactions.length === 0}
              title="Export complete financial statement as PDF"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 glass-btn-secondary text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-40 shrink-0"
            >
              <FileDown className="w-3.5 h-3.5 text-[#E87935]" />
              <span className="hidden md:inline">Export PDF</span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              title={isDark ? 'Switch to Day Mode' : 'Switch to Night Mode'}
              aria-label={isDark ? 'Switch to Day Mode' : 'Switch to Night Mode'}
              className="p-2 text-[#5C6672] hover:text-[#263238] hover:bg-white/75 rounded-xl transition border border-transparent hover:border-white/70 cursor-pointer shrink-0"
            >
              {isDark ? (
                <Sun className="w-4 h-4 text-[#A855F7]" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>

            <button
              onClick={() => fetchExpenses(true)}
              disabled={isRefreshing || loading}
              title="Refresh Records"
              aria-label="Refresh records"
              className="p-2 text-[#5C6672] hover:text-[#263238] hover:bg-white/75 rounded-xl transition border border-transparent hover:border-white/70 disabled:opacity-50 cursor-pointer shrink-0"
            >
              <RotateCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-[#E87935]' : ''}`} />
            </button>

            <button
              onClick={openCreateTransactionModal}
              className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 glass-btn-primary text-xs font-bold rounded-xl cursor-pointer shrink-0 whitespace-nowrap"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span className="hidden sm:inline">Add Transaction</span>
              <span className="sm:hidden">Add</span>
            </button>
          </div>
        </header>

        {/* Global Error & Cold-Start Status Banner */}
        {error && (
          <div
            className={`mx-4 sm:mx-8 mt-4 p-3.5 rounded-xl text-xs flex items-center justify-between font-medium animate-fade-in ${error.includes('waking up')
              ? 'bg-[#FFF4EA] border border-[#F2A65A]/40 text-[#C85D1A]'
              : 'bg-[#FEF2F2] border border-[#FECACA] text-[#D94E5A]'
              }`}
          >
            <div className="flex items-center gap-2">
              {error.includes('waking up') ? (
                <RotateCw className="w-4 h-4 text-[#E87935] animate-spin shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-[#D94E5A] shrink-0" />
              )}
              <span>{error}</span>
            </div>
            {!error.includes('waking up') && (
              <button
                type="button"
                onClick={() => fetchExpenses()}
                className="inline-flex items-center gap-1.5 px-3 py-1 bg-white hover:bg-[#FEF2F2] text-[#D94E5A] border border-[#FECACA] rounded-lg font-bold ml-3 cursor-pointer transition"
              >
                <RotateCw className="w-3 h-3" />
                <span>Retry</span>
              </button>
            )}
          </div>
        )}

        {/* Routed Page Outlet */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          <Outlet context={{ onOpenSecurity: () => setIsSecurityModalOpen(true) }} />
        </main>

        {/* Global Footer with GitHub Branding */}
        <Footer />
      </div>

      {/* Global Add / Edit Transaction Modal */}
      <AddTransactionModal
        isOpen={isModalOpen}
        onClose={closeTransactionModal}
        onSuccess={() => fetchExpenses(true)}
        editingTransaction={editingTransaction}
      />

      {/* Global Export PDF Modal */}
      <ExportPdfModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        allTransactions={transactions}
        groups={groups}
        user={user}
        defaultPreset="this_month"
      />

      {/* Account & Google Sign-In Security Modal */}
      {isSecurityModalOpen && (
        <AccountSecurityModal
          isOpen={isSecurityModalOpen}
          onClose={() => setIsSecurityModalOpen(false)}
        />
      )}
    </div>
  );
}
