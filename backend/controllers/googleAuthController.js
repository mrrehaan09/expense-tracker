import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import PendingAuthLink from '../models/PendingAuthLink.js';
import LoginHistory from '../models/LoginHistory.js';
import AuditLog from '../models/AuditLog.js';
import {
  GoogleAuthVerificationError,
  verifyGoogleIdToken,
} from '../services/googleAuthService.js';
import {
  buildSafeAuthUserPayload,
  generateAuthToken,
  getRequestClientMeta,
  hashOpaqueToken,
  hasUsablePasswordHash,
  resolveAuthProviders,
  resolveHasPassword,
  validateStrongPassword,
} from '../utils/userAuthHelper.js';

const PENDING_LINK_TTL_MS = 5 * 60 * 1000;
const BCRYPT_COST = 12;

async function safeRecordLoginHistory({ user = null, email, status, reason, ipAddress, userAgent }) {
  try {
    await LoginHistory.create({
      user,
      email: email || 'unverified-google-token',
      status,
      reason,
      ipAddress,
      userAgent,
    });
  } catch (err) {
    console.error('[googleAuth LoginHistory failed]', err.message);
  }
}

async function safeRecordAuthAuditLog({
  targetUser = null,
  targetEmail = null,
  action,
  details = {},
  ipAddress = null,
  userAgent = null,
}) {
  try {
    await AuditLog.create({
      admin: null,
      action,
      targetUser,
      targetEmail,
      details,
      ipAddress,
      userAgent,
    });
  } catch (err) {
    console.error('[googleAuth AuditLog failed]', err.message);
  }
}

async function handleVerifiedExistingGoogleUser(user, verifiedProfile, clientMeta, res) {
  if (user.role === 'superadmin') {
    await safeRecordLoginHistory({
      user: user._id,
      email: user.email,
      status: 'failed',
      reason: 'Google login blocked for Super Admin account',
      ...clientMeta,
    });
    await safeRecordAuthAuditLog({
      targetUser: user._id,
      targetEmail: user.email,
      action: 'GOOGLE_LOGIN_BLOCKED_SUPERADMIN',
      details: { reason: 'Super Admin Google authentication is disabled' },
      ...clientMeta,
    });
    return res.status(403).json({
      success: false,
      code: 'SUPERADMIN_GOOGLE_DISABLED',
      message: 'Google Sign-In is disabled for Super Administrator accounts. Please sign in with email and password.',
    });
  }

  if (user.status && user.status !== 'active') {
    await safeRecordLoginHistory({
      user: user._id,
      email: user.email,
      status: 'failed',
      reason: `Account is ${user.status}`,
      ...clientMeta,
    });
    await safeRecordAuthAuditLog({
      targetUser: user._id,
      targetEmail: user.email,
      action: 'GOOGLE_LOGIN_FAILED',
      details: { reason: `Account is ${user.status}` },
      ...clientMeta,
    });
    return res.status(403).json({
      success: false,
      code: 'ACCOUNT_INACTIVE',
      message: `Your account is currently ${user.status}. Please contact an administrator.`,
    });
  }

  // Sync Google email/avatar safely without ever mutating primary login email
  user.googleEmail = verifiedProfile.email;
  user.emailVerified = true;
  if (!user.avatarUrl && verifiedProfile.avatarUrl) {
    user.avatarUrl = verifiedProfile.avatarUrl;
  }
  user.lastLoginAt = new Date();
  await user.save();

  await safeRecordLoginHistory({
    user: user._id,
    email: user.email,
    status: 'success',
    reason: 'Google login success',
    ...clientMeta,
  });

  return res.status(200).json({
    message: 'Google login successful.',
    token: generateAuthToken(user._id, user.role || 'user', user.tokenVersion || 0),
    user: buildSafeAuthUserPayload(user),
  });
}

