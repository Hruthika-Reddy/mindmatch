import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Flame } from 'lucide-react';
import { Link } from 'react-router';
import type { FocusRoom, FocusStats, Invitation, Partner, StudySession } from '../types';
import MyPartners from '../components/MyPartners';
import PartnerCard from '../components/PartnerCard';
import TaskList from '../components/TaskList';
import { Avatar, Empty, buttonClass } from '../components/ui';
import WeekChart from '../components/WeekChart';
import { useMe } from '../context/AuthContext';
import { get } from '../lib/api';
import { dayAndTime, firstName, hours } from '../lib/format';

export const statsQuery = {
  queryKey: ['stats'],
  queryFn: () => get<FocusStats>('/focus/stats', { tz_offset: new Date().getTimezoneOffset() }),
};

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Up late' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export default function Today() {
  const me = useMe();
  const { data: stats } = useQuery(statsQuery);
  const { data: sessions = [] } = useQuery({ queryKey: ['sessions'], queryFn: () => get<StudySession[]>('/sessions/') });
  const { data: partners = [] } = useQuery({ queryKey: ['partners'], queryFn: () => get<Partner[]>('/matching/partners') });
  const { data: rooms = [] } = useQuery({ queryKey: ['rooms'], queryFn: () => get<FocusRoom[]>('/focus/rooms'), refetchInterval: 20_000 });
  const { data: invitations = [] } = useQuery({ queryKey: ['invitations'], queryFn: () => get<Invitation[]>('/match-requests/incoming') });

  const next = sessions.filter(s => s.status === 'scheduled' && new Date(s.scheduled_at).getTime() + s.duration * 60000 > Date.now())
    .sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at))[0];
  const suggested = partners.filter(p => !p.match_status && p.fit !== 'other').slice(0, 3);
  const studying = rooms.flatMap(r => r.members);
  const done = stats?.week.reduce((a, b) => a + b, 0) ?? 0;
  const noSkills = !me.skills_want.length && !me.skills_have.length;

  return (
    <>
      <h1>{greeting()}, {firstName(me.name)}</h1>

      {invitations.length > 0 && (
        <Link to="/partners?show=invitations" className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-mark px-5 py-4 font-semibold text-onmark">
          <Avatar person={invitations[0].from_user} size={36} />
          <span className="flex-1">{firstName(invitations[0].from_user.name)}{invitations.length > 1 && ` and ${invitations.length - 1} more`} would like to study with you</span>
          See {invitations.length > 1 ? 'invitations' : 'invitation'} <ArrowRight size={18} />
        </Link>
      )}

      <section className="mt-6">
        <h2 className="mb-3">Your partners</h2>
        <MyPartners />
      </section>

      <section aria-label="Your week" className="mt-8 grid gap-8 rounded-2xl bg-rail p-6 text-white md:grid-cols-[1fr_1.35fr] md:p-8">
        <div className="flex flex-col items-start">
          <p className="font-display text-5xl font-bold">{hours(done)}</p>
          <p className="mt-1">studied this week, of a {hours(me.weekly_goal)} goal</p>
          <p className="mt-4 flex items-center gap-2 font-semibold"><Flame size={20} className="text-mark" />
            {!stats?.streak ? 'Study for a minute today to start a streak'
              : <>{stats.streak}-day streak{!stats.studied_today && '. Study today to add to it'}</>}</p>
          <Link to="/rooms" className={`${buttonClass('mark')} mt-6`}>Start studying <ArrowRight size={18} /></Link>
        </div>
        {stats && <WeekChart stats={stats} />}
      </section>

      <div className="mt-10 grid gap-10 lg:grid-cols-[1.35fr_1fr]">
        <section>
          <h2 className="mb-3">To do</h2>
          <TaskList />
        </section>
        <div className="space-y-8">
          <section>
            <h2 className="mb-3">Next session</h2>
            {next ? (
              <Link to="/plan" className="block rounded-xl border border-line p-5 hover:border-penink">
                <p className="font-semibold">{next.subject}</p>
                <p className="text-soft">{dayAndTime(next.scheduled_at)}{next.partner && ` with ${firstName(next.partner.name)}`}</p>
              </Link>
            ) : <p className="text-soft">Nothing planned. <Link to="/plan" className="font-semibold text-penink hover:underline">Plan a session</Link></p>}
          </section>
          <section>
            <h2 className="mb-3">Studying now</h2>
            {studying.length ? (
              <Link to="/rooms" className="flex items-center gap-3 hover:underline">
                <span className="flex -space-x-2">{studying.slice(0, 5).map(m => <Avatar key={m.id} person={m} size={36} />)}</span>
                {studying.length} {studying.length === 1 ? 'person is' : 'people are'} in the rooms
              </Link>
            ) : <p className="text-soft">The rooms are empty. <Link to="/rooms" className="font-semibold text-penink hover:underline">Be the first in</Link></p>}
          </section>
        </div>
      </div>

      <section className="mt-12">
        <div className="mb-4 flex items-center justify-between"><h2>People who fit you</h2>
          <Link to="/partners" className="font-semibold text-penink hover:underline">See everyone</Link></div>
        {suggested.length ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{suggested.map(p => <PartnerCard key={p.id} p={p} />)}</div>
          : noSkills ? <Empty title="Add a skill to get matched" action={<Link to="/start" className={buttonClass()}>Add skills</Link>}>Tell us one thing you want to learn or could teach.</Empty>
            : <Empty title="No new matches right now">We’ll show people here as they join. Adding another skill widens the search.</Empty>}
      </section>
    </>
  );
}
