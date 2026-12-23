import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AccentKey, Category, Stage, ThemeMode } from '../lib/types';

export type QuickAddKind = 'content' | 'task' | 'idea';

export interface QuickAddPreset {
  stage?: Stage;
  date?: string;
  category?: Category;
  contentId?: string;
  title?: string;
}

interface UIState {
  // persisted preferences
  theme: ThemeMode;
  accent: AccentKey;
  sidebarCollapsed: boolean;
  // session state
  isDark: boolean;
  mobileNav: boolean;
  palette: boolean;
  quickAdd: { kind: QuickAddKind; preset?: QuickAddPreset } | null;
  contentId: string | null;
  teleprompterId: string | null;

  setTheme: (t: ThemeMode) => void;
  setAccent: (a: AccentKey) => void;
  setIsDark: (v: boolean) => void;
  toggleSidebar: () => void;
  setMobileNav: (v: boolean) => void;
  setPalette: (v: boolean) => void;
  openQuickAdd: (kind: QuickAddKind, preset?: QuickAddPreset) => void;
  closeQuickAdd: () => void;
  openContent: (id: string) => void;
  closeContent: () => void;
  openTeleprompter: (scriptId: string) => void;
  closeTeleprompter: () => void;
}

export const useUI = create<UIState>()(
  persist(
    (set) => ({
      theme: 'system',
      accent: 'sunset',
      sidebarCollapsed: false,
      isDark: false,
      mobileNav: false,
      palette: false,
      quickAdd: null,
      contentId: null,
      teleprompterId: null,

      setTheme: (theme) => set({ theme }),
      setAccent: (accent) => set({ accent }),
      setIsDark: (isDark) => set({ isDark }),
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      setMobileNav: (mobileNav) => set({ mobileNav }),
      setPalette: (palette) => set({ palette }),
      openQuickAdd: (kind, preset) => set({ quickAdd: { kind, preset }, palette: false }),
      closeQuickAdd: () => set({ quickAdd: null }),
      openContent: (contentId) => set({ contentId, palette: false }),
      closeContent: () => set({ contentId: null }),
      openTeleprompter: (teleprompterId) => set({ teleprompterId, palette: false }),
      closeTeleprompter: () => set({ teleprompterId: null }),
    }),
    {
      name: 'ww-ui',
      partialize: (s) => ({ theme: s.theme, accent: s.accent, sidebarCollapsed: s.sidebarCollapsed }),
    },
  ),
);
