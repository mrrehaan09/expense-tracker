import axios from 'axios';

// Normalize API base URL to ensure proper endpoint resolution in development & production
const getBaseURL = () => {
  const envUrl = import.meta.env.VITE_API_URL;
  if (!envUrl) {
    return 'http://localhost:5000/api';
  }
  const clean = envUrl.trim().replace(/\/+$/, '');
  return clean.endsWith('/api') ? clean : `${clean}/api`;
};

const api = axios.create({
  baseURL: getBaseURL(),
});

// Attach JWT token to every request if present
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('expense_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Centralized Axios response interceptor for session expiry & 401 handling
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const requestUrl = error.config?.url || '';

    // Do not intercept login or register endpoint 401s (these represent invalid credentials)
    const isAuthRequest =
      requestUrl.includes('/auth/login') || requestUrl.includes('/auth/register');

    if (status === 401 && !isAuthRequest) {
      // Clear expired authentication data
      localStorage.removeItem('expense_token');
      localStorage.removeItem('expense_user');

      // Notify React context of session expiry
      window.dispatchEvent(new Event('auth:session-expired'));

      // Avoid redirect loops if the user is already on auth pages
      const currentPath = window.location.pathname;
      if (currentPath !== '/login' && currentPath !== '/register') {
        sessionStorage.setItem(
          'auth_notification',
          'Your session has expired. Please log in again.'
        );
        window.location.href = '/login';
      }
    }

    return Promise.reject(error);
  }
);

export default api;
