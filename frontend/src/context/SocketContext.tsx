import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { ClientEvents, ServerEvents } from '../types';
import { SOCKET_URL } from '../lib/api';
import { useAuth } from './AuthContext';

type AppSocket = Socket<ServerEvents, ClientEvents>;

interface SocketValue {
  connected: boolean;
  emit: <E extends keyof ClientEvents>(event: E, ...data: Parameters<ClientEvents[E]>) => void;
  on: <E extends keyof ServerEvents>(event: E, handler: ServerEvents[E]) => void;
  off: <E extends keyof ServerEvents>(event: E, handler: ServerEvents[E]) => void;
  /** Sends an event and waits for the server's yes or no */
  ask: <E extends keyof ClientEvents>(event: E, ...data: Parameters<ClientEvents[E]>) => Promise<boolean>;
}

const SocketContext = createContext<SocketValue | null>(null);

export function useSocket(): SocketValue {
  const value = useContext(SocketContext);
  if (!value) throw new Error('useSocket must be used inside SocketProvider');
  return value;
}

export function SocketProvider({ children }: { children: ReactNode }) {
  const { user, token } = useAuth();
  const userId = user?.id;
  const [socket, setSocket] = useState<AppSocket | null>(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!userId || !token) return;
    const s: AppSocket = io(SOCKET_URL, {
      transports: ['websocket', 'polling'],
      auth: { token }, // the server identifies the user from this
    });
    s.on('connect', () => setConnected(true));
    s.on('disconnect', () => setConnected(false));
    s.on('connect_error', err => console.warn('Live connection error:', err.message));
    setSocket(s);
    return () => {
      s.disconnect();
      setSocket(null);
      setConnected(false);
    };
  }, [userId, token]);

  // These change only when the socket does, so listeners aren't re-added on every render
  const actions = useMemo<Omit<SocketValue, 'connected'>>(() => {
    // Socket.IO's own types can't follow a generic event name, so they are relaxed here.
    // Callers are still fully checked through SocketValue.
    const raw = socket as Socket | null;
    return {
      emit: (event, ...data) => { raw?.emit(event, ...data); },
      on: (event, handler) => { raw?.on(event as string, handler); },
      off: (event, handler) => { raw?.off(event as string, handler); },
      ask: async (event, ...data) => raw ? !!(await raw.timeout(8000).emitWithAck(event as string, ...data)) : false,
    };
  }, [socket]);
  const value = useMemo(() => ({ connected, ...actions }), [connected, actions]);

  return <SocketContext.Provider value={value}>{children}</SocketContext.Provider>;
}
