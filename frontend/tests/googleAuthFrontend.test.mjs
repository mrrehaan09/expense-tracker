import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TOKEN_STORAGE_KEY,
  USER_STORAGE_KEY,
  getGoogleClientId,
  getPostAuthRoute,
  parseAuthApiError,
  sanitizeUserForStorage,
  validateLocalPasswordRules,
} from '../src/utils/authHelpers.js';
import {
  mountGoogleSignInButton,
  resetGoogleIdentityLoaderForTests,
} from '../src/utils/googleIdentity.js';
import {
  confirmGoogleAccountLink,
  fetchAuthenticatedProfile,
  getStoredSession,
  linkAuthenticatedGoogleAccount,
  loginWithGoogleCredential,
  loginWithPassword,
  registerWithPassword,
  setupLocalPasswordAccount,
  unlinkAuthenticatedGoogleAccount,
} from '../src/utils/authService.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, val) => map.set(key, String(val)),
    removeItem: (key) => map.delete(key),
    dump: () => Object.fromEntries(map.entries()),
  };
}

function createAxiosHttpError(status, data = {}) {
  const err = new Error(data?.message || `HTTP ${status}`);
  err.response = { status, data };
  return err;
}

test('Google login success stores sanitized user + token and routes user to /dashboard', async () => {
  const storage = createMemoryStorage();
  const calls = [];
  const mockApi = {
    async post(url, body) {
      calls.push({ url, body });
      return {
        data: {
          token: 'jwt-google-123',
          user: {
            id: 'u1',
            name: 'Asha',
            email: 'asha@gmail.com',
            role: 'user',
            status: 'active',
            authProviders: ['google'],
            hasPassword: false,
            googleLinked: true,
            googleEmail: 'asha@gmail.com',
            // Inject accidental sensitive keys to prove client sanitizer strips them
            googleId: 'sub-secret',
            password: 'secret-hash',
            resetPasswordToken: 'reset-secret',
          },
        },
      };
    },
  };

  const result = await loginWithGoogleCredential(mockApi, storage, {
    credential: 'gis-id-token-abc',
  });

  assert.equal(calls[0].url, '/auth/google');
  assert.deepEqual(calls[0].body, { credential: 'gis-id-token-abc' });
  assert.equal(result.authenticated, true);
  assert.equal(result.requiresLinkConfirmation, false);
  assert.equal(storage.getItem(TOKEN_STORAGE_KEY), 'jwt-google-123');

  const storedUser = JSON.parse(storage.getItem(USER_STORAGE_KEY));
  assert.equal(storedUser.email, 'asha@gmail.com');
  assert.equal(storedUser.googleLinked, true);
  assert.equal(storedUser.hasPassword, false);
  assert.equal(storedUser.googleId, undefined);
  assert.equal(storedUser.password, undefined);
  assert.equal(storedUser.resetPasswordToken, undefined);
  assert.equal(getPostAuthRoute(result.user), '/dashboard');
});

test('Google login failure preserves clean error details and writes nothing to storage', async () => {
  const storage = createMemoryStorage();
  const mockApi = {
    async post() {
      throw createAxiosHttpError(401, {
        code: 'GOOGLE_EMAIL_NOT_VERIFIED',
        message: 'Google account email is not verified.',
      });
    },
  };

  let caught = null;
  try {
    await loginWithGoogleCredential(mockApi, storage, { credential: 'bad-token' });
  } catch (err) {
    caught = err;
  }

  assert.ok(caught);
  const parsed = parseAuthApiError(caught);
  assert.equal(parsed.status, 401);
  assert.equal(parsed.code, 'GOOGLE_EMAIL_NOT_VERIFIED');
  assert.equal(parsed.message, 'Google account email is not verified.');
  assert.equal(storage.getItem(TOKEN_STORAGE_KEY), null);
  assert.equal(storage.getItem(USER_STORAGE_KEY), null);
});

