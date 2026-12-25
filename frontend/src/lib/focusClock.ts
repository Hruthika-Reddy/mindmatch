import type { FocusRoom } from '../types';

/** Where a room is in its cycle. The server uses the same sum, so everyone sees the same clock. */
export function phaseAt(room: Pick<FocusRoom, 'focus' | 'rest' | 'started_at'>, now: number) {
  const cycle = (room.focus + room.rest) * 60;
  const at = (((now - new Date(room.started_at).getTime()) / 1000) % cycle + cycle) % cycle;
  const focusing = at < room.focus * 60;
  const length = (focusing ? room.focus : room.rest) * 60;
  const left = Math.ceil((focusing ? room.focus * 60 : cycle) - at);
  return { focusing, left, progress: 1 - left / length };
}

export function mmss(seconds: number) {
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}
