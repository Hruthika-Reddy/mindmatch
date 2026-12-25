import { useState, type FormEvent } from 'react';
import toast from 'react-hot-toast';
import type { Person } from '../types';
import { useAuth, useMe } from '../context/AuthContext';
import { errorMessage, http, refresh } from '../lib/api';
import { firstName } from '../lib/format';
import { Button, Dialog, Field, Tabs } from './ui';

export default function CreditsDialog({ to, onClose }: { to: Person; onClose: () => void }) {
  const me = useMe();
  const { reloadUser } = useAuth();
  const [mode, setMode] = useState<'send' | 'ask'>('send');
  const [amount, setAmount] = useState('10');
  const [skill, setSkill] = useState('');
  const [busy, setBusy] = useState(false);
  const name = firstName(to.name);
  const credits = Number(amount);
  const tooMany = mode === 'send' && credits > me.skill_credits;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === 'send') await http.post('/skills/transfer', { to_user_id: to.id, amount: credits, skill });
      else await http.post('/skills/request-credits', { from_user_id: to.id, amount: credits, skill });
      toast.success(mode === 'send' ? `${credits} credits sent to ${name}` : `${name} has been asked`);
      refresh('transactions');
      reloadUser().catch(() => {});
      onClose();
    } catch (err) {
      toast.error(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Dialog title={`Credits with ${name}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-5">
        <Tabs label="Send or ask" value={mode} onChange={setMode} options={[{ id: 'send', label: 'Thank them' }, { id: 'ask', label: 'Ask for credits' }]} />
        <Field label="Credits" hint={`You have ${me.skill_credits}.`}>
          <input type="number" className="field" required min={1} max={9999} value={amount} onChange={e => setAmount(e.target.value)} />
        </Field>
        {tooMany && <p role="alert" className="text-red">That’s more than you have.</p>}
        <Field label="What for? (optional)">
          <input className="field" maxLength={100} value={skill} onChange={e => setSkill(e.target.value)} placeholder="Python session" />
        </Field>
        <Button type="submit" busy={busy} disabled={tooMany} className="w-full">
          {mode === 'send' ? `Send ${credits || ''} credits` : `Ask for ${credits || ''} credits`}
        </Button>
      </form>
    </Dialog>
  );
}
