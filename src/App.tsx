import { lazy, Suspense, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import AppShell, { useThemeController } from './components/layout/AppShell';
import { fetchMe, useAuth } from './lib/auth';
import { useSettings } from './lib/hooks';
import { apiBase } from './lib/notify';
import { isSyncedDevice, startSync } from './lib/sync';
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
const Analytics = lazy(() => import('./pages/Analytics'));
const Collabs = lazy(() => import('./pages/Collabs'));
const Updates = lazy(() => import('./pages/Updates'));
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
            <Route path="/analytics" element={<Analytics />} />
            <Route path="/collabs" element={<Collabs />} />
            <Route path="/updates" element={<Updates />} />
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

/** Shows the login screen until there is a session; re-validates (and renews) a saved session on load. */
function AuthGate() {
  useThemeController();
  const token = useAuth((s) => s.token);
  const base = apiBase(useSettings());
  const [firstSyncDone, setFirstSyncDone] = useState(false);

  useEffect(() => {
    if (!token) return;
    let alive = true;
    fetchMe(base)
      .then(({ token: fresh, user }) => alive && useAuth.getState().signIn(fresh ?? token, user))
      .catch((err: Error & { status?: number }) => {
        // Only a rejected session signs you out; being offline or a sleeping server keeps you in.
        if (alive && err.status === 401) useAuth.getState().signOut();
      });
    return () => {
      alive = false;
    };
    // Validate once per session (and again if the server URL changes), not on every token refresh.
  }, [base, !!token]);

  useEffect(() => {
    if (!token) return;
    let alive = true;
    startSync()
      .catch((err) => console.warn('Studio sync failed; using the data on this device for now.', err))
      .finally(() => alive && setFirstSyncDone(true));
    return () => {
      alive = false;
    };
  }, [!!token]);

  if (!token) return <Login />;
  // A new device waits for the account's data so it doesn't start from an empty studio.
  if (!isSyncedDevice() && !firstSyncDone) {
    return (
      <div className="grid min-h-screen place-items-center px-6 text-center">
        <div className="flex flex-col items-center gap-3">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-brand/20 border-t-brand" />
          <p className="muted text-sm">Loading your studio… the server may need up to a minute to wake up.</p>
        </div>
      </div>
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
    </BrowserRouter>
  );
}
