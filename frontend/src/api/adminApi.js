import api from './axiosInstance';

/**
 * Fetches system-wide administrative metrics from GET /api/admin/metrics.
 */
export async function fetchAdminMetrics() {
  const { data } = await api.get('/admin/metrics');
  return data;
}

/**
 * Fetches paginated, searchable, and filterable user directory from GET /api/admin/users.
 */
export async function fetchAdminUsers(params = {}) {
  const { data } = await api.get('/admin/users', { params });
  return data;
}

/**
 * Fetches individual user dossier (profile, financial summary, groups, recent logins/tx)
 * from GET /api/admin/users/:id.
 */
export async function fetchAdminUserById(id) {
  const { data } = await api.get(`/admin/users/${id}`);
  return data;
}

/**
 * Fetches paginated transaction ledger for a specific user
 * from GET /api/admin/users/:id/transactions.
 */
export async function fetchAdminUserTransactions(id, params = {}) {
  const { data } = await api.get(`/admin/users/${id}/transactions`, { params });
  return data;
}

/**
 * Updates a user's account status (active, suspended, disabled)
 * via PATCH /api/admin/users/:id/status.
 */
export async function updateAdminUserStatus(id, payload) {
  const { data } = await api.patch(`/admin/users/${id}/status`, payload);
  return data;
}

/**
 * Initiates a secure one-time password reset token and email dispatch
 * via POST /api/admin/users/:id/reset-password.
 */
export async function resetAdminUserPassword(id, payload = {}) {
  const { data } = await api.post(`/admin/users/${id}/reset-password`, payload);
  return data;
}

/**
 * Fetches paginated, filterable user feedback and bug reports
 * from GET /api/admin/feedback.
 */
export async function fetchAdminFeedback(params = {}) {
  const { data } = await api.get('/admin/feedback', { params });
  return data;
}

/**
 * Updates feedback status, priority, or admin notes
 * via PATCH /api/admin/feedback/:id.
 */
export async function updateAdminFeedback(id, payload) {
  const { data } = await api.patch(`/admin/feedback/${id}`, payload);
  return data;
}

/**
 * Fetches paginated, filterable security audit logs
 * from GET /api/admin/audit-logs.
 */
export async function fetchAdminAuditLogs(params = {}) {
  const { data } = await api.get('/admin/audit-logs', { params });
  return data;
}
