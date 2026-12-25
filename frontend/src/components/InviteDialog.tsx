import { useState, type FormEvent } from 'react';
import toast from 'react-hot-toast';
import type { Partner } from '../types';
import { useMe } from '../context/AuthContext';
import { errorMessage, http, refresh } from '../lib/api';
import { firstName, shortSkill } from '../lib/format';
import { Button, Dialog, Field } from './ui';

function opener(p: Partner, myName: string) {
  const hello = `Hi ${firstName(p.name)}, I'm ${firstName(myName)}.`;
  const [theirs, mine, both] = [p.can_teach_me, p.i_can_teach, p.both_learning].map(s => s[0] && shortSkill(s[0]));
  if (theirs && mine) return `${hello} I can help you with ${mine}, and I'd love your help with ${theirs}. Want to try a session?`;
  if (theirs) return `${hello} I'm learning ${theirs} and could use some help. Would you be up for a short session?`;
  if (mine) return `${hello} I saw you're learning ${mine}. I can help with that if you'd like.`;
  if (both) return `${hello} I'm learning ${both} too. Want to study together?`;
  return `${hello} Want to study together sometime?`;
}

export default function InviteDialog({ p, onClose }: { p: Partner; onClose: () => void }) {
  const me = useMe();
  const [note, setNote] = useState(() => opener(p, me.name));
  const [busy, setBusy] = useState(false);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await http.post(`/match-requests/send/${p.id}`, { note });
      refresh('partners');
      toast.success(`Invitation sent to ${firstName(p.name)}`);
      onClose();
    } catch (err) {
      toast.error(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Dialog title={`Invite ${firstName(p.name)}`} onClose={onClose}>
      <form onSubmit={send} className="space-y-5">
        <Field label="Your note" hint="This becomes your first message if they say yes.">
          <textarea className="field" rows={4} maxLength={300} value={note} onChange={e => setNote(e.target.value)} />
        </Field>
        <Button type="submit" busy={busy} className="w-full">Send invitation</Button>
      </form>
    </Dialog>
  );
}
