import { ArrowRight, Moon, Sun } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Logo } from '../components/Shell';
import SkillPicker from '../components/SkillPicker';
import { Button } from '../components/ui';
import { useTheme } from '../context/ThemeContext';

/** Two pages of one notebook: what each person brings to the swap */
function Notebook() {
  const page = 'relative flex-1 pt-9 pb-8 pl-7 pr-3 text-left sm:pl-10 [background-image:repeating-linear-gradient(transparent_0_33px,#c9d4f4_33px_34px)]';
  const line = 'leading-[34px]';
  return (
    <figure className="mx-auto mt-12 max-w-3xl md:mt-16" aria-label="Example: Meera teaches Karan Python, and Karan teaches Meera spoken English">
      <div className="flex overflow-hidden rounded-t-xl bg-white text-[#14162b] shadow-[0_-10px_60px_rgb(0_0_0/0.25)]">
        <div className={`${page} border-r-2 border-[#d9deee]`}>
          <span className="absolute inset-y-0 left-3 w-px bg-[#e5686c] sm:left-5" />
          <p className={`${line} font-display text-xl font-bold sm:text-2xl`}>Meera</p>
          <p className={line}>can teach</p>
          <p className={line}><mark className="rounded-[3px] bg-[#ffe45c] px-1.5 py-0.5 font-semibold text-inherit">Python</mark></p>
          <p className={line}>wants to learn</p>
          <p className={line}><span className="rounded-[3px] bg-[#2340d9] px-1.5 py-0.5 font-semibold text-white">Spoken English</span></p>
        </div>
        <div className={page}>
          <span className="absolute inset-y-0 left-3 w-px bg-[#e5686c] sm:left-5" />
          <p className={`${line} font-display text-xl font-bold sm:text-2xl`}>Karan</p>
          <p className={line}>can teach</p>
          <p className={line}><span className="rounded-[3px] bg-[#2340d9] px-1.5 py-0.5 font-semibold text-white">Spoken English</span></p>
          <p className={line}>wants to learn</p>
          <p className={line}><mark className="rounded-[3px] bg-[#ffe45c] px-1.5 py-0.5 font-semibold text-inherit">Python</mark></p>
        </div>
      </div>
    </figure>
  );
}

const WAYS = [
  ['Meet someone who fits', 'Tell us one thing you want to learn. We find people who can teach it, and put those who need your help first.'],
  ['Share one study space', 'Draw on the same board while you talk on a call, chat, and quiz each other with cards you write together.'],
  ['Split the time fairly', 'A swap timer gives each of you the same time to teach. Then the learner explains it back, and the teacher checks it.'],
  ['Study in a quiet room', 'Join a room with a shared timer. Everyone works at the same time and takes breaks together. No camera needed.'],
  ['Ask when you’re stuck', 'Post a question and we tell people who know the topic. Answer someone else’s to earn credits.'],
];

export default function Landing() {
  const { theme, toggle } = useTheme();
  const navigate = useNavigate();
  const [skills, setSkills] = useState<string[]>([]);

  return (
    <div>
      <div className="bg-[#2340d9] text-white">
        <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 md:px-8">
          <Logo />
          <div className="flex items-center gap-1">
            <button type="button" onClick={toggle} aria-label={theme === 'light' ? 'Use dark mode' : 'Use light mode'} className="grid size-11 place-items-center rounded-[10px] hover:bg-white/15">{theme === 'light' ? <Moon size={20} /> : <Sun size={20} />}</button>
            <Link to="/login" className="rounded-[10px] px-4 py-2.5 font-semibold hover:bg-white/15">Log in</Link>
          </div>
        </header>
        <div className="mx-auto max-w-5xl px-4 pt-10 text-center md:pt-16">
          <h1 className="!text-[clamp(2.3rem,6.2vw,4.2rem)] !leading-[1.02]">Teach what you know.<br />Learn what you don’t.</h1>
          <p className="mx-auto mt-5 max-w-xl text-lg">MindMatch finds you a study partner who can teach what you want to learn, and gives you a place to study together.</p>
          <form className="mx-auto mt-8 max-w-xl rounded-2xl bg-bg p-5 text-ink" onSubmit={e => { e.preventDefault(); navigate('/join', { state: { learn: skills } }); }}>
            <SkillPicker tone="learn" label="What do you want to learn?" placeholder="What do you want to learn?" value={skills} onChange={setSkills} max={5}
              popular={['Python', 'Spoken English (Beginner)', 'JEE Main', 'Machine Learning']} />
            <Button type="submit" className="mt-4 w-full">Find my study partner <ArrowRight size={18} /></Button>
          </form>
          <Notebook />
        </div>
      </div>

      <section className="mx-auto grid max-w-5xl gap-x-14 gap-y-10 px-4 py-16 sm:grid-cols-2 md:px-8 md:py-24">
        {WAYS.map(([title, text]) => (
          <div key={title}><h2 className="!text-2xl">{title}</h2><p className="mt-2 text-lg text-soft">{text}</p></div>
        ))}
      </section>

      <section className="bg-mark px-4 py-14 text-center text-onmark">
        <h2 className="!text-3xl">You’re one skill away from a study partner</h2>
        <p className="mt-2 text-lg">Free to join. You only talk to people you’ve both said yes to.</p>
        <Link to="/join" className="mt-6 inline-flex min-h-12 items-center rounded-[10px] bg-[#14162b] px-7 font-semibold text-white">Create an account</Link>
      </section>
    </div>
  );
}
