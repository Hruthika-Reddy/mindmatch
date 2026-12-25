// Shapes of the data the API sends. Keep in step with backend-fastapi/app.

export type Level = 'Beginner' | 'Intermediate' | 'Advanced';
export type CallType = 'audio' | 'video';

export interface PublicUser {
  id: string;
  name: string;
  bio: string;
  avatar: string;
  college: string;
  subjects: string[];
  skills_have: string[];
  skills_want: string[];
  availability: string[];
  preparation_level: Level;
  skill_credits: number;
  reputation_score: number;
  total_sessions: number;
  mentor_tag: boolean;
  online: boolean;
  last_seen: string;
}

/** The logged-in user. Only they see their own email and phone. */
export interface User extends PublicUser {
  email: string;
  phone: string;
  weekly_goal: number;
}

export type Fit = 'swap' | 'teacher' | 'learner' | 'buddy' | 'other';
export type MatchStatus = 'request_sent' | 'request_received' | 'accepted';

export interface Partner extends PublicUser {
  match_score: number;
  match_status: MatchStatus | null;
  fit: Fit;
  can_teach_me: string[];
  i_can_teach: string[];
  both_learning: string[];
}

export interface Invitation {
  id: string;
  from_user: PublicUser;
  note: string;
  created_at: string;
}

export interface Connection {
  id: string;
  to_user: PublicUser;
}

/** The few details needed to show someone in a chat or call. */
export type Person = Pick<PublicUser, 'id' | 'name' | 'avatar'>;

export interface ChatRoom {
  room_id: string;
  other_user: Person & { online: boolean };
  connected: boolean;
  last_message: string;
  last_message_at: string;
  unread_count: number;
}

export type MessageType = 'text' | 'image' | 'file' | 'missed_call';

export interface Message {
  id: string;
  sender_id: string;
  receiver_id: string;
  content: string;
  type: MessageType;
  file_url: string;
  file_name: string;
  created_at: string;
}

export interface StudySession {
  id: string;
  subject: string;
  scheduled_at: string;
  duration: number;
  status: 'scheduled' | 'completed' | 'cancelled';
  notes: string;
  partner: Person | null;
}

export interface AppNotification {
  id: string;
  type: string;
  title: string;
  message: string;
  meta: Partial<Record<'question_id' | 'caller_id' | 'to_id' | 'requester_id' | 'from_id', string>>;
  read: boolean;
  created_at: string;
}

export interface Transaction {
  id: string;
  direction: 'sent' | 'received';
  amount: number;
  reason: string;
  skill: string;
  other_user: { id: string; name: string };
  created_at: string;
}

export interface Task {
  id: string;
  title: string;
  due: string;
  done: boolean;
}

export interface RoomMember extends Person {
  goal: string;
  joined_at: string;
}

export interface FocusRoom {
  id: string;
  name: string;
  topic: string;
  focus: number;
  rest: number;
  private: boolean;
  started_at: string;
  server_now: string;
  members: RoomMember[];
}

export interface FocusStats {
  today_minutes: number;
  week: number[];
  weekday: number;
  weekly_goal: number;
  streak: number;
  studied_today: boolean;
  total_minutes: number;
  answers_accepted: number;
}

export interface LeaderboardRow extends Person {
  minutes: number;
  is_me: boolean;
}

export type Author = Person & { mentor_tag: boolean };

export interface Answer {
  id: string;
  body: string;
  author: Author;
  is_mine: boolean;
  accepted: boolean;
  created_at: string;
}

export interface Question {
  id: string;
  title: string;
  body: string;
  skill: string;
  author: Author;
  is_mine: boolean;
  answer_count: number;
  solved: boolean;
  created_at: string;
  answers?: Answer[];
}

export interface Review {
  name: string;
  rating: number;
  review: string;
  created_at: string;
}

export interface IncomingCallData {
  from: string;
  from_name: string;
  offer: RTCSessionDescriptionInit;
  call_type: CallType;
}

export interface RoomMessage {
  id: string;
  user_id: string;
  name: string;
  text: string;
}

export type Ink = 'black' | 'blue' | 'red' | 'highlight';

/** One line, or a piece of text at its first point, on a 1600 × 1000 board */
export interface Stroke {
  id: string;
  colour: Ink;
  points: [number, number][];
  text: string;
}

export interface Swap {
  id: string;
  started_at: string;
  minutes: number;
  turns: { teacher: string; skill: string }[];
}

export interface Flashcard { id: string; front: string; back: string; by: string }

export interface Lesson {
  id: string;
  by: string;
  skill: string;
  text: string;
  swap_id: string;
  confirmed: boolean;
  created_at: string;
}

export interface Space {
  swap: Swap | null;
  server_now: string;
  cards: Flashcard[];
  lessons: Lesson[];
  strokes: Stroke[];
}

/** Live events the server sends over Socket.IO. */
export interface ServerEvents {
  receive_message: (message: Message) => void;
  new_notification: (notification: AppNotification) => void;
  user_typing: (data: { user_id: string; room_id: string; typing: boolean }) => void;
  incoming_call: (call: IncomingCallData) => void;
  call_answered: (data: { from: string; answer: RTCSessionDescriptionInit }) => void;
  ice_candidate: (data: { from: string; candidate: RTCIceCandidateInit }) => void;
  call_ended: (data: { from: string; missed?: boolean; declined?: boolean }) => void;
  room_members: (data: { room_id: string; members: RoomMember[] }) => void;
  room_message: (message: RoomMessage) => void;
  focus_moved: (data: { room_id: string }) => void;
  space_here: (data: { space: string; here: string[] }) => void;
  space_changed: (data: { space: string }) => void;
  board_draft: (stroke: Stroke) => void;
  board_stroke: (stroke: Stroke) => void;
  board_erase: (data: { id: string | null }) => void;
}

/** Live events the browser sends. The server works out who sent them. */
export interface ClientEvents {
  typing: (data: { room_id: string; typing: boolean }) => void;
  call_offer: (data: { to: string; offer: RTCSessionDescriptionInit; call_type: CallType }) => void;
  call_answer: (data: { to: string; answer: RTCSessionDescriptionInit }) => void;
  call_ice_candidate: (data: { to: string; candidate: RTCIceCandidate }) => void;
  end_call: (data: { to: string; missed?: boolean; declined?: boolean }) => void;
  join_focus: (data: { room_id: string; goal: string }) => void;
  leave_focus: () => void;
  focus_message: (data: { text: string }) => void;
  join_space: (data: { partner_id: string }) => void;
  leave_space: () => void;
  board_draft: (data: { stroke: Stroke }) => void;
  board_stroke: (data: { stroke: Stroke }) => void;
  board_erase: (data: { id: string | null }) => void;
}
