import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Logo } from './Shell';

/** The frame around log in, sign up and the first steps */
export default function AuthPage({ title, intro, wide, children }: { title: string; intro?: ReactNode; wide?: boolean; children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="bg-[#2340d9] px-4 py-4 text-white md:px-8"><Link to="/" className="inline-block"><Logo /></Link></header>
      <main className={`mx-auto w-full px-4 pt-10 pb-20 md:pt-16 ${wide ? 'max-w-5xl' : 'max-w-lg'}`}>
        <h1>{title}</h1>
        {intro && <p className="mt-2 text-lg text-soft">{intro}</p>}
        <div className="mt-8">{children}</div>
      </main>
    </div>
  );
}
