import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import NightCursorGlow from './components/NightCursorGlow';
import { ExpenseProvider } from './context/ExpenseContext';
import ProtectedRoute from './components/ProtectedRoute';
import SuperAdminRoute from './components/SuperAdminRoute';
import AppLayout from './components/AppLayout';
import SuperAdminLayout from './components/admin/SuperAdminLayout';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import DashboardPage from './pages/DashboardPage';
const TransactionsPage = lazy(() => import('./pages/TransactionsPage'));
const GroupsPage = lazy(() => import('./pages/GroupsPage'));
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const SuperAdminDashboardPage = lazy(() => import('./pages/admin/SuperAdminDashboardPage'));
const SuperAdminUsersPage = lazy(() => import('./pages/admin/SuperAdminUsersPage'));
const SuperAdminUserDossierPage = lazy(() => import('./pages/admin/SuperAdminUserDossierPage'));
const SuperAdminFeedbackPage = lazy(() => import('./pages/admin/SuperAdminFeedbackPage'));
const SuperAdminAuditLogsPage = lazy(() => import('./pages/admin/SuperAdminAuditLogsPage'));

export default function App() {
  return (
    <ThemeProvider>
      <NightCursorGlow />
      <BrowserRouter>
      <AuthProvider>
        <Routes>
          {/* Public Routes */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />

          {/* Protected Routes with Unified Layout & Expense Provider */}
          <Route
            element={
              <ProtectedRoute>
                <ExpenseProvider>
                  <AppLayout />
                </ExpenseProvider>
              </ProtectedRoute>
            }
          >
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/transactions" element={<TransactionsPage />} />
            <Route path="/groups" element={<GroupsPage />} />
            <Route path="/analytics" element={<AnalyticsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Route>

          {/* Protected Super Admin Console Routes */}
          <Route
            path="/admin"
            element={
              <SuperAdminRoute>
                <SuperAdminLayout />
              </SuperAdminRoute>
            }
          >
            <Route index element={<SuperAdminDashboardPage />} />
            <Route path="users" element={<SuperAdminUsersPage />} />
            <Route path="users/:id" element={<SuperAdminUserDossierPage />} />
            <Route path="feedback" element={<SuperAdminFeedbackPage />} />
            <Route path="audit-logs" element={<SuperAdminAuditLogsPage />} />
          </Route>

          {/* Fallback Redirect */}
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
    </ThemeProvider>
  );
}