async function handleEmailConflictPendingLink(existingUser, verifiedProfile, clientMeta, res) {
  if (existingUser.role === 'superadmin') {
    await safeRecordLoginHistory({
      user: existingUser._id,
      email: existingUser.email,
      status: 'failed',
      reason: 'Google account linking blocked for Super Admin account',
      ...clientMeta,
    });
    await safeRecordAuthAuditLog({
      targetUser: existingUser._id,
      targetEmail: existingUser.email,
      action: 'GOOGLE_LINK_BLOCKED_SUPERADMIN',
      details: { reason: 'Super Admin Google linking is disabled' },
      ...clientMeta,
    });
    return res.status(403).json({
      success: false,
      code: 'SUPERADMIN_GOOGLE_DISABLED',
      message: 'Super Administrator accounts cannot be linked to Google Sign-In.',
    });
  }

  if (existingUser.status && existingUser.status !== 'active') {
    await safeRecordLoginHistory({
      user: existingUser._id,
      email: existingUser.email,
      status: 'failed',
      reason: `Account is ${existingUser.status}`,
      ...clientMeta,
    });
    await safeRecordAuthAuditLog({
      targetUser: existingUser._id,
      targetEmail: existingUser.email,
      action: 'GOOGLE_LOGIN_FAILED',
      details: { reason: `Account is ${existingUser.status}` },
      ...clientMeta,
    });
    return res.status(403).json({
      success: false,
      code: 'ACCOUNT_INACTIVE',
      message: `Your account is currently ${existingUser.status}. Please contact an administrator.`,
    });
  }

  if (existingUser.googleId && existingUser.googleId !== verifiedProfile.googleId) {
    await safeRecordLoginHistory({
      user: existingUser._id,
      email: existingUser.email,
      status: 'failed',
      reason: 'Email account already linked to a different Google subject',
      ...clientMeta,
    });
    await safeRecordAuthAuditLog({
      targetUser: existingUser._id,
      targetEmail: existingUser.email,
      action: 'GOOGLE_LINK_FAILED',
      details: { reason: 'DIFFERENT_GOOGLE_ACCOUNT_LINKED' },
      ...clientMeta,
    });
    return res.status(409).json({
      success: false,
      code: 'DIFFERENT_GOOGLE_ACCOUNT_LINKED',
      message: 'This account is already linked to a different Google account. Sign in to unlink it first.',
    });
  }

  if (!hasUsablePasswordHash(existingUser)) {
    return res.status(409).json({
      success: false,
      code: 'PASSWORD_RESET_REQUIRED',
      message: 'Existing account requires password recovery before linking Google Sign-In.',
    });
  }

  const rawChallenge = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashOpaqueToken(rawChallenge);

  await PendingAuthLink.create({
    tokenHash,
    userId: existingUser._id,
    googleId: verifiedProfile.googleId,
    googleEmail: verifiedProfile.email,
    avatarUrl: verifiedProfile.avatarUrl,
    expiresAt: new Date(Date.now() + PENDING_LINK_TTL_MS),
  });

  await safeRecordAuthAuditLog({
    targetUser: existingUser._id,
    targetEmail: existingUser.email,
    action: 'GOOGLE_LINK_CHALLENGE_ISSUED',
    details: { method: 'GOOGLE_LOGIN_EMAIL_CONFLICT' },
    ...clientMeta,
  });

  return res.status(409).json({
    success: false,
    code: 'ACCOUNT_LINK_REQUIRED',
    message:
      'An account with this email already exists. Enter your existing password to link Google Sign-In.',
    pendingLinkToken: rawChallenge,
    email: existingUser.email,
    expiresInSeconds: PENDING_LINK_TTL_MS / 1000,
  });
}

