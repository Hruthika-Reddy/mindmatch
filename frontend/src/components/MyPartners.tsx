import { useQuery } from '@tanstack/react-query';
import { MessageCircle, PenLine, Phone, Video } from 'lucide-react';
import { Link } from 'react-router';
import { connectionsQuery } from '../lib/api';
import { list, shortSkill, timeAgo } from '../lib/format';
import { useCall } from './Calls';
import { Avatar, IconButton, Loading, buttonClass } from './ui';

const TOGETHER = [
  [PenLine, 'Draw on one board', 'Work through a problem on the same page, live.'],
  [Video, 'Talk while you work', 'Voice or video calls stay open beside the board.'],
  [MessageCircle, 'Chat and share files', 'Send notes, photos and questions any time.'],
] as const;

/** Everyone you study with, one tap from studying, chatting or calling */
export default function MyPartners() {
  const call = useCall();
  const { data, isPending } = useQuery(connectionsQuery);
  if (isPending) return <Loading />;
  if (!data?.length) return (
    <div className="rounded-2xl bg-panel p-6 md:p-8">
      <h3 className="!text-xl">With a partner, you can</h3>
      <ul className="mt-5 grid gap-5 sm:grid-cols-3">{TOGETHER.map(([Icon, title, text]) => (
        <li key={title}><Icon className="text-penink" /><b className="mt-2 block font-semibold">{title}</b><span className="text-soft">{text}</span></li>))}</ul>
      <Link to="/partners" className={`${buttonClass()} mt-6`}>Find a partner</Link>
    </div>
  );
  return (
    <ul className="grid gap-4 lg:grid-cols-2">{data.map(({ id, to_user: p }) => (
      <li key={id} className="rounded-xl border border-line bg-raised p-5">
        <Link to={`/people/${p.id}`} className="flex items-center gap-3 hover:underline"><Avatar person={p} size={48} online={p.online} />
          <span><h3 className="truncate">{p.name}</h3><span className="block truncate text-sm text-soft">{p.online ? 'Online now' : `Active ${timeAgo(p.last_seen)}`}{p.skills_have.length > 0 && ` · Teaches ${list(p.skills_have.slice(0, 2).map(shortSkill))}`}</span></span></Link>
        <div className="mt-4 flex items-center gap-1">
          <Link to={`/together/${p.id}`} className={`${buttonClass('mark')} mr-1 flex-1`}><PenLine size={18} /> Study together</Link>
          <Link to={`/messages/${p.id}`} aria-label={`Message ${p.name}`} title="Message" className="grid size-11 place-items-center rounded-[10px] text-soft hover:bg-panel hover:text-ink"><MessageCircle size={21} /></Link>
          <IconButton label={`Voice call ${p.name}`} className="!size-11" onClick={() => call(p, 'audio')}><Phone size={20} /></IconButton>
          <IconButton label={`Video call ${p.name}`} className="!size-11" onClick={() => call(p, 'video')}><Video size={21} /></IconButton>
        </div>
      </li>))}</ul>
  );
}
