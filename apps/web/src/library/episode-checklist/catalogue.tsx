import { Button } from '@rezics/ui/shadcn/button';
import { useId } from 'react';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';

export type CataloguePosition = {
  number: number;
  cursor: string | undefined;
  previous: (string | undefined)[];
};
export const firstPage: CataloguePosition = { number: 1, cursor: undefined, previous: [] };
export type PageMovement = 'next' | 'first' | { previous: string };
// A fresh read of page one can fail while the old continuation is still expired.
export type PageFailure =
  | { expired: true; retry: null }
  | { expired: boolean; retry: { direction: PageMovement; number: number } };

export function destination(position: CataloguePosition, movement: PageMovement, next: string | null) {
  if (movement === 'first') return firstPage;
  if (typeof movement === 'object') {
    const index = position.previous.lastIndexOf(movement.previous);
    if (index < 0) return;
    return {
      number: position.number - (position.previous.length - index),
      cursor: movement.previous,
      previous: position.previous.slice(0, index),
    };
  }
  if (!next || next === position.cursor || position.previous.includes(next)) return;
  // As for Progress history, retain only recent opaque positions. Always allow a restart.
  return {
    number: position.number + 1,
    cursor: next,
    previous: [...position.previous, position.cursor].slice(-8),
  };
}

export function EpisodePages({
  position,
  next,
  busy,
  dirty,
  failed,
  move,
}: {
  position: CataloguePosition;
  next: string | null;
  busy: boolean;
  dirty: boolean;
  failed: PageFailure | null;
  move: (direction: PageMovement) => void;
}) {
  const disabled = busy || dirty;
  const messageId = useId();
  const numbers = new Intl.NumberFormat(getLocale());
  const retry = failed?.retry;
  return (
    <div className="space-y-2 text-sm">
      <div data-episode-page tabIndex={-1} className="w-fit max-w-full scroll-mt-24 focus-visible:outline-offset-2">
        {failed?.expired ? (
          <span>{m.search_window_current({ number: numbers.format(position.number) })}</span>
        ) : (
          <VisitedPageNavigation
            current={position.cursor}
            offered={next}
            section={m.library_progress_episodes_heading()}
            trail={{ page: position.number, prior: position.previous }}
            busy={disabled}
            onSelect={(cursor, action) =>
              move(action === 'previous' && cursor ? { previous: cursor } : action === 'next' ? 'next' : 'first')
            }
          />
        )}
      </div>
      {dirty ? <p role="status">{m.library_progress_episode_page_draft()}</p> : null}
      {failed ? (
        <div
          role="alert"
          tabIndex={-1}
          data-episode-error
          className="flex w-fit scroll-mt-24 flex-wrap items-center gap-2 rounded-sm focus-visible:outline-offset-4"
        >
          <span id={messageId}>
            {retry
              ? m.library_progress_episode_page_failed({ number: numbers.format(retry.number) })
              : m.library_progress_episode_page_expired()}
          </span>
          <Button
            type="button"
            className="ui-control"
            variant="outline"
            aria-describedby={messageId}
            disabled={disabled}
            onClick={() => move(retry?.direction ?? 'first')}
          >
            {retry ? m.library_progress_retry() : m.library_window_first()}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
