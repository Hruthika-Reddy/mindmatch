import { ArrowLeftRight } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import toast from 'react-hot-toast';
import type { Partner, Space } from '../types';
import { useMe } from '../context/AuthContext';
import { errorMessage, http, refresh } from '../lib/api';
import { mmss } from '../lib/focusClock';
import { firstName, shortSkill } from '../lib/format';
import { chime } from '../lib/sound';
import { turnAt } from '../lib/swapClock';
import { useClock } from '../lib/useClock';
import { Button, Dialog, Field } from './ui';

/** Splits the time evenly: first one teaches, then the other. The learner then says what they learned. */
export default function SwapBar({ partner, space }: { partner: Pick<Partner, 'id' | 'name'> & Partial<Partner>; space: Space }) {
  const me = useMe();
  const name = firstName(partner.name);
  const { swap } = space;
  const [setup, setSetup] = useState(false);
  const [offset, setOffset] = useState(0);
  useEffect(() => setOffset(new Date(space.server_now).getTime() - Date.now()), [space.server_now]);
  const now = useClock(offset);
  const turn = swap && turnAt(swap, now);

  const last = useRef<string>(undefined);
  const key = swap && turn ? `${swap.id}:${turn.index}` : '';
  useEffect(() => {
    if (last.current && key && last.current !== key && last.current.split(':')[0] === key.split(':')[0] && turn!.index <= swap!.turns.length) chime();
    last.current = key;
  }, [key]);

  const end = async () => {
    try { await http.delete(`/together/${partner.id}/swap`); refresh('space'); } catch (err) { toast.error(errorMessage(err)); }
  };

  if (!swap || !turn) return (
    <section className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-xl bg-panel px-5 py-4">
      <ArrowLeftRight className="shrink-0 text-penink" />
      <p className="flex-[1_1_260px]"><b className="font-semibold">Split the time fairly.</b> You teach for a while, then {name} teaches you for just as long.</p>
      <Button look="mark" onClick={() => setSetup(true)}>Start a swap</Button>
      {setup && <SwapSetup partner={partner} onClose={() => setSetup(false)} />}
    </section>
  );

  const learned = swap.turns.find(t => t.teacher !== me.id);
  const learnedAt = learned ? swap.turns.indexOf(learned) : -1;
  const askLesson = learned && turn.index > learnedAt && !space.lessons.some(l => l.swap_id === swap.id && l.by === me.id);
  const current = swap.turns[turn.index];

  return (
    <section aria-label="Swap" className="overflow-hidden rounded-xl border border-line">
      <div className="relative grid" style={{ gridTemplateColumns: `repeat(${swap.turns.length}, 1fr)` }}>
        {swap.turns.map((t, i) => (
          <div key={i} className={`px-4 py-3 ${t.teacher === me.id ? 'bg-mark text-onmark' : 'bg-tint'} ${!turn.over && i !== turn.index ? 'opacity-55' : ''}`}>
            <span className="text-sm">{t.teacher === me.id ? `You teach ${name}` : `${name} teaches you`}{i < turn.index && ' · done'}</span>
            <b className="block truncate">{shortSkill(t.skill)}</b>
          </div>
        ))}
        <div className="absolute bottom-0 left-0 h-1.5 bg-pen" style={{ width: `${turn.progress * 100}%` }} />
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 bg-raised px-4 py-3">
        {turn.over ? <b className="flex-1 font-semibold">Swap finished. Nice work, both of you.</b> : <>
          <span role="timer" className="font-display text-3xl font-bold tabular-nums">{mmss(turn.left)}</span>
          <span className="flex-1 text-soft">{current.teacher === me.id ? 'Your turn to teach' : 'Your turn to learn'}</span></>}
        <Button look={turn.over ? 'line' : 'quiet'} small onClick={end}>{turn.over ? 'Close' : 'End swap'}</Button>
      </div>
      {askLesson && <TeachBack partnerId={partner.id} name={name} skill={learned.skill} swapId={swap.id} />}
    </section>
  );
}

function TeachBack({ partnerId, name, skill, swapId }: { partnerId: string; name: string; skill: string; swapId: string }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await http.post(`/together/${partnerId}/lessons`, { text, skill, swap_id: swapId });
      refresh('space');
      toast.success(`${name} can now check it`);
    } catch (err) { toast.error(errorMessage(err)); setBusy(false); }
  };
  return (
    <form onSubmit={save} className="flex flex-wrap items-end gap-3 border-t border-line bg-raised px-4 py-4">
      <div className="flex-[1_1_260px]"><Field label="Explain what you just learned, in your own words" hint={`${name} checks that you’ve got it right.`}>
        <textarea className="field" rows={2} required maxLength={1000} value={text} onChange={e => setText(e.target.value)} /></Field></div>
      <Button type="submit" busy={busy}>Save</Button>
    </form>
  );
}

function SwapSetup({ partner, onClose }: { partner: Pick<Partner, 'id' | 'name'> & Partial<Partner>; onClose: () => void }) {
  const name = firstName(partner.name);
  const [form, setForm] = useState({ i_teach: partner.i_can_teach?.[0] ?? '', they_teach: partner.can_teach_me?.[0] ?? '', minutes: 25, me_first: true });
  const [busy, setBusy] = useState(false);
  const set = (changes: Partial<typeof form>) => setForm(f => ({ ...f, ...changes }));
  const both = form.i_teach.trim() && form.they_teach.trim();
  const start = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await http.post(`/together/${partner.id}/swap`, form);
      refresh('space');
      onClose();
    } catch (err) { toast.error(errorMessage(err)); setBusy(false); }
  };
  return (
    <Dialog title="Start a swap" onClose={onClose}>
      <form onSubmit={start} className="space-y-5">
        <Field label={`You teach ${name}`}><input className="field" maxLength={100} value={form.i_teach} onChange={e => set({ i_teach: e.target.value })} placeholder="Python loops" /></Field>
        <Field label={`${name} teaches you`} hint="Only one of you teaching today? Leave the other empty."><input className="field" maxLength={100} value={form.they_teach} onChange={e => set({ they_teach: e.target.value })} placeholder="Guitar chords" /></Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label={both ? 'Time each' : 'Time'}><select className="field" value={form.minutes} onChange={e => set({ minutes: Number(e.target.value) })}>
            {[10, 15, 25, 45, 60].map(m => <option key={m} value={m}>{m} minutes</option>)}</select></Field>
          {both && <Field label="Who teaches first?"><select className="field" value={form.me_first ? 'me' : 'them'} onChange={e => set({ me_first: e.target.value === 'me' })}>
            <option value="me">You</option><option value="them">{name}</option></select></Field>}
        </div>
        <Button type="submit" busy={busy} disabled={!form.i_teach.trim() && !form.they_teach.trim()} className="w-full">Start</Button>
      </form>
    </Dialog>
  );
}
