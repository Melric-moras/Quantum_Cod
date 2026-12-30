import type { Role } from '@shared/types';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, setUnauthorizedHandler } from './api';
import { connectSocket, disconnectSocket } from './socket';

const TOKEN_KEY = 'checkmitra_token';
const USER_KEY = 'checkmitra_user';
const ASSIGNMENT_KEY = 'checkmitra_assignment';

export interface AuthUser {
  user_id: string;
  full_name: string;
  email?: string | null;
  role: Role;
  login_id: string;
}

export interface ActiveAssignment {
  assignment_id: string;
  user_id: string;
  checkpost_id: string;
  checkpost_name: string;
  shift_start: string;
  shift_end: string;
  is_incharge: boolean;
  checkin_at: string | null;
  location_verified?: boolean | null;
}

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  assignment: ActiveAssignment | null;
  setAssignment: (assignment: ActiveAssignment | null) => void;
  login: (email: string, password: string) => Promise<AuthUser>;
  logout: () => void;
  isAuthenticated: boolean;
  authNotice: string | null;
  clearAuthNotice: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function readJson<T>(key: string): T | null {
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => sessionStorage.getItem(TOKEN_KEY));
  const [user, setUser] = useState<AuthUser | null>(() => readJson<AuthUser>(USER_KEY));
  const [assignment, setAssignmentState] = useState<ActiveAssignment | null>(() =>
    readJson<ActiveAssignment>(ASSIGNMENT_KEY)
  );
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const clearSession = useCallback((notice: string | null) => {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(USER_KEY);
    sessionStorage.removeItem(ASSIGNMENT_KEY);
    setToken(null);
    setUser(null);
    setAssignmentState(null);
    setAuthNotice(notice);
    disconnectSocket();
  }, []);

  const logout = useCallback(() => {
    clearSession(null);
  }, [clearSession]);

  const clearAuthNotice = useCallback(() => {
    setAuthNotice(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler((notice) => {
      clearSession(notice ?? 'Your session expired or was invalidated. Please sign in again.');
    });
    return () => setUnauthorizedHandler(null);
  }, [clearSession]);

  useEffect(() => {
    if (token) {
      connectSocket(token);
    } else {
      disconnectSocket();
    }
  }, [token]);

  const setAssignment = useCallback((next: ActiveAssignment | null) => {
    if (next) {
      sessionStorage.setItem(ASSIGNMENT_KEY, JSON.stringify(next));
    } else {
      sessionStorage.removeItem(ASSIGNMENT_KEY);
    }
    setAssignmentState(next);
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const data = await api.post<{ token: string; user: AuthUser }>('/api/auth/login', {
      email: email.trim().toLowerCase(),
      password,
    });
    sessionStorage.setItem(TOKEN_KEY, data.token);
    sessionStorage.setItem(USER_KEY, JSON.stringify(data.user));
    setToken(data.token);
    setUser(data.user);
    setAuthNotice(null);
    return data.user;
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        assignment,
        setAssignment,
        login,
        logout,
        isAuthenticated: Boolean(token && user),
        authNotice,
        clearAuthNotice,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
