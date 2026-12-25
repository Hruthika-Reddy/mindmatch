import { useQuery } from '@tanstack/react-query';
import { CalendarPlus, Video } from 'lucide-react';
import { useState } from 'react';
import toast from 'react-hot-toast';
import { Link } from 'react-router';
import type { Person, StudySession } from '../types';
import { useCall } from '../components/Calls';
import CreditsDialog from '../components/CreditsDialog';
import ReviewDialog from '../components/ReviewDialog';
import SessionDialog from '../components/SessionDialog';
import TaskList from '../components/TaskList';
import { Button, Empty, Loading, PageHead } from '../components/ui';
import { errorMessage, get, http, refresh } from '../lib/api';
import { dayAndTime } from '../lib/format';

export default function Plan() {
  const call = useCall();
  const [open, setOpen] = useState<{ what: 'new' } | { what: 'review' | 'credits'; person: Person } | null>(null);
  const { data: sessions, isPending } = useQuery({ queryKey: ['sessions'], queryFn: () => get<StudySession[]>('/sessions/') });
  const coming = (sessions ?? []).filter(s => s.status === 'scheduled').sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at));
  const past = (sessions ?? []).filter(s => s.status !== 'scheduled');

  const close = async (s: StudySession, status: 'completed' | 'cancelled') => {
    try {
      await http.put(`/sessions/${s.id}`, { status });
      refresh('sessions');
      if (status === 'completed' && s.partner) setOpen({ what: 'review', person: s.partner });
      else toast.success('Session cancelled. Your partner has been told.');
    } catch (err) { toast.error(errorMessage(err)); }
  };

  return (
    <>
      <PageHead title="Plan" action={<Button onClick={() => setOpen({ what: 'new' })}><CalendarPlus size={18} /> Plan a session</Button>} />
      <div className="grid gap-12 lg:grid-cols-[1.4fr_1fr]">
        <section>
          <h2 className="mb-4">Coming up</h2>
          {isPending ? <Loading /> : coming.length ? (
            <ul className="space-y-4">{coming.map(s => {
              const started = Date.now() >= new Date(s.scheduled_at).getTime() - 15 * 60000;
              return (
                <li key={s.id} className="rounded-xl border border-line bg-raised p-5">
                  <p className="font-semibold text-penink">{dayAndTime(s.scheduled_at)} · {s.duration} min</p>
                  <h3 className="mt-1 text-xl break-words">{s.subject}</h3>
                  {s.partner && <p className="text-soft">with <Link to={`/people/${s.partner.id}`} className="hover:underline">{s.partner.name}</Link></p>}
                  <div className="mt-4 flex flex-wrap gap-2">
                    {s.partner && <Button small look={started ? 'primary' : 'line'} onClick={() => call(s.partner!, 'video')}><Video size={17} /> Call</Button>}
                    {started && <Button small look="line" onClick={() => close(s, 'completed')}>Mark as done</Button>}
                    <Button small look="quiet" onClick={() => close(s, 'cancelled')}>Cancel session</Button>
                  </div>
                </li>
              );
            })}</ul>
          ) : <Empty title="Nothing planned">Pick a partner, a topic and a time. Short sessions are easier to keep.</Empty>}

          {past.length > 0 && <>
            <h2 className="mt-10 mb-2">Earlier</h2>
            <ul className="divide-y divide-line">{past.slice(0, 20).map(s => (
              <li key={s.id} className="flex flex-wrap items-center gap-3 py-3.5">
                <span className="flex-[1_1_220px]"><b className="font-semibold break-words">{s.subject}</b><span className="block text-sm text-soft">{dayAndTime(s.scheduled_at)}{s.partner && ` with ${s.partner.name}`}{s.status === 'cancelled' && ' · Cancelled'}</span></span>
                {s.status === 'completed' && s.partner && <span className="flex gap-1">
                  <Button small look="quiet" onClick={() => setOpen({ what: 'review', person: s.partner! })}>Review</Button>
                  <Button small look="quiet" onClick={() => setOpen({ what: 'credits', person: s.partner! })}>Send credits</Button></span>}
              </li>))}</ul>
          </>}
        </section>
        <section><h2 className="mb-3">Tasks</h2><TaskList showDone /></section>
      </div>
      {open?.what === 'new' && <SessionDialog onClose={() => setOpen(null)} />}
      {open?.what === 'review' && <ReviewDialog person={open.person} onClose={() => setOpen(null)} />}
      {open?.what === 'credits' && <CreditsDialog to={open.person} onClose={() => setOpen(null)} />}
    </>
  );
}