// ─── @route  POST /api/auth/google  (public, rate-limited) ──────────────────
export const googleLogin = async (req, res) => {
  const clientMeta = getRequestClientMeta(req);

  try {
    const { credential } = req.body || {};

    if (typeof credential !== 'string' || !credential.trim()) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_GOOGLE_TOKEN',
        message: 'Google ID token credential is required.',
      });
    }

    let verifiedProfile;
    try {
      verifiedProfile = await verifyGoogleIdToken(credential);
    } catch (err) {
      const statusCode = err instanceof GoogleAuthVerificationError ? err.statusCode : 401;
      const code = err instanceof GoogleAuthVerificationError ? err.code : 'INVALID_GOOGLE_TOKEN';

      await safeRecordLoginHistory({
        email: 'unverified-google-token',
        status: 'failed',
        reason: `Google verification failed: ${code}`,
        ...clientMeta,
      });
      await safeRecordAuthAuditLog({
        action: 'GOOGLE_LOGIN_FAILED',
        details: { code },
        ...clientMeta,
      });

      return res.status(statusCode).json({
        success: false,
        code,
        message: err.message || 'Google authentication failed.',
      });
    }

    const existingGoogleUser = await User.findOne({ googleId: verifiedProfile.googleId });
    if (existingGoogleUser) {
      return handleVerifiedExistingGoogleUser(existingGoogleUser, verifiedProfile, clientMeta, res);
    }

    const existingEmailUser = await User.findOne({ email: verifiedProfile.email });
    if (existingEmailUser) {
      return handleEmailConflictPendingLink(existingEmailUser, verifiedProfile, clientMeta, res);
    }

    // Never read role/status/googleId/emailVerified from request body
    const newUser = await User.create({
      name: verifiedProfile.name,
      email: verifiedProfile.email,
      googleId: verifiedProfile.googleId,
      googleEmail: verifiedProfile.email,
      authProviders: ['google'],
      hasPassword: false,
      emailVerified: true,
      avatarUrl: verifiedProfile.avatarUrl,
      role: 'user',
      status: 'active',
      tokenVersion: 0,
      lastLoginAt: new Date(),
    });

    await safeRecordLoginHistory({
      user: newUser._id,
      email: newUser.email,
      status: 'success',
      reason: 'New Google account created',
      ...clientMeta,
    });
    await safeRecordAuthAuditLog({
      targetUser: newUser._id,
      targetEmail: newUser.email,
      action: 'GOOGLE_ACCOUNT_CREATED',
      details: { authProviders: ['google'] },
      ...clientMeta,
    });

    return res.status(201).json({
      message: 'Account created with Google Sign-In.',
      token: generateAuthToken(newUser._id, newUser.role, newUser.tokenVersion),
      user: buildSafeAuthUserPayload(newUser),
    });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({
        success: false,
        code: 'DUPLICATE_ACCOUNT_CONFLICT',
        message: 'Account state changed during sign-in. Please retry.',
      });
    }
    console.error('[googleLogin]', err.message);
    return res.status(500).json({ success: false, message: 'Server error. Please try again.' });
  }
};

