import { MetaLine } from '@rezics/ui/meta-line';
import type { ReactElement, ReactNode } from 'react';

export function WorkPublication({
  parts,
  dateLabel,
  published,
  slot = 'work-publication',
}: {
  parts: ReactNode[] | ReactElement;
  dateLabel: string;
  published: ReactNode;
  slot?: string;
}) {
  const line = Array.isArray(parts)
    ? parts.length > 0 && (
        <p>
          <MetaLine items={parts} />
        </p>
      )
    : parts;
  if (!line && !published) return null;
  return (
    <div data-slot={slot} className="space-y-1 text-sm leading-relaxed wrap-anywhere text-muted-foreground">
      {line}
      {published && (
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span>{dateLabel}</span>
          {published}
        </div>
      )}
    </div>
  );
}
