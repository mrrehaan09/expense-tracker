import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import api from '../api/axiosInstance';
import {
  clearStoredSession,
  confirmGoogleAccountLink,
  fetchAuthenticatedProfile,
  getStoredSession,
  linkAuthenticatedGoogleAccount,
  loginWithGoogleCredential,
  loginWithPassword,
  registerWithPassword,
  setupLocalPasswordAccount,
  unlinkAuthenticatedGoogleAccount,
  updateUserProfile,
  changeAccountPassword,
} from '../utils/authService';
import { TOKEN_STORAGE_KEY } from '../utils/authHelpers';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    if (typeof localStorage === 'undefined') return null;
    return getStoredSession(localStorage).user;
  });
  const [loading] = useState(false);

  const clearSession = useCallback(() => {
    clearStoredSession(localStorage);
    setUser(null);
  }, []);

  const refreshUser = useCallback(async () => {
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!token) return null;
    const syncedUser = await fetchAuthenticatedProfile(api, localStorage);
    if (syncedUser) {
      setUser(syncedUser);
    }
    return syncedUser;
  }, []);

  // Synchronize provider metadata from /api/auth/me when a cached token exists
  useEffect(() => {
    let active = true;
    const token = typeof localStorage !== 'undefined' ? localStorage.getItem(TOKEN_STORAGE_KEY) : null;

    if (token) {
      fetchAuthenticatedProfile(api, localStorage)
        .then((syncedUser) => {
          if (active && syncedUser) {
            setUser(syncedUser);
          }
        })
        .catch(() => {
          // Non-401 network errors preserve cached session; 401 is handled by axiosInstance
        });
    }

    return () => {
      active = false;
    };
  }, []);

  // Listen for centralized session expiry from Axios interceptor
  useEffect(() => {
    const handleSessionExpired = () => {
      clearSession();
    };
    window.addEventListener('auth:session-expired', handleSessionExpired);
    return () => window.removeEventListener('auth:session-expired', handleSessionExpired);
  }, [clearSession]);

  const register = useCallback(async (name, email, password) => {
    const data = await registerWithPassword(api, localStorage, { name, email, password });
    setUser(data.user);
    return data;
  }, []);

  const login = useCallback(async (email, password) => {
    const data = await loginWithPassword(api, localStorage, { email, password });
    setUser(data.user);
    return data;
  }, []);

  const loginWithGoogle = useCallback(async (credential) => {
    const result = await loginWithGoogleCredential(api, localStorage, { credential });
    if (result.authenticated && result.user) {
      setUser(result.user);
    }
    return result;
  }, []);

  const confirmGoogleLink = useCallback(async (pendingLinkToken, password) => {
    const data = await confirmGoogleAccountLink(api, localStorage, {
      pendingLinkToken,
      password,
    });
    setUser(data.user);
    return data;
  }, []);

  const linkGoogleAccount = useCallback(async ({ credential, password }) => {
    const data = await linkAuthenticatedGoogleAccount(api, localStorage, {
      credential,
      password,
    });
    setUser(data.user);
    return data;
  }, []);

  const unlinkGoogleAccount = useCallback(async ({ password }) => {
    const data = await unlinkAuthenticatedGoogleAccount(api, localStorage, { password });
    setUser(data.user);
    return data;
  }, []);

  const setLocalPassword = useCallback(async ({ newPassword }) => {
    const data = await setupLocalPasswordAccount(api, localStorage, { newPassword });
    setUser(data.user);
    return data;
  }, []);

  const updateProfile = useCallback(async ({ name }) => {
    const data = await updateUserProfile(api, localStorage, { name });
    setUser(data.user);
    return data;
  }, []);

  const changePassword = useCallback(
    async ({ currentPassword, newPassword, confirmPassword }) => {
      const data = await changeAccountPassword(api, localStorage, {
        currentPassword,
        newPassword,
        confirmPassword,
      });
      setUser(data.user);
      return data;
    },
    []
  );

  const logout = useCallback(() => clearSession(), [clearSession]);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        register,
        login,
        loginWithGoogle,
        confirmGoogleLink,
        linkGoogleAccount,
        unlinkGoogleAccount,
        setLocalPassword,
        updateProfile,
        changePassword,
        refreshUser,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
