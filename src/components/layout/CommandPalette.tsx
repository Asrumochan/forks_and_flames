import { useNavigate } from 'react-router-dom';
import * as Dialog from '@radix-ui/react-dialog';
import { Command } from 'cmdk';
import { CheckCircle2, Circle, Clapperboard, Lightbulb, ListTodo, MonitorPlay, Moon, ScrollText, Search, Sun } from 'lucide-react';
import { useBackToClose } from '../../lib/backToClose';
import { useContents, useScripts, useStageLookup, useTasks } from '../../lib/hooks';
import { useUI } from '../../store/ui';
import { Kbd } from '../ui/primitives';
import { ALL_NAV } from './nav';

const ITEM =
  'flex cursor-pointer select-none items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-stone-700 outline-none transition-colors data-[selected=true]:bg-brand/10 data-[selected=true]:text-stone-900 dark:text-stone-300 dark:data-[selected=true]:bg-white/10 dark:data-[selected=true]:text-white';

export default function CommandPalette() {
  const open = useUI((s) => s.palette);
  const setPalette = useUI((s) => s.setPalette);
  useBackToClose(open, () => setPalette(false));
  const openContent = useUI((s) => s.openContent);
  const openQuickAdd = useUI((s) => s.openQuickAdd);
  const openTeleprompter = useUI((s) => s.openTeleprompter);
  const isDark = useUI((s) => s.isDark);
  const setTheme = useUI((s) => s.setTheme);
  const navigate = useNavigate();
  const contents = useContents();
  const tasks = useTasks();
  const scripts = useScripts();
  const stageOf = useStageLookup();

  const run = (fn: () => void) => {
    setPalette(false);
    // let the dialog close before opening the next overlay
    window.setTimeout(fn, 60);
  };

  return (
    <Dialog.Root open={open} onOpenChange={setPalette}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[70] flex items-start justify-center bg-stone-950/40 p-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur-sm duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 sm:p-4 sm:pt-[10vh]">
          <Dialog.Content
            aria-describedby={undefined}
            className="glass-strong w-full max-w-xl overflow-hidden rounded-3xl duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[state=open]:slide-in-from-top-2"
          >
            <Dialog.Title className="sr-only">Command palette</Dialog.Title>
            <Command loop>
              <div className="hairline flex items-center gap-3 border-b px-4">
                <Search className="h-4 w-4 shrink-0 text-stone-400" />
                <Command.Input
                  autoFocus
                  placeholder="Search content, tasks, scripts…"
                  className="h-14 flex-1 bg-transparent text-base outline-none placeholder:text-stone-400 sm:text-[15px]"
                />
                <Kbd className="hidden sm:inline-flex">Esc</Kbd>
              </div>
              <Command.List className="scrollbar-thin max-h-[55dvh] overflow-y-auto p-2 sm:max-h-[60vh] [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:font-bold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[0.18em] [&_[cmdk-group-heading]]:text-stone-400">
                <Command.Empty className="muted py-12 text-center text-sm">No matches — try another word 🍳</Command.Empty>

                <Command.Group heading="Create">
                  <Command.Item className={ITEM} value="new content video reel" onSelect={() => run(() => openQuickAdd('content'))}>
                    <Clapperboard className="h-4 w-4 text-brand" /> New video
                  </Command.Item>
                  <Command.Item className={ITEM} value="new task todo" onSelect={() => run(() => openQuickAdd('task'))}>
                    <ListTodo className="h-4 w-4 text-brand" /> New task
                  </Command.Item>
                  <Command.Item className={ITEM} value="capture idea" onSelect={() => run(() => openQuickAdd('idea'))}>
                    <Lightbulb className="h-4 w-4 text-brand" /> Capture an idea
                  </Command.Item>
                </Command.Group>

                <Command.Group heading="Go to">
                  {ALL_NAV.map((n) => {
                    const Icon = n.icon;
                    return (
                      <Command.Item
                        key={n.to}
                        className={ITEM}
                        value={`go ${n.label}`}
                        keywords={n.keywords ? n.keywords.split(' ') : undefined}
                        onSelect={() => run(() => navigate(n.to))}
                      >
                        <Icon className="h-4 w-4 opacity-70" /> {n.label}
                      </Command.Item>
                    );
                  })}
                </Command.Group>

                {contents.length > 0 && (
                  <Command.Group heading="Content">
                    {contents.map((c) => (
                      <Command.Item
                        key={c.id}
                        className={ITEM}
                        value={`${c.title} ${c.id.slice(0, 6)}`}
                        keywords={[c.category, c.stage, ...(c.tags ?? [])]}
                        onSelect={() => run(() => openContent(c.id))}
                      >
                        <span className="text-base">{c.emoji}</span>
                        <span className="flex-1 truncate">{c.title}</span>
                        <span className="muted text-xs">{stageOf(c.stage).label}</span>
                      </Command.Item>
                    ))}
                  </Command.Group>
                )}

                {tasks.length > 0 && (
                  <Command.Group heading="Tasks">
                    {tasks
                      .filter((t) => !t.done)
                      .slice(0, 30)
                      .map((t) => (
                        <Command.Item key={t.id} className={ITEM} value={`${t.title} ${t.id.slice(0, 6)}`} onSelect={() => run(() => navigate('/tasks'))}>
                          {t.done ? <CheckCircle2 className="h-4 w-4" /> : <Circle className="h-4 w-4 opacity-60" />}
                          <span className="flex-1 truncate">{t.title}</span>
                        </Command.Item>
                      ))}
                  </Command.Group>
                )}

                {scripts.length > 0 && (
                  <Command.Group heading="Scripts">
                    {scripts.map((s) => (
                      <Command.Item key={s.id} className={ITEM} value={`${s.title} ${s.id.slice(0, 6)}`} onSelect={() => run(() => navigate(`/scripts?id=${s.id}`))}>
                        <ScrollText className="h-4 w-4 opacity-70" />
                        <span className="flex-1 truncate">{s.title}</span>
                        <span
                          role="button"
                          tabIndex={-1}
                          title="Open in teleprompter"
                          onClick={(e) => {
                            e.stopPropagation();
                            run(() => openTeleprompter(s.id));
                          }}
                          className="rounded-lg p-1 text-stone-400 hover:bg-stone-900/5 hover:text-brand dark:hover:bg-white/10"
                        >
                          <MonitorPlay className="h-4 w-4" />
                        </span>
                      </Command.Item>
                    ))}
                  </Command.Group>
                )}

                <Command.Group heading="Preferences">
                  <Command.Item className={ITEM} value="toggle theme dark light mode" onSelect={() => run(() => setTheme(isDark ? 'light' : 'dark'))}>
                    {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />} Switch to {isDark ? 'light' : 'dark'} mode
                  </Command.Item>
                </Command.Group>
              </Command.List>
            </Command>
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
