import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from './AuthContext';

const SocketContext = createContext();
export const useSocket = () => useContext(SocketContext);

export function SocketProvider({ children }) {
  const { user, token, SOCKET_URL } = useAuth();
  const socketRef = useRef(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    // Only connect when we actually have a user AND a valid token
    if (!user || !token) return;

    const url = SOCKET_URL || process.env.REACT_APP_SOCKET_URL || 'http://localhost:5000';

    socketRef.current = io(url, {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 5,
      reconnectionDelay: 1000,
      // Pass JWT so server can auth socket connections if needed
      auth: { token },
    });

    socketRef.current.on('connect', () => {
      setConnected(true);
      // Tell the server which room to add this user to
      socketRef.current.emit('join', { user_id: user.id });
    });

    socketRef.current.on('disconnect', (reason) => {
      setConnected(false);
    });

    socketRef.current.on('connect_error', (err) => {
      console.warn('Socket connection error:', err.message);
    });

    return () => {
      if (socketRef.current) {
        socketRef.current.emit('set_offline', { user_id: user.id });
        socketRef.current.disconnect();
        socketRef.current = null;
        setConnected(false);
      }
    };
  }, [user?.id, token, SOCKET_URL]); // re-run only when user identity or token changes

  const emit = (event, data) => socketRef.current?.emit(event, data);
  const on   = (event, cb)   => socketRef.current?.on(event, cb);
  const off  = (event, cb)   => socketRef.current?.off(event, cb);

  return (
    <SocketContext.Provider value={{ socket: socketRef.current, connected, emit, on, off }}>
      {children}
    </SocketContext.Provider>
  );
}
