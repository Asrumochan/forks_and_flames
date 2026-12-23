import type { ReactNode } from 'react';
import type { ContentItem } from '../../lib/types';

export interface TabProps {
  item: ContentItem;
  save: (changes: Partial<ContentItem>) => Promise<void>;
}

export function SectionTitle({
  emoji,
  title,
  subtitle,
  action,
}: {
  emoji: string;
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3">
      <div>
        <h4 className="flex items-center gap-2 text-sm font-bold">
          <span aria-hidden>{emoji}</span>
          {title}
        </h4>
        {subtitle && <p className="muted mt-0.5 text-xs">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}
