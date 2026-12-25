import { Eraser, Highlighter, Pen, Trash2, Type, Undo2 } from 'lucide-react';
import { memo, useEffect, useRef, useState, type PointerEvent } from 'react';
import toast from 'react-hot-toast';
import type { Ink, Space, Stroke } from '../types';
import { useSocket } from '../context/SocketContext';
import { queryClient } from '../lib/api';
import { Button, Dialog } from './ui';

const W = 1600, H = 1000;
const INKS: Record<Ink, string> = { black: '#14162b', blue: '#2340d9', red: '#c92a2e', highlight: '#ffe45c' };
type Tool = Ink | 'text' | 'eraser';
const TOOLS: { id: Tool; label: string }[] = [
  { id: 'black', label: 'Black pen' }, { id: 'blue', label: 'Blue pen' }, { id: 'red', label: 'Red pen' },
  { id: 'highlight', label: 'Highlighter' }, { id: 'text', label: 'Text' }, { id: 'eraser', label: 'Eraser' }];

const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');

const Mark = memo(function Mark({ s, onErase }: { s: Stroke; onErase?: (id: string) => void }) {
  const erase = onErase && { onPointerDown: () => onErase(s.id), onPointerEnter: (e: PointerEvent) => { if (e.buttons) onErase(s.id); }, style: { cursor: 'pointer' } };
  const [x, y] = s.points[0];
  if (s.text) return <text x={x} y={y} fill={INKS[s.colour]} fontSize={38} fontWeight={500} {...erase}>{s.text}</text>;
  const line = { fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const,
    points: (s.points.length > 1 ? s.points : [[x, y], [x + 1, y]]).map(p => p.join()).join(' ') };
  return (
    <g {...erase}>
      <polyline {...line} stroke={INKS[s.colour]} strokeWidth={s.colour === 'highlight' ? 34 : 6} opacity={s.colour === 'highlight' ? 0.55 : 1} />
      {erase && <polyline {...line} stroke="transparent" strokeWidth={44} pointerEvents="stroke" />}
    </g>
  );
});

