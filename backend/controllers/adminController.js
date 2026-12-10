import mongoose from 'mongoose';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import Expense from '../models/Expense.js';
import Group from '../models/Group.js';
import AuditLog from '../models/AuditLog.js';
import LoginHistory from '../models/LoginHistory.js';
import Feedback from '../models/Feedback.js';
import PendingAuthLink from '../models/PendingAuthLink.js';
import { sendPasswordResetEmail } from '../services/emailService.js';
import { ADMIN_USER_EXCLUSION, sanitizeAdminUserRecord } from '../utils/userAuthHelper.js';

// ─── Helpers ─────────────────────────────────────────────────────────────────

// Escape special regex characters to prevent regex injection attacks
const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Sanitize pagination inputs
const getPagination = (query, defaultLimit = 10, maxLimit = 100) => {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(maxLimit, Math.max(1, parseInt(query.limit, 10) || defaultLimit));
  const skip = (page - 1) * limit;
  return { page, limit, skip };
};

// Validate password complexity for password reset
const validatePasswordComplexity = (password) => {
  if (!password || password.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (!/[A-Z]/.test(password)) {
    return 'Password must contain at least one uppercase letter.';
  }
  if (!/[a-z]/.test(password)) {
    return 'Password must contain at least one lowercase letter.';
  }
  if (!/[0-9]/.test(password)) {
    return 'Password must contain at least one number.';
  }
  return null;
};

// ─── 1. GET /api/admin/metrics ───────────────────────────────────────────────
export const getAdminMetrics = async (req, res) => {
  try {
    // 1. Total users and breakdown by status & role
    const [totalUsers, statusBreakdown, roleBreakdown] = await Promise.all([
      User.countDocuments(),
      User.aggregate([
        { $group: { _id: '$status', count: { $sum: 1 } } }
      ]),
      User.aggregate([
        { $group: { _id: '$role', count: { $sum: 1 } } }
      ]),
    ]);

    const usersByStatus = { active: 0, suspended: 0, disabled: 0 };
    statusBreakdown.forEach((s) => {
      if (s._id) usersByStatus[s._id] = s.count;
    });

    const usersByRole = { user: 0, admin: 0, superadmin: 0 };
    roleBreakdown.forEach((r) => {
      if (r._id) usersByRole[r._id] = r.count;
    });

    // 2. Monthly registration trends (all historical data aggregated by month)
    const monthlyRegistrations = await User.aggregate([
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    // 3. System-wide transaction & group metrics
    const [totalTransactions, totalGroups, financialAggregates] = await Promise.all([
      Expense.countDocuments(),
      Group.countDocuments(),
      Expense.aggregate([
        {
          $group: {
            _id: '$type',
            totalAmount: { $sum: '$amount' },
            count: { $sum: 1 },
          },
        },
      ]),
    ]);

    let totalIncome = 0;
    let totalExpense = 0;
    financialAggregates.forEach((item) => {
      if (item._id === 'income') totalIncome += item.totalAmount;
      if (item._id === 'expense') totalExpense += item.totalAmount;
    });

    // 4. Daily user login activity (from actual LoginHistory telemetry)
    const dailyLoginActivity = await LoginHistory.aggregate([
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
          successCount: {
            $sum: { $cond: [{ $eq: ['$status', 'success'] }, 1, 0] },
          },
          failedCount: {
            $sum: { $cond: [{ $eq: ['$status', 'failed'] }, 1, 0] },
          },
          totalLogins: { $sum: 1 },
        },
      },
      { $sort: { _id: -1 } },
      { $limit: 30 },
    ]);

    // 5. Monthly financial trends from real expense records
    const monthlyFinancialTrends = await Expense.aggregate([
      {
        $group: {
          _id: {
            yearMonth: { $dateToString: { format: '%Y-%m', date: '$date' } },
            type: '$type',
          },
          amount: { $sum: '$amount' },
          count: { $sum: 1 },
        },
      },
      { $sort: { '_id.yearMonth': 1 } },
    ]);

    // Reformat monthly trends for easy charting
    const monthlyTrendsMap = {};
    monthlyFinancialTrends.forEach((item) => {
      const ym = item._id.yearMonth;
      if (!monthlyTrendsMap[ym]) {
        monthlyTrendsMap[ym] = { month: ym, income: 0, expense: 0, count: 0 };
      }
      if (item._id.type === 'income') monthlyTrendsMap[ym].income += item.amount;
      if (item._id.type === 'expense') monthlyTrendsMap[ym].expense += item.amount;
      monthlyTrendsMap[ym].count += item.count;
    });

    // 6. Feedback overview
    const feedbackCounts = await Feedback.aggregate([
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]);
    const feedbackByStatus = { open: 0, in_progress: 0, resolved: 0, closed: 0 };
    feedbackCounts.forEach((f) => {
      if (f._id) feedbackByStatus[f._id] = f.count;
    });

    res.status(200).json({
      success: true,
      metrics: {
        users: {
          total: totalUsers,
          byStatus: usersByStatus,
          byRole: usersByRole,
          monthlyRegistrations,
        },
        financials: {
          totalTransactions,
          totalGroups,
          totalIncome,
          totalExpense,
          netBalance: totalIncome - totalExpense,
          monthlyTrends: Object.values(monthlyTrendsMap),
        },
        activity: {
          dailyLogins: dailyLoginActivity,
        },
        feedback: feedbackByStatus,
      },
    });
  } catch (err) {
    console.error('[getAdminMetrics error]:', err.message);
    res.status(500).json({ success: false, message: 'Failed to aggregate administrative metrics.' });
  }
};

// ─── 2. GET /api/admin/users ─────────────────────────────────────────────────
export const getAdminUsers = async (req, res) => {
  try {
    const { page, limit, skip } = getPagination(req.query, 10, 100);
    const { search, role, status, sortBy = 'createdAt', sortOrder = 'desc' } = req.query;

    const filter = {};

    // Text search on name or email (regex escaped)
    if (search && search.trim()) {
      const regex = new RegExp(escapeRegex(search.trim()), 'i');
      filter.$or = [{ name: regex }, { email: regex }];
    }

    // Role filter
    if (role && role !== 'all') {
      filter.role = role;
    }

    // Status filter
    if (status && status !== 'all') {
      filter.status = status;
    }

    // Safe sorting fields
    const allowedSortFields = ['createdAt', 'lastLoginAt', 'name', 'email', 'status', 'role'];
    const sortField = allowedSortFields.includes(sortBy) ? sortBy : 'createdAt';
    const sortDirection = sortOrder === 'asc' ? 1 : -1;

    // Fetch users with count in parallel (strictly exclude sensitive auth fields)
    const [totalUsers, users] = await Promise.all([
      User.countDocuments(filter),
      User.find(filter)
        .select(ADMIN_USER_EXCLUSION)
        .sort({ [sortField]: sortDirection })
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);

    // Aggregate transaction counts and group counts for the current paginated slice
    const userIds = users.map((u) => u._id);

    const [txAgg, groupAgg] = await Promise.all([
      Expense.aggregate([
        { $match: { user: { $in: userIds } } },
        {
          $group: {
            _id: '$user',
            count: { $sum: 1 },
            totalSpent: {
              $sum: { $cond: [{ $eq: ['$type', 'expense'] }, '$amount', 0] },
            },
          },
        },
      ]),
      Group.aggregate([
        { $match: { user: { $in: userIds } } },
        { $group: { _id: '$user', count: { $sum: 1 } } },
      ]),
    ]);

    const txMap = new Map(txAgg.map((t) => [t._id.toString(), t]));
    const groupMap = new Map(groupAgg.map((g) => [g._id.toString(), g.count]));

    // Combine metadata with user document
    const usersWithStats = users.map((u) => {
      const uIdStr = u._id.toString();
      const txInfo = txMap.get(uIdStr) || { count: 0, totalSpent: 0 };
      const groupCount = groupMap.get(uIdStr) || 0;

      return {
        ...sanitizeAdminUserRecord(u),
        transactionCount: txInfo.count,
        totalSpent: txInfo.totalSpent,
        groupCount,
      };
    });

    res.status(200).json({
      success: true,
      pagination: {
        page,
        limit,
        total: totalUsers,
        totalPages: Math.ceil(totalUsers / limit) || 1,
      },
      users: usersWithStats,
    });
  } catch (err) {
    console.error('[getAdminUsers error]:', err.message);
    res.status(500).json({ success: false, message: 'Failed to retrieve users directory.' });
  }
};

// ─── 3. GET /api/admin/users/:id ─────────────────────────────────────────────
export const getAdminUserById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid user ID format.' });
    }

    const user = await User.findById(id).select(ADMIN_USER_EXCLUSION).lean();
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    // Fetch financial summaries, groups, and login history in parallel
    const [financialStats, groups, recentLogins, recentTransactions] = await Promise.all([
      Expense.aggregate([
        { $match: { user: user._id } },
        {
          $group: {
            _id: '$type',
            totalAmount: { $sum: '$amount' },
            count: { $sum: 1 },
          },
        },
      ]),
      Group.find({ user: user._id }).select('title description color createdAt').lean(),
      LoginHistory.find({ user: user._id }).sort({ createdAt: -1 }).limit(5).lean(),
      Expense.find({ user: user._id }).sort({ date: -1, createdAt: -1 }).limit(5).lean(),
    ]);

    let totalIncome = 0;
    let totalExpense = 0;
    let transactionCount = 0;

    financialStats.forEach((stat) => {
      if (stat._id === 'income') totalIncome += stat.totalAmount;
      if (stat._id === 'expense') totalExpense += stat.totalAmount;
      transactionCount += stat.count;
    });

    // Audit user profile inspection because it reveals recent financial transactions
    await AuditLog.create({
      admin: req.user._id,
      action: 'VIEW_USER_DOSSIER',
      targetUser: user._id,
      targetEmail: user.email,
      details: {
        includedRecentTransactions: recentTransactions.length > 0,
        transactionCount: recentTransactions.length,
      },
      ipAddress: req.ip || req.socket?.remoteAddress || null,
      userAgent: req.headers['user-agent'] || null,
    });

    res.status(200).json({
      success: true,
      user: {
        ...sanitizeAdminUserRecord(user),
        financialSummary: {
          totalIncome,
          totalExpense,
          netBalance: totalIncome - totalExpense,
          transactionCount,
        },
        groups,
        recentLogins,
        recentTransactions,
      },
    });
  } catch (err) {
    console.error('[getAdminUserById error]:', err.message);
    res.status(500).json({ success: false, message: 'Failed to fetch user dossier.' });
  }
};

