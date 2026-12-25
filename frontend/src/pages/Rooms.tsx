import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import toast from 'react-hot-toast';
import { Link, useNavigate } from 'react-router';
import type { FocusRoom, LeaderboardRow } from '../types';
import { Avatar, Button, Dialog, Field, Loading, PageHead } from '../components/ui';
import { errorMessage, get, http } from '../lib/api';
import { mmss, phaseAt } from '../lib/focusClock';
import { hours } from '../lib/format';
import { useClock } from '../lib/useClock';

export default function Rooms() {
  const [creating, setCreating] = useState(false);
  const { data: rooms, isPending } = useQuery({ queryKey: ['rooms'], queryFn: () => get<FocusRoom[]>('/focus/rooms'), refetchInterval: 10_000 });
  const { data: leaders = [] } = useQuery({ queryKey: ['leaders'], queryFn: () => get<LeaderboardRow[]>('/focus/leaderboard') });
  const now = useClock();

  return (
    <>
      <PageHead title="Study rooms" action={<Button onClick={() => setCreating(true)}><Plus size={18} /> New room</Button>}>
        Everyone in a room shares one timer: focus together, then take a break together. Chat opens in the breaks.
      </PageHead>
      <div className="grid gap-10 lg:grid-cols-[1fr_280px]">
        {isPending ? <Loading /> : (
          <ul className="grid content-start gap-4 sm:grid-cols-2">
            {rooms?.map(room => {
              const { focusing, left } = phaseAt(room, now);
              return (
                <li key={room.id}>
                  <Link to={`/rooms/${room.id}`} className="flex h-full flex-col rounded-xl border border-line bg-raised p-5 transition hover:border-penink">
                    <div className="flex items-start justify-between gap-3">
                      <h2>{room.name}</h2>
                      <span className={`rounded-md px-2 py-0.5 text-sm font-semibold tabular-nums ${focusing ? 'bg-tint' : 'bg-mark text-onmark'}`}>
                        {focusing ? 'Focus' : 'Break'} {mmss(left)}</span>
                    </div>
                    <p className="mt-1 text-soft">{room.topic || `${room.focus} min focus, ${room.rest} min break`}</p>
                    <div className="mt-5 flex min-h-9 items-center gap-3">
                      <span className="flex -space-x-2">{room.members.slice(0, 6).map(m => <Avatar key={m.id} person={m} size={34} />)}</span>
                      <span className="text-sm text-soft">{room.members.length ? `${room.members.length} studying` : 'Empty right now'}</span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        <section>
          <h2 className="mb-3">Most studied, last 7 days</h2>
          {leaders.length ? (
            <ol className="space-y-1">{leaders.map((r, i) => (
              <li key={r.id} className={`flex items-center gap-3 rounded-lg px-2 py-1.5 ${r.is_me ? 'bg-tint' : ''}`}>
                <span className="w-5 text-right font-display font-bold tabular-nums">{i + 1}</span><Avatar person={r} size={32} />
                <span className="flex-1 truncate">{r.is_me ? 'You' : r.name}</span><span className="text-sm text-soft">{hours(r.minutes)}</span>
              </li>))}</ol>
          ) : <p className="text-soft">Nobody yet this week. One session puts you on top.</p>}
        </section>
      </div>
      {creating && <NewRoom onClose={() => setCreating(false)} />}
    </>
  );
}

function NewRoom({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [rhythm, setRhythm] = useState('25/5');
  const [isPrivate, setPrivate] = useState(false);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const [focus, rest] = rhythm.split('/').map(Number);
    try {
      const { data } = await http.post<FocusRoom>('/focus/rooms', { name, focus, rest, private: isPrivate });
      navigate(`/rooms/${data.id}`);
    } catch (err) {
      toast.error(errorMessage(err));
      setBusy(false);
    }
  };
  return (
    <Dialog title="New room" onClose={onClose}>
      <form onSubmit={submit} className="space-y-5">
        <Field label="Name"><input className="field" required maxLength={60} value={name} onChange={e => setName(e.target.value)} placeholder="GATE evening group" /></Field>
        <Field label="Timer">
          <select className="field" value={rhythm} onChange={e => setRhythm(e.target.value)}>
            <option value="25/5">25 min focus, 5 min break</option><option value="50/10">50 min focus, 10 min break</option>
            <option value="15/5">15 min focus, 5 min break</option><option value="90/20">90 min focus, 20 min break</option>
          </select>
        </Field>
        <label className="flex min-h-11 items-center gap-3"><input type="checkbox" className="size-5 accent-[var(--pen)]" checked={isPrivate} onChange={e => setPrivate(e.target.checked)} />
          <span><b className="font-semibold">Private</b><span className="block text-sm text-soft">Not listed. Study alone, or share the link.</span></span></label>
        <Button type="submit" busy={busy} className="w-full">Open room</Button>
      </form>
    </Dialog>
  );
}
