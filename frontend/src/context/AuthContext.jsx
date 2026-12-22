import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest } from '../api/client.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [dbConnected, setDbConnected] = useState(true);
  const [mailConfigured, setMailConfigured] = useState(true);
  const [leaderboardVersion, setLeaderboardVersion] = useState(0);

  const checkHealth = useCallback(async () => {
    try {
      const health = await apiRequest('/api/health');
      setDbConnected(Boolean(health?.dbConnected));
      setMailConfigured(Boolean(health?.mailConfigured));
    } catch {
      // ignore transient network errors
    }
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const data = await apiRequest('/api/auth/me');
      setUser(data.user || null);
      return data.user || null;
    } catch (err) {
      if (err?.status === 401 || err?.status === 503) {
        setUser(null);
      }
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      await checkHealth();
      if (active) {
        await refreshUser();
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [checkHealth, refreshUser]);

  const logout = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // always clear local state on logout
    }
    setUser(null);
  }, []);

  const bumpLeaderboard = useCallback(() => {
    setLeaderboardVersion((v) => v + 1);
  }, []);

  const value = {
    user,
    setUser,
    loading,
    dbConnected,
    mailConfigured,
    refreshUser,
    logout,
    leaderboardVersion,
    bumpLeaderboard,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