/** A whiteboard both partners draw on at the same time */
export default function Board({ partnerId, strokes, partnerName }: { partnerId: string; strokes: Stroke[]; partnerName: string }) {
  const { on, off, ask, emit, connected } = useSocket();
  const [tool, setTool] = useState<Tool>('black');
  const [mine, setMine] = useState<Stroke | null>(null);
  const [theirs, setTheirs] = useState<Stroke | null>(null);
  const [typing, setTyping] = useState<{ at: [number, number]; text: string } | null>(null);
  const [clearing, setClearing] = useState(false);
  const svg = useRef<SVGSVGElement>(null);
  const drawing = useRef<Stroke>(undefined);
  const lastSent = useRef(0);
  const myIds = useRef<string[]>([]);

  const update = (change: (list: Stroke[]) => Stroke[]) =>
    queryClient.setQueryData<Space>(['space', partnerId], old => old && { ...old, strokes: change(old.strokes) });

  useEffect(() => {
    const draft = (s: Stroke) => setTheirs(s);
    const done = (s: Stroke) => { setTheirs(null); update(list => list.some(x => x.id === s.id) ? list : [...list, s]); };
    const erased = ({ id }: { id: string | null }) => { setTheirs(null); update(list => id ? list.filter(s => s.id !== id) : []); };
    on('board_draft', draft);
    on('board_stroke', done);
    on('board_erase', erased);
    return () => { off('board_draft', draft); off('board_stroke', done); off('board_erase', erased); };
  }, [on, off, partnerId]);

  const failed = () => {
    toast.error('That didn’t reach the board. Check your connection.', { id: 'board' });
    queryClient.invalidateQueries({ queryKey: ['space', partnerId] });
  };
  const save = async (stroke: Stroke) => {
    update(list => [...list, stroke]);
    myIds.current.push(stroke.id);
    if (!await ask('board_stroke', { stroke }).catch(() => false)) failed();
  };
  const erase = async (id: string | null) => {
    update(list => id ? list.filter(s => s.id !== id) : []);
    if (!await ask('board_erase', { id }).catch(() => false)) failed();
  };
  const eraseRef = useRef(erase);
  eraseRef.current = erase;
  const eraseOne = useRef((id: string) => { eraseRef.current(id); }).current;

  const undo = () => {
    const id = myIds.current.pop();
    if (id) erase(id);
  };

  const place = (e: { clientX: number; clientY: number }): [number, number] => {
    const box = svg.current!.getBoundingClientRect();
    const clamp = (v: number, max: number) => Math.max(0, Math.min(max, Math.round(v)));
    return [clamp((e.clientX - box.left) / box.width * W, W), clamp((e.clientY - box.top) / box.height * H, H)];
  };

  const addText = () => {
    if (typing?.text.trim()) save({ id: newId(), colour: 'black', points: [typing.at], text: typing.text.trim() });
    setTyping(null);
  };
  const down = (e: PointerEvent) => {
    if (e.button || !connected || tool === 'eraser') return;
    if (tool === 'text') {
      e.preventDefault(); // keep the focus on the new text box
      if (typing) addText();
      const [x, y] = place(e);
      return setTyping({ at: [Math.min(x, W - 300), Math.max(y, 40)], text: '' });
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = { id: newId(), colour: tool, points: [place(e)], text: '' };
    setMine(drawing.current);
  };
  const move = (e: PointerEvent) => {
    const s = drawing.current;
    if (!s) return;
    const [x, y] = place(e), [px, py] = s.points.at(-1)!;
    if (Math.hypot(x - px, y - py) < 4 || s.points.length >= 1500) return;
    setMine(drawing.current = { ...s, points: [...s.points, [x, y]] });
    if (performance.now() - lastSent.current > 70) {
      lastSent.current = performance.now();
      emit('board_draft', { stroke: drawing.current });
    }
  };
  const up = () => {
    if (drawing.current) save(drawing.current);
    drawing.current = undefined;
    setMine(null);
  };

  return (
    <section aria-label="Shared board">
      <div className="mb-2 flex items-center gap-0.5 sm:gap-1">
        {TOOLS.map(t => (
          <button key={t.id} type="button" aria-label={t.label} title={t.label} aria-pressed={tool === t.id} onClick={() => setTool(t.id)}
            className={`grid size-9 sm:size-10 place-items-center rounded-[10px] ${tool === t.id ? 'bg-ink text-bg' : 'text-soft hover:bg-panel'}`}>
            {t.id === 'text' ? <Type size={19} /> : t.id === 'eraser' ? <Eraser size={19} />
              : <span className="flex flex-col items-center gap-0.5">{t.id === 'highlight' ? <Highlighter size={17} /> : <Pen size={17} />}
                <span className="h-1 w-5 rounded-full ring-1 ring-white/50" style={{ background: INKS[t.id] }} /></span>}
          </button>
        ))}
        <span className="flex-1" />
        <button type="button" aria-label="Undo my last mark" title="Undo my last mark" onClick={undo} className="grid size-9 sm:size-10 place-items-center rounded-[10px] text-soft hover:bg-panel"><Undo2 size={19} /></button>
        <button type="button" aria-label="Clear the board" title="Clear the board" disabled={!strokes.length} onClick={() => setClearing(true)} className="grid size-9 sm:size-10 place-items-center rounded-[10px] text-soft hover:bg-panel"><Trash2 size={18} /></button>
      </div>
      <div className="relative overflow-hidden rounded-xl border border-line bg-white [container-type:inline-size]">
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Board shared with ${partnerName}, ${strokes.length} marks`}
          className={`block w-full touch-none select-none ${tool === 'text' ? 'cursor-text' : tool === 'eraser' ? '' : 'cursor-crosshair'}`}
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <defs><pattern id="squares" width="50" height="50" patternUnits="userSpaceOnUse"><path d="M50 0H0V50" fill="none" stroke="#dfe5f7" strokeWidth="2" /></pattern></defs>
          <rect width={W} height={H} fill="url(#squares)" />
          {strokes.map(s => <Mark key={s.id} s={s} onErase={tool === 'eraser' ? eraseOne : undefined} />)}
          {theirs && <Mark s={theirs} />}
          {mine && <Mark s={mine} />}
        </svg>
        {typing && <input autoFocus aria-label="Text for the board" maxLength={200} value={typing.text}
          onChange={e => setTyping({ ...typing, text: e.target.value })} onBlur={addText}
          onKeyDown={e => { if (e.key === 'Enter') addText(); if (e.key === 'Escape') setTyping(null); }}
          className="absolute -translate-y-[80%] rounded border-2 border-[#2340d9] bg-white px-1 text-[max(16px,2.4cqw)] font-medium text-[#14162b] outline-none"
          style={{ left: `${typing.at[0] / W * 100}%`, top: `${typing.at[1] / H * 100}%`, width: `${(W - typing.at[0]) / W * 100}%`, maxWidth: 420 }} />}
      </div>
      {clearing && (
        <Dialog title="Clear the whole board?" onClose={() => setClearing(false)}>
          <p>This clears it for {partnerName} too, and can’t be undone.</p>
          <Button look="danger" className="mt-6 w-full" onClick={() => { erase(null); setClearing(false); }}>Clear board</Button>
        </Dialog>
      )}
    </section>
  );
}
