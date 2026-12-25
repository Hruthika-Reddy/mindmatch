import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import App from '../App';
import { AuthProvider } from '../context/AuthContext';
import { ThemeProvider } from '../context/ThemeContext';
import { TOKEN_KEY, http, queryClient } from '../lib/api';

vi.mock('socket.io-client', () => ({ io: () => ({ on() {}, off() {}, emit() {}, disconnect() {}, connected: false }) }));

const asha = {
  id: 'a1', name: 'Asha Rao', email: 'asha@example.com', phone: '', avatar: '', bio: '', college: '', year: '', subjects: [],
  skills_have: [] as string[], skills_want: [] as string[], availability: [], preparation_level: 'Beginner', weekly_goal: 300,
  skill_credits: 100, reputation_score: 0, total_sessions: 0, mentor_tag: false, online: true, last_seen: null,
};
const ravi = {
  ...asha, id: 'r1', name: 'Ravi Kumar', skills_have: ['Guitar'], skills_want: ['Python'], match_score: 90, match_reasons: [],
  match_status: null as string | null, fit: 'swap', can_teach_me: ['Guitar'], i_can_teach: ['Python'], both_learning: [],
};

type Reply = unknown | ((data: any) => unknown);
let replies: Record<string, Reply>;
let sent: { call: string; data: any }[];

/** Answer requests from `replies`, so the tests need no server */
beforeEach(() => {
  sent = [];
  replies = {
    'GET /matching/partners': [ravi], 'GET /skills/suggest': ['Python', 'Python Django'],
    'GET /focus/stats': { week: [0, 30, 0, 0, 0, 0, 0], weekday: 1, weekly_goal: 300, streak: 1, studied_today: true, total_minutes: 30, answers_accepted: 0 },
  };
  http.defaults.adapter = async config => {
    const call = `${config.method!.toUpperCase()} ${config.url}`;
    const data = config.data ? JSON.parse(config.data) : undefined;
    if (call !== 'GET /skills/suggest') sent.push({ call, data });
    const reply = replies[call] ?? [];
    return { data: typeof reply === 'function' ? reply(data) : reply, status: 200, statusText: 'OK', headers: {}, config };
  };
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  // New browsers return a promise from these
  window.scrollTo = (() => Promise.resolve()) as any;
  Element.prototype.scrollIntoView = (() => Promise.resolve()) as any;
});
afterEach(() => { cleanup(); localStorage.clear(); queryClient.clear(); });

function open(path: string, user?: object) {
  if (user) { localStorage.setItem(TOKEN_KEY, 't'); replies['GET /auth/me'] = user; }
  window.history.pushState(null, '', path);
  render(<QueryClientProvider client={queryClient}><ThemeProvider><AuthProvider><App /></AuthProvider></ThemeProvider></QueryClientProvider>);
}
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const request = (call: string) => sent.find(s => s.call === call)?.data;

test('a skill picked on the home page is carried through a three-field sign-up to the matches', async () => {
  replies['POST /auth/register'] = (d: any) => ({ token: 't', user: { ...asha, skills_want: d.skills_want } });
  replies['PUT /users/profile'] = (d: any) => ({ ...asha, skills_want: ['Python'], ...d });
  open('/');
  fireEvent.click(await screen.findByRole('button', { name: 'Python' }));
  fireEvent.click(screen.getByRole('button', { name: 'Find my study partner' }));

  await screen.findByRole('heading', { name: 'Create your account' });
  expect(document.querySelectorAll('form input')).toHaveLength(3);
  type('Your name', 'Asha Rao');
  type('Email', 'asha@example.com');
  type(/^Password/, 'secret12');
  fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

  // "What do you want to learn?" was already answered, so it isn't asked again
  await screen.findByRole('heading', { name: 'What could you help someone with?' });
  expect(request('POST /auth/register')).toEqual({ name: 'Asha Rao', email: 'asha@example.com', password: 'secret12', skills_want: ['Python'] });
  fireEvent.click(screen.getByRole('button', { name: 'Nothing yet, skip' }));
  await screen.findByText('Ravi Kumar');
});

test('skills can be found by typing, picked with the keyboard, or added in your own words', async () => {
  replies['PUT /users/profile'] = (d: any) => ({ ...asha, ...d });
  open('/start', asha);
  const box = await screen.findByRole('combobox');
  fireEvent.focus(box);
  fireEvent.change(box, { target: { value: 'pyth' } });
  await screen.findByRole('option', { name: 'Python Django' });
  fireEvent.keyDown(box, { key: 'ArrowDown' });
  fireEvent.keyDown(box, { key: 'Enter' });
  expect(screen.getByRole('button', { name: 'Remove Python Django' })).toBeTruthy();

  replies['GET /skills/suggest'] = [];
  fireEvent.change(box, { target: { value: 'Tabla' } });
  fireEvent.click(await screen.findByRole('option', { name: 'Add “Tabla”' }));
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  await waitFor(() => expect(request('PUT /users/profile')).toEqual({ skills_want: ['Python Django', 'Tabla'] }));
});