test('409 ACCOUNT_LINK_REQUIRED returns pending link challenge without creating a session', async () => {
  const storage = createMemoryStorage();
  const mockApi = {
    async post() {
      throw createAxiosHttpError(409, {
        code: 'ACCOUNT_LINK_REQUIRED',
        message: 'An account with this email already exists.',
        pendingLinkToken: 'opaque-challenge-xyz',
        email: 'existing@gmail.com',
        expiresInSeconds: 300,
      });
    },
  };

  const result = await loginWithGoogleCredential(mockApi, storage, { credential: 'gis-tok' });

  assert.equal(result.authenticated, false);
  assert.equal(result.requiresLinkConfirmation, true);
  assert.equal(result.pendingLinkToken, 'opaque-challenge-xyz');
  assert.equal(result.email, 'existing@gmail.com');
  assert.equal(storage.getItem(TOKEN_STORAGE_KEY), null);
  assert.equal(storage.getItem(USER_STORAGE_KEY), null);
});

test('Link confirmation success and failure handle password check cleanly', async () => {
  const storage = createMemoryStorage();

  // Failure case (wrong password)
  const failingApi = {
    async post() {
      throw createAxiosHttpError(401, {
        code: 'INVALID_PASSWORD',
        message: 'Incorrect password.',
      });
    },
  };
  await assert.rejects(
    () =>
      confirmGoogleAccountLink(failingApi, storage, {
        pendingLinkToken: 'challenge-1',
        password: 'wrong',
      }),
    /Incorrect password/
  );
  assert.equal(storage.getItem(TOKEN_STORAGE_KEY), null);

  // Success case
  const successApi = {
    async post(url, body) {
      assert.equal(url, '/auth/google/link-confirm');
      assert.deepEqual(body, { pendingLinkToken: 'challenge-1', password: 'CorrectPassword1!' });
      return {
        data: {
          token: 'linked-session-jwt',
          user: {
            id: 'u2',
            name: 'Existing User',
            email: 'existing@gmail.com',
            role: 'user',
            authProviders: ['local', 'google'],
            hasPassword: true,
            googleLinked: true,
            googleEmail: 'existing@gmail.com',
          },
        },
      };
    },
  };

  const linked = await confirmGoogleAccountLink(successApi, storage, {
    pendingLinkToken: 'challenge-1',
    password: 'CorrectPassword1!',
  });

  assert.equal(storage.getItem(TOKEN_STORAGE_KEY), 'linked-session-jwt');
  assert.equal(linked.user.googleLinked, true);
  assert.deepEqual(linked.user.authProviders, ['local', 'google']);
});

