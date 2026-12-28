import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import type { MouseEvent, ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { formatCount } from '../count';
import {
  relationHistoryChangesHref,
  relationHistoryCount,
  relationHistoryHref,
  relationHistoryRestartHref,
  type RelationHistorySelection,
} from './subject-history';

export type { RelationHistorySelection };

const actionClass =
  'ui-control text-center focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring';

type RelationHistoryRevision = { revision: number; kind: string };

export function RelationHistorySelectionView({
  selection,
  count,
  returned,
  revisions,
  hasMore,
  locale,
  children,
  onRetry,
  onMoreHistory,
  revisionLabel,
}: {
  selection: RelationHistorySelection;
  count?: { value: number; exact: boolean } | undefined;
  returned: number;
  revisions?: readonly RelationHistoryRevision[] | undefined;
  hasMore: boolean;
  locale: string;
  children?: ReactNode;
  onRetry?: (href: string, event: MouseEvent<HTMLAnchorElement>) => void;
  onMoreHistory: ((event: MouseEvent<HTMLButtonElement>) => void) | undefined;
  revisionLabel?: (entry: RelationHistoryRevision) => ReactNode;
}) {
  const options = { locale: locale as never };
  const known = relationHistoryCount(count, returned);
  const origin = relationHistoryHref(selection);
  const changes = relationHistoryChangesHref(selection);
  const restart = relationHistoryRestartHref(selection);
  return (
    <section data-slot="subject-history" className="min-w-0 space-y-4">
      <h2 className="text-2xl font-semibold tracking-tight">{m.changes_title({}, options)}</h2>
      <p data-slot="subject-history-stream" className="text-sm text-muted-foreground">
        {selection.node} {selection.property} {selection.direction}
      </p>
      <p data-slot="subject-history-count" className="text-sm text-muted-foreground tabular-nums">
        {formatCount(known, locale)}
      </p>
      {children}
      {revisions && revisions.length > 0 && (
        <ol data-slot="subject-history-revisions" className="space-y-2">
          {revisions.map((entry) => (
            <li key={entry.revision} className="min-h-11">
              {revisionLabel ? revisionLabel(entry) : `${entry.revision} ${entry.kind}`}
            </li>
          ))}
        </ol>
      )}
      {(origin || restart || changes || hasMore) && (
        <div className="flex flex-wrap items-center gap-5">
          {origin && (
            <a
              data-slot="subject-history-retry"
              href={origin}
              onClick={(event) => onRetry?.(origin, event)}
              className={cn(buttonVariants({ variant: 'outline' }), actionClass)}
            >
              {m.subject_section_retry({}, options)}
            </a>
          )}
          {restart && restart !== origin && (
            <a
              data-slot="subject-history-restart"
              href={restart}
              className={cn(buttonVariants({ variant: 'link' }), actionClass)}
            >
              {m.subject_relation_restart({}, options)}
            </a>
          )}
          {changes && (
            <a
              data-slot="subject-history-changes"
              href={changes}
              className={cn(buttonVariants({ variant: 'link' }), actionClass)}
            >
              {m.changes_title({}, options)}
            </a>
          )}
          {hasMore ? (
            <button
              type="button"
              data-slot="subject-history-more"
              className={cn(buttonVariants({ variant: 'outline' }), actionClass)}
              onClick={(event) => onMoreHistory?.(event)}
            >
              {m.subject_section_more({ label: m.changes_title({}, options) }, options)}
            </button>
          ) : null}
        </div>
      )}
    </section>
  );
}
