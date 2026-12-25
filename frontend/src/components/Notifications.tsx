import { useQuery } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import type { AppNotification } from '../types';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { get, http, refresh } from '../lib/api';
import { showNotification } from '../lib/browserNotification';
import { timeAgo } from '../lib/format';

function linkFor({ type, meta }: AppNotification) {
  if (meta.question_id) return `/ask/${meta.question_id}`;
  if (type === 'match_request') return '/partners?show=invitations';
  if (type === 'match_response') return `/together/${meta.to_id}`;
  if (type === 'space') return `/together/${meta.from_id}`;
  if (type === 'missed_call') return `/messages/${meta.caller_id}`;
  if (type === 'credits_request') return `/messages/${meta.requester_id}`;
  if (type === 'credits_received') return '/credits';
  if (type === 'session') return '/plan';
  return '/';
}

export default function Notifications() {
  const { on, off } = useSocket();
  const { reloadUser } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const { data = [] } = useQuery({ queryKey: ['notifications'], queryFn: () => get<AppNotification[]>('/notifications/') });
  // Messages show in the Messages tab instead
  const items = data.filter(n => n.type !== 'message');
  const unread = items.filter(n => !n.read).length;

  useEffect(() => {
    const arrived = (n: AppNotification) => {
      refresh('notifications', 'partners', 'invitations', 'connections', 'sessions', 'questions', 'question', 'transactions');
      if (n.type === 'credits_received' || n.type === 'answer_accepted') reloadUser().catch(() => {});
      if (document.hidden) showNotification(n.title, n.message);
    };
    on('new_notification', arrived);
    return () => off('new_notification', arrived);
  }, [on, off]);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [open]);

  const markRead = (id?: string) =>
    http.post('/notifications/mark-read', { notification_id: id ?? null }).then(() => refresh('notifications')).catch(() => {});

  return (
    <div ref={box} className="relative">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
        aria-label={unread ? `Notifications, ${unread} new` : 'Notifications'}
        className="relative grid size-11 md:size-10 place-items-center rounded-[10px] text-white hover:bg-white/15">
        <Bell size={21} />
        {unread > 0 && <span className="absolute top-1 right-1 grid h-5 min-w-5 place-items-center rounded-full bg-mark px-1 text-xs font-bold text-onmark">{unread}</span>}
      </button>
      {open && (
        <div className="fixed inset-x-3 top-16 z-50 max-h-[70dvh] overflow-y-auto rounded-xl border border-line bg-raised p-2 text-ink shadow-2xl md:absolute md:inset-x-auto md:top-0 md:left-14 md:w-90">
          <div className="flex items-center justify-between px-3 py-2">
            <h3>Notifications</h3>
            {unread > 0 && <button type="button" className="text-sm font-semibold text-penink" onClick={() => markRead()}>Mark all as read</button>}
          </div>
          {items.map(n => (
            <button key={n.id} type="button" className="flex w-full gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-panel"
              onClick={() => { setOpen(false); if (!n.read) markRead(n.id); navigate(linkFor(n)); }}>
              <span className={`mt-2 size-2 shrink-0 rounded-full ${n.read ? '' : 'bg-penink'}`} />
              <span className="flex-1"><b className="font-semibold">{n.title}</b>
                <span className="block text-sm break-words text-soft">{n.message}</span>
                <span className="text-sm text-soft">{timeAgo(n.created_at)}</span></span>
            </button>
          ))}
          {!items.length && <p className="px-3 py-6 text-center text-soft">Nothing yet</p>}
        </div>
      )}
    </div>
  );
}