// ─── 4. GET /api/admin/users/:id/transactions ─────────────────────────────────
export const getAdminUserTransactions = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid user ID format.' });
    }

    const user = await User.findById(id).select('name email');
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    const { page, limit, skip } = getPagination(req.query, 20, 100);
    const { type, search, sortBy = 'date', sortOrder = 'desc' } = req.query;

    const filter = { user: user._id };

    if (type && ['income', 'expense'].includes(type)) {
      filter.type = type;
    }

    if (search && search.trim()) {
      const regex = new RegExp(escapeRegex(search.trim()), 'i');
      filter.$or = [
        { title: regex },
        { category: regex },
        { note: regex },
        { paymentMethod: regex },
      ];
    }

    const allowedSort = ['date', 'amount', 'createdAt'];
    const sortField = allowedSort.includes(sortBy) ? sortBy : 'date';
    const sortDirection = sortOrder === 'asc' ? 1 : -1;

    const [totalTransactions, transactions] = await Promise.all([
      Expense.countDocuments(filter),
      Expense.find(filter)
        .populate('group', 'title color')
        .sort({ [sortField]: sortDirection, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);

    // Record sensitive ledger inspection into AuditLog
    await AuditLog.create({
      admin: req.user._id,
      action: 'VIEW_USER_TRANSACTIONS',
      targetUser: user._id,
      targetEmail: user.email,
      details: {
        page,
        limit,
        filteredCount: transactions.length,
      },
      ipAddress: req.ip || req.socket?.remoteAddress || null,
      userAgent: req.headers['user-agent'] || null,
    });

    res.status(200).json({
      success: true,
      user: { id: user._id, name: user.name, email: user.email },
      pagination: {
        page,
        limit,
        total: totalTransactions,
        totalPages: Math.ceil(totalTransactions / limit) || 1,
      },
      transactions,
    });
  } catch (err) {
    console.error('[getAdminUserTransactions error]:', err.message);
    res.status(500).json({ success: false, message: 'Failed to fetch user transactions.' });
  }
};

// ─── 5. PATCH /api/admin/users/:id/status ─────────────────────────────────────
export const updateAdminUserStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, reason } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid user ID format.' });
    }

    const allowedStatuses = ['active', 'suspended', 'disabled'];
    if (!status || !allowedStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'Valid status required: active, suspended, or disabled.',
      });
    }

    // Safety guard: Super Admin must NEVER accidentally disable/suspend their own account
    if (id === req.user.id.toString()) {
      return res.status(400).json({
        success: false,
        message: 'Safety rule: You cannot modify your own administrative account status.',
      });
    }

    const user = await User.findById(id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    const previousStatus = user.status || 'active';
    const sessionsRevoked = status !== 'active';

    // Atomic update to prevent race conditions during concurrent status changes
    const updateDoc = { $set: { status } };
    if (sessionsRevoked || previousStatus !== status) {
      updateDoc.$inc = { tokenVersion: 1 };
    }

    let updatedUser;

    // When suspending/disabling a Super Admin, enforce the invariant (>= 1 active Super Admin)
    // inside a MongoDB transaction with explicit write-conflict locking across all active Super Admins
    // to eliminate WiredTiger snapshot write-skew under concurrent requests.
    if (user.role === 'superadmin' && status !== 'active') {
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(
          async () => {
            const activeSuperAdmins = await User.find(
              { role: 'superadmin', status: 'active' },
              { _id: 1 }
            ).session(session);

            if (activeSuperAdmins.length <= 1) {
              const err = new Error(
                'Action blocked: Cannot suspend or disable the sole active Super Administrator.'
              );
              err.statusCode = 400;
              throw err;
            }

            // Acquire document-level write locks on all active Super Admin documents in this
            // snapshot so concurrent Super Admin deactivation transactions collide via WriteConflict.
            await User.updateMany(
              {
                _id: { $in: activeSuperAdmins.map((adminDoc) => adminDoc._id) },
                role: 'superadmin',
                status: 'active',
              },
              { $inc: { __v: 1 } },
              { session }
            );

            updatedUser = await User.findByIdAndUpdate(id, updateDoc, {
              returnDocument: 'after',
              session,
            });

            if (!updatedUser) {
              const err = new Error('User not found.');
              err.statusCode = 404;
              throw err;
            }
          },
          {
            readConcern: { level: 'snapshot' },
            writeConcern: { w: 'majority' },
          }
        );
      } catch (txErr) {
        if (txErr.statusCode) {
          return res.status(txErr.statusCode).json({
            success: false,
            message: txErr.message,
          });
        }
        if (
          txErr.code === 20 ||
          txErr.message?.includes('Transaction numbers are only allowed on a replica set')
        ) {
          console.error('[updateAdminUserStatus] Transactions unsupported:', txErr.message);
          return res.status(503).json({
            success: false,
            message:
              'Deployment limitation: Super Admin status changes require a MongoDB replica set with transaction support.',
          });
        }
        throw txErr;
      } finally {
        await session.endSession();
      }
    } else {
      updatedUser = await User.findByIdAndUpdate(id, updateDoc, { returnDocument: 'after' });
    }

    // Audit the action
    await AuditLog.create({
      admin: req.user._id,
      action: 'UPDATE_USER_STATUS',
      targetUser: updatedUser._id,
      targetEmail: updatedUser.email,
      details: {
        previousStatus,
        newStatus: status,
        reason: reason?.trim() || 'Admin status update',
        sessionsRevoked,
        tokenVersion: updatedUser.tokenVersion,
      },
      ipAddress: req.ip || req.socket?.remoteAddress || null,
      userAgent: req.headers['user-agent'] || null,
    });

    res.status(200).json({
      success: true,
      message: `Account status updated to ${status}. ${sessionsRevoked ? 'Active sessions were revoked.' : ''}`,
      user: {
        id: updatedUser._id,
        name: updatedUser.name,
        email: updatedUser.email,
        status: updatedUser.status,
        tokenVersion: updatedUser.tokenVersion,
      },
    });
  } catch (err) {
    console.error('[updateAdminUserStatus error]:', err.message);
    res.status(500).json({ success: false, message: 'Failed to update account status.' });
  }
};

