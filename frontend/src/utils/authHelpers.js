export const TOKEN_STORAGE_KEY = 'expense_token';
export const USER_STORAGE_KEY = 'expense_user';

const ALLOWED_PROVIDERS = ['local', 'google'];

/**
 * Resolves the configured Google OAuth Web Client ID from Vite env (or injected map).
 * Returns empty string when unconfigured so UI can hide/disable Google Sign-In gracefully.
 */
export function getGoogleClientId(env) {
  const raw =
    env !== undefined
      ? env?.VITE_GOOGLE_CLIENT_ID
      : import.meta.env
        ? import.meta.env.VITE_GOOGLE_CLIENT_ID
        : undefined;
  return typeof raw === 'string' ? raw.trim() : '';
}

/**
 * Strips any sensitive or internal backend fields before saving user metadata
 * to React state or localStorage.
 */
export function sanitizeUserForStorage(rawUser) {
  if (!rawUser || typeof rawUser !== 'object') return null;

  const {
    password: _password,
    googleId: _googleId,
    resetPasswordToken: _resetPasswordToken,
    resetPasswordExpires: _resetPasswordExpires,
    pendingLinkToken: _pendingLinkToken,
    pendingLinkTokenHash: _pendingLinkTokenHash,
    __v: _v,
    ...rest
  } = rawUser;

  const providers = Array.isArray(rawUser.authProviders)
    ? Array.from(
        new Set(rawUser.authProviders.filter((p) => ALLOWED_PROVIDERS.includes(p)))
      )
    : ['local'];

  const hasPassword =
    typeof rawUser.hasPassword === 'boolean'
      ? rawUser.hasPassword
      : providers.includes('local');

  return {
    id: rest.id ?? rest._id ?? null,
    name: rest.name ?? '',
    email: rest.email ?? '',
    role: rest.role || 'user',
    status: rest.status || 'active',
    authProviders: providers.length > 0 ? providers : ['local'],
    hasPassword,
    emailVerified: Boolean(rawUser.emailVerified),
    googleLinked:
      typeof rawUser.googleLinked === 'boolean'
        ? rawUser.googleLinked
        : providers.includes('google') || Boolean(rawUser.googleEmail),
    googleEmail: rawUser.googleEmail ?? null,
    avatarUrl: rawUser.avatarUrl ?? null,
  };
}

/**
 * Routes authenticated users cleanly based on role while preserving
 * existing Super Admin /admin isolation.
 */
export function getPostAuthRoute(user) {
  return user?.role === 'superadmin' ? '/admin' : '/dashboard';
}

/**
 * Mirrors backend password complexity policy (authController / googleAuthController)
 * for setting a local password on Google-only accounts.
 */
export function validateLocalPasswordRules(newPassword, confirmPassword) {
  if (!newPassword || typeof newPassword !== 'string') {
    return 'Please enter a password.';
  }
  if (newPassword.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (!/[A-Z]/.test(newPassword) || !/[a-z]/.test(newPassword) || !/\d/.test(newPassword)) {
    return 'Password must include uppercase, lowercase, and numeric characters.';
  }
  if (confirmPassword !== undefined && newPassword !== confirmPassword) {
    return 'Passwords do not match. Please recheck.';
  }
  return '';
}

/**
 * Parses API error payloads safely without exposing sensitive tokens/secrets.
 */
export function parseAuthApiError(err, fallbackMessage = 'Authentication failed. Please try again.') {
  const status = err?.response?.status ?? null;
  const data = err?.response?.data ?? {};
  const code = data?.code || null;

  if (status === 409 && code === 'ACCOUNT_LINK_REQUIRED' && data?.pendingLinkToken) {
    return {
      status,
      code,
      requiresLinkConfirmation: true,
      pendingLinkToken: data.pendingLinkToken,
      email: data.email || '',
      expiresInSeconds: data.expiresInSeconds || 300,
      message:
        data.message ||
        'An account with this email already exists. Enter your existing password to link Google Sign-In.',
    };
  }

  let message = data?.message || '';
  if (!message) {
    if (err?.code === 'ERR_NETWORK' || (!err?.response && err?.message?.includes('Network'))) {
      message =
        'Unable to connect to the server. Please check your backend URL and network connection.';
    } else if (err?.message && !err?.response) {
      message = err.message;
    } else {
      message = fallbackMessage;
    }
  }

  return {
    status,
    code,
    requiresLinkConfirmation: false,
    pendingLinkToken: null,
    email: '',
    expiresInSeconds: 0,
    message,
  };
}
