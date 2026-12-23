import { useEffect, type ReactNode } from 'react';
import { Toaster } from 'sonner';
import { cn } from '../../lib/utils';
import { useUI } from '../../store/ui';
import ContentDrawer from '../content/ContentDrawer';
import Teleprompter from '../scripts/Teleprompter';
import AnimatedBackground from './AnimatedBackground';
import CommandPalette from './CommandPalette';
import Onboarding from './Onboarding';
import QuickAdd from './QuickAdd';
import ReminderWatcher from './ReminderWatcher';
import Sidebar from './Sidebar';
import Topbar from './Topbar';

function useThemeController() {
  const theme = useUI((s) => s.theme);
  const accent = useUI((s) => s.accent);
  const setIsDark = useUI((s) => s.setIsDark);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && mq.matches);
      document.documentElement.classList.toggle('dark', dark);
      setIsDark(dark);
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme, setIsDark]);

  useEffect(() => {
    document.documentElement.setAttribute('data-accent', accent);
  }, [accent]);
}

function useHotkeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        const s = useUI.getState();
        s.setPalette(!s.palette);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

export default function AppShell({ children }: { children: ReactNode }) {
  useThemeController();
  useHotkeys();
  const collapsed = useUI((s) => s.sidebarCollapsed);
  const isDark = useUI((s) => s.isDark);

  return (
    <div className="relative min-h-screen">
      <AnimatedBackground />
      <Sidebar />
      <div className={cn('relative z-10 transition-[padding] duration-300', collapsed ? 'lg:pl-[88px]' : 'lg:pl-[268px]')}>
        <Topbar />
        <main className="mx-auto max-w-[1500px] px-3 pb-24 pt-6 sm:px-6 lg:px-8">{children}</main>
      </div>
      <CommandPalette />
      <QuickAdd />
      <ContentDrawer />
      <Teleprompter />
      <Onboarding />
      <ReminderWatcher />
      <Toaster
        position="bottom-right"
        theme={isDark ? 'dark' : 'light'}
        richColors
        closeButton
        toastOptions={{ className: 'font-sans' }}
      />
    </div>
  );
}
