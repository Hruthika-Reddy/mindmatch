import { Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import toast from 'react-hot-toast';
import type { Flashcard } from '../types';
import { errorMessage, http, refresh } from '../lib/api';
import { Button, IconButton } from './ui';

/** Cards two partners write together. Cards you missed come back until you know them all. */
export default function Flashcards({ partnerId, cards }: { partnerId: string; cards: Flashcard[] }) {
  const [front, setFront] = useState('');
  const [back, setBack] = useState('');
  const [busy, setBusy] = useState(false);
  const [queue, setQueue] = useState<string[] | null>(null);
  const [shown, setShown] = useState(false);

  const act = async (run: () => Promise<unknown>) => {
    try { await run(); refresh('space'); return true; } catch (err) { toast.error(errorMessage(err)); return false; }
  };
  const add = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    if (await act(() => http.post(`/together/${partnerId}/cards`, { front, back }))) { setFront(''); setBack(''); }
    setBusy(false);
  };

  const left = queue?.filter(id => cards.some(c => c.id === id));
  if (left) {
    const card = cards.find(c => c.id === left[0]);
    if (!card) return (
      <div className="py-8 text-center"><h3>You know them all</h3>
        <Button look="line" className="mt-4" onClick={() => setQueue(null)}>Back to cards</Button></div>
    );
    const next = (knew: boolean) => { setShown(false); setQueue(knew ? left.slice(1) : [...left.slice(1), left[0]]); };
    return (
      <div>
        <p className="mb-3 flex items-center justify-between text-sm text-soft">{left.length} to go <button type="button" className="font-semibold text-penink" onClick={() => setQueue(null)}>Stop</button></p>
        <div aria-live="polite" className="grid min-h-44 place-items-center rounded-xl bg-panel p-5 text-center">
          <div><p className="text-lg font-semibold break-words">{card.front}</p>{shown && <p className="mt-4 border-t border-line pt-4 break-words">{card.back}</p>}</div></div>
        <div className="mt-3 flex gap-2">{shown ? <>
          <Button look="line" className="flex-1" onClick={() => next(false)}>Again</Button><Button className="flex-1" onClick={() => next(true)}>Knew it</Button></>
          : <Button className="flex-1" onClick={() => setShown(true)}>Show answer</Button>}</div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {cards.length > 0 ? <Button className="w-full" onClick={() => { setShown(false); setQueue(cards.map(c => c.id).sort(() => Math.random() - 0.5)); }}>Practise {cards.length} {cards.length === 1 ? 'card' : 'cards'}</Button>
        : <p className="text-soft">Write a question and its answer. You both see the cards and can practise them any time.</p>}
      <form onSubmit={add} className="space-y-2">
        <input className="field" aria-label="Question" placeholder="Question" required maxLength={500} value={front} onChange={e => setFront(e.target.value)} />
        <input className="field" aria-label="Answer" placeholder="Answer" required maxLength={500} value={back} onChange={e => setBack(e.target.value)} />
        <Button type="submit" look="line" busy={busy} className="w-full">Add card</Button>
      </form>
      <ul className="divide-y divide-line">{cards.map(c => (
        <li key={c.id} className="flex items-center gap-2 py-2"><span className="flex-1 break-words">{c.front}</span>
          <IconButton label={`Delete card: ${c.front}`} onClick={() => act(() => http.delete(`/together/${partnerId}/cards/${c.id}`))}><Trash2 size={16} /></IconButton></li>))}</ul>
    </div>
  );
}