// ─── @route  POST /api/auth/google/link-confirm  (public, rate-limited) ─────
export const confirmGoogleLink = async (req, res) => {
  const clientMeta = getRequestClientMeta(req);

  try {
    const { pendingLinkToken, password } = req.body || {};

    if (typeof pendingLinkToken !== 'string' || !pendingLinkToken.trim()) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_LINK_CHALLENGE',
        message: 'Pending link challenge token is required.',
      });
    }

    if (typeof password !== 'string' || !password) {
      return res.status(400).json({
        success: false,
        code: 'PASSWORD_REQUIRED',
        message: 'Existing account password is required.',
      });
    }

    const tokenHash = hashOpaqueToken(pendingLinkToken);
    const challenge = await PendingAuthLink.findOne({ tokenHash });

    if (!challenge) {
      return res.status(401).json({
        success: false,
        code: 'INVALID_LINK_CHALLENGE',
        message: 'Invalid or expired account-linking challenge.',
      });
    }

    if (challenge.usedAt !== null) {
      return res.status(401).json({
        success: false,
        code: 'CHALLENGE_ALREADY_USED',
        message: 'This account-linking challenge has already been used.',
      });
    }

    const now = new Date();
    if (challenge.expiresAt.getTime() <= now.getTime()) {
      return res.status(401).json({
        success: false,
        code: 'CHALLENGE_EXPIRED',
        message: 'Account-linking challenge has expired. Please sign in with Google again.',
      });
    }

    if (challenge.attempts >= challenge.maxAttempts) {
      return res.status(429).json({
        success: false,
        code: 'LINK_ATTEMPTS_EXCEEDED',
        message: 'Maximum password attempts reached for this link challenge. Please start over.',
      });
    }

    const targetUser = await User.findById(challenge.userId);
    if (!targetUser) {
      return res.status(401).json({
        success: false,
        code: 'ACCOUNT_NOT_FOUND',
        message: 'Target account no longer exists.',
      });
    }

    if (targetUser.role === 'superadmin') {
      await safeRecordAuthAuditLog({
        targetUser: targetUser._id,
        targetEmail: targetUser.email,
        action: 'GOOGLE_LINK_BLOCKED_SUPERADMIN',
        details: { method: 'LINK_CONFIRM' },
        ...clientMeta,
      });
      return res.status(403).json({
        success: false,
        code: 'SUPERADMIN_GOOGLE_DISABLED',
        message: 'Super Administrator accounts cannot be linked to Google Sign-In.',
      });
    }

    if (targetUser.status && targetUser.status !== 'active') {
      await safeRecordLoginHistory({
        user: targetUser._id,
        email: targetUser.email,
        status: 'failed',
        reason: `Google link confirmation blocked: account is ${targetUser.status}`,
        ...clientMeta,
      });
      return res.status(403).json({
        success: false,
        code: 'ACCOUNT_INACTIVE',
        message: `Your account is currently ${targetUser.status}. Please contact an administrator.`,
      });
    }

    if (targetUser.email !== challenge.googleEmail) {
      return res.status(409).json({
        success: false,
        code: 'CHALLENGE_IDENTITY_MISMATCH',
        message: 'Account email no longer matches the pending Google challenge.',
      });
    }

    if (!hasUsablePasswordHash(targetUser)) {
      return res.status(400).json({
        success: false,
        code: 'PASSWORD_NOT_CONFIGURED',
        message: 'This account does not have a local password available for verification.',
      });
    }

    if (targetUser.googleId && targetUser.googleId !== challenge.googleId) {
      return res.status(409).json({
        success: false,
        code: 'DIFFERENT_GOOGLE_ACCOUNT_LINKED',
        message: 'Account is already linked to another Google identity.',
      });
    }

    const isPasswordValid = await bcrypt.compare(password, targetUser.password);
    if (!isPasswordValid) {
      const incrementedChallenge = await PendingAuthLink.findOneAndUpdate(
        { _id: challenge._id, usedAt: null },
        { $inc: { attempts: 1 } },
        { returnDocument: 'after' }
      );

      await safeRecordLoginHistory({
        user: targetUser._id,
        email: targetUser.email,
        status: 'failed',
        reason: 'Google link confirmation failed: invalid password',
        ...clientMeta,
      });
      await safeRecordAuthAuditLog({
        targetUser: targetUser._id,
        targetEmail: targetUser.email,
        action: 'GOOGLE_LINK_FAILED',
        details: {
          method: 'LINK_CONFIRM',
          reason: 'INVALID_PASSWORD',
          attempts: incrementedChallenge?.attempts ?? challenge.attempts + 1,
        },
        ...clientMeta,
      });

      if (
        incrementedChallenge &&
        incrementedChallenge.attempts >= incrementedChallenge.maxAttempts
      ) {
        return res.status(429).json({
          success: false,
          code: 'LINK_ATTEMPTS_EXCEEDED',
          message: 'Maximum password verification attempts exceeded. Please sign in with Google again.',
        });
      }

      return res.status(401).json({
        success: false,
        code: 'INVALID_PASSWORD',
        message: 'Incorrect password. Please verify your FinTrack password and try again.',
      });
    }

    const conflictingOwner = await User.findOne({
      googleId: challenge.googleId,
      _id: { $ne: targetUser._id },
    })
      .select('_id')
      .lean();

    if (conflictingOwner) {
      await safeRecordAuthAuditLog({
        targetUser: targetUser._id,
        targetEmail: targetUser.email,
        action: 'GOOGLE_LINK_FAILED',
        details: { method: 'LINK_CONFIRM', reason: 'GOOGLE_ACCOUNT_IN_USE' },
        ...clientMeta,
      });
      return res.status(409).json({
        success: false,
        code: 'GOOGLE_ACCOUNT_IN_USE',
        message: 'This Google account is already linked to another FinTrack user.',
      });
    }

    // Consume challenge atomically so replay or concurrent requests cannot both succeed
    const consumedChallenge = await PendingAuthLink.findOneAndUpdate(
      {
        _id: challenge._id,
        usedAt: null,
        expiresAt: { $gt: now },
        attempts: { $lt: challenge.maxAttempts },
      },
      { $set: { usedAt: now } },
      { returnDocument: 'after' }
    );

    if (!consumedChallenge) {
      return res.status(401).json({
        success: false,
        code: 'CHALLENGE_CONSUMED_OR_EXPIRED',
        message: 'Account-linking challenge is no longer valid. Please sign in with Google again.',
      });
    }

    const updatedUser = await User.findOneAndUpdate(
      {
        _id: targetUser._id,
        status: 'active',
        role: { $ne: 'superadmin' },
        $or: [
          { googleId: { $exists: false } },
          { googleId: null },
          { googleId: consumedChallenge.googleId },
        ],
      },
      {
        $set: {
          googleId: consumedChallenge.googleId,
          googleEmail: consumedChallenge.googleEmail,
          emailVerified: true,
          lastLoginAt: now,
          ...(!targetUser.avatarUrl && consumedChallenge.avatarUrl
            ? { avatarUrl: consumedChallenge.avatarUrl }
            : {}),
        },
        $addToSet: { authProviders: 'google' },
      },
      { returnDocument: 'after' }
    );

    if (!updatedUser) {
      return res.status(409).json({
        success: false,
        code: 'ACCOUNT_LINK_CONFLICT',
        message: 'Unable to complete account linking due to a concurrent account change.',
      });
    }

    await safeRecordLoginHistory({
      user: updatedUser._id,
      email: updatedUser.email,
      status: 'success',
      reason: 'Google account linked via password confirmation',
      ...clientMeta,
    });
    await safeRecordAuthAuditLog({
      targetUser: updatedUser._id,
      targetEmail: updatedUser.email,
      action: 'GOOGLE_ACCOUNT_LINKED',
      details: {
        method: 'LOGIN_LINK_CONFIRM',
        googleEmail: consumedChallenge.googleEmail,
      },
      ...clientMeta,
    });

    return res.status(200).json({
      message: 'Google account linked successfully.',
      token: generateAuthToken(
        updatedUser._id,
        updatedUser.role || 'user',
        updatedUser.tokenVersion || 0
      ),
      user: buildSafeAuthUserPayload(updatedUser),
    });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({
        success: false,
        code: 'GOOGLE_ACCOUNT_IN_USE',
        message: 'This Google account is already linked to another FinTrack user.',
      });
    }
    console.error('[confirmGoogleLink]', err.message);
    return res.status(500).json({ success: false, message: 'Server error. Please try again.' });
  }
};

