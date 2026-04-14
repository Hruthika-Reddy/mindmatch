import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import axios from 'axios';

const AuthContext = createContext();
export const useAuth = () => useContext(AuthContext);

// ── Single source of truth for API URLs ─────────────────────
// On localhost  → uses http://localhost:5000
// On production → uses the env variable set in Vercel/Render
const API = process.env.REACT_APP_API_URL || 'http://localhost:5000/api';
const SOCKET_URL = process.env.REACT_APP_SOCKET_URL || 'http://localhost:5000';

export { API, SOCKET_URL };

export function AuthProvider({ children }) {
  const [user,    setUser]    = useState(null);
  const [token,   setToken]   = useState(() => localStorage.getItem('mm_token') || null);
  const [loading, setLoading] = useState(true);

  // Ref to block PrivateRoute redirect during registration flow
  const isRegisteringRef = useRef(false);

  // ── Rehydrate session on page load ──────────────────────
  useEffect(() => {
    // Don't try to rehydrate on the /register page
    if (window.location.pathname === '/register') {
      setLoading(false);
      return;
    }
    const stored = localStorage.getItem('mm_token');
    if (stored) {
      axios.defaults.headers.common['Authorization'] = `Bearer ${stored}`;
      axios.get(`${API}/auth/me`)
        .then(r => {
          setUser(r.data);
          setToken(stored);
        })
        .catch(() => {
          localStorage.removeItem('mm_token');
          delete axios.defaults.headers.common['Authorization'];
          setToken(null);
        })
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, []);

  // ── Login ──────────────────────────────────────────────
  const login = async (identifier, password) => {
    const { data } = await axios.post(`${API}/auth/login`, {
      identifier,
      email: identifier,
      phone: identifier,
      password,
    });
    localStorage.setItem('mm_token', data.token);
    axios.defaults.headers.common['Authorization'] = `Bearer ${data.token}`;
    setToken(data.token);
    setUser(data.user);
    return data;
  };

  // ── Logout ─────────────────────────────────────────────
  const logout = () => {
    try { axios.post(`${API}/auth/logout`); } catch {}
    localStorage.removeItem('mm_token');
    delete axios.defaults.headers.common['Authorization'];
    setToken(null);
    setUser(null);
  };

  // ── Complete registration (called after step 4 submit) ─
  const completeRegistration = (userData, newToken) => {
    localStorage.setItem('mm_token', newToken);
    axios.defaults.headers.common['Authorization'] = `Bearer ${newToken}`;
    setToken(newToken);
    setUser(userData);
  };

  // ── Patch local user state (profile edits, credits etc) 
  const updateUser = (updated) => {
    setUser(prev => prev ? { ...prev, ...updated } : updated);
  };

  return (
    <AuthContext.Provider value={{
      user, token, loading,
      login, logout, updateUser, completeRegistration,
      API,        // convenience — pages import this from context
      SOCKET_URL, // convenience — SocketContext uses this
    }}>
      {children}
    </AuthContext.Provider>
  );
}
