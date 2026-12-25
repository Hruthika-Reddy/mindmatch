import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { useState } from 'react';
import toast from 'react-hot-toast';
import { Link, useNavigate, useSearchParams } from 'react-router';
import type { Invitation, Partner } from '../types';
import MyPartners from '../components/MyPartners';
import PartnerCard from '../components/PartnerCard';
import { Avatar, Button, Empty, Loading, PageHead, Skill, Tabs } from '../components/ui';
import { useMe } from '../context/AuthContext';
import { connectionsQuery, errorMessage, get, http, refresh } from '../lib/api';
import { firstName } from '../lib/format';

type Show = 'find' | 'invitations' | 'mine';
type Filter = 'fits' | 'teach_me' | 'online' | 'all';

export default function Partners() {
  const [params, setParams] = useSearchParams();
  const show = (params.get('show') ?? 'find') as Show;
  const { data: invitations = [] } = useQuery({ queryKey: ['invitations'], queryFn: () => get<Invitation[]>('/match-requests/incoming') });
  const { data: connections } = useQuery(connectionsQuery);

  return (
    <>
      <PageHead title="Study partners" />
      <Tabs label="Show" value={show} onChange={id => setParams(id === 'find' ? {} : { show: id })} options={[
        { id: 'find', label: 'Find someone' }, { id: 'invitations', label: 'Invitations', count: invitations.length },
        { id: 'mine', label: 'My partners', count: connections?.length }]} />
      <div className="mt-6">
        {show === 'find' && <Find />}
        {show === 'invitations' && <Invitations items={invitations} />}
        {show === 'mine' && <MyPartners />}
      </div>
    </>
  );
}

function Find() {
  const me = useMe();
  const { data, isPending, error } = useQuery({ queryKey: ['partners'], queryFn: () => get<Partner[]>('/matching/partners') });
  const [text, setText] = useState('');
  const [filter, setFilter] = useState<Filter>('fits');
  if (isPending) return <Loading what="Comparing skills" />;
  if (error) return <Empty title="Couldn’t load people">{errorMessage(error)}</Empty>;

  const people = data.filter(p => p.match_status !== 'accepted');
  const fits = people.some(p => p.fit !== 'other');
  const active = filter === 'fits' && !fits ? 'all' : filter;
  const q = text.trim().toLowerCase();
  // Searching looks through everyone, whatever the filter
  const shown = people.filter(p => q
    ? [p.name, p.college, ...p.skills_have, ...p.skills_want].some(s => s.toLowerCase().includes(q))
    : active === 'all' || (active === 'fits' && p.fit !== 'other') || (active === 'teach_me' && p.can_teach_me.length) || (active === 'online' && p.online));

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <label className="relative flex-[1_1_240px]">
          <Search size={18} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-soft" />
          <input type="search" className="field !pl-10" aria-label="Search people" placeholder="Search a skill, name or college" value={text} onChange={e => setText(e.target.value)} />
        </label>
        <select className="field !w-auto" aria-label="Filter" value={active} disabled={!!q} onChange={e => setFilter(e.target.value as Filter)}>
          {fits && <option value="fits">Fits my skills</option>}
          <option value="teach_me">Can teach me</option><option value="online">Online now</option><option value="all">Everyone</option>
        </select>
      </div>
      {!me.skills_want.length && !me.skills_have.length && (
        <p className="mb-5 rounded-xl bg-mark px-5 py-4 text-onmark">Add a skill so we can show who fits you. <Link to="/start" className="font-bold underline">Add skills</Link></p>
      )}
      {shown.length ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{shown.map(p => <PartnerCard key={p.id} p={p} />)}</div>
        : <Empty title={q ? `Nobody matches “${text.trim()}”` : people.length ? 'Nobody here right now' : 'You’re early'}>
          {q ? 'Try a shorter word, or ask your question to everyone on the Ask page.' : people.length ? 'Try another filter.' : 'Invite a classmate to join, and you’ll see them here.'}</Empty>}
    </>
  );
}

function Invitations({ items }: { items: Invitation[] }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState('');
  const respond = async (inv: Invitation, action: 'accept' | 'decline') => {
    setBusy(inv.id);
    let accepted = false;
    try {
      await http.post(`/match-requests/respond/${inv.id}`, { action });
      accepted = action === 'accept';
      if (accepted) toast.success(`You and ${firstName(inv.from_user.name)} can now study together`, { duration: 5000 });
    } catch (err) { toast.error(errorMessage(err)); }
    refresh('invitations', 'connections', 'partners', 'chats');
    setBusy('');
    if (accepted) navigate('/together');
  };
  if (!items.length) return <Empty title="No invitations waiting">When someone wants to study with you, you’ll choose here whether to say yes.</Empty>;
  return (
    <ul className="space-y-4">
      {items.map(inv => {
        const p = inv.from_user;
        return (
          <li key={inv.id} className="rounded-xl border border-line bg-raised p-5">
            <Link to={`/people/${p.id}`} className="flex items-center gap-3 hover:underline"><Avatar person={p} online={p.online} /><h3>{p.name}</h3></Link>
            {inv.note && <blockquote className="mt-4 rounded-lg bg-panel px-4 py-3 break-words">{inv.note}</blockquote>}
            {p.skills_have.length > 0 && <p className="mt-4 flex flex-wrap items-center gap-1.5">Can teach {p.skills_have.slice(0, 5).map(s => <Skill key={s} tone="learn">{s}</Skill>)}</p>}
            <div className="mt-5 flex flex-wrap gap-3">
              <Button busy={busy === inv.id} onClick={() => respond(inv, 'accept')}>Accept</Button>
              <Button look="quiet" disabled={busy === inv.id} onClick={() => respond(inv, 'decline')}>No thanks</Button>
            </div>
            <p className="mt-3 text-sm text-soft">If you say no, {firstName(p.name)} isn’t told.</p>
          </li>
        );
      })}
    </ul>
  );
}
