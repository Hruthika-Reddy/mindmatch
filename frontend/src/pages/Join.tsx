import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import AuthPage from '../components/AuthPage';
import PasswordInput from '../components/PasswordInput';
import { Button, Field, Skill } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { errorMessage } from '../lib/api';

export default function Join() {
  const { user, register } = useAuth();
  const navigate = useNavigate();
  const learn: string[] = useLocation().state?.learn ?? []; // chosen on the home page
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (changes: Partial<typeof form>) => setForm(f => ({ ...f, ...changes }));

  if (user && !busy) return <Navigate to="/" replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await register({ ...form, skills_want: learn });
      navigate('/start', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <AuthPage title="Create your account" intro={learn.length > 0
      ? <>To find people who teach {learn.map(s => <span key={s}><Skill tone="learn">{s}</Skill> </span>)}</> : 'Three things, then you’re in.'}>
      <form onSubmit={submit} className="space-y-5">
        <Field label="Your name"><input className="field" required maxLength={100} autoComplete="name" value={form.name} onChange={e => set({ name: e.target.value })} /></Field>
        <Field label="Email"><input type="email" className="field" required autoComplete="email" value={form.email} onChange={e => set({ email: e.target.value })} /></Field>
        <Field label="Password" hint="At least 6 characters"><PasswordInput minLength={6} autoComplete="new-password" value={form.password} onChange={e => set({ password: e.target.value })} /></Field>
        {error && <p role="alert" className="font-medium text-red">{error}</p>}
        <Button type="submit" busy={busy} className="w-full">Create account</Button>
      </form>
      <p className="mt-6">Already have one? <Link to="/login" className="font-semibold text-penink hover:underline">Log in</Link></p>
    </AuthPage>
  );
}
