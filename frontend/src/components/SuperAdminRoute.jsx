import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

/**
 * Enforces client-side route protection for Super Admin pages.
 * Backend routes remain independently protected by protect + requireSuperAdmin.
 */
export default function SuperAdminRoute({ children }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center liquid-canvas">
        <div className="flex flex-col items-center gap-3">
          <div className="w-6 h-6 border-2 border-[#F2A65A]/30 border-t-[#E87935] rounded-full animate-spin" />
          <span className="text-[#5C6672] text-xs font-medium tracking-wide">
            Verifying Super Admin Access…
          </span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (user.role !== 'superadmin') {
    return <Navigate to="/dashboard" replace />;
  }

  return children;
}
