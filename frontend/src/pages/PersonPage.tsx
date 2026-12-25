import { useQuery } from '@tanstack/react-query';
import { MessageCircle, PenLine, Star } from 'lucide-react';
import { useState } from 'react';
import toast from 'react-hot-toast';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import type { Partner, PublicUser, Review, StudySession } from '../types';
import InviteDialog from '../components/InviteDialog';
import { SwapStrip } from '../components/PartnerCard';
import ReviewDialog from '../components/ReviewDialog';
import { Avatar, Button, Dialog, Empty, Field, Loading, Skill, buttonClass } from '../components/ui';
import { useMe } from '../context/AuthContext';
import { errorMessage, get, http, refresh } from '../lib/api';
import { firstName, list, timeAgo } from '../lib/format';

export default function PersonPage() {
  const { id = '' } = useParams();
  const me = useMe();
  const navigate = useNavigate();
  const [open, setOpen] = useState<'invite' | 'review' | 'report' | 'block' | 'remove' | null>(null);
  const { data: person, isPending } = useQuery({ queryKey: ['person', id], queryFn: () => get<PublicUser>(`/users/${id}`) });
  const { data: reviews = [] } = useQuery({ queryKey: ['reviews', id], queryFn: () => get<Review[]>(`/users/${id}/reviews`) });
  const { data: partners = [] } = useQuery({ queryKey: ['partners'], queryFn: () => get<Partner[]>('/matching/partners') });
  const { data: sessions = [] } = useQuery({ queryKey: ['sessions'], queryFn: () => get<StudySession[]>('/sessions/') });
  // The match score list covers the closest people; anyone else gets an empty comparison
  const p: Partner | undefined = partners.find(x => x.id === id)
    ?? (person && { ...person, match_score: 0, match_status: null, fit: 'other', can_teach_me: [], i_can_teach: [], both_learning: [] });

  if (id === me.id) return <Navigate to="/profile" replace />;
  if (isPending) return <Loading />;
  if (!person || !p) return <Empty title="This person isn’t here any more" action={<Link to="/partners" className={buttonClass()}>Find partners</Link>} />;

  const name = firstName(person.name);
  const studied = sessions.some(s => s.status === 'completed' && s.partner?.id === id);

  const act = async (run: () => Promise<unknown>, message: string, leave = false) => {
    try {
      await run();
      toast.success(message);
      setOpen(null);
      refresh('partners', 'connections', 'chats', 'blocked');
      if (leave) navigate('/partners');
    } catch (err) { toast.error(errorMessage(err)); }
  };

  return (
    <div className="max-w-3xl">
      <header className="flex flex-wrap items-center gap-5">
        <Avatar person={person} size={84} online={person.online} />
        <div className="flex-[1_1_240px]">
          <h1>{person.name}</h1>
          <p className="text-soft">{[person.college, person.mentor_tag && 'Top-rated teacher', person.online ? 'Online now' : `Active ${timeAgo(person.last_seen)}`].filter(Boolean).join(' · ')}</p>
        </div>
        {p.match_status === 'accepted' ? <div className="flex flex-wrap gap-2"><Link to={`/together/${id}`} className={buttonClass('mark')}><PenLine size={18} /> Study together</Link>
            <Link to={`/messages/${id}`} className={buttonClass('line')}><MessageCircle size={18} /> Message</Link></div>
          : p.match_status === 'request_received' ? <Link to="/partners?show=invitations" className={buttonClass('mark')}>Answer their invitation</Link>
            : p.match_status === 'request_sent' ? <Button look="line" onClick={() => act(() => http.delete(`/match-requests/${id}`), 'Invitation cancelled')}>Cancel invitation</Button>
              : <Button onClick={() => setOpen('invite')}>Invite to study</Button>}
      </header>
      {person.bio && <p className="mt-6 text-lg whitespace-pre-line">{person.bio}</p>}
      {(p.can_teach_me.length > 0 || p.i_can_teach.length > 0 || p.both_learning.length > 0) && <div className="mt-6"><SwapStrip p={p} /></div>}

      <div className="mt-8 grid gap-8 sm:grid-cols-2">
        <section><h2 className="mb-3">Can teach</h2>
          {person.skills_have.length ? <div className="flex flex-wrap gap-2">{person.skills_have.map(s => <Skill key={s} tone="learn">{s}</Skill>)}</div> : <p className="text-soft">Nothing listed yet</p>}</section>
        <section><h2 className="mb-3">Wants to learn</h2>
          {person.skills_want.length ? <div className="flex flex-wrap gap-2">{person.skills_want.map(s => <Skill key={s} tone="teach">{s}</Skill>)}</div> : <p className="text-soft">Nothing listed yet</p>}</section>
      </div>
      {person.availability.length > 0 && <p className="mt-6 text-soft">Usually free on {list(person.availability)}</p>}

      <section className="mt-10">
        <div className="mb-3 flex items-center justify-between gap-3"><h2>Reviews</h2>{studied && <Button look="line" small onClick={() => setOpen('review')}>Write a review</Button>}</div>
        {reviews.length ? <ul className="divide-y divide-line">{reviews.map((r, i) => (
          <li key={i} className="py-4"><p className="flex items-center gap-2"><b className="font-semibold">{r.name}</b>
            <span className="flex items-center gap-1 text-sm" aria-label={`${r.rating} out of 5`}><Star size={14} fill="currentColor" />{r.rating}</span>
            <span className="text-sm text-soft">{timeAgo(r.created_at)}</span></p>{r.review && <p className="mt-1">{r.review}</p>}</li>))}</ul>
          : <p className="text-soft">No reviews yet. Partners can write one after a finished session.</p>}
      </section>

      <div className="mt-10 flex flex-wrap gap-2 border-t border-line pt-4">
        {p.match_status === 'accepted' && <Button look="quiet" small onClick={() => setOpen('remove')}>Stop being partners</Button>}
        <Button look="quiet" small onClick={() => setOpen('block')}>Block</Button>
        <Button look="quiet" small onClick={() => setOpen('report')}>Report</Button>
      </div>

      {open === 'invite' && <InviteDialog p={p} onClose={() => { setOpen(null); }} />}
      {open === 'review' && <ReviewDialog person={person} onClose={() => setOpen(null)} />}
      {open === 'report' && <ReportDialog onClose={() => setOpen(null)} name={name}
        send={(reason, details) => act(() => http.post(`/safety/report/${id}`, { reason, details }), 'Report saved. You can also block them.')} />}
      {open === 'block' && (
        <Dialog title={`Block ${name}?`} onClose={() => setOpen(null)}>
          <p>You won’t see each other or be able to message. {name} isn’t told. You can unblock them in your profile.</p>
          <Button look="danger" className="mt-6 w-full" onClick={() => act(() => http.post(`/safety/block/${id}`), `${name} is blocked`, true)}>Block {name}</Button>
        </Dialog>
      )}
      {open === 'remove' && (
        <Dialog title={`Stop being partners with ${name}?`} onClose={() => setOpen(null)}>
          <p>You won’t be able to message or call each other unless one of you sends a new invitation.</p>
          <Button look="danger" className="mt-6 w-full" onClick={() => act(() => http.delete(`/match-requests/${id}`), `You and ${name} are no longer partners`)}>Stop being partners</Button>
        </Dialog>
      )}
    </div>
  );
}

function ReportDialog({ name, onClose, send }: { name: string; onClose: () => void; send: (reason: string, details: string) => void }) {
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  return (
    <Dialog title={`Report ${name}`} onClose={onClose}>
      <form className="space-y-5" onSubmit={e => { e.preventDefault(); send(reason, details); }}>
        <Field label="What’s wrong?">
          <select className="field" required value={reason} onChange={e => setReason(e.target.value)}>
            <option value="" disabled>Choose one</option>
            <option value="harassment">Rude or threatening</option><option value="dating">Using this for dating</option>
            <option value="spam">Spam or selling</option><option value="fake">Fake profile</option><option value="other">Something else</option>
          </select>
        </Field>
        <Field label="What happened? (optional)"><textarea className="field" rows={3} maxLength={1000} value={details} onChange={e => setDetails(e.target.value)} /></Field>
        <Button type="submit" className="w-full">Send report</Button>
      </form>
    </Dialog>
  );
}
