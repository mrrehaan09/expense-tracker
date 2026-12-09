import test from 'node:test';
import assert from 'node:assert/strict';
import { updateUserProfile, changeAccountPassword } from './authService.js';
import { TOKEN_STORAGE_KEY, USER_STORAGE_KEY } from './authHelpers.js';

function createMemoryStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  };
}

test('updateUserProfile calls PUT /auth/profile and updates stored user without overwriting token', async () => {
  const storage = createMemoryStorage({
    [TOKEN_STORAGE_KEY]: 'existing-jwt-token',
    [USER_STORAGE_KEY]: JSON.stringify({ id: '1', name: 'Old Name', email: 'a@b.com' }),
  });

  const mockApi = {
    put: async (url, payload) => {
      assert.equal(url, '/auth/profile');
      assert.deepEqual(payload, { name: 'New Name' });
      return {
        data: {
          success: true,
          user: { id: '1', name: 'New Name', email: 'a@b.com', role: 'user' },
        },
      };
    },
  };

  const result = await updateUserProfile(mockApi, storage, { name: 'New Name' });
  assert.equal(result.user.name, 'New Name');
  assert.equal(storage.getItem(TOKEN_STORAGE_KEY), 'existing-jwt-token');
  assert.equal(JSON.parse(storage.getItem(USER_STORAGE_KEY)).name, 'New Name');
});

test('changeAccountPassword calls POST /auth/change-password and replaces stored JWT', async () => {
  const storage = createMemoryStorage({
    [TOKEN_STORAGE_KEY]: 'old-jwt-token',
    [USER_STORAGE_KEY]: JSON.stringify({ id: '1', name: 'User', hasPassword: true }),
  });

  const mockApi = {
    post: async (url, payload) => {
      assert.equal(url, '/auth/change-password');
      assert.deepEqual(payload, {
        currentPassword: 'OldPassword1!',
        newPassword: 'NewPassword1!',
        confirmPassword: 'NewPassword1!',
      });
      return {
        data: {
          success: true,
          token: 'fresh-jwt-token',
          user: { id: '1', name: 'User', hasPassword: true },
        },
      };
    },
  };

  const result = await changeAccountPassword(mockApi, storage, {
    currentPassword: 'OldPassword1!',
    newPassword: 'NewPassword1!',
    confirmPassword: 'NewPassword1!',
  });

  assert.equal(result.token, 'fresh-jwt-token');
  assert.equal(storage.getItem(TOKEN_STORAGE_KEY), 'fresh-jwt-token');
});
