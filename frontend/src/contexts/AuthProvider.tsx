import { useEffect, useState, type ReactNode } from 'react';
import type { CurrentUser } from '@vacations/sdk';
import { sdk, sessionEvents } from '../services/sdk';
import { queryClient } from '../services/query-client';
import { startSettingsSync } from '../services/settings-sync';
import { AuthContext, type AuthStatus } from './auth-context';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    sdk.auth.restore().then((me) => {
      if (cancelled) return;
      setUser(me);
      setStatus(me ? 'authenticated' : 'anonymous');
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (status !== 'authenticated') return;
    return startSettingsSync();
  }, [status]);

  useEffect(() => {
    const handleExpired = () => {
      queryClient.clear();
      setUser(null);
      setStatus('anonymous');
      setNotice('Tu sesión expiró. Vuelve a iniciar sesión.');
    };
    sessionEvents.addEventListener('expired', handleExpired);
    return () => sessionEvents.removeEventListener('expired', handleExpired);
  }, []);

  const login = async (email: string, password: string, remember: boolean) => {
    queryClient.clear();
    await sdk.auth.login({ email, password, remember });
    setUser(await sdk.auth.me());
    setNotice(null);
    setStatus('authenticated');
  };

  const logout = async () => {
    await sdk.auth.logout().catch(() => undefined);
    queryClient.clear();
    setUser(null);
    setStatus('anonymous');
  };

  const can = (permission: string) => user?.permissions.includes(permission) ?? false;

  return (
    <AuthContext.Provider value={{ status, user, notice, login, logout, updateUser: setUser, can }}>
      {children}
    </AuthContext.Provider>
  );
}
