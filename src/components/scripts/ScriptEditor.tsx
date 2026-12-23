import { useState, type ReactNode } from 'react';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import Highlight from '@tiptap/extension-highlight';
import UnderlineExt from '@tiptap/extension-underline';
import {
  Bold,
  Heading2,
  Heading3,
  Highlighter,
  Italic,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  Underline,
  Undo2,
} from 'lucide-react';
import { db, patchRow } from '../../lib/db';
import { useDebouncedCallback } from '../../lib/hooks';
import type { Script } from '../../lib/types';
import { cn, nowISO, wordCount } from '../../lib/utils';

function ToolButton({ onClick, active, label, children }: { onClick: () => void; active?: boolean; label: string; children: ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn(
        'grid h-9 w-9 place-items-center rounded-lg transition-colors sm:h-8 sm:w-8',
        active ? 'bg-brand/15 text-brand' : 'text-stone-500 hover:bg-stone-900/[0.06] hover:text-stone-900 dark:text-stone-400 dark:hover:bg-white/10 dark:hover:text-white',
      )}
    >
      {children}
    </button>
  );
}

function Toolbar({ editor }: { editor: Editor }) {
  const c = () => editor.chain().focus();
  return (
    <div className="flex flex-wrap items-center gap-0.5">
      <ToolButton label="Heading" active={editor.isActive('heading', { level: 2 })} onClick={() => c().toggleHeading({ level: 2 }).run()}>
        <Heading2 className="h-4 w-4" />
      </ToolButton>
      <ToolButton label="Subheading" active={editor.isActive('heading', { level: 3 })} onClick={() => c().toggleHeading({ level: 3 }).run()}>
        <Heading3 className="h-4 w-4" />
      </ToolButton>
      <span className="mx-1 h-5 w-px bg-stone-200 dark:bg-white/10" />
      <ToolButton label="Bold" active={editor.isActive('bold')} onClick={() => c().toggleBold().run()}>
        <Bold className="h-4 w-4" />
      </ToolButton>
      <ToolButton label="Italic" active={editor.isActive('italic')} onClick={() => c().toggleItalic().run()}>
        <Italic className="h-4 w-4" />
      </ToolButton>
      <ToolButton label="Underline" active={editor.isActive('underline')} onClick={() => c().toggleUnderline().run()}>
        <Underline className="h-4 w-4" />
      </ToolButton>
      <ToolButton label="Highlight (stress this on camera)" active={editor.isActive('highlight')} onClick={() => c().toggleHighlight().run()}>
        <Highlighter className="h-4 w-4" />
      </ToolButton>
      <span className="mx-1 h-5 w-px bg-stone-200 dark:bg-white/10" />
      <ToolButton label="Bullet list" active={editor.isActive('bulletList')} onClick={() => c().toggleBulletList().run()}>
        <List className="h-4 w-4" />
      </ToolButton>
      <ToolButton label="Numbered list" active={editor.isActive('orderedList')} onClick={() => c().toggleOrderedList().run()}>
        <ListOrdered className="h-4 w-4" />
      </ToolButton>
      <ToolButton label="Quote / on-screen text" active={editor.isActive('blockquote')} onClick={() => c().toggleBlockquote().run()}>
        <Quote className="h-4 w-4" />
      </ToolButton>
      <ToolButton label="Scene break" onClick={() => c().setHorizontalRule().run()}>
        <Minus className="h-4 w-4" />
      </ToolButton>
      <span className="mx-1 h-5 w-px bg-stone-200 dark:bg-white/10" />
      <ToolButton label="Undo" onClick={() => c().undo().run()}>
        <Undo2 className="h-4 w-4" />
      </ToolButton>
      <ToolButton label="Redo" onClick={() => c().redo().run()}>
        <Redo2 className="h-4 w-4" />
      </ToolButton>
    </div>
  );
}

/** Rich-text script editor with debounced autosave. Remount (key) per script. */
export default function ScriptEditor({ script, onReady, onStats }: { script: Script; onReady?: (editor: Editor) => void; onStats?: (words: number) => void }) {
  const [status, setStatus] = useState<'saved' | 'saving'>('saved');
  const persist = useDebouncedCallback(async (html: string, text: string) => {
    await patchRow(db.scripts, script.id, { html, text, words: wordCount(text), updatedAt: nowISO() });
    setStatus('saved');
  }, 600);

  const editor = useEditor(
    {
      extensions: [
        StarterKit.configure({ heading: { levels: [1, 2, 3] } }),
        Placeholder.configure({ placeholder: 'Start with a hook that makes them stop scrolling…' }),
        Highlight,
        UnderlineExt,
      ],
      content: script.html,
      editorProps: {
        attributes: {
          class:
            'prose prose-stone max-w-none dark:prose-invert prose-headings:font-display prose-headings:tracking-tight prose-h2:mb-2 prose-h2:mt-7 prose-h2:text-[22px] prose-h3:text-lg prose-p:leading-relaxed prose-li:my-0.5 prose-blockquote:border-brand prose-blockquote:not-italic min-h-[55vh] focus:outline-none',
        },
      },
      onCreate: ({ editor: e }) => {
        onReady?.(e as Editor);
        onStats?.(wordCount(e.getText()));
      },
      onUpdate: ({ editor: e }) => {
        setStatus('saving');
        const text = e.getText();
        onStats?.(wordCount(text));
        persist(e.getHTML(), text);
      },
    },
    [script.id],
  );

  if (!editor) return <div className="min-h-[55vh] animate-pulse rounded-2xl bg-stone-900/[0.03] dark:bg-white/[0.03]" />;

  return (
    <div>
      <div className="hairline sticky top-[76px] z-10 -mx-5 mb-4 flex flex-wrap items-center justify-between gap-2 border-b bg-cream-50/80 px-5 py-2 backdrop-blur-xl dark:bg-espresso-900/80 sm:-mx-7 sm:px-7">
        <Toolbar editor={editor} />
        <span className={cn('inline-flex items-center gap-1.5 text-xs font-semibold', status === 'saving' ? 'text-amber-600' : 'text-emerald-600 dark:text-emerald-400')}>
          <span className={cn('h-1.5 w-1.5 rounded-full', status === 'saving' ? 'animate-pulse bg-amber-500' : 'bg-emerald-500')} />
          {status === 'saving' ? 'Saving…' : 'Saved'}
        </span>
      </div>
      <EditorContent editor={editor} />
    </div>
  );
}
