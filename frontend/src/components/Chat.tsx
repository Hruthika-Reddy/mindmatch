import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, CalendarPlus, Coins, Paperclip, PenLine, Phone, Send, Video } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent } from 'react';
import toast from 'react-hot-toast';
import { Link } from 'react-router';
import type { Message, MessageType, PublicUser } from '../types';
import { useMe } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { SOCKET_URL, connectionsQuery, errorMessage, get, http, queryClient, refresh } from '../lib/api';
import { clock, firstName, timeAgo } from '../lib/format';
import { useCall } from './Calls';
import CreditsDialog from './CreditsDialog';
import SessionDialog from './SessionDialog';
import { Avatar, Button, Empty, IconButton, Loading, buttonClass } from './ui';

/** One conversation. `compact` leaves out the top bar, for use beside the board. */
export default function Chat({ id, compact }: { id: string; compact?: boolean }) {
  const me = useMe();
  const call = useCall();
  const { on, off, emit, connected: live } = useSocket();
  const key = ['messages', id];
  const { data: person } = useQuery({ queryKey: ['person', id], queryFn: () => get<PublicUser>(`/users/${id}`) });
  const { data: messages, isPending } = useQuery({ queryKey: key, queryFn: () => get<Message[]>(`/chat/rooms/${id}/messages`), staleTime: 0 });
  const { data: connections } = useQuery(connectionsQuery);
  const connected = !connections || connections.some(c => c.to_user.id === id);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [typing, setTyping] = useState(false);
  const [dialog, setDialog] = useState<'session' | 'credits' | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const stopTyping = useRef<number>(undefined);
  const roomId = [me.id, id].sort().join('_');

  const append = (m: Message) => queryClient.setQueryData<Message[]>(key, old => (old ?? []).some(x => x.id === m.id) ? old : [...(old ?? []), m]);

  useEffect(() => {
    let hide: number | undefined;
    const arrived = (m: Message) => {
      if (m.sender_id !== id) return;
      append(m);
      setTyping(false);
      http.post(`/chat/rooms/${id}/read`).then(() => refresh('chats')).catch(() => {});
    };
    const isTyping = (d: { user_id: string; typing: boolean }) => {
      if (d.user_id !== id) return;
      setTyping(d.typing);
      clearTimeout(hide);
      hide = window.setTimeout(() => setTyping(false), 5000); // in case "stopped typing" gets lost
    };
    on('receive_message', arrived);
    on('user_typing', isTyping);
    return () => { off('receive_message', arrived); off('user_typing', isTyping); clearTimeout(hide); };
  }, [id, on, off]);

  // Opening the chat marks it as read; after a dropped connection, fetch what was missed
  useEffect(() => { if (messages) refresh('chats'); }, [!!messages]);
  useEffect(() => { if (live) refresh('messages'); }, [live]);
  useLayoutEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [messages?.length, typing]);

  const send = async (content: string, type: MessageType = 'text', extra = {}) => {
    try {
      append((await http.post<Message>(`/chat/rooms/${id}/send`, { content, type, ...extra })).data);
      refresh('chats');
      return true;
    } catch (err) { toast.error(errorMessage(err)); return false; }
  };
  const submit = async () => {
    const content = text.trim();
    if (!content || busy) return;
    setBusy(true);
    setText('');
    if (!await send(content)) setText(content);
    setBusy(false);
  };
  const change = (e: ChangeEvent<HTMLTextAreaElement>) => {
    setText(e.target.value);
    if (!stopTyping.current) emit('typing', { room_id: roomId, typing: true });
    clearTimeout(stopTyping.current);
    stopTyping.current = window.setTimeout(() => { stopTyping.current = undefined; emit('typing', { room_id: roomId, typing: false }); }, 1500);
  };
  const upload = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.target, chosen = input.files?.[0];
    if (!chosen) return;
    const form = new FormData();
    form.append('file', chosen);
    const note = toast.loading('Sending file');
    try {
      const { data } = await http.post<{ file_url: string; file_name: string }>('/chat/upload', form);
      await send('', /^image\/(png|jpeg|gif|webp)$/.test(chosen.type) ? 'image' : 'file', { ...data, file_name: data.file_name.slice(0, 200) });
    } catch (err) { toast.error(errorMessage(err)); }
    toast.dismiss(note);
    input.value = '';
  };

  if (!person) return isPending ? <Loading /> : <Empty title="This person isn’t here any more" />;
  return (
    <section aria-label={`Chat with ${person.name}`} className="flex flex-1 flex-col">
      {!compact && <header className="flex items-center gap-2 border-b border-line py-3 md:pt-7">
        <Link to="/messages" aria-label="All messages" className="grid size-10 place-items-center md:hidden"><ArrowLeft size={21} /></Link>
        <Link to={`/people/${id}`} className="flex flex-1 items-center gap-3"><Avatar person={person} size={40} online={person.online} />
          <span><b className="block truncate leading-tight font-semibold">{person.name}</b><span className="block truncate text-sm text-soft">{person.online ? 'Online' : `Active ${timeAgo(person.last_seen)}`}</span></span></Link>
        {connected && <>
          <Link to={`/together/${id}`} className={buttonClass('mark', true)}><PenLine size={17} /> <span className="max-sm:sr-only">Study together</span></Link>
          <IconButton label="Plan a session" onClick={() => setDialog('session')} className="max-sm:hidden"><CalendarPlus size={20} /></IconButton>
          <IconButton label="Credits" onClick={() => setDialog('credits')} className="max-sm:hidden"><Coins size={20} /></IconButton>
          <IconButton label="Voice call" onClick={() => call(person, 'audio')}><Phone size={20} /></IconButton>
          <IconButton label="Video call" onClick={() => call(person, 'video')}><Video size={20} /></IconButton></>}
      </header>}
      <div className="flex-1 overflow-y-auto py-4" role="log">
        {isPending && <Loading />}
        {messages?.map((m, i) => {
          const mine = m.sender_id === me.id;
          const day = new Date(m.created_at).toDateString();
          const newDay = !i || new Date(messages[i - 1].created_at).toDateString() !== day;
          return (
            <div key={m.id}>
              {newDay && <p className="my-4 text-center text-sm text-soft">{day === new Date().toDateString() ? 'Today' : new Date(m.created_at).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</p>}
              <div className={`mb-1.5 flex ${mine ? 'justify-end' : ''}`}>
                <div className={`max-w-[80%] rounded-2xl px-4 py-2.5 break-words ${m.type === 'missed_call' ? 'border border-line' : mine ? 'rounded-br-md bg-pen text-white' : 'rounded-bl-md bg-panel'}`}>
                  {m.type === 'image' && <a href={SOCKET_URL + m.file_url} target="_blank" rel="noreferrer"><img src={SOCKET_URL + m.file_url} alt={m.file_name} className="mb-1 max-h-72 rounded-lg" onLoad={() => end.current?.scrollIntoView({ block: 'end' })} /></a>}
                  {m.type === 'file' && <a href={SOCKET_URL + m.file_url} className="flex items-center gap-2 font-semibold underline"><Paperclip size={16} className="shrink-0" /> {m.file_name || 'File'}</a>}
                  {m.type === 'missed_call' ? (mine ? 'They missed your call' : 'You missed a call') : <span className="whitespace-pre-wrap">{m.content}</span>}
                  <span className={`block text-right text-xs ${mine && m.type !== 'missed_call' ? 'opacity-85' : 'text-soft'}`}>{clock(m.created_at)}</span>
                </div>
              </div>
            </div>
          );
        })}
        {messages?.length === 0 && <p className="py-10 text-center text-soft">Say hello to {firstName(person.name)}, or plan your first session.</p>}
        {typing && <p className="text-sm text-soft">{firstName(person.name)} is typing…</p>}
        <div ref={end} />
      </div>
      {connected ? (
        <form className="flex items-end gap-2 border-t border-line py-3" onSubmit={e => { e.preventDefault(); submit(); }}>
          <input ref={file} type="file" hidden onChange={upload} accept="image/*,.pdf,.doc,.docx,.txt,.zip,.ppt,.pptx,.xls,.xlsx,.csv" />
          <IconButton label="Send a file" onClick={() => file.current?.click()} className="!size-[46px]"><Paperclip size={20} /></IconButton>
          <textarea className="field max-h-36 resize-none [field-sizing:content]" rows={1} aria-label="Message" placeholder="Message" maxLength={10000} value={text} onChange={change}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); } }} />
          <Button type="submit" aria-label="Send" disabled={!text.trim()} className="!min-h-[46px] !px-4"><Send size={19} /></Button>
        </form>
      ) : <p className="border-t border-line py-5 text-center text-soft">You’re not partners, so you can’t send messages. <Link to={`/people/${id}`} className="font-semibold text-penink hover:underline">See profile</Link></p>}
      {dialog === 'session' && <SessionDialog partnerId={id} onClose={() => setDialog(null)} />}
      {dialog === 'credits' && <CreditsDialog to={person} onClose={() => setDialog(null)} />}
    </section>
  );
}
