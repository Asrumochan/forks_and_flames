import { useMemo } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { endOfWeek, parseISO, startOfWeek } from 'date-fns';
import { useContents, useSettings, useTasks } from '../../lib/hooks';
import { cn, todayStr } from '../../lib/utils';
import { useUI } from '../../store/ui';
import { Drawer } from '../ui/overlays';
import { ProgressBar } from '../ui/motion';
import { NAV_GROUPS, SETTINGS_ITEM, type NavItem } from './nav';

export function Logo({ collapsed }: { collapsed?: boolean }) {
  return (
    <div className={cn('flex items-center gap-3 px-5 py-5', collapsed && 'justify-center px-0')}>
      <motion.div
        whileHover={{ rotate: -8, scale: 1.06 }}
        className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-brand-gradient text-xl shadow-glow"
      >
        <span aria-hidden>🍳</span>
      </motion.div>
      {!collapsed && (
        <div className="leading-tight">
          <p className="font-display text-lg font-semibold tracking-tight">Whisk &amp; Wander</p>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-stone-400">Creator studio</p>
        </div>
      )}
    </div>
  );
}

function NavRow({ item, active, collapsed, layoutId, badge, onNavigate }: {
  item: NavItem;
  active: boolean;
  collapsed?: boolean;
  layoutId: string;
  badge?: number;
  onNavigate?: () => void;
}) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      onClick={onNavigate}
      title={collapsed ? item.label : undefined}
      className={cn(
        'focus-ring group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors',
        active ? 'text-stone-900 dark:text-white' : 'text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-white',
        collapsed && 'justify-center px-0',
      )}
    >
      {active && (
        <motion.span
          layoutId={layoutId}
          className="absolute inset-0 rounded-xl bg-white shadow-soft dark:bg-white/[0.09] dark:shadow-none"
          transition={{ type: 'spring', bounce: 0.2, duration: 0.5 }}
        />
      )}
      <Icon className={cn('relative z-10 h-[18px] w-[18px] shrink-0 transition-transform duration-200 group-hover:scale-110', active && 'text-brand')} />
      {!collapsed && <span className="relative z-10 truncate">{item.label}</span>}
      {!!badge && (
        <span
          className={cn(
            'relative z-10 grid h-5 min-w-5 place-items-center rounded-full bg-brand px-1.5 text-[10px] font-bold text-white',
            collapsed ? 'absolute -right-0.5 -top-0.5 h-4 min-w-4 px-1' : 'ml-auto',
          )}
        >
          {badge}
        </span>
      )}
    </NavLink>
  );
}

function SidebarContent({ collapsed, layoutId, onNavigate }: { collapsed?: boolean; layoutId: string; onNavigate?: () => void }) {
  const { pathname } = useLocation();
  const tasks = useTasks();
  const contents = useContents();
  const settings = useSettings();
  const toggleSidebar = useUI((s) => s.toggleSidebar);

  const urgent = useMemo(() => {
    const today = todayStr();
    return tasks.filter((t) => !t.done && t.dueDate && t.dueDate <= today).length;
  }, [tasks]);

  const publishedThisWeek = useMemo(() => {
    const start = startOfWeek(new Date(), { weekStartsOn: 1 });
    const end = endOfWeek(new Date(), { weekStartsOn: 1 });
    return contents.filter((c) => {
      if (c.stage !== 'published') return false;
      const raw = c.publishedAt ?? c.publishDate;
      if (!raw) return false;
      const d = parseISO(raw);
      return d >= start && d <= end;
    }).length;
  }, [contents]);

  const isActive = (to: string) => (to === '/' ? pathname === '/' : pathname.startsWith(to));
  const goal = Math.max(1, settings.weeklyGoal);

  return (
    <div className="flex h-full flex-col">
      <Logo collapsed={collapsed} />
      <nav className="scrollbar-none flex-1 overflow-y-auto px-3 pb-3">
        {NAV_GROUPS.map((g) => (
          <div key={g.group} className="mb-4">
            {!collapsed ? (
              <p className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-stone-400">{g.group}</p>
            ) : (
              <div className="mx-auto mb-2 h-px w-6 bg-stone-300/60 dark:bg-white/10" />
            )}
            <div className="space-y-0.5">
              {g.items.map((item) => (
                <NavRow
                  key={item.to}
                  item={item}
                  active={isActive(item.to)}
                  collapsed={collapsed}
                  layoutId={layoutId}
                  badge={item.to === '/tasks' ? urgent : undefined}
                  onNavigate={onNavigate}
                />
              ))}
            </div>
          </div>
        ))}
      </nav>

      <div className="space-y-2 px-3 pb-4">
        {!collapsed && (
          <div className="rounded-2xl bg-gradient-to-br from-brand/15 to-brand-2/10 p-3.5 ring-1 ring-brand/15">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span>🎯 Weekly goal</span>
              <span className="tabular">
                {publishedThisWeek}/{goal} posts
              </span>
            </div>
            <ProgressBar value={(publishedThisWeek / goal) * 100} className="mt-2 h-1.5" label="Weekly posting goal" />
            <p className="muted mt-1.5 text-[11px]">
              {publishedThisWeek >= goal ? 'Goal smashed — take a chai break ☕' : `${goal - publishedThisWeek} more to hit your goal`}
            </p>
          </div>
        )}
        <NavRow item={SETTINGS_ITEM} active={isActive('/settings')} collapsed={collapsed} layoutId={layoutId} onNavigate={onNavigate} />
        <div className={cn('flex items-center gap-2.5 rounded-xl px-2 py-1.5', collapsed && 'flex-col')}>
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white text-lg shadow-soft dark:bg-white/10">{settings.avatar}</div>
          {!collapsed && (
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-sm font-bold">{settings.creatorName}</p>
              <p className="muted truncate text-[11px]">{settings.channelName}</p>
            </div>
          )}
          {!onNavigate && (
            <button
              type="button"
              onClick={toggleSidebar}
              className="focus-ring grid h-8 w-8 place-items-center rounded-lg text-stone-400 transition hover:bg-stone-900/5 hover:text-stone-700 dark:hover:bg-white/10 dark:hover:text-stone-200"
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default function Sidebar() {
  const collapsed = useUI((s) => s.sidebarCollapsed);
  const mobileNav = useUI((s) => s.mobileNav);
  const setMobileNav = useUI((s) => s.setMobileNav);
  return (
    <>
      <aside
        className={cn(
          'glass fixed inset-y-3 left-3 z-40 hidden rounded-[1.75rem] transition-[width] duration-300 lg:block',
          collapsed ? 'w-[76px]' : 'w-[256px]',
        )}
      >
        <SidebarContent collapsed={collapsed} layoutId="nav-desktop" />
      </aside>
      <Drawer open={mobileNav} onOpenChange={setMobileNav} title="Navigation" side="left" hideTitle>
        <SidebarContent layoutId="nav-mobile" onNavigate={() => setMobileNav(false)} />
      </Drawer>
    </>
  );
}
