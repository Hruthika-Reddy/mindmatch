import { useQuery } from '@tanstack/react-query';
import { CircleCheck, Search } from 'lucide-react';
import { useDeferredValue, useState, type FormEvent } from 'react';
import toast from 'react-hot-toast';
import { Link, useNavigate } from 'react-router';
import type { Question } from '../types';
import SkillPicker from '../components/SkillPicker';
import { Button, Dialog, Empty, Field, Loading, PageHead, Tabs } from '../components/ui';
import { useMe } from '../context/AuthContext';
import { errorMessage, get, http, refresh } from '../lib/api';
import { timeAgo } from '../lib/format';

type Show = 'all' | 'for_me' | 'mine';

export default function Ask() {
  const [show, setShow] = useState<Show>('all');
  const [text, setText] = useState('');
  const [asking, setAsking] = useState(false);
  const q = useDeferredValue(text.trim());
  const { data: questions, isPending } = useQuery({
    queryKey: ['questions', show, q], queryFn: () => get<Question[]>('/questions/', { show, q }), placeholderData: previous => previous,
  });

  return (
    <div className="max-w-4xl">
      <PageHead title="Ask" action={<Button onClick={() => setAsking(true)}>Ask a question</Button>}>
        We tell people who know the topic. When you accept an answer, its writer earns 5 credits.
      </PageHead>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Tabs label="Show" value={show} onChange={setShow} options={[{ id: 'all', label: 'All' }, { id: 'for_me', label: 'I can help' }, { id: 'mine', label: 'My questions' }]} />
        <label className="relative flex-[1_1_220px]"><Search size={18} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-soft" />
          <input type="search" className="field !pl-10" aria-label="Search questions" placeholder="Search questions" value={text} onChange={e => setText(e.target.value)} /></label>
      </div>
      {isPending ? <Loading /> : questions?.length ? (
        <ul className="divide-y divide-line border-y border-line">
          {questions.map(x => (
            <li key={x.id}>
              <Link to={`/ask/${x.id}`} className="flex items-center gap-5 px-1 py-4 hover:bg-panel">
                <div className="flex-1">
                  <h3 className="break-words">{x.title}</h3>
                  <p className="mt-1 text-sm text-soft"><b className="font-semibold text-ink">{x.skill}</b> · {x.is_mine ? 'You' : x.author.name} · {timeAgo(x.created_at)}</p>
                </div>
                <span className={`flex shrink-0 items-center gap-1.5 text-sm font-semibold ${x.solved ? 'text-penink' : x.answer_count ? '' : 'text-soft'}`}>
                  {x.solved ? <><CircleCheck size={17} /> Solved</> : x.answer_count ? `${x.answer_count} ${x.answer_count === 1 ? 'answer' : 'answers'}` : 'No answers yet'}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <Empty title={q ? `Nothing about “${q}” yet` : show === 'for_me' ? 'Nobody needs your skills right now' : show === 'mine' ? 'You haven’t asked anything yet' : 'No questions yet'}>
        {show === 'for_me' && !q ? 'We’ll notify you when someone asks about something you can teach.' : 'Stuck on something? Ask it here, however small.'}</Empty>}
      {asking && <NewQuestion onClose={() => setAsking(false)} />}
    </div>
  );
}

function NewQuestion({ onClose }: { onClose: () => void }) {
  const me = useMe();
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [skill, setSkill] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!skill[0]) return void toast.error('Choose a topic, so we know who to tell');
    setBusy(true);
    try {
      const { data } = await http.post<Question>('/questions/', { title, body, skill: skill[0] });
      refresh('questions');
      navigate(`/ask/${data.id}`);
    } catch (err) {
      toast.error(errorMessage(err));
      setBusy(false);
    }
  };
  return (
    <Dialog title="Ask a question" onClose={onClose}>
      <form onSubmit={submit} className="space-y-5">
        <Field label="Your question"><input className="field" required minLength={8} maxLength={200} value={title} onChange={e => setTitle(e.target.value)} placeholder="Why does my loop skip the last item?" /></Field>
        <Field label="More detail (optional)"><textarea className="field" rows={4} maxLength={5000} value={body} onChange={e => setBody(e.target.value)} placeholder="What have you tried so far?" /></Field>
        <div><p className="mb-1.5 font-semibold">Topic</p><SkillPicker tone="learn" label="Topic" placeholder="Type a topic" max={1} value={skill} onChange={setSkill} popular={me.skills_want} /></div>
        <Button type="submit" busy={busy} className="w-full">Post question</Button>
      </form>
    </Dialog>
  );
}
