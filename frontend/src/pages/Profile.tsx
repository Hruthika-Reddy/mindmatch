import { useQuery } from '@tanstack/react-query';
import { Camera, Coins, LogOut, Moon, Star, Sun } from 'lucide-react';
import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import toast from 'react-hot-toast';
import { Link } from 'react-router';
import type { Level, Person, User } from '../types';
import SkillPicker, { POPULAR_LEARN, POPULAR_TEACH } from '../components/SkillPicker';
import { Avatar, Button, Field } from '../components/ui';
import { useAuth, useMe } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { errorMessage, get, http, refresh } from '../lib/api';
import { DAYS, hours } from '../lib/format';
import { statsQuery } from './Today';

/** Shrink a photo to a 256px square, so profiles stay small and load fast */
async function toAvatar(file: File): Promise<string> {
  const image = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const side = Math.min(image.width, image.height);
  canvas.getContext('2d')!.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, 256, 256);
  return canvas.toDataURL('image/jpeg', 0.85);
}

export default function Profile() {
  const { saveProfile, logout } = useAuth();
  const { theme, toggle } = useTheme();
  const me = useMe();
  const { data: stats } = useQuery(statsQuery);
  const { data: blocked = [] } = useQuery({ queryKey: ['blocked'], queryFn: () => get<Person[]>('/safety/blocked') });
  const [about, setAbout] = useState({ name: me.name, college: me.college, bio: me.bio });
  const photo = useRef<HTMLInputElement>(null);

  // Skills, days and choices save as soon as they change; text waits for the button
  const save = async (changes: Partial<User>, message = 'Saved') => {
    try {
      await saveProfile(changes);
      refresh('partners', 'stats');
      toast.success(message, { id: 'saved' });
    } catch (err) { toast.error(errorMessage(err)); }
  };
  const pickPhoto = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.target, file = input.files?.[0];
    if (!file) return;
    try { await save({ avatar: await toAvatar(file) }, 'Photo updated'); } catch { toast.error('That file isn’t a photo we can read'); }
    input.value = '';
  };
  const unblock = async (p: Person) => {
    try { await http.delete(`/safety/block/${p.id}`); refresh('blocked', 'partners'); } catch (err) { toast.error(errorMessage(err)); }
  };
  const changed = about.name !== me.name || about.college !== me.college || about.bio !== me.bio;
  const facts: [string, string][] = [
    [hours(stats?.total_minutes ?? 0), 'studied'], [String(me.total_sessions), me.total_sessions === 1 ? 'session' : 'sessions'],
    [String(stats?.answers_accepted ?? 0), 'accepted answers'], [me.reputation_score ? me.reputation_score.toFixed(1) : '–', 'rating']];

  return (
    <div className="max-w-3xl">
      <header className="flex flex-wrap items-center gap-5">
        <button type="button" onClick={() => photo.current?.click()} aria-label="Change photo" className="relative rounded-full">
          <Avatar person={me} size={88} /><span className="absolute -right-1 -bottom-1 grid size-9 place-items-center rounded-full bg-ink text-bg"><Camera size={17} /></span></button>
        <input ref={photo} type="file" accept="image/*" hidden onChange={pickPhoto} />
        <div className="flex-1"><h1 className="break-words">{me.name}</h1><p className="truncate text-soft">{me.email || me.phone}</p>
          {me.mentor_tag && <p className="flex items-center gap-1.5 font-semibold"><Star size={16} fill="currentColor" /> Top-rated teacher</p>}</div>
      </header>
      <dl className="mt-7 grid grid-cols-2 gap-x-6 gap-y-4 border-y border-line py-5 sm:grid-cols-4">
        {facts.map(([value, label]) => <div key={label} className="flex flex-col-reverse"><dt className="text-sm text-soft">{label}</dt><dd className="font-display text-2xl font-bold">{value}</dd></div>)}</dl>

      <section className="mt-9"><h2 className="mb-3">I can teach</h2>
        <SkillPicker tone="teach" label="Skills I can teach" placeholder="Type a subject, exam or skill" value={me.skills_have} onChange={v => save({ skills_have: v })} popular={me.skills_have.length ? [] : POPULAR_TEACH} max={12} /></section>
      <section className="mt-8"><h2 className="mb-3">I want to learn</h2>
        <SkillPicker tone="learn" label="Skills I want to learn" placeholder="Type a subject, exam or skill" value={me.skills_want} onChange={v => save({ skills_want: v })} popular={me.skills_want.length ? [] : POPULAR_LEARN} max={12} /></section>
      <section className="mt-8"><h2 className="mb-3">Days I’m usually free</h2>
        <div className="flex flex-wrap gap-2">{DAYS.map(d => {
          const on = me.availability.includes(d);
          return <button key={d} type="button" aria-pressed={on} onClick={() => save({ availability: DAYS.filter(x => x === d ? !on : me.availability.includes(x)) })}
            className={`min-h-11 rounded-[10px] px-4 font-semibold ${on ? 'bg-ink text-bg' : 'bg-panel text-soft hover:text-ink'}`}>{d.slice(0, 3)}</button>;
        })}</div></section>
      <div className="mt-8 grid gap-5 sm:grid-cols-2">
        <Field label="My level"><select className="field" value={me.preparation_level} onChange={e => save({ preparation_level: e.target.value as Level })}>
          <option value="Beginner">Just starting</option><option value="Intermediate">Know the basics</option><option value="Advanced">Advanced</option></select></Field>
        <Field label="Weekly study goal"><select className="field" value={me.weekly_goal} onChange={e => save({ weekly_goal: Number(e.target.value) })}>
          {[...new Set([60, 120, 300, 600, 900, 1500, me.weekly_goal])].sort((a, b) => a - b).map(m => <option key={m} value={m}>{hours(m)}</option>)}</select></Field>
      </div>

      <form className="mt-10 space-y-5 border-t border-line pt-8" onSubmit={(e: FormEvent) => { e.preventDefault(); save(about); }}>
        <h2>About me</h2>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Name"><input className="field" required maxLength={100} value={about.name} onChange={e => setAbout({ ...about, name: e.target.value })} /></Field>
          <Field label="School or college"><input className="field" maxLength={200} value={about.college} onChange={e => setAbout({ ...about, college: e.target.value })} /></Field></div>
        <Field label="A few words about you"><textarea className="field" rows={3} maxLength={2000} value={about.bio} onChange={e => setAbout({ ...about, bio: e.target.value })} placeholder="What are you working towards?" /></Field>
        <Button type="submit" disabled={!changed}>Save</Button>
      </form>

      {blocked.length > 0 && <section className="mt-10 border-t border-line pt-8"><h2 className="mb-2">Blocked people</h2>
        <ul>{blocked.map(p => <li key={p.id} className="flex items-center gap-3 py-2"><Avatar person={p} size={36} /><span className="flex-1">{p.name}</span><Button look="line" small onClick={() => unblock(p)}>Unblock</Button></li>)}</ul></section>}

      <div className="mt-10 flex flex-wrap gap-2 border-t border-line pt-6 md:hidden">
        <Link to="/credits" className="inline-flex min-h-11 items-center gap-2 rounded-[10px] px-4 font-semibold text-soft"><Coins size={18} /> {me.skill_credits} credits</Link>
        <Button look="quiet" onClick={toggle}>{theme === 'light' ? <Moon size={18} /> : <Sun size={18} />} {theme === 'light' ? 'Dark mode' : 'Light mode'}</Button>
        <Button look="quiet" onClick={logout}><LogOut size={18} /> Log out</Button>
      </div>
    </div>
  );
}
