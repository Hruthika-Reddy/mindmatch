import { Maximize2, Mic, MicOff, Minimize2, Phone, PhoneOff, Video, VideoOff } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import toast from 'react-hot-toast';
import { useLocation } from 'react-router';
import type { CallType, IncomingCallData } from '../types';
import { useSocket } from '../context/SocketContext';
import { firstName } from '../lib/format';
import { mmss } from '../lib/focusClock';
import { Button } from './ui';

interface Peer { id: string; name: string }
interface ActiveCall { peer: Peer; type: CallType; offer?: RTCSessionDescriptionInit; early?: RTCIceCandidateInit[] }

const CallContext = createContext<(peer: Peer, type: CallType) => void>(() => {});
/** Returns a function that calls someone, from any page */
export const useCall = () => useContext(CallContext);

export function CallProvider({ children }: { children: ReactNode }) {
  const { emit, on, off } = useSocket();
  const [ringing, setRinging] = useState<IncomingCallData | null>(null);
  const [active, setActive] = useState<ActiveCall | null>(null);
  const early = useRef<RTCIceCandidateInit[]>([]);
  const busy = useRef(false);
  busy.current = !!active || !!ringing;

  useEffect(() => {
    const ring = (call: IncomingCallData) => {
      if (busy.current) return emit('end_call', { to: call.from, declined: true });
      early.current = [];
      setRinging(call);
    };
    on('incoming_call', ring);
    return () => off('incoming_call', ring);
  }, [on, off, emit]);

  // While ringing: keep the caller's network details for when we accept,
  // and stop ringing if they hang up.
  useEffect(() => {
    if (!ringing) return;
    const keep = (d: { from: string; candidate: RTCIceCandidateInit }) => { if (d.from === ringing.from) early.current.push(d.candidate); };
    const stop = (d: { from: string }) => { if (d.from === ringing.from) setRinging(null); };
    on('ice_candidate', keep);
    on('call_ended', stop);
    return () => { off('ice_candidate', keep); off('call_ended', stop); };
  }, [ringing, on, off]);

  const call = useCallback((peer: Peer, type: CallType) => { if (!busy.current) setActive({ peer, type }); }, []);

  return (
    <CallContext.Provider value={call}>
      {children}
      {ringing && (
        <div role="alertdialog" aria-label={`${ringing.from_name} is calling`}
          className="fixed inset-x-3 top-3 z-[60] rounded-2xl bg-mark p-5 text-onmark shadow-2xl sm:left-auto sm:w-90">
          <p className="font-display text-xl font-bold">{ringing.from_name}</p>
          <p className="mb-4">{ringing.call_type === 'audio' ? 'Voice call' : 'Video call'}</p>
          <div className="flex gap-2">
            <Button className="flex-1" onClick={() => {
              setActive({ peer: { id: ringing.from, name: ringing.from_name }, type: ringing.call_type || 'video', offer: ringing.offer, early: early.current });
              setRinging(null);
            }}><Phone size={18} /> Answer</Button>
            <Button look="line" className="flex-1" onClick={() => { emit('end_call', { to: ringing.from, declined: true }); setRinging(null); }}>Decline</Button>
          </div>
        </div>
      )}
      {active && <CallScreen key={active.peer.id} {...active} onEnd={() => setActive(null)} />}
    </CallContext.Provider>
  );
}

// STUN finds each side's public address. TURN passes the call through a server
// when a direct connection is blocked. This public one is fine for a demo;
// use your own for real users.
const ICE_SERVERS: RTCIceServer[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  { urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turn:openrelay.metered.ca:443?transport=tcp'],
    username: 'openrelayproject', credential: 'openrelayproject' },
];

