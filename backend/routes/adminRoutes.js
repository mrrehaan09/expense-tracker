import express from 'express';
import protect from '../middleware/authMiddleware.js';
import { requireAdmin, requireSuperAdmin } from '../middleware/adminMiddleware.js';
import {
  getAdminMetrics,
  getAdminUsers,
  getAdminUserById,
  getAdminUserTransactions,
  updateAdminUserStatus,
  resetAdminUserPassword,
  getAdminFeedback,
  updateAdminFeedback,
  getAdminAuditLogs,
  deleteAdminUser,
} from '../controllers/adminController.js';

const router = express.Router();

// ─── Security Enforcement ────────────────────────────────────────────────────
// Every single route in this file strictly requires valid authentication AND Super Admin role.
router.use(protect);
router.use(requireSuperAdmin);

// Verification endpoint for status checks
router.get('/verify', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Super Administrator authorization confirmed.',
    user: {
      id: req.user.id,
      name: req.user.name,
      email: req.user.email,
      role: req.user.role,
      status: req.user.status,
    },
  });
});

// 1. System Overview & Metrics
router.get('/metrics', getAdminMetrics);

// 2. User Directory & Management
router.get('/users', getAdminUsers);
router.get('/users/:id', getAdminUserById);
router.get('/users/:id/transactions', getAdminUserTransactions);
router.patch('/users/:id/status', updateAdminUserStatus);
router.post('/users/:id/reset-password', resetAdminUserPassword);
router.delete('/users/:id', deleteAdminUser);

// 3. User Feedback & Bug Reports
router.get('/feedback', getAdminFeedback);
router.patch('/feedback/:id', updateAdminFeedback);

// 4. Security Audit Logs
router.get('/audit-logs', getAdminAuditLogs);

export default router;
