import crypto from 'crypto';
import jwt from 'jsonwebtoken';

export const ALLOWED_AUTH_PROVIDERS = ['local', 'google'];

export const generateAuthToken = (userId, role = 'user', tokenVersion = 0) =>
  jwt.sign(
    { id: userId, role, tokenVersion },
    process.env.JWT_SECRET,
    { expiresIn: '7d' }
  );

export const hashOpaqueToken = (rawToken) =>
  crypto.createHash('sha256').update(String(rawToken).trim()).digest('hex');

export const validateStrongPassword = (password) => {
  if (!password || typeof password !== 'string') {
    return 'New password is required.';
  }
  const hasMinLength = password.length >= 8;
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasNumber = /\d/.test(password);

  if (!hasMinLength || !hasUpper || !hasLower || !hasNumber) {
    return 'New password must be at least 8 characters long and include uppercase, lowercase, and numeric characters.';
  }
  return null;
};

export const getRequestClientMeta = (req) => ({
  ipAddress: req.ip || req.socket?.remoteAddress || null,
  userAgent: req.headers?.['user-agent'] || null,
});

/**
 * Projection exclusions ensuring raw password hashes, Google subject IDs,
 * password reset digests, or internal link challenges never leave DB queries unnecessarily.
 */
export const SENSITIVE_AUTH_EXCLUSION =
  '-password -googleId -resetPasswordToken -resetPasswordExpires -pendingLinkChallenge -pendingLinkTokenHash';

export const ADMIN_USER_EXCLUSION = `${SENSITIVE_AUTH_EXCLUSION} -__v`;

/**
 * Backward-compatible provider resolution:
 * legacy accounts stored before Phase 1 lack `authProviders` and are treated as `['local']`.
 */
export function resolveAuthProviders(user) {
  if (Array.isArray(user?.authProviders) && user.authProviders.length > 0) {
    const valid = user.authProviders.filter((provider) =>
      ALLOWED_AUTH_PROVIDERS.includes(provider)
    );
    if (valid.length > 0) {
      return Array.from(new Set(valid));
    }
  }
  return ['local'];
}

/**
 * Backward-compatible password presence detection:
 * legacy accounts without `hasPassword` evaluate truthy when a password hash exists,
 * or default to `false` if only `'google'` auth is enabled without a password hash.
 */
export function resolveHasPassword(user) {
  if (typeof user?.hasPassword === 'boolean') {
    return user.hasPassword;
  }
  if (typeof user?.password === 'string' && user.password.length > 0) {
    return true;
  }
  return resolveAuthProviders(user).includes('local');
}

export function hasUsablePasswordHash(user) {
  return typeof user?.password === 'string' && user.password.trim().length > 0;
}

/**
 * Sanitizes a User document for `/api/auth/*` responses without leaking
 * password hashes, Google `sub` (`googleId`), or reset/link tokens.
 */
export function buildSafeAuthUserPayload(user) {
  const authProviders = resolveAuthProviders(user);
  const hasPassword = resolveHasPassword(user);

  return {
    id: user._id,
    name: user.name,
    email: user.email,
    role: user.role || 'user',
    status: user.status || 'active',
    authProviders,
    hasPassword,
    emailVerified: Boolean(user.emailVerified),
    googleLinked: authProviders.includes('google') || Boolean(user.googleEmail),
    googleEmail: user.googleEmail ?? null,
    avatarUrl: user.avatarUrl ?? null,
  };
}

/**
 * Strips all sensitive authentication fields from lean admin user records
 * while normalizing backward-compatible auth metadata.
 */
export function sanitizeAdminUserRecord(rawUser) {
  if (!rawUser || typeof rawUser !== 'object') return rawUser;

  const {
    password: _password,
    googleId: _googleId,
    resetPasswordToken: _resetPasswordToken,
    resetPasswordExpires: _resetPasswordExpires,
    pendingLinkChallenge: _pendingLinkChallenge,
    pendingLinkTokenHash: _pendingLinkTokenHash,
    __v: _v,
    ...rest
  } = rawUser;

  const authProviders = resolveAuthProviders(rawUser);
  const hasPassword = resolveHasPassword(rawUser);

  return {
    ...rest,
    authProviders,
    hasPassword,
    emailVerified: Boolean(rawUser.emailVerified),
    googleLinked: authProviders.includes('google') || Boolean(rawUser.googleEmail),
    googleEmail: rawUser.googleEmail ?? null,
    avatarUrl: rawUser.avatarUrl ?? null,
  };
}
