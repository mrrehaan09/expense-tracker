import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import LoginHistory from '../models/LoginHistory.js';
import AuditLog from '../models/AuditLog.js';

// ─── Helpers ─────────────────────────────────────────────────────────────────

const generateToken = (userId, role = 'user', tokenVersion = 0) =>
  jwt.sign(
    { id: userId, role, tokenVersion },
    process.env.JWT_SECRET,
    { expiresIn: '7d' }
  );

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// ─── @route  POST /api/auth/register ─────────────────────────────────────────
export const register = async (req, res) => {
  try {
    const { name, email, password } = req.body;

    // Input validation
    if (!name || !email || !password) {
      return res.status(400).json({ message: 'All fields are required.' });
    }
    if (name.trim().length < 2) {
      return res.status(400).json({ message: 'Name must be at least 2 characters.' });
    }
    if (!emailRegex.test(email)) {
      return res.status(400).json({ message: 'Invalid email address.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters.' });
    }

    // Duplicate email check
    const existing = await User.findOne({ email: email.toLowerCase() });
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
      email: email.toLowerCase(),
      password: hashedPassword,
      role: 'user',
      status: 'active',
      tokenVersion: 0,
    });

    res.status(201).json({
      message: 'Registration successful.',
      token: generateToken(user._id, user.role, user.tokenVersion),
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        status: user.status,
      },
    });
  } catch (err) {
    console.error('[register]', err.message);
    res.status(500).json({ message: 'Server error. Please try again.' });
  }
};

// ─── @route  POST /api/auth/login ────────────────────────────────────────────
export const login = async (req, res) => {
  try {
    const { email, password } = req.body;
    const ipAddress = req.ip || req.socket?.remoteAddress || null;
    const userAgent = req.headers['user-agent'] || null;

    // Input validation
    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required.' });
    }
    if (!emailRegex.test(email)) {
      return res.status(400).json({ message: 'Invalid email address.' });
    }

    // User lookup
    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user) {
      try {
        await LoginHistory.create({
          email: email.toLowerCase(),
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
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role || 'user',
        status: user.status || 'active',
      },
    });
  } catch (err) {
    console.error('[login]', err.message);
    res.status(500).json({ message: 'Server error. Please try again.' });
  }
};

// ─── @route  GET /api/auth/me  (protected) ───────────────────────────────────
export const getMe = async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('-password');
    if (!user) return res.status(404).json({ message: 'User not found.' });
    res.status(200).json({ user });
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

    if (!newPassword || typeof newPassword !== 'string') {
      return res.status(400).json({ success: false, message: 'New password is required.' });
    }

    // Strict password policy: minimum 8 chars, at least 1 uppercase, 1 lowercase, 1 number
    const hasMinLength = newPassword.length >= 8;
    const hasUpper = /[A-Z]/.test(newPassword);
    const hasLower = /[a-z]/.test(newPassword);
    const hasNumber = /\d/.test(newPassword);

    if (!hasMinLength || !hasUpper || !hasLower || !hasNumber) {
      return res.status(400).json({
        success: false,
        message:
          'New password must be at least 8 characters long and include uppercase, lowercase, and numeric characters.',
      });
    }

    // Hash incoming raw token to compare against stored SHA-256 digest
    const hashedToken = crypto
      .createHash('sha256')
      .update(token.trim())
      .digest('hex');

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
          resetPasswordToken: null,
          resetPasswordExpires: null,
        },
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
      ipAddress: req.ip || req.socket?.remoteAddress || null,
      userAgent: req.headers['user-agent'] || null,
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