test('Authenticated link, unlink, and Google-only password setup keep session and replacement JWTs synced', async () => {
  const storage = createMemoryStorage();
  storage.setItem(TOKEN_STORAGE_KEY, 'initial-jwt');
  storage.setItem(
    USER_STORAGE_KEY,
    JSON.stringify(
      sanitizeUserForStorage({
        id: 'u3',
        name: 'Google User',
        email: 'guser@gmail.com',
        authProviders: ['google'],
        hasPassword: false,
        googleLinked: true,
        googleEmail: 'guser@gmail.com',
      })
    )
  );

  // 1. Unlink fails cleanly when no fallback local password exists (does not clear session)
  const blockedUnlinkApi = {
    async delete() {
      throw createAxiosHttpError(400, {
        code: 'FALLBACK_AUTH_REQUIRED',
        message: 'You must set a local password before unlinking Google Sign-In.',
      });
    },
  };
  await assert.rejects(
    () => unlinkAuthenticatedGoogleAccount(blockedUnlinkApi, storage, { password: 'x' }),
    /local password/
  );
  assert.equal(storage.getItem(TOKEN_STORAGE_KEY), 'initial-jwt');

  // 2. Client password rule validation + /auth/set-password updates JWT (tokenVersion bump)
  assert.match(validateLocalPasswordRules('weak', 'weak'), /at least 8 characters/i);
  assert.match(validateLocalPasswordRules('StrongPass1', 'Mismatch1'), /do not match/i);
  assert.equal(validateLocalPasswordRules('StrongPass1', 'StrongPass1'), '');

  const setPwdApi = {
    async post(url, body) {
      assert.equal(url, '/auth/set-password');
      assert.deepEqual(body, { newPassword: 'StrongPass1' });
      return {
        data: {
          token: 'post-setpwd-jwt',
          user: {
            id: 'u3',
            name: 'Google User',
            email: 'guser@gmail.com',
            authProviders: ['google', 'local'],
            hasPassword: true,
            googleLinked: true,
            googleEmail: 'guser@gmail.com',
          },
        },
      };
    },
  };
  const afterPwd = await setupLocalPasswordAccount(setPwdApi, storage, {
    newPassword: 'StrongPass1',
  });
  assert.equal(storage.getItem(TOKEN_STORAGE_KEY), 'post-setpwd-jwt');
  assert.equal(afterPwd.user.hasPassword, true);

  // 3. Unlink succeeds with Axios DELETE `{ data: { password } }` and updates fresh JWT
  const unlinkApi = {
    async delete(url, config) {
      assert.equal(url, '/auth/google/link');
      assert.deepEqual(config, { data: { password: 'StrongPass1' } });
      return {
        data: {
          token: 'post-unlink-jwt',
          user: {
            id: 'u3',
            name: 'Google User',
            email: 'guser@gmail.com',
            authProviders: ['local'],
            hasPassword: true,
            googleLinked: false,
            googleEmail: null,
          },
        },
      };
    },
  };
  const afterUnlink = await unlinkAuthenticatedGoogleAccount(unlinkApi, storage, {
    password: 'StrongPass1',
  });
  assert.equal(storage.getItem(TOKEN_STORAGE_KEY), 'post-unlink-jwt');
  assert.equal(afterUnlink.user.googleLinked, false);

  // 4. Link succeeds and preserves current JWT while updating user metadata
  const linkApi = {
    async post(url, body) {
      assert.equal(url, '/auth/google/link');
      assert.deepEqual(body, { credential: 'new-cred', password: 'StrongPass1' });
      return {
        data: {
          user: {
            id: 'u3',
            name: 'Google User',
            email: 'guser@gmail.com',
            authProviders: ['local', 'google'],
            hasPassword: true,
            googleLinked: true,
            googleEmail: 'guser@gmail.com',
          },
        },
      };
    },
  };
  const relinked = await linkAuthenticatedGoogleAccount(linkApi, storage, {
    credential: 'new-cred',
    password: 'StrongPass1',
  });
  assert.equal(storage.getItem(TOKEN_STORAGE_KEY), 'post-unlink-jwt');
  assert.equal(relinked.user.googleLinked, true);

  // 5. Failed link leaves existing JWT and user intact
  const failLinkApi = {
    async post() {
      throw createAxiosHttpError(409, {
        code: 'GOOGLE_ACCOUNT_IN_USE',
        message: 'This Google account is already linked to another FinTrack account.',
      });
    },
  };
  await assert.rejects(
    () =>
      linkAuthenticatedGoogleAccount(failLinkApi, storage, {
        credential: 'dup-cred',
        password: 'StrongPass1',
      }),
    /already linked/
  );
  assert.equal(storage.getItem(TOKEN_STORAGE_KEY), 'post-unlink-jwt');
});

test('AuthContext /auth/me sync and corrupted storage handling work cleanly', async () => {
  const storage = createMemoryStorage();
  storage.setItem(TOKEN_STORAGE_KEY, 'valid-jwt');
  storage.setItem(USER_STORAGE_KEY, '{corrupted-json');
  const corrupted = getStoredSession(storage);
  assert.equal(corrupted.user, null);
  assert.equal(storage.getItem(TOKEN_STORAGE_KEY), null);

  storage.setItem(TOKEN_STORAGE_KEY, 'valid-jwt');
  const meApi = {
    async get(url) {
      assert.equal(url, '/auth/me');
      return {
        data: {
          user: {
            _id: 'u9',
            name: 'Synced Name',
            email: 'sync@example.com',
            role: 'user',
            authProviders: ['local', 'google'],
            hasPassword: true,
            googleLinked: true,
            googleEmail: 'sync@example.com',
            googleId: 'must-be-stripped',
          },
        },
      };
    },
  };

  const synced = await fetchAuthenticatedProfile(meApi, storage);
  assert.equal(synced.id, 'u9');
  assert.equal(synced.googleLinked, true);
  assert.equal(synced.googleId, undefined);
  assert.equal(getStoredSession(storage).user.name, 'Synced Name');
});

