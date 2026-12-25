import { useQuery } from '@tanstack/react-query';
import { Plus, X } from 'lucide-react';
import { useDeferredValue, useId, useRef, useState, type KeyboardEvent } from 'react';
import { get } from '../lib/api';

export const POPULAR_LEARN = ['Python', 'Spoken English (Beginner)', 'Data Structures & Algorithms (DSA)', 'Machine Learning',
  'JEE Main', 'NEET UG', 'GATE CS/IT', 'UPSC CSE (IAS/IPS/IFS)', 'Figma (UI/UX Design)'];
export const POPULAR_TEACH = ['Python', 'Mathematics (Class 9-10)', 'C++', 'Spoken English (Advanced – Fluency)', 'React.js',
  'Microsoft Excel (Advanced)', 'Java', 'Public Speaking (Confidence Building)', 'Hindi Speaking (for Non-Hindi Speakers)'];

interface Props {
  value: string[];
  onChange: (skills: string[]) => void;
  tone: 'teach' | 'learn';
  label: string;
  placeholder?: string;
  popular?: string[];
  max?: number;
}

/** One box for choosing skills: type a few letters and pick, or add your own words. */
export default function SkillPicker({ value, onChange, tone, label, placeholder, popular = [], max = 8 }: Props) {
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const typed = text.trim();
  const query = useDeferredValue(typed);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();

  const { data = [] } = useQuery({
    queryKey: ['suggest', query.toLowerCase()],
    queryFn: () => get<string[]>('/skills/suggest', { q: query }),
    enabled: query.length > 0, staleTime: Infinity, placeholderData: previous => previous,
  });

  const has = (skill: string) => value.some(v => v.toLowerCase() === skill.toLowerCase());
  const known = data.filter(s => !has(s));
  const own = typed && !has(typed) && !data.some(s => s.toLowerCase() === typed.toLowerCase());
  const options = typed ? [...known.slice(0, 7), ...(own ? [typed] : [])] : [];
  const full = value.length >= max;
  const chosen = Math.min(active, options.length - 1);

  const add = (skill: string) => {
    if (!has(skill) && !full) onChange([...value, skill]);
    setText('');
    setActive(0);
    input.current?.focus();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (options.length) setActive((chosen + (e.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length);
    } else if (e.key === 'Enter' && typed) {
      e.preventDefault(); // add the skill, don't send the form
      if (options[chosen]) add(options[chosen]);
    } else if (e.key === 'Backspace' && !text && value.length) {
      onChange(value.slice(0, -1));
    } else if (e.key === 'Escape') setOpen(false);
  };

  const colours = tone === 'teach' ? 'bg-mark text-onmark' : 'bg-pen text-white';
  const ideas = popular.filter(s => !has(s)).slice(0, 7);

  return (
    <div className="text-left">
      <div className="relative">
        <div className="field flex flex-wrap items-center gap-2 !p-2 focus-within:border-penink focus-within:outline-3 focus-within:outline-tint"
          onClick={() => input.current?.focus()}>
          {value.map(skill => (
            <span key={skill} className={`inline-flex items-center gap-1 rounded-md py-1 pr-1 pl-2.5 font-medium ${colours}`}>
              {skill}
              <button type="button" aria-label={`Remove ${skill}`} onClick={() => onChange(value.filter(v => v !== skill))}
                className="grid size-6 place-items-center rounded hover:bg-black/15"><X size={14} /></button>
            </span>
          ))}
          <input ref={input} value={text} disabled={full} role="combobox" aria-label={label} autoComplete="off"
            aria-expanded={open && options.length > 0} aria-controls={id} aria-activedescendant={options.length ? `${id}-${chosen}` : undefined}
            placeholder={full ? `That's plenty for now` : value.length ? 'Add another' : placeholder}
            className="min-h-9 min-w-32 flex-1 bg-transparent px-1.5 outline-none placeholder:text-soft"
            onChange={e => { setText(e.target.value.slice(0, 60)); setActive(0); setOpen(true); }}
            onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onKeyDown={onKeyDown} />
        </div>
        {open && options.length > 0 && (
          <ul id={id} role="listbox" aria-label="Suggestions"
            className="absolute inset-x-0 top-full z-30 mt-1.5 max-h-80 overflow-y-auto rounded-xl border border-line bg-raised p-1.5 text-ink shadow-xl">
            {options.map((skill, i) => (
              <li key={skill} id={`${id}-${i}`} role="option" aria-selected={i === chosen}
                onMouseDown={e => e.preventDefault()} onMouseEnter={() => setActive(i)} onClick={() => add(skill)}
                className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-3 ${i === chosen ? 'bg-tint' : ''}`}>
                {own && i === options.length - 1 ? <><Plus size={16} className="shrink-0" /> Add “{skill}”</> : skill}
              </li>
            ))}
          </ul>
        )}
      </div>
      {ideas.length > 0 && !full && (
        <div className="mt-3 flex flex-wrap gap-2" aria-label="Popular choices" role="group">
          {ideas.map(skill => (
            <button key={skill} type="button" onClick={() => add(skill)}
              className="min-h-9 rounded-lg border-[1.5px] border-line bg-raised px-3 text-sm font-medium text-ink transition hover:border-penink">
              {skill.replace(/ \((Beginner|Advanced|IAS|Confidence|for Non|UI\/UX).*\)/, '')}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
