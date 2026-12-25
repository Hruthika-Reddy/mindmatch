import { Check, PenLine, Star } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import type { Partner } from '../types';
import { useMe } from '../context/AuthContext';
import { firstName, list, shortSkill, timeAgo } from '../lib/format';
import InviteDialog from './InviteDialog';
import { Avatar, Button, Skill, buttonClass } from './ui';

/** The swap at a glance: your half in yellow, theirs in blue. */
export function SwapStrip({ p }: { p: Pick<Partner, 'name' | 'can_teach_me' | 'i_can_teach' | 'both_learning' | 'skills_have' | 'skills_want'> }) {
  const name = firstName(p.name);
  const { can_teach_me: theirs, i_can_teach: mine } = p;
  if (!theirs.length && !mine.length) {
    return p.both_learning.length
      ? <p className="rounded-lg bg-panel px-4 py-3">You’re both learning <b>{list(p.both_learning.slice(0, 2).map(shortSkill))}</b></p>
      : <div className="flex flex-wrap items-center gap-1.5 text-sm text-soft">
          {p.skills_have.length > 0 && <>Teaches {p.skills_have.slice(0, 2).map(s => <Skill key={s} tone="learn">{s}</Skill>)}</>}
          {p.skills_want.length > 0 && <>{p.skills_have.length ? 'and is learning' : 'Learning'} {p.skills_want.slice(0, 2).map(s => <Skill key={s} tone="teach">{s}</Skill>)}</>}
        </div>;
  }
  return (
    <div className={`grid overflow-hidden rounded-lg ${theirs.length && mine.length ? 'grid-cols-2' : ''}`}>
      {theirs.length > 0 && <div className="bg-tint px-4 py-3"><div className="text-sm opacity-80">{name} teaches you</div><b className="break-words">{list(theirs.slice(0, 2).map(shortSkill))}</b></div>}
      {mine.length > 0 && <div className="bg-mark px-4 py-3 text-onmark"><div className="text-sm opacity-80">You teach {name}</div><b className="break-words">{list(mine.slice(0, 2).map(shortSkill))}</b></div>}
    </div>
  );
}

export default function PartnerCard({ p }: { p: Partner }) {
  const [inviting, setInviting] = useState(false);
  const me = useMe();
  const sameDays = me.availability.filter(d => p.availability.includes(d));
  const facts = [p.college, p.online ? 'Online now' : p.last_seen && `Active ${timeAgo(p.last_seen)}`].filter(Boolean);
  return (
    <article className="flex flex-col gap-4 rounded-xl border border-line bg-raised p-5">
      <Link to={`/people/${p.id}`} className="group flex items-center gap-3">
        <Avatar person={p} size={48} online={p.online} />
        <div className="flex-1">
          <h3 className="truncate group-hover:underline">{p.name}</h3>
          <p className="truncate text-sm text-soft">{facts.join(' · ')}</p>
        </div>
        {p.reputation_score > 0 && <span className="flex items-center gap-1 text-sm font-semibold" title={`Rated ${p.reputation_score} out of 5`}>
          <Star size={15} fill="currentColor" /> {p.reputation_score.toFixed(1)}</span>}
      </Link>
      <SwapStrip p={p} />
      {sameDays.length > 0 && <p className="text-sm text-soft">Both free on {list(sameDays.slice(0, 3))}</p>}
      <div className="mt-auto">
        {p.match_status === 'accepted'
          ? <Link to={`/together/${p.id}`} className={`${buttonClass('mark')} w-full`}><PenLine size={18} /> Study together</Link>
          : p.match_status === 'request_sent'
            ? <p className="flex min-h-11 items-center justify-center gap-2 text-soft"><Check size={18} /> Invitation sent</p>
            : p.match_status === 'request_received'
              ? <Link to="/partners?show=invitations" className={`${buttonClass('mark')} w-full`}>Answer their invitation</Link>
              : <Button className="w-full" onClick={() => setInviting(true)}>Invite to study</Button>}
      </div>
      {inviting && <InviteDialog p={p} onClose={() => setInviting(false)} />}
    </article>
  );
}
