import { Link, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, Clapperboard, Lightbulb, ListTodo, Menu as MenuIcon, Moon, Plus, Search, Sun } from 'lucide-react';
import { useUI } from '../../store/ui';
import { Button, Kbd } from '../ui/primitives';
import { Menu, MenuItem, MenuLabel } from '../ui/overlays';
import { routeLabel } from './nav';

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
  const setMobileNav = useUI((s) => s.setMobileNav);
  const setPalette = useUI((s) => s.setPalette);
  const openQuickAdd = useUI((s) => s.openQuickAdd);
  const { pathname } = useLocation();
  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

  return (
    <header className="sticky top-0 z-30 px-3 pt-3 sm:px-6 lg:px-8">
      <div className="glass mx-auto flex max-w-[1500px] items-center gap-2 rounded-2xl px-2 py-2 sm:gap-3 sm:px-2.5">
        <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setMobileNav(true)} aria-label="Open navigation">
          <MenuIcon className="h-5 w-5" />
        </Button>
        <span className="hidden pl-2 font-display text-lg font-semibold md:block lg:hidden">{routeLabel(pathname)}</span>

        <button
          type="button"
          onClick={() => setPalette(true)}
          className="focus-ring flex min-w-0 max-w-md flex-1 items-center gap-2.5 rounded-xl bg-stone-900/[0.04] px-3.5 py-2.5 text-sm text-stone-400 transition hover:bg-stone-900/[0.07] dark:bg-white/[0.05] dark:hover:bg-white/[0.08]"
        >
          <Search className="h-4 w-4 shrink-0" />
          <span className="truncate">Search or jump to…</span>
          <span className="ml-auto hidden items-center gap-1 sm:flex">
            <Kbd>{isMac ? '⌘' : 'Ctrl'}</Kbd>
            <Kbd>K</Kbd>
          </span>
        </button>

        <div className="ml-auto flex items-center gap-1 sm:gap-1.5">
          <Menu
            trigger={
              <Button variant="primary" icon={<Plus className="h-4 w-4" />} className="px-3 sm:px-4">
                <span className="hidden sm:inline">Create</span>
              </Button>
            }
          >
            <MenuLabel>Quick create</MenuLabel>
            <MenuItem icon={<Clapperboard />} onSelect={() => openQuickAdd('content')}>
              New content
            </MenuItem>
            <MenuItem icon={<ListTodo />} onSelect={() => openQuickAdd('task')}>
              New task
            </MenuItem>
            <MenuItem icon={<Lightbulb />} onSelect={() => openQuickAdd('idea')}>
              Capture an idea
            </MenuItem>
          </Menu>
          <ThemeToggle />
          <Link
            to="/updates"
            aria-label="Updates & notifications"
            className="focus-ring relative hidden h-10 w-10 place-items-center rounded-xl text-stone-600 transition hover:bg-stone-900/[0.06] dark:text-stone-300 dark:hover:bg-white/[0.08] sm:grid"
          >
            <Bell className="h-[18px] w-[18px]" />
            <span className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-brand ring-2 ring-cream-50 dark:ring-espresso-900" />
          </Link>
        </div>
      </div>
    </header>
  );
}
