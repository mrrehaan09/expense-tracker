import { OAuth2Client } from 'google-auth-library';

const ALLOWED_GOOGLE_ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com']);
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

let cachedClient = null;
let cachedClientId = '';
let registeredTestClient = null;

/**
 * Registers a mock OAuth2Client strictly during automated tests (NODE_ENV=test).
 * Production environments can never override signature verification.
 */
export function registerGoogleTestClient(clientOrNull) {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('Google test client registration is restricted to NODE_ENV=test.');
  }
  registeredTestClient = clientOrNull || null;
}

/**
 * Typed verification error carrying HTTP status and machine-readable code
 * without exposing raw cryptographic or provider internals.
 */
export class GoogleAuthVerificationError extends Error {
  constructor(message, { code = 'INVALID_GOOGLE_TOKEN', statusCode = 401 } = {}) {
    super(message);
    this.name = 'GoogleAuthVerificationError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

/**
 * Reads GOOGLE_CLIENT_ID from the provided environment mapping.
 * Fails securely when Google Sign-In is not configured.
 */
export function getGoogleClientId(env = process.env) {
  const clientId = typeof env?.GOOGLE_CLIENT_ID === 'string' ? env.GOOGLE_CLIENT_ID.trim() : '';
  if (!clientId) {
    throw new GoogleAuthVerificationError(
      'Google authentication is not configured on this server.',
      { code: 'GOOGLE_AUTH_NOT_CONFIGURED', statusCode: 503 }
    );
  }
  return clientId;
}

export function isGoogleAuthConfigured(env = process.env) {
  return typeof env?.GOOGLE_CLIENT_ID === 'string' && env.GOOGLE_CLIENT_ID.trim().length > 0;
}

function getOAuthClient(clientId) {
  if (process.env.NODE_ENV === 'test' && registeredTestClient) {
    return registeredTestClient;
  }
  if (!cachedClient || cachedClientId !== clientId) {
    cachedClient = new OAuth2Client(clientId);
    cachedClientId = clientId;
  }
  return cachedClient;
}

/**
 * Accepts only HTTPS avatar URLs from Google profile claims.
 */
function sanitizeAvatarUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

/**
 * Verifies a Google Identity Services ID token server-side and returns
 * cryptographically verified profile identity fields.
 *
 * Supports injecting a mock `client` or `clientId` for isolated unit tests.
 */
export async function verifyGoogleIdToken(idToken, options = {}) {
  const { client, clientId: overrideClientId, env = process.env, nowMs = Date.now() } = options;

  const expectedClientId =
    overrideClientId !== undefined
      ? String(overrideClientId || '').trim() ||
        (() => {
          throw new GoogleAuthVerificationError(
            'Google authentication is not configured on this server.',
            { code: 'GOOGLE_AUTH_NOT_CONFIGURED', statusCode: 503 }
          );
        })()
      : getGoogleClientId(env);

  if (typeof idToken !== 'string' || !idToken.trim()) {
    throw new GoogleAuthVerificationError('Google ID token is required.', {
      code: 'INVALID_GOOGLE_TOKEN',
      statusCode: 401,
    });
  }

  const oauthClient = client || getOAuthClient(expectedClientId);

  let ticket;
  try {
    ticket = await oauthClient.verifyIdToken({
      idToken: idToken.trim(),
      audience: expectedClientId,
    });
  } catch (err) {
    if (err instanceof GoogleAuthVerificationError) {
      throw err;
    }
    throw new GoogleAuthVerificationError('Invalid or expired Google ID token.', {
      code: 'INVALID_GOOGLE_TOKEN',
      statusCode: 401,
    });
  }

  const payload = ticket?.getPayload?.();
  if (!payload || typeof payload !== 'object') {
    throw new GoogleAuthVerificationError('Google ID token payload is missing.', {
      code: 'INVALID_GOOGLE_TOKEN',
      statusCode: 401,
    });
  }

  // Enforce audience match explicitly (even if an injected verifier omits audience validation)
  const tokenAudience = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!tokenAudience.includes(expectedClientId)) {
    throw new GoogleAuthVerificationError('Google ID token audience mismatch.', {
      code: 'GOOGLE_AUDIENCE_MISMATCH',
      statusCode: 401,
    });
  }

  if (typeof payload.iss !== 'string' || !ALLOWED_GOOGLE_ISSUERS.has(payload.iss)) {
    throw new GoogleAuthVerificationError('Untrusted Google ID token issuer.', {
      code: 'GOOGLE_INVALID_ISSUER',
      statusCode: 401,
    });
  }

  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp) || payload.exp * 1000 <= nowMs) {
    throw new GoogleAuthVerificationError('Google ID token has expired.', {
      code: 'GOOGLE_TOKEN_EXPIRED',
      statusCode: 401,
    });
  }

  const googleId = typeof payload.sub === 'string' ? payload.sub.trim() : '';
  if (!googleId) {
    throw new GoogleAuthVerificationError('Google ID token is missing subject identifier.', {
      code: 'INVALID_GOOGLE_TOKEN',
      statusCode: 401,
    });
  }

  // Require strict boolean true so unverified accounts can never sign in or link
  if (payload.email_verified !== true) {
    throw new GoogleAuthVerificationError('Google account email is not verified.', {
      code: 'GOOGLE_EMAIL_NOT_VERIFIED',
      statusCode: 401,
    });
  }

  const normalizedEmail = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  if (!normalizedEmail || !EMAIL_REGEX.test(normalizedEmail)) {
    throw new GoogleAuthVerificationError('Google ID token does not contain a valid email.', {
      code: 'INVALID_GOOGLE_TOKEN',
      statusCode: 401,
    });
  }

  const rawName = typeof payload.name === 'string' ? payload.name.trim() : '';
  const fallbackName = normalizedEmail.split('@')[0] || 'FinTrack User';

  return {
    googleId,
    email: normalizedEmail,
    emailVerified: true,
    name: rawName.length >= 2 ? rawName : fallbackName,
    avatarUrl: sanitizeAvatarUrl(payload.picture),
  };
}
