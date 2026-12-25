import type { FocusStats } from '../types';
import { DAYS, hours } from '../lib/format';

export default function WeekChart({ stats }: { stats: FocusStats }) {
  const daily = stats.weekly_goal / 7;
  const top = Math.max(daily * 1.25, ...stats.week, 1);
  return (
    <div className="relative grid h-36 grid-cols-7 gap-2 sm:gap-3">
      <div aria-hidden className="absolute inset-x-0 border-t-2 border-dashed border-current opacity-45" style={{ bottom: `calc(28px + (100% - 28px) * ${daily / top})` }} />
      {stats.week.map((minutes, i) => (
        <div key={DAYS[i]} className="flex h-full flex-col justify-end" role="img" aria-label={`${DAYS[i]}: ${hours(minutes)}`} title={`${DAYS[i]}: ${hours(minutes)}`}>
          <div className="flex min-h-0 flex-1 items-end">
            <div className={`w-full rounded-t-md ${i === stats.weekday ? 'bg-mark' : 'bg-white/45'}`} style={{ height: minutes ? `${Math.max(4, minutes / top * 100)}%` : 3 }} />
          </div>
          <div className={`h-7 pt-1 text-center text-sm ${i === stats.weekday ? 'font-bold' : ''}`}>{DAYS[i].slice(0, 3)}</div>
        </div>
      ))}
    </div>
  );
}
