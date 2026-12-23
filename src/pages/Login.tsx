import { useState, type FormEvent } from 'react';
import { LogIn } from 'lucide-react';
import { Logo } from '../components/layout/Sidebar';
import { Button, Field, Input } from '../components/ui/primitives';
import { login, useAuth } from '../lib/auth';
import { useSettings } from '../lib/hooks';
import { apiBase } from '../lib/notify';

export default function Login() {
  const base = apiBase(useSettings());
  const signIn = useAuth((s) => s.signIn);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await login(base, email.trim(), password);
      signIn(res.token, res.user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-screen place-items-center px-4 py-10">
      <div className="glass w-full max-w-sm rounded-[1.75rem] p-6 sm:p-8">
        <div className="-mx-5 -mt-5 mb-2">
          <Logo />
        </div>
        <h1 className="font-display text-2xl font-semibold">Welcome back</h1>
        <p className="muted mt-1 text-sm">Sign in to open your studio.</p>

        <form onSubmit={submit} className="mt-6 space-y-4">
          <Field label="Email">
            <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="you@example.com" />
          </Field>
          <Field label="PIN">
            <Input
              type="password"
              inputMode="numeric"
              pattern="[0-9]{4}"
              maxLength={4}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value.replace(/\D/g, '').slice(0, 4))}
              autoComplete="current-password"
              placeholder="4-digit PIN"
            />
          </Field>

          {error && <p className="rounded-xl bg-rose-500/10 px-3 py-2 text-sm font-medium text-rose-600 dark:text-rose-400">{error}</p>}

          <Button type="submit" variant="primary" loading={busy} icon={<LogIn className="h-4 w-4" />} className="w-full justify-center">
            Sign in
          </Button>
          {busy && <p className="muted text-center text-xs">The server may need up to a minute to wake up.</p>}
        </form>
      </div>
    </div>
  );
}