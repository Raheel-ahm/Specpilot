import { clearWorkspaceCache, setWorkspaceIdentity } from '../api/workspaceCache';
import { useLayoutEffect, createContext, useCallback, useContext, useEffect, useState } from 'react';
import * as authApi from '../services/authApi';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useLayoutEffect(() => {
    setWorkspaceIdentity(user);
  }, [user]);

  useEffect(() => {
    window.addEventListener('focus', clearWorkspaceCache);
    window.addEventListener('pagehide', clearWorkspaceCache);
    return () => {
      window.removeEventListener('focus', clearWorkspaceCache);
      window.removeEventListener('pagehide', clearWorkspaceCache);
    };
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const data = await authApi.fetchSessionUser();
      setUser(data.user || null);
      return data.user || null;
    } catch {
      setUser(null);
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await authApi.fetchSessionUser();
        if (active) setUser(data.user || null);
      } catch {
        if (active) setUser(null);
        // Ensure CSRF cookie is initialized for guest forms
        authApi.ensureCsrfToken().catch(() => {});
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async ({ email, password, rememberMe = false }) => {
    const data = await authApi.loginManager({ email, password, rememberMe });
    setUser(data.user);
    return data;
  }, []);

  const register = useCallback(async ({ name, email, password, confirmPassword }) => {
    const data = await authApi.registerManager({ name, email, password, confirmPassword });
    setUser(data.user);
    return data;
  }, []);

  const logout = useCallback(async () => {
    try {
      await authApi.logoutManager();
      setUser(null);
    } catch (err) {
      const status = err?.response?.status;
      const code = err?.response?.data?.code;
      // If CSRF cookie was missing or stale (e.g. after switching sessions), refresh CSRF token once and retry
      if (status === 403 && (code === 'CSRF_TOKEN_MISSING' || code === 'CSRF_TOKEN_INVALID')) {
        await authApi.ensureCsrfToken();
        await authApi.logoutManager();
        setUser(null);
        return;
      }
      // If session is already gone/expired on server, clear local state cleanly
      if (status === 401) {
        setUser(null);
        return;
      }
      throw err;
    }
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
