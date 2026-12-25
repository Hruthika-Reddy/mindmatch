import { useQuery } from '@tanstack/react-query';
import { CalendarDays, Coins, House, LogOut, MessageCircle, MessageCircleQuestion, Moon, PenLine, Sun, Timer, Users } from 'lucide-react';
import { Suspense, useEffect } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import type { ChatRoom, Message } from '../types';
import { useAuth, useMe } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useTheme } from '../context/ThemeContext';
import { get, refresh } from '../lib/api';
import { showNotification } from '../lib/browserNotification';
import ErrorBoundary from './ErrorBoundary';
import Notifications from './Notifications';
import { Avatar, Loading } from './ui';

const NAV = [
  { to: '/', icon: House, label: 'Today' },
  { to: '/partners', icon: Users, label: 'Partners' },
  { to: '/together', icon: PenLine, label: 'Together' },
  { to: '/messages', icon: MessageCircle, label: 'Messages' },
  { to: '/rooms', icon: Timer, label: 'Rooms' },
  { to: '/ask', icon: MessageCircleQuestion, label: 'Ask' },
  { to: '/plan', icon: CalendarDays, label: 'Plan' },
];

export function Logo() {
  return (
    <span className="flex items-center gap-2.5 font-display text-xl font-bold">
      <svg viewBox="0 0 64 64" width="30" height="30" aria-hidden><path d="M4 8h38a9 9 0 0 1 0 20H4z" fill="var(--mark)" /><path d="M60 36H22a9 9 0 0 0 0 20h38z" fill="#fff" /></svg>
      MindMatch
    </span>
  );
}

export default function Shell() {
  const { logout } = useAuth();
  const me = useMe();
  const { theme, toggle } = useTheme();
  const { on, off } = useSocket();
  const { pathname } = useLocation();
  const { data: rooms = [] } = useQuery({ queryKey: ['chats'], queryFn: () => get<ChatRoom[]>('/chat/rooms') });
  const unread = rooms.reduce((sum, r) => sum + r.unread_count, 0);

  useEffect(() => {
    const arrived = (m: Message) => {
      refresh('chats');
      if (document.hidden) showNotification('New message', m.content || 'File');
    };
    on('receive_message', arrived);
    return () => off('receive_message', arrived);
  }, [on, off]);

  // The braces matter: new browsers return a promise here, and React would treat it as a clean-up
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);

  const small = 'grid size-10 place-items-center rounded-[10px] text-white hover:bg-white/15';
  return (
    <div className="md:pl-60">
      <a href="#main" className="sr-only z-50 bg-mark p-3 text-onmark focus:not-sr-only focus:fixed">Skip to content</a>

      {/* Side rail on computers, top bar on phones */}
      <aside className="sticky top-0 z-40 flex items-center justify-between bg-rail px-4 py-2 text-white md:fixed md:inset-y-0 md:left-0 md:w-60 md:flex-col md:items-stretch md:p-4">
        <Link to="/" aria-label="MindMatch home" className="md:px-2 md:py-2"><Logo /></Link>
        <nav aria-label="Main" className="mt-6 hidden flex-1 flex-col gap-1 md:flex">
          {NAV.map(({ to, icon: Icon, label }) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) =>
              `flex min-h-11 items-center gap-3 rounded-[10px] px-3 font-semibold transition ${isActive ? 'bg-mark text-onmark' : 'hover:bg-white/15'}`}>
              <Icon size={20} /> {label}
              {to === '/messages' && unread > 0 && <span className="ml-auto grid h-6 min-w-6 place-items-center rounded-full bg-white px-1.5 text-sm font-bold text-[#2340d9]">{unread}</span>}
            </NavLink>
          ))}
        </nav>
        <div className="flex items-center gap-1 md:flex-wrap md:gap-0.5">
          <Link to="/profile" className="flex items-center gap-3 rounded-[10px] p-1.5 hover:bg-white/15 md:w-full">
            <Avatar person={me} size={34} />
            <span className="hidden md:block"><b className="block truncate leading-tight font-semibold">{me.name}</b><span className="text-sm opacity-85">Your profile</span></span>
          </Link>
          <Link to="/credits" className="hidden min-h-11 items-center gap-1.5 rounded-[10px] px-2 font-semibold hover:bg-white/15 md:flex" title="Credits"><Coins size={20} /> {me.skill_credits}</Link>
          <Notifications />
          <button type="button" onClick={toggle} className={`${small} max-md:hidden`} aria-label={theme === 'light' ? 'Use dark mode' : 'Use light mode'}>{theme === 'light' ? <Moon size={20} /> : <Sun size={20} />}</button>
          <button type="button" onClick={logout} className={`${small} max-md:hidden`} aria-label="Log out"><LogOut size={20} /></button>
        </div>
      </aside>

      <main id="main" className="mx-auto min-h-[calc(100dvh-60px)] max-w-6xl px-4 pt-6 pb-28 md:min-h-dvh md:px-8 md:pt-9 md:pb-12">
        <ErrorBoundary key={pathname.split('/')[1]}><Suspense fallback={<Loading />}><Outlet /></Suspense></ErrorBoundary>
      </main>

      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-6 border-t border-line bg-bg pb-[env(safe-area-inset-bottom)] md:hidden">
        {/* Six fit on a phone; Plan is linked from Today and Together */}
        {NAV.filter(n => n.to !== '/plan').map(({ to, icon: Icon, label }) => (
          <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) =>
            `relative flex min-h-15 flex-col items-center justify-center gap-0.5 text-[0.72rem] font-semibold ${isActive ? 'text-penink' : 'text-soft'}`}>
            <Icon size={21} /> {label}
            {to === '/messages' && unread > 0 && <span className="absolute top-1.5 left-1/2 ml-1.5 grid h-4.5 min-w-4.5 place-items-center rounded-full bg-pen px-1 text-xs font-bold text-white">{unread}</span>}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
