import { useQuery } from '@tanstack/react-query';
import { Check, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import toast from 'react-hot-toast';
import type { Task } from '../types';
import { errorMessage, get, http, queryClient, refresh } from '../lib/api';
import { localDate } from '../lib/format';
import { IconButton } from './ui';

function dueLabel(due: string) {
  const today = localDate();
  if (due < today) return 'Overdue';
  if (due === today) return 'Today';
  return new Date(`${due}T00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

export default function TaskList({ showDone = false }: { showDone?: boolean }) {
  const { data: tasks = [], isPending } = useQuery({ queryKey: ['tasks'], queryFn: () => get<Task[]>('/tasks/') });
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');

  /** Show the change at once, then save it; put things back if saving fails */
  const change = async (next: Task[], save: () => Promise<unknown>) => {
    queryClient.setQueryData(['tasks'], next);
    try { await save(); } catch (err) { toast.error(errorMessage(err)); }
    refresh('tasks');
  };

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      await http.post('/tasks/', { title, due: due || null });
      setTitle('');
      setDue('');
      refresh('tasks');
    } catch (err) { toast.error(errorMessage(err)); }
  };

  const shown = tasks.filter(t => showDone || !t.done);
  return (
    <div>
      <ul className="divide-y divide-line">
        {shown.map(t => (
          <li key={t.id} className="group flex items-center gap-3 py-1.5">
            <button type="button" role="checkbox" aria-checked={t.done} aria-label={t.title}
              onClick={() => change(tasks.map(x => x.id === t.id ? { ...x, done: !t.done } : x), () => http.patch(`/tasks/${t.id}`, { done: !t.done }))}
              className="grid size-10 shrink-0 place-items-center">
              <span className={`grid size-6 place-items-center rounded-md border-2 ${t.done ? 'border-pen bg-pen text-white' : 'border-soft hover:border-penink'}`}>
                {t.done && <Check size={16} strokeWidth={3} />}</span>
            </button>
            <span className={`flex-1 break-words ${t.done ? 'text-soft line-through' : ''}`}>{t.title}</span>
            {t.due && !t.done && <span className={`text-sm ${t.due < localDate() ? 'font-semibold text-red' : 'text-soft'}`}>{dueLabel(t.due)}</span>}
            <IconButton label={`Delete ${t.title}`} onClick={() => change(tasks.filter(x => x.id !== t.id), () => http.delete(`/tasks/${t.id}`))}><Trash2 size={17} /></IconButton>
          </li>
        ))}
      </ul>
      {!isPending && !shown.length && <p className="pb-2 text-soft">Nothing on the list. What’s the next small step?</p>}
      <form onSubmit={add} className="mt-3 flex flex-wrap gap-2">
        <input className="field !w-auto flex-[1_1_170px]" aria-label="New task" placeholder="Add a task" maxLength={200} value={title} onChange={e => setTitle(e.target.value)} />
        {title && <input type="date" className="field !w-auto flex-[0_1_150px]" aria-label="Due date (optional)" min={localDate()} value={due} onChange={e => setDue(e.target.value)} />}
        <button type="submit" aria-label="Add task" className="grid size-[46px] place-items-center rounded-[10px] bg-ink text-bg"><Plus size={20} /></button>
      </form>
    </div>
  );
}
