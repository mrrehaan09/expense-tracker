import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import LoginHistory from '../models/LoginHistory.js';
import AuditLog from '../models/AuditLog.js';
import {
  buildSafeAuthUserPayload,
  generateAuthToken,
  getRequestClientMeta,
  hashOpaqueToken,
  hasUsablePasswordHash,
  sanitizeAdminUserRecord,
  SENSITIVE_AUTH_EXCLUSION,
  validateStrongPassword,
} from '../utils/userAuthHelper.js';

// ─── Helpers ─────────────────────────────────────────────────────────────────

const generateToken = generateAuthToken;

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// ─── @route  POST /api/auth/register ─────────────────────────────────────────
export const register = async (req, res) => {
  try {
    const { name, email, password } = req.body || {};
    const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';

    // Input validation
    if (typeof name !== 'string' || !name.trim() || !normalizedEmail || typeof password !== 'string' || !password) {
      return res.status(400).json({ message: 'All fields are required.' });
    }
    if (name.trim().length < 2) {
      return res.status(400).json({ message: 'Name must be at least 2 characters.' });
    }
    if (!emailRegex.test(normalizedEmail)) {
      return res.status(400).json({ message: 'Invalid email address.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters.' });
    }

    // Duplicate email check
    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      return res.status(409).json({ message: 'An account with this email already exists.' });
    }

    // Hash password
    const salt = await bcrypt.genSalt(12);
    const hashedPassword = await bcrypt.hash(password, salt);

    // Create user - strictly enforce role: 'user' and status: 'active'
    // Public registration must NEVER assign admin or superadmin privileges
    const user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      password: hashedPassword,
      role: 'user',
      status: 'active',
      tokenVersion: 0,
      authProviders: ['local'],
      hasPassword: true,
      emailVerified: false,
    });

    res.status(201).json({
      message: 'Registration successful.',
      token: generateToken(user._id, user.role, user.tokenVersion),
      user: buildSafeAuthUserPayload(user),
    });
  } catch (err) {
    console.error('[register]', err.message);
    res.status(500).json({ message: 'Server error. Please try again.' });
  }
};

// ─── @route  POST /api/auth/login ────────────────────────────────────────────
export const login = async (req, res) => {
  try {
    const { email, password } = req.body || {};
    const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const ipAddress = req.ip || req.socket?.remoteAddress || null;
    const userAgent = req.headers['user-agent'] || null;

    // Input validation
    if (!normalizedEmail || typeof password !== 'string' || !password) {
      return res.status(400).json({ message: 'Email and password are required.' });
    }
    if (!emailRegex.test(normalizedEmail)) {
      return res.status(400).json({ message: 'Invalid email address.' });
    }

    // User lookup
    const user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      try {
        await LoginHistory.create({
          email: normalizedEmail,
          status: 'failed',
          reason: 'Invalid email or password',
          ipAddress,
          userAgent,
        });
      } catch (logErr) {
        console.error('[login log failed]', logErr.message);
      }
      return res.status(401).json({ message: 'Invalid email or password.' });
    }

    // Check account status (active, suspended, disabled)
    if (user.status && user.status !== 'active') {
      try {
        await LoginHistory.create({
          user: user._id,
          email: user.email,
          status: 'failed',
          reason: `Account is ${user.status}`,
          ipAddress,
          userAgent,
        });
      } catch (logErr) {
        console.error('[login log failed]', logErr.message);
      }
      return res.status(403).json({
        message: `Your account is currently ${user.status}. Please contact an administrator.`,
      });
    }

    // Guard password comparison when account has no local password (e.g., Google-only account)
    if (!hasUsablePasswordHash(user)) {
      try {
        await LoginHistory.create({
          user: user._id,
          email: user.email,
          status: 'failed',
          reason: 'Password login unavailable (no local password configured)',
          ipAddress,
          userAgent,
        });
      } catch (logErr) {
        console.error('[login log failed]', logErr.message);
      }
      return res.status(401).json({
        message: 'Invalid email or password. If you signed up with Google, please sign in with Google.',
      });
    }

    // Password comparison
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      try {
        await LoginHistory.create({
          user: user._id,
          email: user.email,
          status: 'failed',
          reason: 'Invalid email or password',
          ipAddress,
          userAgent,
        });
      } catch (logErr) {
        console.error('[login log failed]', logErr.message);
      }
      return res.status(401).json({ message: 'Invalid email or password.' });
    }

    // Update lastLoginAt on successful login
    user.lastLoginAt = new Date();
    await user.save();

    // Record successful login history
    try {
      await LoginHistory.create({
        user: user._id,
        email: user.email,
        status: 'success',
        reason: 'Successful login',
        ipAddress,
        userAgent,
      });
    } catch (logErr) {
      console.error('[login log failed]', logErr.message);
    }

    res.status(200).json({
      message: 'Login successful.',
      token: generateToken(user._id, user.role || 'user', user.tokenVersion || 0),
      user: buildSafeAuthUserPayload(user),
    });
  } catch (err) {
    console.error('[login]', err.message);
    res.status(500).json({ message: 'Server error. Please try again.' });
  }
};