// ─── 6. POST /api/admin/users/:id/reset-password ──────────────────────────────
export const resetAdminUserPassword = async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid user ID format.' });
    }

    const user = await User.findById(id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    // Generate cryptographically secure random reset token
    const rawToken = crypto.randomBytes(32).toString('hex');
    const hashedToken = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15-minute expiration

    // Atomic update: set token hash, expiry, and increment tokenVersion to revoke active sessions
    const updatedUser = await User.findByIdAndUpdate(
      id,
      {
        $set: {
          resetPasswordToken: hashedToken,
          resetPasswordExpires: expiresAt,
        },
        $inc: { tokenVersion: 1 },
      },
      { returnDocument: 'after' }
    );

    // Audit the action - NEVER log reset token or password!
    await AuditLog.create({
      admin: req.user._id,
      action: 'INITIATE_PASSWORD_RESET',
      targetUser: updatedUser._id,
      targetEmail: updatedUser.email,
      details: {
        reason: reason?.trim() || 'Admin-initiated password reset',
        sessionsRevoked: true,
        expiresAt,
        tokenVersion: updatedUser.tokenVersion,
      },
      ipAddress: req.ip || req.socket?.remoteAddress || null,
      userAgent: req.headers['user-agent'] || null,
    });

    // Dispatch secure email notification
    const emailResult = await sendPasswordResetEmail({
      to: updatedUser.email,
      name: updatedUser.name,
      token: rawToken,
    });

    // Return sanitized response without exposing raw or hashed tokens, and report delivery honestly
    const responseMessage = emailResult.success
      ? 'Password reset instructions dispatched to the user’s registered email address. Link expires in 15 minutes. All active sessions have been revoked.'
      : 'Password reset token generated and all active sessions revoked, but email delivery is unavailable until SMTP is configured.';

    res.status(200).json({
      success: true,
      message: responseMessage,
      user: {
        id: updatedUser._id,
        name: updatedUser.name,
        email: updatedUser.email,
      },
      emailDispatched: emailResult.success,
      emailStatus: emailResult.success ? 'DISPATCHED' : emailResult.reason || 'NOT_CONFIGURED',
    });
  } catch (err) {
    console.error('[resetAdminUserPassword error]:', err.message);
    res.status(500).json({ success: false, message: 'Failed to reset user password.' });
  }
};

