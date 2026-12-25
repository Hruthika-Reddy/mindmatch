import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, CircleCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import toast from 'react-hot-toast';
import { Link, useNavigate, useParams } from 'react-router';
import type { Author, Question } from '../types';
import { Avatar, Button, Dialog, Empty, Field, Loading, Skill, buttonClass } from '../components/ui';
import { errorMessage, get, http, queryClient, refresh } from '../lib/api';
import { timeAgo } from '../lib/format';

function By({ author, mine, at }: { author: Author; mine: boolean; at: string }) {
  return (
    <p className="flex flex-wrap items-center gap-2 text-sm text-soft"><Avatar person={author} size={28} />
      {mine || !author.id ? <b className="font-semibold text-ink">{mine ? 'You' : author.name}</b> : <Link to={`/people/${author.id}`} className="font-semibold text-ink hover:underline">{author.name}</Link>}
      {author.mentor_tag && <span>Top-rated teacher</span>}<span>{timeAgo(at)}</span></p>
  );
}

export default function QuestionPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const { data: q, isPending } = useQuery({ queryKey: ['question', id], queryFn: () => get<Question>(`/questions/${id}`) });
  if (isPending) return <Loading />;
  if (!q) return <Empty title="This question was removed" action={<Link to="/ask" className={buttonClass()}>See other questions</Link>} />;

  const send = async (url: string, data?: object) => {
    setBusy(true);
    try {
      queryClient.setQueryData(['question', id], (await http.post<Question>(url, data)).data);
      refresh('questions');
      setBody('');
    } catch (err) { toast.error(errorMessage(err)); }
    setBusy(false);
  };
  const remove = async () => {
    try {
      await http.delete(`/questions/${id}`);
      refresh('questions');
      navigate('/ask', { replace: true });
    } catch (err) { toast.error(errorMessage(err)); }
  };

  const answers = q.answers ?? [];
  return (
    <div className="max-w-3xl">
      <Link to="/ask" className="mb-5 inline-flex items-center gap-1.5 font-semibold text-soft hover:text-ink"><ArrowLeft size={18} /> All questions</Link>
      <h1 className="break-words">{q.title}</h1>
      <div className="mt-4 flex flex-wrap items-center gap-4"><Skill tone="learn">{q.skill}</Skill><By author={q.author} mine={q.is_mine} at={q.created_at} /></div>
      {q.body && <p className="mt-5 text-lg break-words whitespace-pre-wrap">{q.body}</p>}
      {q.is_mine && <Button look="quiet" small className="mt-3 -ml-3" onClick={() => setDeleting(true)}>Delete question</Button>}

      <h2 className="mt-9 mb-4">{answers.length ? `${answers.length} ${answers.length === 1 ? 'answer' : 'answers'}` : 'No answers yet'}</h2>
      <ul className="space-y-4">
        {answers.map(a => (
          <li key={a.id} className={`rounded-xl p-5 ${a.accepted ? 'bg-tint' : 'bg-panel'}`}>
            <div className="flex flex-wrap items-center justify-between gap-3"><By author={a.author} mine={a.is_mine} at={a.created_at} />
              {a.accepted && <span className="flex items-center gap-1.5 font-semibold text-penink"><CircleCheck size={18} /> Accepted</span>}</div>
            <p className="mt-3 break-words whitespace-pre-wrap">{a.body}</p>
            {q.is_mine && !q.solved && <Button look="line" small className="mt-4" disabled={busy} onClick={() => send(`/questions/${id}/accept/${a.id}`)}>This solved it</Button>}
          </li>
        ))}
      </ul>

      <form className="mt-7" onSubmit={(e: FormEvent) => { e.preventDefault(); send(`/questions/${id}/answers`, { body }); }}>
        <Field label={q.is_mine ? 'Add more detail or answer it yourself' : 'Your answer'}>
          <textarea className="field" rows={5} required maxLength={5000} value={body} onChange={e => setBody(e.target.value)} placeholder={q.is_mine ? '' : 'Explain it the way you’d tell a friend'} /></Field>
        <Button type="submit" busy={busy} className="mt-3">Post</Button>
      </form>
      {deleting && <Dialog title="Delete this question?" onClose={() => setDeleting(false)}><p>Its answers are deleted too. This can’t be undone.</p><Button look="danger" className="mt-6 w-full" onClick={remove}>Delete question</Button></Dialog>}
    </div>
  );
}