function CallScreen({ peer, type, offer, early, onEnd }: ActiveCall & { onEnd: () => void }) {
  const { emit, on, off } = useSocket();
  const localRef = useRef<HTMLVideoElement>(null);
  const remoteRef = useRef<HTMLVideoElement>(null);
  const pc = useRef<RTCPeerConnection>(undefined);
  const stream = useRef<MediaStream>(undefined);
  const answered = useRef(!!offer);
  const [connected, setConnected] = useState(false);
  // Small in the study space, so the board stays usable during the call
  const [small, setSmall] = useState(useLocation().pathname.startsWith('/together/'));
  const [moved, setMoved] = useState({ x: 0, y: 0 });
  const panel = useRef<HTMLDivElement>(null);
  const [seconds, setSeconds] = useState(0);
  const [muted, setMuted] = useState(false);
  const [videoOff, setVideoOff] = useState(type === 'audio');

  useEffect(() => {
    let closed = false;
    const waiting = [...(early ?? [])];
    const connection = pc.current = new RTCPeerConnection({ iceServers: ICE_SERVERS });

    // Network details can only be added once the other side's description is set
    const addWaiting = async () => {
      for (const c of waiting.splice(0)) {
        try { await connection.addIceCandidate(c); } catch { /* an unusable route; others will do */ }
      }
    };
    connection.ontrack = e => { if (remoteRef.current) remoteRef.current.srcObject = e.streams[0]; };
    connection.onicecandidate = e => { if (e.candidate) emit('call_ice_candidate', { to: peer.id, candidate: e.candidate }); };
    connection.onconnectionstatechange = () => {
      if (connection.connectionState === 'connected') setConnected(true);
      if (connection.connectionState === 'failed') toast.error('The call couldn’t connect');
    };

    const begin = async () => {
      try {
        const media = await navigator.mediaDevices.getUserMedia({ video: type === 'video', audio: true });
        if (closed) return media.getTracks().forEach(t => t.stop());
        stream.current = media;
        if (localRef.current) localRef.current.srcObject = media;
        media.getTracks().forEach(t => connection.addTrack(t, media));
      } catch {
        toast.error('Allow the camera and microphone in your browser, then try again.');
        // Still able to see and hear the other person
        connection.addTransceiver('audio', { direction: 'recvonly' });
        if (type === 'video') connection.addTransceiver('video', { direction: 'recvonly' });
      }
      if (closed) return;
      if (offer) {
        await connection.setRemoteDescription(offer);
        await addWaiting();
        const answer = await connection.createAnswer();
        await connection.setLocalDescription(answer);
        emit('call_answer', { to: peer.id, answer });
      } else {
        const mine = await connection.createOffer();
        await connection.setLocalDescription(mine);
        emit('call_offer', { to: peer.id, offer: mine, call_type: type });
      }
    };

    const onAnswer = async (d: { from: string; answer: RTCSessionDescriptionInit }) => {
      if (d.from !== peer.id || connection.signalingState !== 'have-local-offer') return;
      answered.current = true;
      await connection.setRemoteDescription(d.answer);
      await addWaiting();
    };
    const onCandidate = async (d: { from: string; candidate: RTCIceCandidateInit }) => {
      if (d.from !== peer.id) return;
      waiting.push(d.candidate);
      if (connection.remoteDescription) await addWaiting();
    };
    const onEnded = (d: { from: string; declined?: boolean }) => {
      if (d.from !== peer.id) return;
      toast(d.declined ? `${firstName(peer.name)} can’t talk right now` : 'Call ended');
      onEnd();
    };

    begin().catch(() => { if (!closed) { toast.error('The call couldn’t start'); onEnd(); } });
    on('call_answered', onAnswer);
    on('ice_candidate', onCandidate);
    on('call_ended', onEnded);
    return () => {
      closed = true;
      off('call_answered', onAnswer);
      off('ice_candidate', onCandidate);
      off('call_ended', onEnded);
      stream.current?.getTracks().forEach(t => t.stop());
      connection.close();
    };
  }, []);

  useEffect(() => {
    if (!connected) return;
    const id = setInterval(() => setSeconds(s => s + 1), 1000);
    return () => clearInterval(id);
  }, [connected]);

  const hangUp = () => {
    emit('end_call', { to: peer.id, missed: !answered.current });
    onEnd();
  };
  const flip = (kind: 'audio' | 'video', offNow: boolean) =>
    stream.current?.getTracks().filter(t => t.kind === kind).forEach(t => { t.enabled = !offNow; });

  /** Drag the small call window, keeping it on the screen */
  const drag = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!small || !panel.current) return;
    const area = e.currentTarget, box = panel.current.getBoundingClientRect();
    const from = { x: e.clientX, y: e.clientY };
    const keep = (by: number, start: number, end: number, size: number) => Math.max(-start, Math.min(size - end, by));
    area.setPointerCapture(e.pointerId);
    area.onpointermove = m => setMoved({
      x: moved.x + keep(m.clientX - from.x, box.left, box.right, window.innerWidth),
      y: moved.y + keep(m.clientY - from.y, box.top, box.bottom, window.innerHeight),
    });
    area.onpointerup = area.onpointercancel = () => { area.onpointermove = null; };
  };

  const round = `${small ? 'size-9 md:size-10 [&_svg]:size-5' : 'size-14'} grid place-items-center rounded-full text-white transition`;
  return (
    <div ref={panel} role="dialog" aria-label={`Call with ${peer.name}`} style={small ? { transform: `translate(${moved.x}px, ${moved.y}px)` } : undefined} className={`fixed z-[70] flex flex-col bg-[#0d0f1a] text-white ${small ? 'top-17 right-3 w-40 overflow-hidden rounded-2xl shadow-2xl md:top-auto md:right-4 md:bottom-4 md:w-72' : 'inset-0'}`}>
      <div onPointerDown={drag} title={small ? 'Drag to move' : undefined} className={`relative min-h-0 ${small ? 'cursor-move touch-none ' : ''}${small ? (type === 'audio' ? 'h-16' : 'aspect-video') : 'flex-1'}`}>
        <video ref={remoteRef} autoPlay playsInline className="size-full object-contain" />
        <div className={`absolute inset-x-0 top-0 ${small ? 'px-3 py-2 text-sm [text-shadow:0_1px_3px_#000]' : 'p-5 text-center'}`}>
          <p className={`truncate font-display font-bold ${small ? 'pr-9' : 'text-xl'}`}>{peer.name}</p>
          <p role="status">{connected ? mmss(seconds) : offer ? 'Connecting…' : 'Calling…'}</p>
        </div>
        <video ref={localRef} autoPlay playsInline muted
          className={`absolute rounded-xl border-2 border-white/30 ${small ? 'right-2 bottom-2 w-16' : 'right-4 bottom-4 w-36 sm:w-52'} ${type === 'audio' || videoOff ? 'hidden' : ''}`} />
      </div>
      <button type="button" aria-label={small ? 'Make the call bigger' : 'Make the call smaller'} onClick={() => setSmall(!small)}
        className={`absolute grid place-items-center rounded-full bg-black/40 ${small ? 'top-1.5 right-1.5 size-9' : 'top-4 right-4 size-11'}`}>{small ? <Maximize2 size={17} /> : <Minimize2 size={20} />}</button>
      <div className={`flex justify-center ${small ? 'gap-2 p-2 md:gap-3' : 'gap-4 p-6'}`}>
        <button type="button" aria-pressed={muted} aria-label={muted ? 'Turn microphone on' : 'Turn microphone off'} className={`${round} ${muted ? 'bg-white/40' : 'bg-white/15'}`}
          onClick={() => { flip('audio', !muted); setMuted(!muted); }}>{muted ? <MicOff /> : <Mic />}</button>
        {type === 'video' && <button type="button" aria-pressed={videoOff} aria-label={videoOff ? 'Turn camera on' : 'Turn camera off'} className={`${round} ${videoOff ? 'bg-white/40' : 'bg-white/15'}`}
          onClick={() => { flip('video', !videoOff); setVideoOff(!videoOff); }}>{videoOff ? <VideoOff /> : <Video />}</button>}
        <button type="button" aria-label="End call" className={`${round} bg-[#d6333a]`} onClick={hangUp}><PhoneOff /></button>
      </div>
    </div>
  );
}
