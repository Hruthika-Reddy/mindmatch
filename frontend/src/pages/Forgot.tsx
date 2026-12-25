import { useState, type FormEvent } from 'react';
import toast from 'react-hot-toast';
import { Link, useNavigate } from 'react-router';
import AuthPage from '../components/AuthPage';
import PasswordInput from '../components/PasswordInput';
import { Button, Field } from '../components/ui';
import { errorMessage, http } from '../lib/api';

export default function Forgot() {
  const navigate = useNavigate();
  const [identifier, setIdentifier] = useState('');
  const [sent, setSent] = useState(false);
  const [otp, setOtp] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (!sent) {
        await http.post('/auth/forgot-password', { identifier });
        setSent(true);
      } else {
        await http.post('/auth/reset-password', { identifier, otp, new_password: password });
        toast.success('Password changed. Log in with the new one.');
        navigate('/login');
      }
    } catch (err) { setError(errorMessage(err)); }
    setBusy(false);
  };

  return (
    <AuthPage title={sent ? 'Enter your code' : 'Reset your password'}
      intro={sent ? `If ${identifier} has an account, a 6-digit code is on its way. It works for 15 minutes.` : 'We’ll email you a code.'}>
      <form onSubmit={submit} className="space-y-5">
        {!sent ? <Field label="Email"><input type="email" className="field" required autoComplete="username" value={identifier} onChange={e => setIdentifier(e.target.value)} /></Field> : <>
          <Field label="Code"><input className="field" required inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" title="6 digits" maxLength={6} value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, ''))} /></Field>
          <Field label="New password" hint="At least 6 characters"><PasswordInput minLength={6} autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} /></Field>
        </>}
        {error && <p role="alert" className="font-medium text-red">{error}</p>}
        <Button type="submit" busy={busy} className="w-full">{sent ? 'Change password' : 'Email me a code'}</Button>
      </form>
      <p className="mt-6 flex justify-between gap-3">
        <Link to="/login" className="font-semibold text-penink hover:underline">Back to log in</Link>
        {sent && <button type="button" className="font-semibold text-penink hover:underline" onClick={() => setSent(false)}>Send another code</button>}
      </p>
    </AuthPage>
  );
}
