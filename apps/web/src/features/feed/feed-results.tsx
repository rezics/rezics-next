import type { HTMLAttributes, ReactNode, Ref } from 'react';
import type { ContentItemHeadingLevel } from '@rezics/ui/content-item';
import { FeedCard, type FeedCardProps } from '@rezics/ui/feed-card';
import { Button } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { FeedEmptyState, feedAvailability, type FeedEmptyContext, type FeedEmptyKind } from './feed-empty-state';

export type FeedItemPresentation = Omit<Extract<FeedCardProps, { as?: 'li' }>, 'as' | 'headingLevel'> & {
  'data-feed-id'?: string;
  'data-feed-source'?: string;
  'data-feed-card-kind'?: string;
};

export type FeedResultsSourceState = 'ready' | 'preparing' | 'unavailable' | 'not_requested';

/** Availability is supplied by the result owner, even when it has no per-source metadata. */
export type FeedResultsAvailability = {
  state: 'complete' | 'partial' | 'unavailable';
  sources?: Readonly<Record<string, FeedResultsSourceState>>;
};

export type FeedResultsFailureState = 'request' | 'auth' | 'denied' | 'closed' | 'cursor' | 'deadline' | 'unavailable';

export type FeedResultsProblem =
  | { state: 'loading'; code?: string }
  | { state: FeedResultsFailureState; code?: string };

export type FeedResultsResult<T> =
  | {
      state: 'ready';
      items: readonly T[];
      hasNext: boolean;
      availability: FeedResultsAvailability;
    }
  | FeedResultsProblem;

export type FeedResultsMessages = {
  loading: ReactNode;
  partial: ReactNode;
  empty: ReactNode;
  sparse: ReactNode;
  retry: ReactNode;
  restart: ReactNode;
  failure: Readonly<Record<FeedResultsFailureState, ReactNode>>;
};

export type FeedResultsProps<T> = {
  regionLabel: string;
  boundaryRef?: Ref<HTMLElement> | undefined;
  itemHeadingLevel: ContentItemHeadingLevel;
  listAs: 'ol' | 'ul';
  result: FeedResultsResult<T>;
  busy?: boolean | undefined;
  /** Retain the displayed rows without allowing interaction under a different request. */
  inert?: boolean;
  messages: FeedResultsMessages;
  onRetry?: (() => void) | undefined;
  onRestart?: (() => void) | undefined;
  /** The caller's existing cursor-bound Button, RouterLink or anchor. */
  nextControl?: ReactNode | undefined;
  /** Caller-owned affordances appear only for a ready result with no returned items. */
  emptyActions?: ReactNode | undefined;
  /** The owner sets this only when its own selector explains the current blocked result. */
  suppressResultMessage?: boolean | undefined;
  /** Existing owner gates (for example localized sign-in); never inferred from error codes. */
  failureActions?: Partial<Record<FeedResultsFailureState, ReactNode>> | undefined;
  emptyContext?: FeedEmptyContext | undefined;
  emptyHeadingLevel?: 1 | 2 | 3 | 4 | 5 | 6 | undefined;
  className?: string | undefined;
  listClassName?: string | undefined;
} & (
  | {
      getItemKey: (item: T) => string | number;
      itemPresentation: (item: T) => FeedItemPresentation;
      rows?: never;
    }
  | {
      /** A stream can bind FeedCard rows to separate, independently retired native responses. */
      rows: ReactNode;
      getItemKey?: never;
      itemPresentation?: never;
    }
);

/** A flat list of feed rows, also used when the page owns its status and continuation. */
export function FeedRows({
  className,
  ...props
}: HTMLAttributes<HTMLUListElement | HTMLOListElement> &
  ({ as?: 'ul'; ref?: Ref<HTMLUListElement> } | { as: 'ol'; ref?: Ref<HTMLOListElement> })) {
  const classes = cn('min-w-0 list-none divide-y divide-border', className);
  if (props.as === 'ol') {
    const { as: List, ...list } = props;
    return <List {...list} role="list" className={classes} />;
  }
  const { as: List = 'ul', ...list } = props;
  return <List {...list} role="list" className={classes} />;
}

