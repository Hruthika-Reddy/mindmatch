import type { Swap } from '../types';

/** Whose turn it is to teach. Everyone works it out from the start time, so both see the same clock. */
export function turnAt(swap: Swap, now: number) {
  const each = swap.minutes * 60;
  const passed = Math.max(0, (now - new Date(swap.started_at).getTime()) / 1000);
  const index = Math.floor(passed / each);
  const over = index >= swap.turns.length;
  return { index, over, left: over ? 0 : Math.ceil(each - passed % each), progress: Math.min(1, passed / (each * swap.turns.length)) };
}
