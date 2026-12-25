import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Check, Phone, Video } from 'lucide-react';
import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Link, useParams } from 'react-router';
import type { Lesson, Partner, Space } from '../types';
import Board from '../components/Board';
import { useCall } from '../components/Calls';
import Chat from '../components/Chat';
import Flashcards from '../components/Flashcards';
import SwapBar from '../components/SwapBar';
import { Avatar, Button, Empty, Loading, Tabs, buttonClass } from '../components/ui';
import { useMe } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { connectionsQuery, errorMessage, get, http, refresh } from '../lib/api';
import { firstName, shortSkill, timeAgo } from '../lib/format';

/** One place for two partners: board, call, chat, a fair-split timer and flashcards */
export default function SpacePage() {
  const { id = '' } = useParams();
  const { data: connections, isPending } = useQuery(connectionsQuery);
  const { data: space, isPending: loading, error } = useQuery({ queryKey: ['space', id], queryFn: () => get<Space>(`/together/${id}`), staleTime: 0 });
  const { data: partners = [], isPending: matching } = useQuery({ queryKey: ['partners'], queryFn: () => get<Partner[]>('/matching/partners') });
  const person = connections?.find(c => c.to_user.id === id)?.to_user;
  if (isPending || (person && (loading || matching))) return <Loading what="Opening your study space" />;
  if (!person) return <Empty title="You’re not partners yet" action={<Link to="/partners" className={buttonClass()}>Find partners</Link>}>You can study together once one of you accepts the other’s invitation.</Empty>;
  if (!space) return <Empty title="Couldn’t open the study space">{errorMessage(error)}</Empty>;
  return <OpenSpace key={id} person={partners.find(p => p.id === id) ?? person} space={space} />;
}

function OpenSpace({ person, space }: { person: Pick<Partner, 'id' | 'name' | 'avatar'> & Partial<Partner>; space: Space }) {
  const { id } = person;
  const name = firstName(person.name);
  const call = useCall();
  const { connected, on, off, ask } = useSocket();
  const [here, setHere] = useState(false);
  const [asked, setAsked] = useState(false);
  const [tab, setTab] = useState<'chat' | 'cards' | 'learned'>('chat');

  useEffect(() => {
    if (!connected) return;
    const arrived = (d: { here: string[] }) => setHere(d.here.includes(id));
    const changed = () => refresh('space');
    on('space_here', arrived);
    on('space_changed', changed);
    // Load again after joining, in case something was drawn in between
    ask('join_space', { partner_id: id }).catch(() => false).then(ok => { if (ok) refresh('space'); });
    return () => {
      off('space_here', arrived);
      off('space_changed', changed);
      ask('leave_space').catch(() => {});
      setHere(false);
    };
  }, [connected, id, on, off, ask]);
  useEffect(() => { if (here) setAsked(false); }, [here]);

  const knock = async () => {
    try { await http.post(`/together/${id}/knock`); setAsked(true); } catch (err) { toast.error(errorMessage(err)); }
  };

  return (
    <div className="xl:-mx-4">
      <header className="mb-4 flex flex-wrap items-center gap-3">
        <Link to="/together" aria-label="All partners" className="grid size-10 place-items-center rounded-[10px] text-soft hover:bg-panel"><ArrowLeft size={21} /></Link>
        <Avatar person={person} online={here} />
        <div className="flex-[1_1_150px]"><h1 className="truncate !text-2xl">You and {name}</h1>
          <p role="status" className="text-sm text-soft">{here ? `${name} is here with you` : `${name} isn’t here yet`}</p></div>
        {!here && <Button look="mark" small disabled={asked} onClick={knock}>{asked ? <><Check size={16} /> Asked</> : `Ask ${name} to join`}</Button>}
        <Button look="line" small onClick={() => call(person, 'audio')}><Phone size={17} /> Voice</Button>
        <Button small onClick={() => call(person, 'video')}><Video size={17} /> Video</Button>
      </header>
      <SwapBar partner={person} space={space} />
      <div className="mt-5 grid gap-6 lg:grid-cols-[1fr_310px]">
        <Board partnerId={id} strokes={space.strokes} partnerName={name} />
        <aside>
          <Tabs label="Beside the board" value={tab} onChange={setTab} options={[{ id: 'chat', label: 'Chat' }, { id: 'cards', label: 'Cards', count: space.cards.length }, { id: 'learned', label: 'Learned' }]} />
          <div className="mt-4">
            {tab === 'chat' && <div className="flex h-[min(560px,60dvh)] flex-col"><Chat id={id} compact /></div>}
            {tab === 'cards' && <Flashcards partnerId={id} cards={space.cards} />}
            {tab === 'learned' && <Lessons partnerId={id} name={name} lessons={space.lessons} />}
          </div>
        </aside>
      </div>
    </div>
  );
}

function Lessons({ partnerId, name, lessons }: { partnerId: string; name: string; lessons: Lesson[] }) {
  const me = useMe();
  const confirm = async (l: Lesson) => {
    try { await http.post(`/together/${partnerId}/lessons/${l.id}/confirm`); refresh('space'); } catch (err) { toast.error(errorMessage(err)); }
  };
  if (!lessons.length) return <p className="text-soft">After each swap, the learner explains the idea in their own words and the teacher checks it. It all builds up here.</p>;
  return (
    <ul className="space-y-3">{lessons.map(l => {
      const mine = l.by === me.id;
      return (
        <li key={l.id} className={`rounded-xl px-4 py-3 ${mine ? 'bg-tint' : 'bg-mark text-onmark'}`}>
          <p className="text-sm">{mine ? `${name} taught you` : `You taught ${name}`} {l.skill && <b>{shortSkill(l.skill)}</b>} · {timeAgo(l.created_at)}</p>
          <p className="mt-1 break-words whitespace-pre-wrap">{l.text}</p>
          {l.confirmed ? <p className="mt-2 flex items-center gap-1.5 text-sm font-semibold"><Check size={16} /> {mine ? `${name} says that’s right` : 'You said that’s right'}</p>
            : mine ? <p className="mt-2 text-sm opacity-80">Waiting for {name} to check</p>
              : <Button look="line" small className="mt-3" onClick={() => confirm(l)}>That’s right</Button>}
        </li>
      );
    })}</ul>
  );
}
