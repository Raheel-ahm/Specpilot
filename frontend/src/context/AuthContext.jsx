import { createContext, useContext, useState } from 'react';
import * as store from '../services/store';

const AuthContext = createContext(null);
const SESSION = 'specpilot.session';

function readSession() {
  try {
    return JSON.parse(localStorage.getItem(SESSION));
  } catch {
    return null;
  }
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(readSession);

  const persist = (s) => {
    localStorage.setItem(SESSION, JSON.stringify(s));
    localStorage.setItem('token', s.token);
    setSession(s);
  };

  const value = {
    user: session?.user || null,
    token: session?.token || null,
    login: async (email, password) => persist(await store.login(email, password)),
    register: async (data) => persist(await store.register(data)),
    logout: () => {
      localStorage.removeItem(SESSION);
      localStorage.removeItem('token');
      setSession(null);
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