test('an invitation starts with a note about the swap, which can be changed', async () => {
  open('/partners', { ...asha, skills_have: ['Python'], skills_want: ['Guitar'] });
  fireEvent.click(await screen.findByRole('button', { name: 'Invite to study' }));
  const note = screen.getByLabelText(/^Your note/) as HTMLTextAreaElement;
  expect(note.value).toContain('I can help you with Python');
  fireEvent.change(note, { target: { value: 'Hello!' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send invitation' }));
  await waitFor(() => expect(request('POST /match-requests/send/r1')).toEqual({ note: 'Hello!' }));
});

test('people who are not partners can read the old chat but not write', async () => {
  replies['GET /users/r1'] = ravi;
  open('/messages/r1', asha);
  await screen.findByText(/You’re not partners/);
  expect(screen.queryByLabelText('Message')).toBeNull();
});

test('a room shows the shared timer and asks what you are working on', async () => {
  const now = new Date().toISOString();
  replies['GET /focus/rooms/library'] = { id: 'library', name: 'Library', topic: '', focus: 25, rest: 5, started_at: now, server_now: now, private: false, members: [{ id: 'r1', name: 'Ravi Kumar', avatar: '', goal: 'Chapter 4' }] };
  open('/rooms/library', asha);
  expect((await screen.findByRole('timer')).textContent).toMatch(/^2[45]:\d\d$/);
  screen.getByText('Chapter 4');
  screen.getByLabelText('What are you working on?');
});

test('a partner is one tap from studying, messaging and calling', async () => {
  replies['GET /match-requests/accepted'] = [{ id: 'c1', to_user: ravi }];
  open('/', asha);
  expect((await screen.findByRole('link', { name: 'Study together' })).getAttribute('href')).toBe('/together/r1');
  screen.getByRole('link', { name: 'Message Ravi Kumar' });
  screen.getByRole('button', { name: 'Voice call Ravi Kumar' });
  screen.getByRole('button', { name: 'Video call Ravi Kumar' });
});

const space = { swap: null as object | null, server_now: '', cards: [], lessons: [], strokes: [] };

test('a swap starts from what each can teach', async () => {
  replies['GET /match-requests/accepted'] = [{ id: 'c1', to_user: ravi }];
  replies['GET /users/r1'] = ravi;
  replies['GET /together/r1'] = { ...space, server_now: new Date().toISOString() };
  open('/together/r1', asha);
  await screen.findByRole('img', { name: /Board shared with Ravi/ });
  fireEvent.click(screen.getByRole('button', { name: 'Start a swap' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Start' }));
  await waitFor(() => expect(request('POST /together/r1/swap')).toEqual({ i_teach: 'Python', they_teach: 'Guitar', minutes: 25, me_first: true }));
});

test('after being taught, the learner explains it back', async () => {
  const now = Date.now();
  replies['GET /match-requests/accepted'] = [{ id: 'c1', to_user: ravi }];
  replies['GET /users/r1'] = ravi;
  replies['GET /together/r1'] = { ...space, server_now: new Date(now).toISOString(), swap: { id: 's1', minutes: 10, started_at: new Date(now - 11 * 60000).toISOString(),
    turns: [{ teacher: 'r1', skill: 'Guitar' }, { teacher: 'a1', skill: 'Python' }] } };
  open('/together/r1', asha);
  await screen.findByText('Your turn to teach');
  type(/^Explain what you just learned/, 'G needs three fingers');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(request('POST /together/r1/lessons')).toEqual({ text: 'G needs three fingers', skill: 'Guitar', swap_id: 's1' }));
});

test('ticking a task saves it', async () => {
  replies['GET /tasks/'] = [{ id: 't1', title: 'Revise loops', due: null, done: false }];
  open('/', asha);
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Revise loops' }));
  await waitFor(() => expect(request('PATCH /tasks/t1')).toEqual({ done: true }));
});

test('pages for members send visitors to the home page', async () => {
  open('/partners');
  await screen.findByRole('heading', { name: /Teach what you know/ });
  expect(window.location.pathname).toBe('/welcome');
});

test('moving between pages, into a chat and out again', async () => {
  replies['GET /users/r1'] = ravi;
  replies['GET /match-requests/accepted'] = [{ id: 'c1', to_user: ravi }];
  open('/', asha);
  await screen.findByRole('heading', { name: /Asha/ });
  const go = (name: string) => fireEvent.click(screen.getAllByRole('link', { name })[0]);
  go('Messages');
  fireEvent.click(await screen.findByRole('link', { name: /Ravi Kumar/ }));
  await screen.findByLabelText('Message');
  go('Plan');
  await screen.findByRole('heading', { level: 1, name: 'Plan' });
});

test('every page opens for a brand-new member with nothing in it', async () => {
  for (const [path, heading] of [['/', /Asha/], ['/partners', 'Study partners'], ['/rooms', 'Study rooms'], ['/together', 'Study together'], ['/ask', 'Ask'],
    ['/messages', 'Messages'], ['/plan', 'Plan'], ['/credits', 'Your credits'], ['/profile', 'Asha Rao']] as const) {
    replies['GET /matching/partners'] = [];
    open(path, asha);
    await screen.findByRole('heading', { level: 1, name: heading });
    cleanup();
    queryClient.clear();
  }
});
