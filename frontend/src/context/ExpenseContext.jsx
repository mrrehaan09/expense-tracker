import { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import api from '../api/axiosInstance';
import { useAuth } from './AuthContext';
import {
  createEmptyMonthlyAnalyticsState,
  fetchMonthlyAnalyticsRequest,
  normalizeSelectedMonthlyYear,
} from '../utils/analyticsHelpers';

const ExpenseContext = createContext(null);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const isNetworkOrColdStartError = (err) => {
  // Network failures, connection drops, timeouts, or proxy/gateway cold-start errors
  if (!err.response) return true;
  const status = err.response.status;
  return status === 502 || status === 503 || status === 504;
};

export function ExpenseProvider({ children }) {
  const { user } = useAuth();

  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState(null);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [groups, setGroups] = useState([]);

  // Historical monthly analytics state (isolated from all-time expense totals)
  const [monthlyAnalytics, setMonthlyAnalytics] = useState(createEmptyMonthlyAnalyticsState);
  const [selectedMonthlyYear, setSelectedMonthlyYearState] = useState(null);
  const [monthlyLoading, setMonthlyLoading] = useState(false);
  const [monthlyError, setMonthlyError] = useState('');
  const monthlyAbortRef = useRef(null);
  const monthlyRequestIdRef = useRef(0);
  const fetchMonthlyRef = useRef(null);

  const [data, setData] = useState({
    summary: {
      totalBalance: 0,
      totalIncome: 0,
      totalExpense: 0,
      transactionCount: 0,
    },
    categoryBreakdown: [],
    monthlyStats: [],
    transactions: [],
  });

  // Fetch expense groups
  const fetchGroups = useCallback(async () => {
    if (!user) {
      setGroups([]);
      return;
    }
    try {
      const res = await api.get('/groups');
      if (res.data && res.data.success) {
        setGroups(res.data.groups || []);
      }
    } catch (err) {
      console.error('Failed to load groups:', err);
    }
  }, [user]);

  const fetchMonthlyAnalytics = useCallback(
    async (yearOverride = selectedMonthlyYear) => {
      if (!user) {
        if (monthlyAbortRef.current) {
          monthlyAbortRef.current.abort();
        }
        setMonthlyAnalytics(createEmptyMonthlyAnalyticsState());
        setMonthlyLoading(false);
        setMonthlyError('');
        return;
      }

      if (monthlyAbortRef.current) {
        monthlyAbortRef.current.abort();
      }
      const controller = new AbortController();
      monthlyAbortRef.current = controller;
      const requestId = ++monthlyRequestIdRef.current;

      setMonthlyLoading(true);
      setMonthlyError('');

      try {
        const normalized = await fetchMonthlyAnalyticsRequest({
          apiClient: api,
          year: yearOverride,
          tzOffset: new Date().getTimezoneOffset(),
          signal: controller.signal,
        });
        if (requestId === monthlyRequestIdRef.current) {
          setMonthlyAnalytics(normalized);
        }
      } catch (err) {
        if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED') {
          return;
        }
        if (requestId === monthlyRequestIdRef.current) {
          setMonthlyError(
            err.response?.data?.message || err.message || 'Unable to load monthly analytics.'
          );
        }
      } finally {
        if (requestId === monthlyRequestIdRef.current) {
          setMonthlyLoading(false);
        }
      }
    },
    [user, selectedMonthlyYear]
  );

  useEffect(() => {
    fetchMonthlyRef.current = fetchMonthlyAnalytics;
  }, [fetchMonthlyAnalytics]);

  useEffect(() => {
    fetchMonthlyAnalytics(selectedMonthlyYear);
    return () => {
      if (monthlyAbortRef.current) {
        monthlyAbortRef.current.abort();
      }
    };
  }, [fetchMonthlyAnalytics, selectedMonthlyYear]);

  const setSelectedMonthlyYear = useCallback((year) => {
    setSelectedMonthlyYearState(normalizeSelectedMonthlyYear(year));
  }, []);

  // Fetch real data from MongoDB backend with automated cold-start retry
  const fetchExpenses = useCallback(async (isSilent = false, maxRetries = 2) => {
    if (!user) {
      setLoading(false);
      return;
    }

    if (!isSilent) setLoading(true);
    else setIsRefreshing(true);
    setError('');

    let attempt = 0;
    while (attempt <= maxRetries) {
      try {
        const res = await api.get('/expenses');
        if (res.data && res.data.success) {
          setData({
            summary: res.data.summary || {
              totalBalance: 0,
              totalIncome: 0,
              totalExpense: 0,
              transactionCount: 0,
            },
            categoryBreakdown: res.data.categoryBreakdown || [],
            monthlyStats: res.data.monthlyStats || [],
            transactions: res.data.transactions || [],
          });
          setError('');
          fetchGroups();
          if (isSilent && fetchMonthlyRef.current) {
            fetchMonthlyRef.current();
          }
          break; // Succeeded! Break out of retry loop
        } else {
          throw new Error(res.data?.message || 'Failed to fetch expenses');
        }
      } catch (err) {
        const status = err.response?.status;

        // Permanent client errors (401, 403, 400, etc.) must NEVER be retried
        if (status === 401) {
          // Handled by Axios response interceptor for session expiry redirect
          break;
        }

        if (status >= 400 && status < 500) {
          console.error('Client error loading expenses:', err);
          setError(err.response?.data?.message || 'Failed to fetch expenses.');
          break;
        }

        const canRetry = isNetworkOrColdStartError(err) && attempt < maxRetries;
        if (canRetry) {
          attempt += 1;
          setError('Backend server is waking up. Retrying...');
          await sleep(5000); // 5-second interval between cold-start retries
        } else {
          console.error('Failed to load expenses after retries:', err);
          if (isNetworkOrColdStartError(err)) {
            setError('Unable to connect to the server. Please try again.');
          } else {
            setError(err.response?.data?.message || 'Unable to connect to the server. Please try again.');
          }
          // Note: Existing valid data is preserved. We NEVER overwrite state with fake zeros on error.
          break;
        }
      }
    }

    setLoading(false);
    setIsRefreshing(false);
  }, [user, fetchGroups]);

  useEffect(() => {
    fetchExpenses();
    fetchGroups();
  }, [fetchExpenses, fetchGroups]);

  // Create transaction (mutations are NOT auto-retried to avoid duplicates)
  const addTransaction = async (formData) => {
    try {
      const res = await api.post('/expenses', formData);
      if (res.data && res.data.success) {
        await fetchExpenses(true, 0);
        return { success: true };
      }
      return { success: false, message: 'Failed to add transaction' };
    } catch (err) {
      const msg = err.response?.data?.message || 'Error creating transaction';
      return { success: false, message: msg };
    }
  };

  // Delete transaction
  const deleteTransaction = async (id) => {
    try {
      const res = await api.delete(`/expenses/${id}`);
      if (res.data && res.data.success) {
        await fetchExpenses(true, 0);
        return { success: true };
      }
      return { success: false, message: 'Failed to delete transaction' };
    } catch (err) {
      const msg = err.response?.data?.message || 'Error deleting transaction';
      return { success: false, message: msg };
    }
  };

  // Update transaction (e.g. reassign group, edit details)
  const updateTransaction = async (id, updateData) => {
    try {
      const res = await api.put(`/expenses/${id}`, updateData);
      if (res.data && res.data.success) {
        await fetchExpenses(true, 0);
        await fetchGroups();
        return { success: true, transaction: res.data.transaction };
      }
      return { success: false, message: 'Failed to update transaction' };
    } catch (err) {
      const msg = err.response?.data?.message || 'Error updating transaction';
      return { success: false, message: msg };
    }
  };

  // Reassign transaction to a group or Personal (null)
  const updateTransactionGroup = async (transactionId, groupId) => {
    return updateTransaction(transactionId, { group: groupId || null });
  };

  // Create new group
  const createGroup = async (groupData) => {
    try {
      const res = await api.post('/groups', groupData);
      if (res.data && res.data.success) {
        await fetchGroups();
        await fetchExpenses(true, 0);
        return { success: true, group: res.data.group };
      }
      return { success: false, message: 'Failed to create group' };
    } catch (err) {
      const msg = err.response?.data?.message || 'Error creating group';
      return { success: false, message: msg };
    }
  };

  // Update existing group
  const updateGroup = async (id, groupData) => {
    try {
      const res = await api.put(`/groups/${id}`, groupData);
      if (res.data && res.data.success) {
        await fetchGroups();
        await fetchExpenses(true, 0);
        return { success: true, group: res.data.group };
      }
      return { success: false, message: 'Failed to update group' };
    } catch (err) {
      const msg = err.response?.data?.message || 'Error updating group';
      return { success: false, message: msg };
    }
  };

  // Delete group (associated transactions automatically revert to personal)
  const deleteGroup = async (id) => {
    try {
      const res = await api.delete(`/groups/${id}`);
      if (res.data && res.data.success) {
        await fetchGroups();
        await fetchExpenses(true, 0);
        return { success: true };
      }
      return { success: false, message: 'Failed to delete group' };
    } catch (err) {
      const msg = err.response?.data?.message || 'Error deleting group';
      return { success: false, message: msg };
    }
  };

  const openCreateTransactionModal = useCallback(() => {
    setEditingTransaction(null);
    setIsModalOpen(true);
  }, []);

  const openEditTransactionModal = useCallback((tx) => {
    setEditingTransaction(tx || null);
    setIsModalOpen(true);
  }, []);

  const closeTransactionModal = useCallback(() => {
    setIsModalOpen(false);
    setEditingTransaction(null);
  }, []);

  const value = {
    user,
    loading,
    isRefreshing,
    error,
    summary: data.summary,
    categoryBreakdown: data.categoryBreakdown,
    monthlyStats: data.monthlyStats,
    transactions: data.transactions,
    monthlyAnalytics,
    selectedMonthlyYear,
    setSelectedMonthlyYear,
    availableMonthlyYears: monthlyAnalytics.availableYears,
    monthlyLoading,
    monthlyError,
    fetchMonthlyAnalytics,
    refreshMonthlyAnalytics: () => fetchMonthlyAnalytics(selectedMonthlyYear),
    groups,
    fetchGroups,
    createGroup,
    updateGroup,
    deleteGroup,
    fetchExpenses,
    addTransaction,
    deleteTransaction,
    updateTransaction,
    updateTransactionGroup,
    isModalOpen,
    setIsModalOpen,
    editingTransaction,
    openCreateTransactionModal,
    openEditTransactionModal,
    closeTransactionModal,
    isExportModalOpen,
    setIsExportModalOpen,
  };

  return (
    <ExpenseContext.Provider value={value}>
      {children}
    </ExpenseContext.Provider>
  );
}

export const useExpenses = () => {
  const context = useContext(ExpenseContext);
  if (!context) {
    throw new Error('useExpenses must be used within an ExpenseProvider');
  }
  return context;
};
