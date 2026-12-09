import {
  TOKEN_STORAGE_KEY,
  USER_STORAGE_KEY,
  parseAuthApiError,
  sanitizeUserForStorage,
} from './authHelpers.js';

export function getStoredSession(storage = globalThis.localStorage) {
  if (!storage) return { token: null, user: null };
  const token = storage.getItem(TOKEN_STORAGE_KEY);
  const rawUser = storage.getItem(USER_STORAGE_KEY);

  if (!token || !rawUser) {
    return { token: null, user: null };
  }

  try {
    const sanitized = sanitizeUserForStorage(JSON.parse(rawUser));
    if (!sanitized) {
      clearStoredSession(storage);
      return { token: null, user: null };
    }
    return { token, user: sanitized };
  } catch {
    clearStoredSession(storage);
    return { token: null, user: null };
  }
}

export function saveStoredSession(storage = globalThis.localStorage, token, userData) {
  const sanitized = sanitizeUserForStorage(userData);
  if (!token || !sanitized) {
    throw new Error('Cannot save incomplete authentication session.');
  }
  storage?.setItem(TOKEN_STORAGE_KEY, token);
  storage?.setItem(USER_STORAGE_KEY, JSON.stringify(sanitized));
  return sanitized;
}

export function updateStoredUser(storage = globalThis.localStorage, userData) {
  const sanitized = sanitizeUserForStorage(userData);
  if (!sanitized) return null;
  storage?.setItem(USER_STORAGE_KEY, JSON.stringify(sanitized));
  return sanitized;
}

export function clearStoredSession(storage = globalThis.localStorage) {
  storage?.removeItem(TOKEN_STORAGE_KEY);
  storage?.removeItem(USER_STORAGE_KEY);
}

export async function registerWithPassword(api, storage, { name, email, password }) {
  const { data } = await api.post('/auth/register', { name, email, password });
  const user = saveStoredSession(storage, data.token, data.user);
  return { ...data, user };
}

export async function loginWithPassword(api, storage, { email, password }) {
  const { data } = await api.post('/auth/login', { email, password });
  const user = saveStoredSession(storage, data.token, data.user);
  return { ...data, user };
}

/**
 * Authenticates via Google GIS ID token.
 * When backend returns 409 ACCOUNT_LINK_REQUIRED, returns `{ requiresLinkConfirmation: true, ... }`
 * without modifying localStorage or granting a FinTrack session.
 */
export async function loginWithGoogleCredential(api, storage, { credential }) {
  try {
    const { data } = await api.post('/auth/google', { credential });
    const user = saveStoredSession(storage, data.token, data.user);
    return {
      authenticated: true,
      requiresLinkConfirmation: false,
      ...data,
      user,
    };
  } catch (err) {
    const parsed = parseAuthApiError(err, 'Google authentication failed. Please try again.');
    if (parsed.requiresLinkConfirmation) {
      return {
        authenticated: false,
        ...parsed,
      };
    }
    throw err;
  }
}

export async function confirmGoogleAccountLink(api, storage, { pendingLinkToken, password }) {
  const { data } = await api.post('/auth/google/link-confirm', {
    pendingLinkToken,
    password,
  });
  const user = saveStoredSession(storage, data.token, data.user);
  return { ...data, user };
}

export async function fetchAuthenticatedProfile(api, storage) {
  const { data } = await api.get('/auth/me');
  const user = updateStoredUser(storage, data.user);
  return user;
}

export async function linkAuthenticatedGoogleAccount(api, storage, { credential, password }) {
  const payload = password ? { credential, password } : { credential };
  const { data } = await api.post('/auth/google/link', payload);
  const user = updateStoredUser(storage, data.user);
  return { ...data, user };
}

export async function unlinkAuthenticatedGoogleAccount(api, storage, { password }) {
  const { data } = await api.delete('/auth/google/link', {
    data: { password },
  });
  const user = data.token
    ? saveStoredSession(storage, data.token, data.user)
    : updateStoredUser(storage, data.user);
  return { ...data, user };
}

export async function setupLocalPasswordAccount(api, storage, { newPassword }) {
  const { data } = await api.post('/auth/set-password', { newPassword });
  const user = data.token
    ? saveStoredSession(storage, data.token, data.user)
    : updateStoredUser(storage, data.user);
  return { ...data, user };
}

export async function updateUserProfile(api, storage, { name }) {
  const { data } = await api.put('/auth/profile', { name });
  const user = updateStoredUser(storage, data.user);
  return { ...data, user };
}

export async function changeAccountPassword(
  api,
  storage,
  { currentPassword, newPassword, confirmPassword }
) {
  const { data } = await api.post('/auth/change-password', {
    currentPassword,
    newPassword,
    confirmPassword,
  });
  const user = data.token
    ? saveStoredSession(storage, data.token, data.user)
    : updateStoredUser(storage, data.user);
  return { ...data, user };
}
