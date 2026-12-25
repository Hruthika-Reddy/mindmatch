import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import type { ChatRoom } from '../types';
import Chat from '../components/Chat';
import { Avatar, Empty, Loading, buttonClass } from '../components/ui';
import { connectionsQuery, get } from '../lib/api';
import { timeAgo } from '../lib/format';

export default function Messages() {
  const { id } = useParams();
  const { data: rooms, isPending } = useQuery({ queryKey: ['chats'], queryFn: () => get<ChatRoom[]>('/chat/rooms') });
  const { data: connections = [] } = useQuery(connectionsQuery);
  const quiet = connections.map(c => c.to_user).filter(p => !rooms?.some(r => r.other_user.id === p.id));
  const row = (active: boolean) => `flex items-center gap-3 rounded-xl px-3 py-3 ${active ? 'bg-tint' : 'hover:bg-panel'}`;

  return (
    <div className="-mt-6 -mb-28 flex h-[calc(100dvh-62px-61px-env(safe-area-inset-bottom))] gap-6 md:-mt-9 md:-mb-12 md:h-dvh">
      <section aria-label="Conversations" className={`w-full flex-col py-6 md:flex md:w-72 md:shrink-0 md:border-r md:border-line md:py-9 md:pr-4 ${id ? 'hidden' : 'flex'}`}>
        <h1 className="mb-4 px-3">Messages</h1>
        <div className="flex-1 overflow-y-auto">
          {isPending && <Loading />}
          {rooms?.map(r => (
            <Link key={r.room_id} to={`/messages/${r.other_user.id}`} className={row(id === r.other_user.id)}>
              <Avatar person={r.other_user} online={r.other_user.online} />
              <span className="flex-1"><span className="flex justify-between gap-2"><b className="truncate font-semibold">{r.other_user.name}</b><span className="shrink-0 text-sm text-soft">{r.last_message && timeAgo(r.last_message_at)}</span></span>
                <span className={`block truncate text-sm ${r.unread_count ? 'font-semibold' : 'text-soft'}`}>{r.last_message || 'Say hello'}</span></span>
              {r.unread_count > 0 && <span aria-label={`${r.unread_count} new`} className="grid h-6 min-w-6 place-items-center rounded-full bg-pen px-1.5 text-sm font-bold text-white">{r.unread_count}</span>}
            </Link>
          ))}
          {quiet.map(p => <Link key={p.id} to={`/messages/${p.id}`} className={row(id === p.id)}><Avatar person={p} online={p.online} /><span><b className="font-semibold">{p.name}</b><span className="block text-sm text-soft">Say hello</span></span></Link>)}
          {!isPending && !rooms?.length && !quiet.length && <Empty title="No conversations yet" action={<Link to="/partners" className={buttonClass()}>Find partners</Link>}>You can message someone once either of you accepts an invitation.</Empty>}
        </div>
      </section>
      {id ? <Chat key={id} id={id} /> : <p className="hidden flex-1 place-items-center text-soft md:grid">Choose a conversation</p>}
    </div>
  );
}
