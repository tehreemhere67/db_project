import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { SessionUser, UserRole } from '@/types';

interface SessionContextValue {
  user: SessionUser | null;
  login: (role: UserRole, displayName: string, repId?: number) => void;
  logout: () => void;
}

const STORAGE_KEY = 'sd_session_v1';

const SessionContext = createContext<SessionContextValue | undefined>(undefined);

function readStored(): SessionUser | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as SessionUser) : null;
  } catch {
    return null;
  }
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(() => readStored());

  const login = useCallback((role: UserRole, displayName: string, repId?: number) => {
    const next: SessionUser = { role, displayName, repId };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    setUser(next);
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    setUser(null);
  }, []);

  const value = useMemo(() => ({ user, login, logout }), [user, login, logout]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside SessionProvider');
  return ctx;
}

export function useCurrentUser(): SessionUser {
  const { user } = useSession();
  if (!user) throw new Error('not logged in');
  return user;
}
