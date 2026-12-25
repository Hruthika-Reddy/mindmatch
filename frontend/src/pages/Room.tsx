import { useQuery } from '@tanstack/react-query';
import { Bell, BellOff, CloudRain, Link2, Send } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import toast from 'react-hot-toast';
import { Link, useNavigate, useParams } from 'react-router';
import type { FocusRoom, RoomMember, RoomMessage, Task } from '../types';
import TaskList from '../components/TaskList';
import { Avatar, Button, Empty, Loading, buttonClass } from '../components/ui';
import { useMe } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { get, refresh } from '../lib/api';
import { mmss, phaseAt } from '../lib/focusClock';
import { chime, startNoise } from '../lib/sound';
import { useClock } from '../lib/useClock';

export default function Room() {
  const { id = '' } = useParams();
  const { data: room, isPending } = useQuery({ queryKey: ['room', id], queryFn: () => get<FocusRoom>(`/focus/rooms/${id}`), staleTime: Infinity, gcTime: 0 });
  if (isPending) return <Loading what="Opening the room" />;
  if (!room) return <Empty title="This room has closed" action={<Link to="/rooms" className={buttonClass()}>See open rooms</Link>} />;
  return <OpenRoom key={room.id} room={room} />;
}

function OpenRoom({ room }: { room: FocusRoom }) {
  const me = useMe();
  const navigate = useNavigate();
  const { connected, on, off, ask, emit } = useSocket();
  const [offset] = useState(() => new Date(room.server_now).getTime() - Date.now());
  const now = useClock(offset);
  const { focusing, left, progress } = phaseAt(room, now);

  const [members, setMembers] = useState<RoomMember[]>(room.members);
  const [goal, setGoal] = useState('');
  const [seated, setSeated] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sound, setSound] = useState(true);
  const [noise, setNoise] = useState(false);
  const [messages, setMessages] = useState<RoomMessage[]>([]);
  const [text, setText] = useState('');
  const { data: tasks = [] } = useQuery({ queryKey: ['tasks'], queryFn: () => get<Task[]>('/tasks/') });

  useEffect(() => {
    const changed = (d: { room_id: string; members: RoomMember[] }) => { if (d.room_id === room.id) setMembers(d.members); };
    const said = (m: RoomMessage) => setMessages(list => [...list.slice(-99), m]);
    const moved = () => { setSeated(false); toast('You started studying in another tab, so this one stopped.'); };
    on('room_members', changed);
    on('room_message', said);
    on('focus_moved', moved);
    return () => { off('room_members', changed); off('room_message', said); off('focus_moved', moved); };
  }, [on, off, room.id]);

  // Take the seat, and take it again if the connection drops and comes back
  const goalRef = useRef(goal);
  goalRef.current = goal;
  useEffect(() => {
    if (!seated || !connected) return;
    let gone = false;
    ask('join_focus', { room_id: room.id, goal: goalRef.current }).catch(() => false).then(ok => {
      if (gone) return;
      setBusy(false);
      if (!ok) { setSeated(false); toast.error('Couldn’t join the room. Please try again.'); }
    });
    return () => {
      gone = true;
      // Wait for the server to save the time before showing new totals
      ask('leave_focus').catch(() => false).then(() => refresh('stats', 'leaders', 'rooms'));
    };
  }, [seated, connected, room.id, ask]);

  const wasFocusing = useRef(focusing);
  useEffect(() => {
    if (wasFocusing.current !== focusing) {
      wasFocusing.current = focusing;
      if (seated && sound) chime();
      if (focusing) setMessages([]);
    }
  }, [focusing, seated, sound]);

  useEffect(() => { if (noise) return startNoise(); }, [noise]);

  useEffect(() => {
    if (seated) document.title = `${mmss(left)} ${focusing ? 'Focus' : 'Break'}`;
    return () => { document.title = 'MindMatch'; };
  }, [seated, left, focusing]);

  const say = (e: FormEvent) => {
    e.preventDefault();
    if (text.trim()) emit('focus_message', { text });
    setText('');
  };

  const others = members.filter(m => m.id !== me.id);
  const tool = 'inline-flex min-h-11 items-center gap-2 rounded-[10px] px-3 font-semibold';
  const quiet = focusing ? 'hover:bg-white/15' : 'hover:bg-black/10';
  const on_ = focusing ? 'bg-white/20' : 'bg-black/15';

  return (
    <>
      <section className={`flex flex-col rounded-2xl p-6 transition-colors duration-700 md:p-10 ${focusing ? 'bg-rail text-white' : 'bg-mark text-onmark'}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="!text-2xl">{room.name}</h1>
          <div className="flex flex-wrap gap-1">
            <button type="button" className={`${tool} ${noise ? on_ : quiet}`} aria-pressed={noise} onClick={() => setNoise(!noise)}><CloudRain size={19} /> Soft noise</button>
            <button type="button" className={`${tool} ${quiet}`} aria-pressed={sound} onClick={() => setSound(!sound)} aria-label="Sound when focus time starts and ends">{sound ? <Bell size={19} /> : <BellOff size={19} />}</button>
            <button type="button" className={`${tool} ${quiet}`} onClick={() => navigator.clipboard.writeText(location.href).then(() => toast.success('Link copied'), () => toast.error('Couldn’t copy the link'))}><Link2 size={19} /> Copy link</button>
          </div>
        </div>
        <div className="py-8 text-center md:py-12">
          <p className="text-lg font-semibold">{focusing ? 'Focus time' : 'Break time'}</p>
          <p role="timer" className="font-display text-[clamp(4.5rem,19vw,10rem)] leading-none font-bold tabular-nums">{mmss(left)}</p>
          <div className={`mx-auto mt-6 h-2.5 max-w-lg overflow-hidden rounded-full ${focusing ? 'bg-white/25' : 'bg-black/15'}`}>
            <div className={`h-full rounded-full ${focusing ? 'bg-mark' : 'bg-[#14162b]'}`} style={{ width: `${progress * 100}%` }} /></div>
        </div>
        {seated ? (
          <div className="text-center">
            <p>{!focusing ? 'Stretch, drink some water, say hello.' : goal ? <>You’re working on <b>{goal}</b></> : 'You’re in. Your study time is being counted.'}</p>
            <button type="button" onClick={() => { setSeated(false); setNoise(false); navigate('/rooms'); }}
              className={`mt-4 min-h-11 rounded-[10px] border-2 border-current px-5 font-semibold ${quiet}`}>Finish and leave</button>
          </div>
        ) : (
          <form className="mx-auto flex w-full max-w-lg flex-wrap gap-3" onSubmit={e => { e.preventDefault(); setBusy(true); setSeated(true); }}>
            <input className="field flex-[1_1_220px]" aria-label="What are you working on?" placeholder="What are you working on? (optional)" maxLength={100} list="open-tasks" value={goal} onChange={e => setGoal(e.target.value)} />
            <datalist id="open-tasks">{tasks.filter(t => !t.done).map(t => <option key={t.id} value={t.title} />)}</datalist>
            <button type="submit" disabled={busy || !connected} className={`min-h-[46px] flex-auto rounded-[10px] px-6 font-semibold ${focusing ? 'bg-mark text-onmark' : 'bg-[#14162b] text-white'}`}>{connected ? 'Take a seat' : 'Connecting…'}</button>
          </form>
        )}
      </section>

      <div className="mt-9 grid gap-10 md:grid-cols-2">
        <section>
          <h2 className="mb-4">{members.length ? `In the room (${members.length})` : 'Nobody here yet'}</h2>
          {members.length ? <ul className="space-y-3">{[...members.filter(m => m.id === me.id), ...others].map(m => (
            <li key={m.id} className="flex items-center gap-3"><Avatar person={m} size={40} />
              <div><b className="font-semibold">{m.id === me.id ? 'You' : <Link to={`/people/${m.id}`} className="hover:underline">{m.name}</Link>}</b><p className="text-sm break-words text-soft">{m.goal || 'Studying quietly'}</p></div></li>))}</ul>
            : <p className="text-soft">Take the first seat. Others can see the room is open and join you.</p>}

          <h2 className="mt-9 mb-2">Break chat</h2>
          {focusing || !seated ? <p className="text-soft">{seated ? `Opens in ${mmss(left)}, when the break starts.` : 'Open to people in the room, during breaks.'}</p> : <>
            <ul aria-live="polite" className="max-h-60 space-y-1.5 overflow-y-auto">{messages.map(m => <li key={m.id} className="break-words"><b className="font-semibold">{m.user_id === me.id ? 'You' : m.name}</b> {m.text}</li>)}</ul>
            <form onSubmit={say} className="mt-3 flex gap-2"><input className="field" aria-label="Message to the room" placeholder="Say something" maxLength={300} value={text} onChange={e => setText(e.target.value)} />
              <Button type="submit" aria-label="Send" className="!px-4"><Send size={18} /></Button></form></>}
        </section>
        <section><h2 className="mb-3">Your tasks</h2><TaskList /></section>
      </div>
    </>
  );
}
