import { X } from 'lucide-react';
import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import type { Person } from '../types';

const BUTTON = {
  primary: 'bg-pen text-white hover:brightness-110',
  mark: 'bg-mark text-onmark hover:brightness-95',
  line: 'border-[1.5px] border-line bg-raised text-ink hover:border-penink',
  quiet: 'text-soft hover:bg-panel hover:text-ink',
  danger: 'border-[1.5px] border-line bg-raised text-red hover:border-red',
};

/** Classes for anything that should look like a button, including links */
export function buttonClass(look: keyof typeof BUTTON = 'primary', small = false) {
  return `inline-flex items-center justify-center gap-2 rounded-[10px] font-semibold transition whitespace-nowrap ${
    small ? 'min-h-9 px-3 text-sm' : 'min-h-11 px-5'} ${BUTTON[look]}`;
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  look?: keyof typeof BUTTON;
  small?: boolean;
  busy?: boolean;
}

export function Button({ look, small, busy, className = '', disabled, type = 'button', ...rest }: ButtonProps) {
  return <button type={type} disabled={disabled || busy} aria-busy={busy || undefined}
    className={`${buttonClass(look, small)} ${className}`} {...rest} />;
}

export function IconButton({ label, className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button type="button" aria-label={label} title={label}
    className={`inline-grid size-10 shrink-0 place-items-center rounded-[10px] text-soft transition hover:bg-panel hover:text-ink ${className}`} {...rest} />;
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block font-semibold">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-sm text-soft">{hint}</span>}
    </label>
  );
}

const FACES = ['#2340d9', '#b3402f', '#0f7a6b', '#8a3ca0', '#a8620a', '#33617f'];

export function Avatar({ person, size = 44, online }: { person: Pick<Person, 'name' | 'avatar'>; size?: number; online?: boolean }) {
  const colour = FACES[[...person.name].reduce((sum, c) => sum + c.charCodeAt(0), 0) % FACES.length];
  return (
    <span className="relative inline-block shrink-0" style={{ width: size, height: size }}>
      {person.avatar
        ? <img src={person.avatar} alt="" className="size-full rounded-full object-cover" />
        : <span aria-hidden className="grid size-full place-items-center rounded-full font-display font-bold text-white"
            style={{ background: colour, fontSize: size * 0.42 }}>{person.name.trim()[0]?.toUpperCase() ?? '?'}</span>}
      {online && <span title="Online now" className="absolute right-0 bottom-0 size-3 rounded-full border-2 border-bg bg-[#1f9d55]" />}
    </span>
  );
}

/** A highlighted skill: yellow for teaching, blue for learning */
export function Skill({ children, tone }: { children: ReactNode; tone: 'teach' | 'learn' }) {
  return <span className={`inline-block rounded-[5px] px-2 py-0.5 text-[0.94rem] font-medium ${
    tone === 'teach' ? 'bg-mark text-onmark' : 'bg-tint text-ink'}`}>{children}</span>;
}

export function Loading({ what = 'Loading' }: { what?: string }) {
  return <p role="status" className="py-10 text-center text-soft">{what}…</p>;
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-xl bg-panel px-6 py-9 text-center">
      <h3>{title}</h3>
      {children && <p className="mx-auto mt-2 max-w-md text-soft">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
    ref.current?.focus(); // otherwise the Close button is selected first
  }, []);
  return (
    <dialog ref={ref} tabIndex={-1} onClose={onClose} aria-label={title}
      onMouseDown={e => { if (e.target === ref.current) onClose(); }}
      className="m-auto max-h-[92dvh] w-[min(480px,calc(100vw-24px))] rounded-2xl bg-bg text-ink shadow-2xl outline-none">
      <div className="p-6">
        <div className="mb-5 flex items-start justify-between gap-3">
          <h2>{title}</h2>
          <IconButton label="Close" onClick={onClose} className="-mt-2 -mr-2"><X size={20} /></IconButton>
        </div>
        {children}
      </div>
    </dialog>
  );
}

/** A row of choices where one is active */
export function Tabs<T extends string>({ options, value, onChange, label }: {
  options: { id: T; label: string; count?: number }[]; value: T; onChange: (id: T) => void; label: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map(o => (
        <button key={o.id} type="button" aria-pressed={o.id === value} onClick={() => onChange(o.id)}
          className={`min-h-10 rounded-[10px] px-4 font-semibold transition ${o.id === value ? 'bg-ink text-bg' : 'bg-panel text-soft hover:text-ink'}`}>
          {o.label}{!!o.count && <span className="ml-1.5 opacity-70">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function PageHead({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1>{title}</h1>
        {children && <p className="mt-2 max-w-xl text-soft">{children}</p>}
      </div>
      {action}
    </header>
  );
}