// ─── @route  POST /api/auth/google/link  (protected, rate-limited) ───────────
export const linkGoogleAccount = async (req, res) => {
  const clientMeta = getRequestClientMeta(req);

  try {
    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    if (user.role === 'superadmin') {
      await safeRecordAuthAuditLog({
        targetUser: user._id,
        targetEmail: user.email,
        action: 'GOOGLE_LINK_BLOCKED_SUPERADMIN',
        details: { method: 'AUTHENTICATED_LINK' },
        ...clientMeta,
      });
      return res.status(403).json({
        success: false,
        code: 'SUPERADMIN_GOOGLE_DISABLED',
        message: 'Super Administrator accounts cannot be linked to Google Sign-In.',
      });
    }

    if (user.googleId || resolveAuthProviders(user).includes('google')) {
      return res.status(409).json({
        success: false,
        code: 'GOOGLE_ALREADY_LINKED',
        message: 'A Google account is already linked. Unlink it before linking a different Google account.',
      });
    }

    const { credential, password } = req.body || {};
    if (typeof credential !== 'string' || !credential.trim()) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_GOOGLE_TOKEN',
        message: 'Google ID token credential is required.',
      });
    }

    // Require existing password re-authentication whenever account has a local password
    if (resolveHasPassword(user) || hasUsablePasswordHash(user)) {
      if (typeof password !== 'string' || !password) {
        return res.status(400).json({
          success: false,
          code: 'PASSWORD_REQUIRED',
          message: 'Current password is required to link Google Sign-In.',
        });
      }

      if (!hasUsablePasswordHash(user) || !(await bcrypt.compare(password, user.password))) {
        await safeRecordAuthAuditLog({
          targetUser: user._id,
          targetEmail: user.email,
          action: 'GOOGLE_LINK_FAILED',
          details: { method: 'AUTHENTICATED_LINK', reason: 'INVALID_PASSWORD' },
          ...clientMeta,
        });
        return res.status(401).json({
          success: false,
          code: 'INVALID_PASSWORD',
          message: 'Incorrect current password.',
        });
      }
    }

    let verifiedProfile;
    try {
      verifiedProfile = await verifyGoogleIdToken(credential);
    } catch (err) {
      const statusCode = err instanceof GoogleAuthVerificationError ? err.statusCode : 401;
      const code = err instanceof GoogleAuthVerificationError ? err.code : 'INVALID_GOOGLE_TOKEN';
      await safeRecordAuthAuditLog({
        targetUser: user._id,
        targetEmail: user.email,
        action: 'GOOGLE_LINK_FAILED',
        details: { method: 'AUTHENTICATED_LINK', reason: code },
        ...clientMeta,
      });
      return res.status(statusCode).json({
        success: false,
        code,
        message: err.message || 'Invalid Google credential.',
      });
    }

    const existingOwner = await User.findOne({
      googleId: verifiedProfile.googleId,
      _id: { $ne: user._id },
    })
      .select('_id')
      .lean();

    if (existingOwner) {
      await safeRecordAuthAuditLog({
        targetUser: user._id,
        targetEmail: user.email,
        action: 'GOOGLE_LINK_FAILED',
        details: { method: 'AUTHENTICATED_LINK', reason: 'GOOGLE_ACCOUNT_IN_USE' },
        ...clientMeta,
      });
      return res.status(409).json({
        success: false,
        code: 'GOOGLE_ACCOUNT_IN_USE',
        message: 'This Google account is already linked to another FinTrack account.',
      });
    }

    // Preserve primary login user.email unchanged; only mark emailVerified if primary email matches
    const updatedUser = await User.findOneAndUpdate(
      {
        _id: user._id,
        $or: [{ googleId: { $exists: false } }, { googleId: null }],
      },
      {
        $set: {
          googleId: verifiedProfile.googleId,
          googleEmail: verifiedProfile.email,
          emailVerified: Boolean(user.emailVerified) || verifiedProfile.email === user.email,
          ...(!user.avatarUrl && verifiedProfile.avatarUrl
            ? { avatarUrl: verifiedProfile.avatarUrl }
            : {}),
        },
        $addToSet: { authProviders: 'google' },
      },
      { returnDocument: 'after' }
    );

    if (!updatedUser) {
      return res.status(409).json({
        success: false,
        code: 'GOOGLE_ALREADY_LINKED',
        message: 'A Google account is already linked to your profile.',
      });
    }

    await safeRecordAuthAuditLog({
      targetUser: updatedUser._id,
      targetEmail: updatedUser.email,
      action: 'GOOGLE_ACCOUNT_LINKED',
      details: {
        method: 'AUTHENTICATED_LINK',
        googleEmail: verifiedProfile.email,
      },
      ...clientMeta,
    });

    return res.status(200).json({
      success: true,
      message: 'Google account linked successfully.',
      user: buildSafeAuthUserPayload(updatedUser),
    });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({
        success: false,
        code: 'GOOGLE_ACCOUNT_IN_USE',
        message: 'This Google account is already linked to another FinTrack account.',
      });
    }
    console.error('[linkGoogleAccount]', err.message);
    return res.status(500).json({ success: false, message: 'Server error. Please try again.' });
  }
};

