import { useEffect } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {
  LayoutDashboard,
  Users,
  MessageSquare,
  FileText,
  ArrowLeftRight,
  LogOut,
  X,
  ShieldCheck,
  Lock,
} from 'lucide-react';
import BrandLogo from '../BrandLogo';

export default function SuperAdminSidebar({ isOpen, onClose }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const navItems = [
    { path: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
    { path: '/admin/users', label: 'User Management', icon: Users, end: false },
    { path: '/admin/feedback', label: 'Feedback & Bugs', icon: MessageSquare, end: false },
    { path: '/admin/audit-logs', label: 'Audit Logs', icon: FileText, end: false },
  ];

  const initials = user?.name
    ? user.name
        .split(' ')
        .map((n) => n[0])
        .join('')
        .toUpperCase()
        .slice(0, 2)
    : 'SA';

  const sidebarContent = (
    <div className="flex flex-col h-full glass-sidebar text-[#263238]">
      {/* Brand Header */}
      <div className="p-5 border-b border-[#263238]/[0.09] flex items-center justify-between">
        <NavLink
          to="/admin"
          onClick={onClose}
          className="flex items-center group"
        >
          <BrandLogo variant="sidebar" badge="Admin" subtitle="Executive Console" />
        </NavLink>

        {/* Mobile close button */}
        <button
          onClick={onClose}
          className="lg:hidden p-1.5 rounded-lg text-[#7B8490] hover:text-[#263238] hover:bg-[#F7F5F1] transition border border-transparent hover:border-[#263238]/10"
          aria-label="Close admin menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Admin Navigation */}
      <div className="flex-1 px-3 py-6 space-y-1.5 overflow-y-auto">
        <div className="px-3 mb-2 text-[10px] font-bold uppercase tracking-wider text-[#7B8490]">
          Command Center
        </div>
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = item.end
            ? location.pathname === item.path
            : location.pathname.startsWith(item.path);
          return (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.end}
              onClick={onClose}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all duration-150 ${
                isActive
                  ? 'glass-nav-active font-bold'
                  : 'text-[#525E6B] hover:text-[#1F2933] hover:bg-white/45 border border-transparent'
              }`}
            >
              <div className="flex items-center gap-3">
                <Icon
                  className={`w-4 h-4 transition-colors ${
                    isActive ? 'text-[#E87935]' : 'text-[#7B8490]'
                  }`}
                />
                <span>{item.label}</span>
              </div>
              {isActive && <span className="w-1.5 h-1.5 rounded-full bg-[#E87935]" />}
            </NavLink>
          );
        })}

        {/* Workspace Switcher */}
        <div className="pt-4 mt-4 border-t border-[#263238]/[0.09]">
          <div className="px-3 mb-2 text-[10px] font-bold uppercase tracking-wider text-[#7B8490]">
            Workspace
          </div>
          <NavLink
            to="/dashboard"
            onClick={onClose}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold text-[#5C6672] hover:text-[#263238] hover:bg-[#F7F5F1] border border-transparent hover:border-[#263238]/10 transition-all duration-150"
          >
            <ArrowLeftRight className="w-4 h-4 text-[#E87935]" />
            <span>Personal Ledger</span>
          </NavLink>
        </div>

        {/* Compact RBAC Pill */}
        <div className="pt-4 px-1">
          <div className="px-3 py-2 rounded-xl glass-secondary text-[11px] flex items-center justify-between">
            <span className="flex items-center gap-1.5 font-bold text-[#1F2933]">
              <Lock className="w-3.5 h-3.5 text-[#E87935]" />
              <span>RBAC</span>
            </span>
            <span className="text-[#525E6B] font-medium">Token Verified</span>
          </div>
        </div>
      </div>

      {/* Super Admin Profile & Logout Bottom Bar */}
      <div className="p-3.5 border-t border-[#263238]/[0.08] bg-white/45">
        <div className="flex items-center gap-3 p-2.5 rounded-xl glass-secondary mb-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#FFF4EA] border border-[#F2A65A]/40 flex items-center justify-center text-xs font-bold text-[#C85D1A] flex-shrink-0">
            {initials}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5">
              <p className="text-xs font-bold text-[#263238] truncate">
                {user?.name || 'Super Admin'}
              </p>
              <ShieldCheck className="w-3 h-3 text-[#E87935] flex-shrink-0" />
            </div>
            <p className="text-[11px] text-[#7B8490] truncate">
              {user?.email || 'admin@fintrack'}
            </p>
          </div>
        </div>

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
      <aside className="hidden lg:block w-64 h-[calc(100vh-2rem)] sticky top-4 m-4 mr-0 rounded-3xl overflow-hidden flex-shrink-0 z-20">
        {sidebarContent}
      </aside>

      {isOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 flex"
          role="dialog"
          aria-modal="true"
          aria-label="Super Admin navigation"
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
