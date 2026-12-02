import { useState, useCallback } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import SuperAdminSidebar from './SuperAdminSidebar';
import Footer from '../Footer';
import { Menu, RotateCw, Calendar, ShieldCheck } from 'lucide-react';

export default function SuperAdminLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const location = useLocation();

  const pageTitle = location.pathname.startsWith('/admin/users/')
    ? 'User Dossier'
    : {
      '/admin': 'Super Admin Overview',
      '/admin/users': 'User Management',
      '/admin/feedback': 'Feedback & Bug Triage',
      '/admin/audit-logs': 'Security Audit Logs',
    }[location.pathname] || 'Super Admin Console';

  const [todayFormatted] = useState(() =>
    new Intl.DateTimeFormat('en-IN', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(new Date())
  );

  const handleManualRefresh = useCallback(() => {
    setRefreshTrigger((prev) => prev + 1);
  }, []);

  return (
    <div className="min-h-screen liquid-canvas text-[#263238] flex">
      {/* 1. Super Admin Sidebar */}
      <SuperAdminSidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      {/* 2. Main Content Container */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Floating Frosted Glass Top Navbar */}
        <header className="sticky top-3 z-10 glass-header mx-4 sm:mx-6 lg:mx-8 mt-3 lg:mt-4 rounded-2xl px-4 sm:px-6 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 mr-2">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-xl text-[#5C6672] hover:text-[#263238] hover:bg-[#F7F5F1] transition border border-transparent hover:border-[#263238]/10 shrink-0"
              aria-label="Open admin sidebar"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h1 className="text-sm sm:text-base lg:text-lg font-black text-[#263238] tracking-tight truncate">
                  {pageTitle}
                </h1>
                <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-semibold bg-[#FFF4EA] text-[#C85D1A] border border-[#F2A65A]/40 px-2.5 py-0.5 rounded-full shrink-0">
                  <ShieldCheck className="w-3 h-3 text-[#E87935]" />
                  Super Admin
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-[#7B8490] mt-0.5 truncate">
                <Calendar className="w-3.5 h-3.5 text-[#7B8490] shrink-0" />
                <span className="truncate">{todayFormatted}</span>
              </div>
            </div>
          </div>

          {/* Header Actions */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={handleManualRefresh}
              disabled={isRefreshing}
              title="Refresh Platform Metrics"
              className="inline-flex items-center gap-1.5 px-3 py-2 glass-btn-secondary text-xs font-semibold rounded-xl disabled:opacity-50 cursor-pointer shrink-0"
            >
              <RotateCw
                className={`w-3.5 h-3.5 text-[#E87935] ${isRefreshing ? 'animate-spin' : ''}`}
              />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>
        </header>

        {/* Routed Admin Page Outlet */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          <Outlet context={{ refreshTrigger, setIsRefreshing }} />
        </main>

        {/* Global Footer with GitHub Branding */}
        <Footer />
      </div>
    </div>
  );
}