// ─── @route  DELETE /api/auth/google/link  (protected, rate-limited) ─────────
export const unlinkGoogleAccount = async (req, res) => {
  const clientMeta = getRequestClientMeta(req);

  try {
    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    if (!user.googleId && !resolveAuthProviders(user).includes('google')) {
      return res.status(400).json({
        success: false,
        code: 'GOOGLE_NOT_LINKED',
        message: 'No Google account is currently linked to this profile.',
      });
    }

    // Prevent lockout when no usable local password fallback exists
    if (!hasUsablePasswordHash(user) || !resolveHasPassword(user)) {
      return res.status(400).json({
        success: false,
        code: 'FALLBACK_AUTH_REQUIRED',
        message:
          'You must set a local password before unlinking Google Sign-In so you do not lose access to your account.',
      });
    }

    const { password } = req.body || {};
    if (typeof password !== 'string' || !password) {
      return res.status(400).json({
        success: false,
        code: 'PASSWORD_REQUIRED',
        message: 'Current password is required to unlink Google Sign-In.',
      });
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      await safeRecordAuthAuditLog({
        targetUser: user._id,
        targetEmail: user.email,
        action: 'GOOGLE_UNLINK_FAILED',
        details: { reason: 'INVALID_PASSWORD' },
        ...clientMeta,
      });
      return res.status(401).json({
        success: false,
        code: 'INVALID_PASSWORD',
        message: 'Incorrect password.',
      });
    }

    const nextProviders = resolveAuthProviders(user).filter((provider) => provider !== 'google');
    if (!nextProviders.includes('local')) {
      nextProviders.push('local');
    }

    const updatedUser = await User.findByIdAndUpdate(
      user._id,
      {
        $unset: { googleId: '' },
        $set: {
          googleEmail: null,
          authProviders: nextProviders,
        },
        $inc: { tokenVersion: 1 },
      },
      { returnDocument: 'after' }
    );

    await safeRecordAuthAuditLog({
      targetUser: updatedUser._id,
      targetEmail: updatedUser.email,
      action: 'GOOGLE_ACCOUNT_UNLINKED',
      details: {
        sessionsRevoked: true,
        tokenVersion: updatedUser.tokenVersion,
      },
      ...clientMeta,
    });

    return res.status(200).json({
      success: true,
      message: 'Google account unlinked successfully. Older sessions have been signed out.',
      token: generateAuthToken(
        updatedUser._id,
        updatedUser.role || 'user',
        updatedUser.tokenVersion || 0
      ),
      user: buildSafeAuthUserPayload(updatedUser),
    });
  } catch (err) {
    console.error('[unlinkGoogleAccount]', err.message);
    return res.status(500).json({ success: false, message: 'Server error. Please try again.' });
  }
};

