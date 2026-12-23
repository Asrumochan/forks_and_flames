import {
  BellRing,
  CalendarDays,
  Clapperboard,
  Handshake,
  Images,
  LayoutDashboard,
  Lightbulb,
  ListTodo,
  Map as MapIcon,
  Music2,
  ScrollText,
  Settings,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  keywords?: string;
}

export const NAV_GROUPS: { group: string; items: NavItem[] }[] = [
  {
    group: 'Create',
    items: [
      { to: '/', label: 'Dashboard', icon: LayoutDashboard, keywords: 'home overview' },
      { to: '/pipeline', label: 'Pipeline', icon: Clapperboard, keywords: 'kanban board editing upload status' },
      { to: '/planner', label: 'Planner', icon: CalendarDays, keywords: 'calendar schedule plan' },
      { to: '/tasks', label: 'Tasks', icon: ListTodo, keywords: 'todo checklist' },
      { to: '/scripts', label: 'Scripts', icon: ScrollText, keywords: 'write teleprompter' },
      { to: '/ideas', label: 'Ideas', icon: Lightbulb, keywords: 'hooks hashtags brainstorm' },
    ],
  },
  {
    group: 'Library',
    items: [
      { to: '/audio', label: 'Audio', icon: Music2, keywords: 'music sound tracks' },
      { to: '/media', label: 'Media', icon: Images, keywords: 'images videos photos links upload' },
      { to: '/trips', label: 'Trips', icon: MapIcon, keywords: 'travel map packing itinerary' },
    ],
  },
  {
    group: 'Grow',
    items: [
      { to: '/analytics', label: 'Analytics', icon: TrendingUp, keywords: 'views stats insights interaction' },
      { to: '/collabs', label: 'Collabs', icon: Handshake, keywords: 'brand deals sponsorship money' },
      { to: '/updates', label: 'Updates', icon: BellRing, keywords: 'email sms whatsapp notifications' },
    ],
  },
];

export const SETTINGS_ITEM: NavItem = { to: '/settings', label: 'Settings', icon: Settings, keywords: 'profile theme backup' };

export const ALL_NAV: NavItem[] = [...NAV_GROUPS.flatMap((g) => g.items), SETTINGS_ITEM];

export function routeLabel(pathname: string): string {
  const hit = ALL_NAV.find((n) => (n.to === '/' ? pathname === '/' : pathname.startsWith(n.to)));
  return hit?.label ?? 'Studio';
}
