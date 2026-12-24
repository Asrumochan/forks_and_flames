import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import AppShell, { useThemeController } from './components/layout/AppShell';
import Hud from './components/ui/Hud';
import { Button } from './components/ui/primitives';
import { fetchMe, useAuth } from './lib/auth';
import { loadStudio } from './lib/studio';
import Dashboard from './pages/Dashboard';
import Login from './pages/Login';

// Heavier pages (charts, maps, rich-text, audio waveforms) load on demand.
const Pipeline = lazy(() => import('./pages/Pipeline'));
const Planner = lazy(() => import('./pages/Planner'));
const Tasks = lazy(() => import('./pages/Tasks'));
const Scripts = lazy(() => import('./pages/Scripts'));
const Ideas = lazy(() => import('./pages/Ideas'));
const AudioLibrary = lazy(() => import('./pages/AudioLibrary'));
const MediaVault = lazy(() => import('./pages/MediaVault'));
const Trips = lazy(() => import('./pages/Trips'));
const Settings = lazy(() => import('./pages/Settings'));

function PageLoader() {
  return (
    <div className="grid min-h-[50vh] place-items-center">
      <div className="flex flex-col items-center gap-3">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-brand/20 border-t-brand" />
        <p className="muted text-sm">Preheating the oven…</p>
      </div>
    </div>
  );
}

function AnimatedRoutes() {
  const location = useLocation();
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={location.pathname}
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -8 }}
        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      >
        <Suspense fallback={<PageLoader />}>
          <Routes location={location}>
            <Route path="/" element={<Dashboard />} />
            <Route path="/pipeline" element={<Pipeline />} />
            <Route path="/planner" element={<Planner />} />
            <Route path="/tasks" element={<Tasks />} />
            <Route path="/scripts" element={<Scripts />} />
            <Route path="/ideas" element={<Ideas />} />
            <Route path="/audio" element={<AudioLibrary />} />
            <Route path="/media" element={<MediaVault />} />
            <Route path="/trips" element={<Trips />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </motion.div>
    </AnimatePresence>
  );
}

// '/' locally, '/<repo>/' on GitHub Pages (set by `vite build --base`).
const ROUTER_BASENAME = import.meta.env.BASE_URL.replace(/\/$/, '');

function Splash({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-screen place-items-center px-6 text-center">
      <div className="flex max-w-sm flex-col items-center gap-3">{children}</div>
    </div>
  );
}

/** Shows the login screen until there is a session, then loads the studio from the server. */
function AuthGate() {
  useThemeController();
  const token = useAuth((s) => s.token);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  // Renews a saved session once per sign-in, so it stays valid for a year after the last visit.
  useEffect(() => {
    if (!token) return;
    let alive = true;
    fetchMe()
      .then(({ token: fresh, user }) => alive && useAuth.getState().signIn(fresh ?? token, user))
      .catch((err: Error & { status?: number }) => {
        if (alive && err.status === 401) useAuth.getState().signOut();
      });
    return () => {
      alive = false;
    };
  }, [!!token]);

  // Opens the studio after signing in (and again on "Try again"): straight away from the copy on this device,
  // or from MongoDB the first time on a device.
  useEffect(() => {
    if (!token) return;
    let alive = true;
    setState('loading');
    loadStudio().then(
      () => alive && setState('ready'),
      (err: Error) => {
        if (!alive) return;
        setError(err.message);
        setState('error');
      },
    );
    return () => {
      alive = false;
      setState('loading');
    };
  }, [!!token, attempt]);

  if (!token) return <Login />;
  if (state === 'loading') {
    return (
      <Splash>
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-brand/20 border-t-brand" />
        <p className="muted text-sm">Loading your studio… the server may need up to a minute to wake up.</p>
      </Splash>
    );
  }
  if (state === 'error') {
    return (
      <Splash>
        <p className="text-4xl">🍳</p>
        <p className="font-display text-xl font-semibold">Couldn't load your studio</p>
        <p className="muted text-sm">{error}</p>
        <Button variant="primary" onClick={() => setAttempt((n) => n + 1)}>
          Try again
        </Button>
      </Splash>
    );
  }
  return (
    <AppShell>
      <AnimatedRoutes />
    </AppShell>
  );
}

export default function App() {
  return (
    <BrowserRouter basename={ROUTER_BASENAME}>
      <AuthGate />
      <Hud />
    </BrowserRouter>
  );
}
