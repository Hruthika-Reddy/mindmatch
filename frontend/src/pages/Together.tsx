import { CalendarPlus } from 'lucide-react';
import { Link } from 'react-router';
import MyPartners from '../components/MyPartners';
import { PageHead, buttonClass } from '../components/ui';

export default function Together() {
  return (
    <>
      <PageHead title="Study together" action={<Link to="/plan" className={buttonClass('line')}><CalendarPlus size={18} /> Plan a session</Link>}>
        Each partner has a study space with you: a shared board, calls, chat, flashcards, and a timer that splits the teaching evenly.
      </PageHead>
      <MyPartners />
    </>
  );
}