// ─── @route  POST /api/auth/set-password  (protected, rate-limited) ──────────
export const setLocalPassword = async (req, res) => {
  const clientMeta = getRequestClientMeta(req);

  try {
    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    // Never allow overwriting an existing local password without current-password verification
    if (resolveHasPassword(user) || hasUsablePasswordHash(user)) {
      return res.status(409).json({
        success: false,
        code: 'PASSWORD_ALREADY_SET',
        message: 'A local password is already configured on this account.',
      });
    }

    const { newPassword } = req.body || {};
    const passwordError = validateStrongPassword(newPassword);
    if (passwordError) {
      return res.status(400).json({
        success: false,
        code: 'WEAK_PASSWORD',
        message: passwordError,
      });
    }

    const salt = await bcrypt.genSalt(BCRYPT_COST);
    const hashedPassword = await bcrypt.hash(newPassword, salt);

    const updatedUser = await User.findOneAndUpdate(
      {
        _id: user._id,
        $or: [
          { hasPassword: false },
          { password: { $exists: false } },
          { password: null },
        ],
      },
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
      return res.status(409).json({
        success: false,
        code: 'PASSWORD_ALREADY_SET',
        message: 'A local password is already configured on this account.',
      });
    }

    await safeRecordAuthAuditLog({
      targetUser: updatedUser._id,
      targetEmail: updatedUser.email,
      action: 'LOCAL_PASSWORD_CONFIGURED',
      details: {
        sessionsRevoked: true,
        tokenVersion: updatedUser.tokenVersion,
      },
      ...clientMeta,
    });

    return res.status(200).json({
      success: true,
      message: 'Local password set successfully.',
      token: generateAuthToken(
        updatedUser._id,
        updatedUser.role || 'user',
        updatedUser.tokenVersion || 0
      ),
      user: buildSafeAuthUserPayload(updatedUser),
    });
  } catch (err) {
    console.error('[setLocalPassword]', err.message);
    return res.status(500).json({ success: false, message: 'Server error. Please try again.' });
  }
};