test('Missing VITE_GOOGLE_CLIENT_ID disables GIS gracefully without network calls', async () => {
  assert.equal(getGoogleClientId({}), '');
  assert.equal(getGoogleClientId({ VITE_GOOGLE_CLIENT_ID: '  abc.apps.googleusercontent.com  ' }), 'abc.apps.googleusercontent.com');

  let loaderCalled = false;
  const result = await mountGoogleSignInButton({
    container: { innerHTML: '' },
    clientId: '',
    loader: async () => {
      loaderCalled = true;
      return {};
    },
  });

  assert.equal(result.mounted, false);
  assert.equal(result.reason, 'MISSING_CLIENT_ID');
  assert.equal(loaderCalled, false);
});

test('Mocked GIS mounts button, initializes once under StrictMode remounts, and handles guards', async () => {
  resetGoogleIdentityLoaderForTests();
  let registeredCallback = null;
  let initializeCount = 0;
  let renderCount = 0;
  const renderedConfigs = [];
  const container = { innerHTML: 'stale' };

  const sharedLoader = async () => ({
    initialize(cfg) {
      initializeCount++;
      registeredCallback = cfg.callback;
    },
    renderButton(target, opts) {
      assert.equal(target, container);
      renderCount++;
      renderedConfigs.push(opts);
    },
  });

  // Simulate React StrictMode mount #1 aborted before async loader settles
  let disposedFirst = false;
  const firstPromise = mountGoogleSignInButton({
    container,
    clientId: 'test-client-id.apps.googleusercontent.com',
    width: 320,
    shouldAbort: () => disposedFirst,
    loader: sharedLoader,
    onCredential: () => renderedConfigs.push({ staleFirst: true }),
  });
  disposedFirst = true;

  const secondRes = await mountGoogleSignInButton({
    container,
    clientId: 'test-client-id.apps.googleusercontent.com',
    width: 320,
    shouldAbort: () => false,
    loader: sharedLoader,
    onCredential: (cred) => renderedConfigs.push({ cred }),
    onError: (err) => renderedConfigs.push({ err: err.message }),
  });
  const firstRes = await firstPromise;

  assert.equal(firstRes.mounted, false);
  assert.equal(firstRes.reason, 'CANCELLED');
  assert.equal(secondRes.mounted, true);
  assert.equal(initializeCount, 1);
  assert.equal(renderCount, 1);
  assert.equal(renderedConfigs[0].text, 'continue_with');

  // Empty credential triggers error callback rather than login attempt
  registeredCallback({});
  assert.equal(renderedConfigs[1].err, 'Google did not return a valid identity credential.');

  // Valid credential triggers callback
  registeredCallback({ credential: 'header.payload.sig' });
  assert.equal(renderedConfigs[2].cred, 'header.payload.sig');

  // Cleanup cancels future callbacks and clears container
  secondRes.cleanup();
  assert.equal(container.innerHTML, '');
  registeredCallback({ credential: 'after-cleanup' });
  assert.equal(renderedConfigs.length, 3);
  resetGoogleIdentityLoaderForTests();
});

test('Existing email/password login, register, and Super Admin routing remain intact', async () => {
  const storage = createMemoryStorage();

  const registerApi = {
    async post(url, body) {
      assert.equal(url, '/auth/register');
      assert.deepEqual(body, { name: 'Riya', email: 'riya@example.com', password: 'Password123' });
      return {
        data: {
          token: 'reg-jwt',
          user: { id: 'u10', name: 'Riya', email: 'riya@example.com', role: 'user' },
        },
      };
    },
  };
  const reg = await registerWithPassword(registerApi, storage, {
    name: 'Riya',
    email: 'riya@example.com',
    password: 'Password123',
  });
  assert.equal(reg.user.role, 'user');
  assert.equal(getPostAuthRoute(reg.user), '/dashboard');

  const superAdminApi = {
    async post(url, body) {
      assert.equal(url, '/auth/login');
      assert.deepEqual(body, { email: 'root@fintrack.in', password: 'SuperPassword1!' });
      return {
        data: {
          token: 'super-jwt',
          user: { id: 'sa1', name: 'Root', email: 'root@fintrack.in', role: 'superadmin' },
        },
      };
    },
  };
  const sa = await loginWithPassword(superAdminApi, storage, {
    email: 'root@fintrack.in',
    password: 'SuperPassword1!',
  });
  assert.equal(storage.getItem(TOKEN_STORAGE_KEY), 'super-jwt');
  assert.equal(getPostAuthRoute(sa.user), '/admin');
});
