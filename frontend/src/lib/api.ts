import axios from 'axios';
import { QueryClient } from '@tanstack/react-query';
import type { Connection } from '../types';

/** Where the backend runs. Set VITE_API_URL and VITE_SOCKET_URL when deploying. */
const API_URL: string = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
export const SOCKET_URL: string = import.meta.env.VITE_SOCKET_URL || 'http://localhost:5000';

export const TOKEN_KEY = 'mm_token';
export const http = axios.create({ baseURL: API_URL });
http.interceptors.request.use(config => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

export async function get<T>(url: string, params?: object): Promise<T> {
  return (await http.get<T>(url, { params })).data;
}

export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 15_000, retry: 1 } },
});

/** Ask for fresh data the next time each of these is shown. */
export function refresh(...keys: string[]) {
  for (const key of keys) queryClient.invalidateQueries({ queryKey: [key] });
}

/** The server's own explanation if it sent one, otherwise the fallback. */
export function errorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (!axios.isAxiosError(err)) return fallback;
  if (!err.response) return "Can't reach the server. Check your connection and try again.";
  const message = err.response.data?.error;
  return typeof message === 'string' ? message : fallback;
}

/** My study partners: people where one of us accepted the other's invitation */
export const connectionsQuery = { queryKey: ['connections'], queryFn: () => get<Connection[]>('/match-requests/accepted') };