// ─── 7. GET /api/admin/feedback & PATCH /api/admin/feedback/:id ───────────────
export const getAdminFeedback = async (req, res) => {
  try {
    const { page, limit, skip } = getPagination(req.query, 10, 100);
    const { status, type, priority, search } = req.query;

    const filter = {};

    if (status && status !== 'all') filter.status = status;
    if (type && type !== 'all') filter.type = type;
    if (priority && priority !== 'all') filter.priority = priority;

    if (search && search.trim()) {
      const regex = new RegExp(escapeRegex(search.trim()), 'i');
      filter.$or = [{ subject: regex }, { message: regex }, { email: regex }, { name: regex }];
    }

    const [totalFeedback, feedbackItems] = await Promise.all([
      Feedback.countDocuments(filter),
      Feedback.find(filter)
        .populate('user', 'name email role')
        .populate('resolvedBy', 'name email')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);

    res.status(200).json({
      success: true,
      pagination: {
        page,
        limit,
        total: totalFeedback,
        totalPages: Math.ceil(totalFeedback / limit) || 1,
      },
      feedback: feedbackItems,
    });
  } catch (err) {
    console.error('[getAdminFeedback error]:', err.message);
    res.status(500).json({ success: false, message: 'Failed to retrieve feedback list.' });
  }
};

export const updateAdminFeedback = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, priority, adminNotes } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid feedback ID format.' });
    }

    const feedback = await Feedback.findById(id);
    if (!feedback) {
      return res.status(404).json({ success: false, message: 'Feedback entry not found.' });
    }

    if (status) {
      const allowed = ['open', 'in_progress', 'resolved', 'closed'];
      if (!allowed.includes(status)) {
        return res.status(400).json({ success: false, message: 'Invalid feedback status.' });
      }
      feedback.status = status;
      if (status === 'resolved' || status === 'closed') {
        feedback.resolvedBy = req.user._id;
        feedback.resolvedAt = new Date();
      }
    }

    if (priority) {
      const allowed = ['low', 'medium', 'high', 'urgent'];
      if (!allowed.includes(priority)) {
        return res.status(400).json({ success: false, message: 'Invalid priority level.' });
      }
      feedback.priority = priority;
    }

    if (adminNotes !== undefined) {
      feedback.adminNotes = adminNotes.trim();
    }

    await feedback.save();

    // Audit the feedback update
    await AuditLog.create({
      admin: req.user._id,
      action: 'UPDATE_FEEDBACK',
      details: {
        feedbackId: feedback._id,
        newStatus: feedback.status,
        newPriority: feedback.priority,
      },
      ipAddress: req.ip || req.socket?.remoteAddress || null,
      userAgent: req.headers['user-agent'] || null,
    });

    res.status(200).json({
      success: true,
      message: 'Feedback updated successfully.',
      feedback,
    });
  } catch (err) {
    console.error('[updateAdminFeedback error]:', err.message);
    res.status(500).json({ success: false, message: 'Failed to update feedback entry.' });
  }
};