// ─── @route  GET /api/auth/me  (protected) ───────────────────────────────────
export const getMe = async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select(SENSITIVE_AUTH_EXCLUSION).lean();
    if (!user) return res.status(404).json({ message: 'User not found.' });
    res.status(200).json({
      user: {
        ...sanitizeAdminUserRecord(user),
        id: user._id,
      },
    });
  } catch (err) {
    console.error('[getMe]', err.message);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ─── @route  POST /api/auth/reset-password  (public one-time token) ──────────
export const resetPassword = async (req, res) => {
  try {
    const { token, newPassword } = req.body;

    if (!token || typeof token !== 'string' || !token.trim()) {
      return res.status(400).json({ success: false, message: 'Password reset token is required.' });
    }

    const passwordError = validateStrongPassword(newPassword);
    if (passwordError) {
      return res.status(400).json({
        success: false,
        message: passwordError,
      });
    }

    // Hash incoming raw token to compare against stored SHA-256 digest
    const hashedToken = hashOpaqueToken(token);
    const clientMeta = getRequestClientMeta(req);

    const now = new Date();
    const salt = await bcrypt.genSalt(12);
    const hashedPassword = await bcrypt.hash(newPassword, salt);

    // Atomic single-use token claim & password update:
    // Ensures concurrent requests with the same token cannot succeed more than once
    const updatedUser = await User.findOneAndUpdate(
      {
        resetPasswordToken: hashedToken,
        resetPasswordExpires: { $gt: now },
      },
      {
        $set: {
          password: hashedPassword,
          hasPassword: true,
          resetPasswordToken: null,
          resetPasswordExpires: null,
        },
        $addToSet: { authProviders: 'local' },
        $inc: { tokenVersion: 1 },
      },
      { returnDocument: 'after' }
    );

    if (!updatedUser) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired password reset token.',
      });
    }

    await AuditLog.create({
      admin: null,
      action: 'COMPLETE_PASSWORD_RESET',
      targetUser: updatedUser._id,
      targetEmail: updatedUser.email,
      details: {
        method: 'ONE_TIME_TOKEN',
        sessionsRevoked: true,
        tokenVersion: updatedUser.tokenVersion,
      },
      ipAddress: clientMeta.ipAddress,
      userAgent: clientMeta.userAgent,
    });

    res.status(200).json({
      success: true,
      message: 'Password has been reset successfully. Please log in with your new password.',
    });
  } catch (err) {
    console.error('[resetPassword]', err.message);
    res.status(500).json({ success: false, message: 'Server error. Please try again.' });
  }
};

