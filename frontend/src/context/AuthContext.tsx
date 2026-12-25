import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { User } from '../types';
import { TOKEN_KEY, http, queryClient } from '../lib/api';

interface NewAccount { name: string; email: string; password: string; skills_want: string[] }

interface AuthValue {
  user: User | null;
  token: string | null;
  loading: boolean;
  login: (identifier: string, password: string) => Promise<void>;
  register: (account: NewAccount) => Promise<void>;
  logout: () => void;
  /** Save profile changes on the server and show them everywhere */
  saveProfile: (changes: Partial<User>) => Promise<void>;
  reloadUser: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}

/** For pages that are only shown when logged in */
export function useMe(): User {
  const { user } = useAuth();
  if (!user) throw new Error('useMe needs a logged-in user');
  return user;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY));
  const [loading, setLoading] = useState(!!token);

  const start = ({ user, token }: { user: User; token: string }) => {
    localStorage.setItem(TOKEN_KEY, token);
    setToken(token);
    setUser(user);
  };

  const clear = () => {
    localStorage.removeItem(TOKEN_KEY);
    queryClient.clear(); // so the next person to log in here doesn't see this data
    setToken(null);
    setUser(null);
  };

  const reloadUser = async () => setUser((await http.get<User>('/auth/me')).data);

  // Stay logged in after a page reload
  useEffect(() => {
    // (a login that ran out is cleared below; a server that is briefly down shouldn't log anyone out)
    if (token) reloadUser().catch(() => {}).finally(() => setLoading(false));
    // A login that ran out, on any later request
    const id = http.interceptors.response.use(undefined, err => {
      if (err.response?.status === 401 && localStorage.getItem(TOKEN_KEY)) clear();
      return Promise.reject(err);
    });
    return () => http.interceptors.response.eject(id);
  }, []);

  const value: AuthValue = {
    user, token, loading, reloadUser,
    login: async (identifier, password) => start((await http.post('/auth/login', { identifier, password })).data),
    register: async account => start((await http.post('/auth/register', account)).data),
    logout: () => {
      http.post('/auth/logout').catch(() => {});
      clear();
    },
    saveProfile: async changes => setUser((await http.put<User>('/users/profile', changes)).data),
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
