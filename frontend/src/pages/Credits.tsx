import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import type { Transaction } from '../types';
import { Empty, Loading } from '../components/ui';
import { useMe } from '../context/AuthContext';
import { get } from '../lib/api';
import { timeAgo } from '../lib/format';

export default function Credits() {
  const me = useMe();
  const { data, isPending } = useQuery({ queryKey: ['transactions'], queryFn: () => get<Transaction[]>('/skills/transactions') });
  return (
    <div className="max-w-3xl">
      <section className="rounded-2xl bg-mark p-7 text-onmark">
        <h1 className="!text-xl">Your credits</h1>
        <p className="font-display text-6xl font-bold tabular-nums">{me.skill_credits}</p>
        <p className="mt-3 max-w-lg">Credits are a thank-you, not money. Earn them when your <Link to="/ask" className="font-semibold underline">answers</Link> are accepted or a partner thanks you, and send them to people who teach you.</p>
      </section>
      <h2 className="mt-9 mb-3">History</h2>
      {isPending ? <Loading /> : data?.length ? (
        <ul className="divide-y divide-line">{data.map(t => (
          <li key={t.id} className="flex items-center gap-4 py-3.5">
            <span className="flex-1"><b className="font-semibold">{t.other_user.id === 'mindmatch' ? 'Accepted answer' : t.direction === 'sent' ? `To ${t.other_user.name}` : `From ${t.other_user.name}`}</b>
              <span className="block text-sm text-soft">{[t.skill, timeAgo(t.created_at)].filter(Boolean).join(' · ')}</span></span>
            <span className={`font-display text-xl font-bold tabular-nums ${t.direction === 'sent' ? 'text-soft' : 'text-penink'}`}>{t.direction === 'sent' ? '−' : '+'}{t.amount}</span>
          </li>))}</ul>
      ) : <Empty title="No credits have moved yet">Everyone starts with 100. Send some to a partner after a good session.</Empty>}
    </div>
  );
}
