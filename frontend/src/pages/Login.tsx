import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import AuthPage from '../components/AuthPage';
import PasswordInput from '../components/PasswordInput';
import { Button, Field } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { errorMessage } from '../lib/api';

export default function Login() {
  const { login } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await login(identifier, password); // GuestOnly then opens the app
    } catch (err) {
      const message = errorMessage(err);
      setError(message === 'Invalid credentials' ? 'That email and password don’t match. Check them and try again.' : message);
      setBusy(false);
    }
  };

  return (
    <AuthPage title="Welcome back">
      <form onSubmit={submit} className="space-y-5">
        <Field label="Email or phone"><input className="field" required autoComplete="username" value={identifier} onChange={e => setIdentifier(e.target.value)} /></Field>
        <Field label="Password"><PasswordInput autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} /></Field>
        {error && <p role="alert" className="font-medium text-red">{error}</p>}
        <Button type="submit" busy={busy} className="w-full">Log in</Button>
      </form>
      <p className="mt-6 flex flex-wrap justify-between gap-3">
        <Link to="/forgot" className="font-semibold text-penink hover:underline">Forgot your password?</Link>
        <Link to="/join" className="font-semibold text-penink hover:underline">Create an account</Link>
      </p>
    </AuthPage>
  );
}