// ─── 8. GET /api/admin/audit-logs ────────────────────────────────────────────
const SENSITIVE_AUDIT_KEYS = new Set([
  'password',
  'hash',
  'token',
  'resettoken',
  'resetpasswordtoken',
  'temporarypassword',
  'secret',
]);

const sanitizeAuditDetails = (details) => {
  if (!details || typeof details !== 'object' || Array.isArray(details)) {
    return details ?? {};
  }
  const clean = {};
  for (const [k, v] of Object.entries(details)) {
    if (SENSITIVE_AUDIT_KEYS.has(k.toLowerCase())) continue;
    clean[k] = v && typeof v === 'object' && !Array.isArray(v) ? sanitizeAuditDetails(v) : v;
  }
  return clean;
};

export const getAdminAuditLogs = async (req, res) => {
  try {
    const { page, limit, skip } = getPagination(req.query, 15, 100);
    const { action, targetUser, search, startDate, endDate } = req.query;

    const filter = {};

    if (action && action !== 'all') {
      filter.action = action.trim();
    }

    if (targetUser && targetUser.trim()) {
      if (!mongoose.Types.ObjectId.isValid(targetUser.trim())) {
        return res.status(400).json({ success: false, message: 'Invalid targetUser ID format.' });
      }
      filter.targetUser = targetUser.trim();
    }

    if (search && search.trim()) {
      const regex = new RegExp(escapeRegex(search.trim()), 'i');
      filter.$or = [{ action: regex }, { targetEmail: regex }];
    }

    if (startDate || endDate) {
      const dateFilter = {};
      if (startDate) {
        const start = new Date(startDate);
        if (!Number.isNaN(start.getTime())) {
          dateFilter.$gte = start;
        }
      }
      if (endDate) {
        const end = new Date(endDate);
        if (!Number.isNaN(end.getTime())) {
          end.setHours(23, 59, 59, 999);
          dateFilter.$lte = end;
        }
      }
      if (Object.keys(dateFilter).length > 0) {
        filter.createdAt = dateFilter;
      }
    }

    const [totalLogs, logs, distinctActions] = await Promise.all([
      AuditLog.countDocuments(filter),
      AuditLog.find(filter)
        .populate('admin', 'name email role')
        .populate('targetUser', 'name email role')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      AuditLog.distinct('action'),
    ]);

    const safeLogs = logs.map((log) => ({
      _id: log._id,
      action: log.action,
      admin: log.admin || null,
      targetUser: log.targetUser || null,
      targetEmail: log.targetEmail || null,
      details: sanitizeAuditDetails(log.details),
      ipAddress: log.ipAddress || null,
      userAgent: log.userAgent || null,
      createdAt: log.createdAt,
    }));

    res.status(200).json({
      success: true,
      pagination: {
        page,
        limit,
        total: totalLogs,
        totalPages: Math.ceil(totalLogs / limit) || 1,
      },
      actions: distinctActions.sort(),
      auditLogs: safeLogs,
    });
  } catch (err) {
    console.error('[getAdminAuditLogs error]:', err.message);
    res.status(500).json({ success: false, message: 'Failed to retrieve audit logs.' });
  }
};

