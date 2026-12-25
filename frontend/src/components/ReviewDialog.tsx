import { Star } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import toast from 'react-hot-toast';
import type { Person } from '../types';
import { errorMessage, http, refresh } from '../lib/api';
import { firstName } from '../lib/format';
import { Button, Dialog, Field } from './ui';

export default function ReviewDialog({ person, onClose }: { person: Person; onClose: () => void }) {
  const [rating, setRating] = useState(5);
  const [review, setReview] = useState('');
  const [busy, setBusy] = useState(false);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await http.post(`/users/rate/${person.id}`, { rating, review });
      refresh('person', 'reviews', 'partners');
      toast.success('Thanks, your review is saved');
      onClose();
    } catch (err) {
      toast.error(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Dialog title={`How was studying with ${firstName(person.name)}?`} onClose={onClose}>
      <form onSubmit={send} className="space-y-5">
        <div role="radiogroup" aria-label="Rating" className="flex gap-1">
          {[1, 2, 3, 4, 5].map(n => (
            <button key={n} type="button" role="radio" aria-checked={n === rating} aria-label={`${n} out of 5`} onClick={() => setRating(n)}
              className={`p-1.5 ${n <= rating ? 'text-penink' : 'text-line'}`}><Star size={32} fill="currentColor" /></button>
          ))}
        </div>
        <Field label="A few words (optional)">
          <textarea className="field" rows={3} maxLength={2000} value={review} onChange={e => setReview(e.target.value)} placeholder="Explained recursion clearly" />
        </Field>
        <Button type="submit" busy={busy} className="w-full">Save review</Button>
      </form>
    </Dialog>
  );
}
