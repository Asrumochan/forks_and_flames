import { useEffect, type ReactNode } from 'react';
import { Toaster } from 'sonner';
import { cn } from '../../lib/utils';
import { useMediaQuery } from '../../lib/hooks';
import { useUI } from '../../store/ui';
import ContentDrawer from '../content/ContentDrawer';
import Teleprompter from '../scripts/Teleprompter';
import BottomNav from './BottomNav';
import CommandPalette from './CommandPalette';
import Onboarding from './Onboarding';
import QuickAdd from './QuickAdd';
import ReminderWatcher from './ReminderWatcher';
import Sidebar from './Sidebar';
import Topbar from './Topbar';

export function useThemeController() {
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
  useHotkeys();
  const collapsed = useUI((s) => s.sidebarCollapsed);
  const isDark = useUI((s) => s.isDark);
  const isPhone = !useMediaQuery('(min-width: 1024px)');

  return (
    <div className="relative min-h-screen">
      <Sidebar />
      <div className={cn('relative z-10 transition-[padding] duration-300', collapsed ? 'lg:pl-[88px]' : 'lg:pl-[268px]')}>
        <Topbar />
        <main className="mx-auto max-w-[1500px] px-3 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-4 sm:px-6 lg:px-8 lg:pb-24 lg:pt-6">{children}</main>
      </div>
      <BottomNav />
      <CommandPalette />
      <QuickAdd />
      <ContentDrawer />
      <Teleprompter />
      <Onboarding />
      <ReminderWatcher />
      <Toaster
        position={isPhone ? 'top-center' : 'bottom-right'}
        theme={isDark ? 'dark' : 'light'}
        richColors
        closeButton
        toastOptions={{ className: 'font-sans' }}
      />
    </div>
  );
}
