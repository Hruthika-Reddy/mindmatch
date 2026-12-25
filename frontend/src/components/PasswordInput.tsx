import { Eye, EyeOff } from 'lucide-react';
import { useState, type InputHTMLAttributes } from 'react';

export default function PasswordInput(props: InputHTMLAttributes<HTMLInputElement>) {
  const [shown, setShown] = useState(false);
  return (
    <span className="relative block">
      <input {...props} type={shown ? 'text' : 'password'} required className="field !pr-12" />
      <button type="button" aria-label={shown ? 'Hide password' : 'Show password'} onClick={() => setShown(!shown)}
        className="absolute inset-y-0 right-1 grid w-11 place-items-center text-soft">{shown ? <EyeOff size={19} /> : <Eye size={19} />}</button>
    </span>
  );
}