// ─── @route  PUT /api/auth/profile  (protected) ──────────────────────────────
export const updateProfile = async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const { name } = body;

    if (typeof name !== 'string') {
      return res.status(400).json({ success: false, message: 'Name must be a string.' });
    }

    const trimmedName = name.trim();
    if (!trimmedName || trimmedName.length < 2) {
      return res.status(400).json({
        success: false,
        message: 'Name must be at least 2 characters.',
      });
    }

    if (trimmedName.length > 80) {
      return res.status(400).json({
        success: false,
        message: 'Name must not exceed 80 characters.',
      });
    }

    // Strictly allowlist only `name` so privileged fields (email, role, status,
    // authProviders, password, tokenVersion, etc.) can never be modified here.
    const updatedUser = await User.findByIdAndUpdate(
      req.user.id,
      { $set: { name: trimmedName } },
      { returnDocument: 'after', runValidators: true }
    ).select(SENSITIVE_AUTH_EXCLUSION);

    if (!updatedUser) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    return res.status(200).json({
      success: true,
      message: 'Profile updated successfully.',
      user: buildSafeAuthUserPayload(updatedUser),
    });
  } catch (err) {
    console.error('[updateProfile]', err.message);
    return res.status(500).json({ success: false, message: 'Server error. Please try again.' });
  }
};

// ─── @route  POST /api/auth/change-password  (protected) ─────────────────────
export const changePassword = async (req, res) => {
  const clientMeta = getRequestClientMeta(req);

  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const { currentPassword, newPassword, confirmPassword } = body;

    if (
      typeof currentPassword !== 'string' ||
      !currentPassword ||
      typeof newPassword !== 'string' ||
      !newPassword ||
      typeof confirmPassword !== 'string' ||
      !confirmPassword
    ) {
      return res.status(400).json({
        success: false,
        message: 'Current password, new password, and confirmation are required.',
      });
    }

    if (newPassword !== confirmPassword) {
      return res.status(400).json({
        success: false,
        message: 'New password and confirmation do not match.',
      });
    }

    const passwordError = validateStrongPassword(newPassword);
    if (passwordError) {
      return res.status(400).json({
        success: false,
        message: passwordError,
      });
    }

    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    if (!hasUsablePasswordHash(user)) {
      return res.status(400).json({
        success: false,
        code: 'NO_LOCAL_PASSWORD',
        message: 'This account does not have a local password yet. Use set-password instead.',
      });
    }

    const isCurrentValid = await bcrypt.compare(currentPassword, user.password);
    if (!isCurrentValid) {
      return res.status(401).json({
        success: false,
        code: 'INVALID_CURRENT_PASSWORD',
        message: 'Current password is incorrect.',
      });
    }

    const isSameAsCurrent = await bcrypt.compare(newPassword, user.password);
    if (isSameAsCurrent) {
      return res.status(400).json({
        success: false,
        message: 'New password must be different from your current password.',
      });
    }

    const salt = await bcrypt.genSalt(12);
    const hashedPassword = await bcrypt.hash(newPassword, salt);

    const updatedUser = await User.findByIdAndUpdate(
      user._id,
      {
        $set: {
          password: hashedPassword,
          hasPassword: true,
        },
        $addToSet: { authProviders: 'local' },
        $inc: { tokenVersion: 1 },
      },
      { returnDocument: 'after' }
    );

    if (!updatedUser) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    try {
      await AuditLog.create({
        admin: null,
        action: 'CHANGE_PASSWORD',
        targetUser: updatedUser._id,
        targetEmail: updatedUser.email,
        details: {
          method: 'AUTHENTICATED_USER',
          sessionsRevoked: true,
          tokenVersion: updatedUser.tokenVersion,
        },
        ipAddress: clientMeta.ipAddress,
        userAgent: clientMeta.userAgent,
      });
    } catch (auditErr) {
      console.error('[changePassword audit log failed]', auditErr.message);
    }

    return res.status(200).json({
      success: true,
      message: 'Password changed successfully.',
      token: generateToken(
        updatedUser._id,
        updatedUser.role || 'user',
        updatedUser.tokenVersion || 0
      ),
      user: buildSafeAuthUserPayload(updatedUser),
    });
  } catch (err) {
    console.error('[changePassword]', err.message);
    return res.status(500).json({ success: false, message: 'Server error. Please try again.' });
  }
};
