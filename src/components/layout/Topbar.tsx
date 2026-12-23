import { useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ChefHat, Lightbulb, ListTodo, Moon, Plus, Search, Sun } from 'lucide-react';
import { useUI } from '../../store/ui';
import { Button, Kbd } from '../ui/primitives';
import { Menu, MenuItem, MenuLabel } from '../ui/overlays';
import { routeLabel } from './nav';
import SyncButton from './SyncButton';

function ThemeToggle() {
  const isDark = useUI((s) => s.isDark);
  const setTheme = useUI((s) => s.setTheme);
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      onClick={() => setTheme(isDark ? 'light' : 'dark')}
      className="overflow-hidden"
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={isDark ? 'moon' : 'sun'}
          initial={{ y: -18, opacity: 0, rotate: -90 }}
          animate={{ y: 0, opacity: 1, rotate: 0 }}
          exit={{ y: 18, opacity: 0, rotate: 90 }}
          transition={{ duration: 0.22 }}
          className="grid place-items-center"
        >
          {isDark ? <Moon className="h-[18px] w-[18px]" /> : <Sun className="h-[18px] w-[18px]" />}
        </motion.span>
      </AnimatePresence>
    </Button>
  );
}

export default function Topbar() {
  const setPalette = useUI((s) => s.setPalette);
  const openQuickAdd = useUI((s) => s.openQuickAdd);
  const { pathname } = useLocation();
  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

  return (
    <header className="sticky top-0 z-30 px-3 pt-[calc(0.75rem+env(safe-area-inset-top))] sm:px-6 lg:px-8">
      <div className="glass mx-auto flex max-w-[1500px] items-center gap-2 rounded-2xl px-2 py-2 sm:gap-3 sm:px-2.5">
        <span className="min-w-0 truncate pl-2 font-display text-lg font-semibold lg:hidden">{routeLabel(pathname)}</span>

        <button
          type="button"
          onClick={() => setPalette(true)}
          className="focus-ring hidden min-w-0 max-w-md flex-1 items-center gap-2.5 rounded-xl bg-stone-900/[0.04] px-3.5 py-2.5 text-sm text-stone-400 transition hover:bg-stone-900/[0.07] dark:bg-white/[0.05] dark:hover:bg-white/[0.08] lg:flex"
        >
          <Search className="h-4 w-4 shrink-0" />
          <span className="truncate">Search or jump to…</span>
          <span className="ml-auto hidden items-center gap-1 sm:flex">
            <Kbd>{isMac ? '⌘' : 'Ctrl'}</Kbd>
            <Kbd>K</Kbd>
          </span>
        </button>

        <div className="ml-auto flex items-center gap-1 sm:gap-1.5">
          <SyncButton />
          <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setPalette(true)} aria-label="Search">
            <Search className="h-[18px] w-[18px]" />
          </Button>
          <div className="hidden lg:block">
            <Menu
              trigger={
                <Button variant="primary" icon={<Plus className="h-4 w-4" />} className="px-4">
                  Create
                </Button>
              }
            >
              <MenuLabel>Quick create</MenuLabel>
              <MenuItem icon={<ChefHat />} onSelect={() => openQuickAdd('content')}>
                New video
              </MenuItem>
              <MenuItem icon={<ListTodo />} onSelect={() => openQuickAdd('task')}>
                New task
              </MenuItem>
              <MenuItem icon={<Lightbulb />} onSelect={() => openQuickAdd('idea')}>
                Capture an idea
              </MenuItem>
            </Menu>
          </div>
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
