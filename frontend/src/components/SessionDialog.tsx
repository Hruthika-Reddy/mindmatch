import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import toast from 'react-hot-toast';
import { Link } from 'react-router';
import type { Connection } from '../types';
import { errorMessage, get, http, refresh } from '../lib/api';
import { localDate } from '../lib/format';
import { Button, Dialog, Empty, Field, Loading, buttonClass } from './ui';

export default function SessionDialog({ partnerId = '', onClose }: { partnerId?: string; onClose: () => void }) {
  const { data: people, isPending } = useQuery({
    queryKey: ['connections'], queryFn: () => get<Connection[]>('/match-requests/accepted'),
  });
  const [partner, setPartner] = useState(partnerId);
  const [subject, setSubject] = useState('');
  const [day, setDay] = useState(() => localDate(new Date(Date.now() + 86400000)));
  const [time, setTime] = useState('18:00');
  const [duration, setDuration] = useState(45);
  const [busy, setBusy] = useState(false);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const when = new Date(`${day}T${time}`);
    if (when.getTime() < Date.now()) return void toast.error('Pick a time in the future');
    setBusy(true);
    try {
      await http.post('/sessions/', { partner_id: partner, subject, scheduled_at: when.toISOString(), duration });
      refresh('sessions');
      toast.success('Session planned. Your partner has been told.');
      onClose();
    } catch (err) {
      toast.error(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Dialog title="Plan a session" onClose={onClose}>
      {isPending ? <Loading /> : !people?.length ? (
        <Empty title="You need a study partner first" action={<Link to="/partners" className={buttonClass()}>Find partners</Link>}>
          Once someone accepts your invitation, you can plan sessions with them.
        </Empty>
      ) : (
        <form onSubmit={save} className="space-y-4">
          <Field label="With">
            <select className="field" required value={partner} onChange={e => setPartner(e.target.value)}>
              <option value="" disabled>Choose a partner</option>
              {people.map(c => <option key={c.id} value={c.to_user.id}>{c.to_user.name}</option>)}
            </select>
          </Field>
          <Field label="What will you work on?">
            <input className="field" required maxLength={200} value={subject} onChange={e => setSubject(e.target.value)} placeholder="Python functions" />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Day"><input type="date" className="field" required min={localDate()} value={day} onChange={e => setDay(e.target.value)} /></Field>
            <Field label="Time"><input type="time" className="field" required value={time} onChange={e => setTime(e.target.value)} /></Field>
          </div>
          <Field label="How long?">
            <select className="field" value={duration} onChange={e => setDuration(Number(e.target.value))}>
              {[25, 45, 60, 90, 120].map(m => <option key={m} value={m}>{m} minutes</option>)}
            </select>
          </Field>
          <Button type="submit" busy={busy} className="w-full">Plan session</Button>
        </form>
      )}
    </Dialog>
  );
}
