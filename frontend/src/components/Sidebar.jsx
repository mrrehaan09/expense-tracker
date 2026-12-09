import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  LayoutDashboard,
  Receipt,
  PieChart,
  Users,
  LogOut,
  X,
  ShieldCheck,
  TrendingUp,
  KeyRound,
  Settings,
} from 'lucide-react';
import BrandLogo from './BrandLogo';

export default function Sidebar({ isOpen, onClose, onOpenSecurity }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const navItems = [
    { path: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { path: '/transactions', label: 'Transactions', icon: Receipt },
    { path: '/groups', label: 'Expense Groups', icon: Users },
    { path: '/analytics', label: 'Analytics', icon: PieChart },
    { path: '/settings', label: 'Settings', icon: Settings },
  ];

  const initials = user?.name
    ? user.name
      .split(' ')
      .map((n) => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2)
    : 'US';

  const sidebarContent = (
    <div className="flex flex-col h-full glass-sidebar text-[#263238]">
      {/* Brand Header */}
      <div className="p-5 border-b border-[#263238]/[0.09] flex items-center justify-between">
        <NavLink
          to="/dashboard"
          onClick={onClose}
          className="flex items-center group"
        >
          <BrandLogo variant="sidebar" badge="PRO" subtitle="Smart Expense Ledger" />
        </NavLink>

        {/* Mobile close button */}
        <button
          onClick={onClose}
          className="lg:hidden p-1.5 rounded-lg text-[#7B8490] hover:text-[#263238] hover:bg-[#F7F5F1] transition border border-transparent hover:border-[#263238]/10"
          aria-label="Close menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Main Navigation */}
      <div className="flex-1 px-3 py-6 space-y-1.5 overflow-y-auto">
        <div className="px-3 mb-2 text-[10px] font-bold uppercase tracking-wider text-[#7B8490]">
          Navigation
        </div>
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = location.pathname === item.path;
          return (
            <NavLink
              key={item.path}
              to={item.path}
              onClick={onClose}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all duration-150 ${isActive
                ? 'glass-nav-active font-bold'
                : 'text-[#525E6B] hover:text-[#1F2933] hover:bg-white/45 border border-transparent'
                }`}
            >
              <div className="flex items-center gap-3">
                <Icon
                  className={`w-4 h-4 transition-colors ${isActive ? 'text-[#E87935]' : 'text-[#7B8490]'
                    }`}
                />
                <span>{item.label}</span>
              </div>
              {isActive && (
                <span className="w-1.5 h-1.5 rounded-full bg-[#E87935]" />
              )}
            </NavLink>
          );
        })}

        {/* Super Admin Console Entry (strictly for superadmin role) */}
        {user?.role === 'superadmin' && (
          <div className="pt-3 mt-3 border-t border-[#263238]/[0.09]">
            <NavLink
              to="/admin"
              onClick={onClose}
              className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold text-[#C85D1A] bg-[#FFF4EA] hover:bg-[#FFEAD6] border border-[#F2A65A]/40 transition-all duration-150"
            >
              <div className="flex items-center gap-3">
                <ShieldCheck className="w-4 h-4 text-[#E87935]" />
                <span>Super Admin Console</span>
              </div>
              <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#E87935] text-white">
                Admin
              </span>
            </NavLink>
          </div>
        )}

        {/* Compact Currency Pill */}
        <div className="pt-4 px-1">
          <div className="px-3 py-2 rounded-xl glass-secondary text-[11px] flex items-center justify-between">
            <span className="flex items-center gap-1.5 font-bold text-[#1F2933]">
              <TrendingUp className="w-3.5 h-3.5 text-[#E87935]" />
              <span>INR (₹)</span>
            </span>
            <span className="text-[#525E6B] font-medium">Live Sync</span>
          </div>
        </div>
      </div>

      {/* User Profile & Logout Bottom Bar */}
      <div className="p-3.5 border-t border-[#263238]/[0.08] bg-white/45">
        {/* User Profile Card + Account Security Trigger */}
        <button
          type="button"
          onClick={() => onOpenSecurity?.()}
          aria-label="Open account and sign-in security settings"
          className="w-full text-left flex items-center gap-3 p-2.5 rounded-xl glass-secondary hover:bg-white/75 border border-transparent hover:border-[#F2A65A]/45 transition-all mb-2 cursor-pointer group"
        >
          <div className="w-8 h-8 rounded-lg bg-[#FFF4EA] border border-[#F2A65A]/35 flex items-center justify-center text-xs font-bold text-[#C85D1A] flex-shrink-0">
            {initials}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5">
              <p className="text-xs font-bold text-[#263238] truncate">{user?.name || 'User'}</p>
              <ShieldCheck className="w-3 h-3 text-[#1E8E5A] flex-shrink-0" />
            </div>
            <p className="text-[11px] text-[#7B8490] truncate">{user?.email || 'user@example.com'}</p>
            <div className="flex items-center gap-1 mt-1 text-[10px] font-semibold text-[#C85D1A] group-hover:text-[#E87935]">
              <KeyRound className="w-3 h-3 shrink-0" />
              <span>
                {user?.googleLinked ? 'Security · Google Linked' : 'Account & Google Security'}
              </span>
            </div>
          </div>
        </button>

        <button
          onClick={handleLogout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-[#D94E5A] bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#FECACA] rounded-xl transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Floating Liquid Glass Sidebar */}
      <aside className="hidden lg:block w-64 h-[calc(100vh-2rem)] sticky top-4 m-4 mr-0 rounded-3xl overflow-hidden flex-shrink-0 z-20">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {isOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 flex"
          role="dialog"
          aria-modal="true"
          aria-label="Main navigation"
        >
          <div
            className="fixed inset-0 bg-[#263238]/30 backdrop-blur-xs transition-opacity"
            onClick={onClose}
          />
          <div className="relative w-64 max-w-[80vw] h-full z-10 animate-fade-in shadow-2xl">
            {sidebarContent}
          </div>
        </div>
      )}
    </>
  );
}
