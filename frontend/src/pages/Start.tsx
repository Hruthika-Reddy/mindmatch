import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import toast from 'react-hot-toast';
import { Link } from 'react-router';
import type { Partner } from '../types';
import AuthPage from '../components/AuthPage';
import PartnerCard from '../components/PartnerCard';
import SkillPicker, { POPULAR_LEARN, POPULAR_TEACH } from '../components/SkillPicker';
import { Button, Empty, Loading, buttonClass } from '../components/ui';
import { useAuth, useMe } from '../context/AuthContext';
import { errorMessage, get, refresh } from '../lib/api';

/** Two questions, both optional, then straight to people who match. */
export default function Start() {
  const { saveProfile } = useAuth();
  const me = useMe();
  const [step, setStep] = useState<'learn' | 'teach' | 'people'>(me.skills_want.length ? 'teach' : 'learn');
  const [learn, setLearn] = useState(me.skills_want);
  const [teach, setTeach] = useState(me.skills_have);
  const [busy, setBusy] = useState(false);

  const { data: people, isPending } = useQuery({
    queryKey: ['partners'], queryFn: () => get<Partner[]>('/matching/partners'), enabled: step === 'people',
  });

  const next = async () => {
    setBusy(true);
    try {
      await saveProfile(step === 'learn' ? { skills_want: learn } : { skills_have: teach });
      refresh('partners');
      setStep(step === 'learn' ? 'teach' : 'people');
    } catch (err) {
      toast.error(errorMessage(err));
    }
    setBusy(false);
  };

  if (step === 'people') {
    const good = (people ?? []).filter(p => p.fit !== 'other').slice(0, 3);
    return (
      <AuthPage wide title={isPending ? 'Looking for your people' : good.length ? 'These people fit you' : 'You’re all set'}
        intro={good.length ? 'Send an invitation now, or look around first.' : undefined}>
        {isPending ? <Loading what="Comparing skills" /> : good.length
          ? <div className="grid gap-4 md:grid-cols-3">{good.map(p => <PartnerCard key={p.id} p={p} />)}</div>
          : <Empty title="Nobody matches your skills yet">New people join all the time. Until then, study in a quiet room or ask a question.</Empty>}
        <Link to="/" className={`${buttonClass(good.length ? 'line' : 'primary')} mt-8`}>Go to my page</Link>
      </AuthPage>
    );
  }

  const learning = step === 'learn';
  const value = learning ? learn : teach;
  return (
    <AuthPage title={learning ? 'What do you want to learn?' : 'What could you help someone with?'}
      intro={learning ? 'One is enough. You can change this any time.' : 'You don’t need to be an expert. Being one step ahead is enough.'}>
      <SkillPicker key={step} tone={learning ? 'learn' : 'teach'} value={value} onChange={learning ? setLearn : setTeach}
        label={learning ? 'What do you want to learn?' : 'What could you help with?'} placeholder="Type a subject, exam or skill"
        popular={learning ? POPULAR_LEARN : POPULAR_TEACH} />
      <div className="mt-8 flex flex-wrap gap-3">
        <Button busy={busy} disabled={!value.length} onClick={next}>{learning ? 'Next' : 'Show my matches'}</Button>
        <Button look="quiet" onClick={() => setStep(learning ? 'teach' : 'people')}>{learning ? 'Skip' : 'Nothing yet, skip'}</Button>
      </div>
    </AuthPage>
  );
}
