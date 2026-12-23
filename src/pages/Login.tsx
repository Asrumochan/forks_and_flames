import { useEffect, useState, type FormEvent } from 'react';
import { LogIn, UserPlus } from 'lucide-react';
import { Logo } from '../components/layout/Sidebar';
import { Button, Field, Input } from '../components/ui/primitives';
import { fetchAuthConfig, login, signup, useAuth, type SignupMode } from '../lib/auth';
import { useSettings } from '../lib/hooks';
import { apiBase } from '../lib/notify';

export default function Login() {
  const base = apiBase(useSettings());
  const signIn = useAuth((s) => s.signIn);
  const [signupMode, setSignupMode] = useState<SignupMode | null>(null);
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    fetchAuthConfig(base)
      .then(({ signup: m }) => {
        if (!alive) return;
        setSignupMode(m);
        // Nobody has an account yet, so start on the sign-up form.
        if (m === 'first-account') setMode('signup');
      })
      .catch(() => alive && setSignupMode('closed'));
    return () => {
      alive = false;
    };
  }, [base]);

  const canSignup = signupMode === 'first-account' || signupMode === 'invite';
  const isSignup = mode === 'signup' && canSignup;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = isSignup ? await signup(base, name.trim(), email.trim(), password) : await login(base, email.trim(), password);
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
        <h1 className="font-display text-2xl font-semibold">{isSignup ? 'Create your account' : 'Welcome back'}</h1>
        <p className="muted mt-1 text-sm">
          {isSignup
            ? signupMode === 'first-account'
              ? 'You are the first one here, so this account will own the studio.'
              : 'Use the email you were invited with.'
            : 'Sign in to open your studio.'}
        </p>

        <form onSubmit={submit} className="mt-6 space-y-4">
          {isSignup && (
            <Field label="Name">
              <Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder="Your name" />
            </Field>
          )}
          <Field label="Email">
            <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="you@example.com" />
          </Field>
          <Field label="Password" hint={isSignup ? 'At least 8 characters.' : undefined}>
            <Input
              type="password"
              required
              minLength={isSignup ? 8 : undefined}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={isSignup ? 'new-password' : 'current-password'}
            />
          </Field>

          {error && <p className="rounded-xl bg-rose-500/10 px-3 py-2 text-sm font-medium text-rose-600 dark:text-rose-400">{error}</p>}

          <Button
            type="submit"
            variant="primary"
            loading={busy}
            icon={isSignup ? <UserPlus className="h-4 w-4" /> : <LogIn className="h-4 w-4" />}
            className="w-full justify-center"
          >
            {isSignup ? 'Create account' : 'Sign in'}
          </Button>
          {busy && <p className="muted text-center text-xs">The server may need up to a minute to wake up.</p>}
        </form>

        {canSignup && (
          <p className="muted mt-6 text-center text-sm">
            {isSignup ? 'Already have an account?' : 'New here?'}{' '}
            <button
              type="button"
              className="font-semibold text-brand hover:underline"
              onClick={() => {
                setMode(isSignup ? 'login' : 'signup');
                setError('');
              }}
            >
              {isSignup ? 'Sign in' : 'Create an account'}
            </button>
          </p>
        )}
      </div>
    </div>
  );
}