// ─── 10. Permanently Delete User & Associated Data ─────────────────────────────
// DELETE /api/admin/users/:id
export const deleteAdminUser = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid user ID format.' });
    }

    if (id === req.user.id) {
      return res.status(400).json({
        success: false,
        message: 'Self-protection active: You cannot delete your own administrator account.',
      });
    }

    const targetUser = await User.findById(id).select('_id email role status').lean();
    if (!targetUser) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    if (targetUser.role === 'superadmin') {
      const activeSuperAdmins = await User.countDocuments({
        role: 'superadmin',
        status: 'active',
      });
      if (activeSuperAdmins <= 1 && targetUser.status === 'active') {
        return res.status(400).json({
          success: false,
          message: 'Action blocked: Cannot delete the sole active Super Administrator.',
        });
      }
    }

    // Cascade-delete strictly user-owned records before removing the User document
    const [expenseRes, groupRes, linkRes, loginRes, feedbackRes] = await Promise.all([
      Expense.deleteMany({ user: targetUser._id }),
      Group.deleteMany({ user: targetUser._id }),
      PendingAuthLink.deleteMany({ userId: targetUser._id }),
      LoginHistory.deleteMany({ user: targetUser._id }),
      Feedback.deleteMany({ user: targetUser._id }),
    ]);

    const userDelRes = await User.deleteOne({ _id: targetUser._id });
    if (userDelRes.deletedCount !== 1) {
      return res.status(500).json({
        success: false,
        message: 'Failed to delete user record.',
      });
    }

    await AuditLog.create({
      admin: req.user.id,
      action: 'DELETE_USER',
      targetUser: targetUser._id,
      targetEmail: targetUser.email,
      details: {
        outcome: 'success',
        deletedCounts: {
          expenses: expenseRes.deletedCount || 0,
          groups: groupRes.deletedCount || 0,
          pendingAuthLinks: linkRes.deletedCount || 0,
          loginHistory: loginRes.deletedCount || 0,
          feedback: feedbackRes.deletedCount || 0,
        },
      },
      ipAddress: req.ip || req.socket?.remoteAddress || null,
      userAgent: req.headers['user-agent'] || null,
    });

    return res.status(200).json({
      success: true,
      message: 'User account and associated personal data permanently deleted.',
      deletedUserId: id,
    });
  } catch (err) {
    console.error('[deleteAdminUser error]:', err.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to permanently delete user.',
    });
  }
};