/** One ordered, named result region. Its owner keeps selection, data access and continuation authority. */
export function FeedResults<T>({
  regionLabel,
  boundaryRef,
  itemHeadingLevel,
  listAs,
  result,
  busy = false,
  inert = false,
  messages,
  rows,
  getItemKey,
  itemPresentation,
  onRetry,
  onRestart,
  nextControl,
  emptyActions,
  suppressResultMessage = false,
  failureActions,
  emptyContext,
  emptyHeadingLevel = 2,
  className = 'space-y-4',
  listClassName,
}: FeedResultsProps<T>) {
  const availability = result.state === 'ready' ? feedAvailability(result.availability) : undefined;
  const partial = availability?.partial === true;
  const noItems = result.state === 'ready' && result.items.length === 0;
  const readyKind: FeedEmptyKind =
    result.state !== 'ready'
      ? 'loading'
      : partial
        ? result.availability.state === 'unavailable'
          ? 'unavailable'
          : 'partial'
        : busy && !inert
          ? 'loading'
          : result.hasNext
            ? 'sparse'
            : 'empty';
  const retryControl = onRetry ? (
    <Button
      className="ui-control"
      type="button"
      variant="outline"
      disabled={busy}
      focusableWhenDisabled
      onClick={onRetry}
    >
      {messages.retry}
    </Button>
  ) : null;
  const readyActions = (
    <>
      {partial ? retryControl : null}
      {nextControl}
      {noItems && emptyActions && readyKind !== 'loading' ? (
        <div data-feed-slot="empty-actions" className="flex min-w-0 flex-wrap justify-center gap-2">
          {emptyActions}
        </div>
      ) : null}
    </>
  );
  const problemActions =
    result.state === 'ready' || result.state === 'loading'
      ? undefined
      : (failureActions?.[result.state] ??
        (result.state === 'cursor' ? (
          onRestart ? (
            <Button className="ui-control" type="button" variant="outline" disabled={busy} onClick={onRestart}>
              {messages.restart}
            </Button>
          ) : null
        ) : result.state === 'auth' || result.state === 'closed' || result.state === 'denied' ? null : (
          retryControl
        )));

  return (
    <section
      ref={boundaryRef}
      inert={inert}
      tabIndex={boundaryRef ? -1 : undefined}
      aria-label={regionLabel}
      aria-busy={busy || result.state === 'loading'}
      className={className}
      data-feed-result-state={result.state}
      data-feed-source-state={availability?.sources}
    >
      {busy && !inert && result.state === 'ready' && !noItems && !partial && !suppressResultMessage ? (
        <p role="status" className="text-sm text-muted-foreground">
          {messages.loading}
        </p>
      ) : null}
      {result.state === 'ready' ? (
        <>
          <FeedRows as={listAs} aria-label={regionLabel} className={listClassName} data-feed-has-next={result.hasNext}>
            {itemPresentation
              ? result.items.map((item) => (
                  <FeedCard key={getItemKey(item)} {...itemPresentation(item)} headingLevel={itemHeadingLevel} />
                ))
              : rows}
          </FeedRows>
          {noItems ? (
            <FeedEmptyState
              kind={readyKind}
              messages={messages}
              actions={readyActions}
              headingLevel={emptyHeadingLevel}
              context={emptyContext}
            />
          ) : (
            <>
              {partial ? (
                <p role="status" className="text-sm text-muted-foreground">
                  {messages.partial}
                </p>
              ) : null}
              <div className="flex flex-wrap items-center gap-2">{readyActions}</div>
            </>
          )}
        </>
      ) : suppressResultMessage ? null : (
        <FeedEmptyState
          kind={result.state}
          messages={messages}
          actions={problemActions}
          headingLevel={emptyHeadingLevel}
        />
      )}
    </section>
  );
}
