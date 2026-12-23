import { NavLink, useLocation } from 'react-router-dom';
import { Clapperboard, LayoutDashboard, Lightbulb, ListTodo, MoreHorizontal, Plus } from 'lucide-react';
import { useMemo } from 'react';
import { useTasks } from '../../lib/hooks';
import { cn, todayStr } from '../../lib/utils';
import { useUI } from '../../store/ui';
import { Menu, MenuItem, MenuLabel } from '../ui/overlays';

const TABS = [
  { to: '/', label: 'Home', icon: LayoutDashboard },
  { to: '/pipeline', label: 'Pipeline', icon: Clapperboard },
  { to: '/tasks', label: 'Tasks', icon: ListTodo },
];

const tabClass = (active: boolean) =>
  cn(
    'focus-ring relative flex flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-semibold transition-colors',
    active ? 'text-brand' : 'text-stone-500 dark:text-stone-400',
  );

/** Phone navigation: thumb-reachable tabs, a central create button and "More" for every other page. */
export default function BottomNav() {
  const { pathname } = useLocation();
  const tasks = useTasks();
  const setMobileNav = useUI((s) => s.setMobileNav);
  const openQuickAdd = useUI((s) => s.openQuickAdd);

  const urgent = useMemo(() => {
    const today = todayStr();
    return tasks.filter((t) => !t.done && t.dueDate && t.dueDate <= today).length;
  }, [tasks]);

  const isActive = (to: string) => (to === '/' ? pathname === '/' : pathname.startsWith(to));
  const onOtherPage = !TABS.some((t) => isActive(t.to));

  const tab = (t: (typeof TABS)[number]) => {
    const Icon = t.icon;
    return (
      <NavLink key={t.to} to={t.to} className={tabClass(isActive(t.to))}>
        <span className="relative">
          <Icon className="h-[22px] w-[22px]" />
          {t.to === '/tasks' && urgent > 0 && (
            <span className="absolute -right-2 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-brand px-1 text-[9px] font-bold text-white">
              {urgent}
            </span>
          )}
        </span>
        {t.label}
      </NavLink>
    );
  };

  return (
    <nav
      aria-label="Main"
      className="glass-strong fixed inset-x-0 bottom-0 z-40 flex items-stretch border-x-0 border-b-0 px-1 pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      {tab(TABS[0])}
      {tab(TABS[1])}
      <div className="flex flex-1 items-center justify-center">
        <Menu
          align="center"
          trigger={
            <button
              type="button"
              aria-label="Create"
              className="focus-ring -mt-5 grid h-14 w-14 place-items-center rounded-full bg-brand-gradient text-white shadow-glow transition active:scale-95"
            >
              <Plus className="h-6 w-6" />
            </button>
          }
        >
          <MenuLabel>Create</MenuLabel>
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
      </div>
      {tab(TABS[2])}
      <button type="button" onClick={() => setMobileNav(true)} className={tabClass(onOtherPage)}>
        <MoreHorizontal className="h-[22px] w-[22px]" />
        More
      </button>
    </nav>
  );
}
