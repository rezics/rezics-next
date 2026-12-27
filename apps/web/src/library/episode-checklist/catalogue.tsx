import { Button } from '@rezics/ui/shadcn/button';
import { useId } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';

export type CataloguePosition = {
  number: number;
  cursor: string | undefined;
  previous: (string | undefined)[];
};
export const firstPage: CataloguePosition = { number: 1, cursor: undefined, previous: [] };
export type PageMovement = 'next' | 'previous' | 'first';
// A fresh read of page one can fail while the old continuation is still expired.
export type PageFailure =
  | { expired: true; retry: null }
  | { expired: boolean; retry: { direction: PageMovement; number: number } };

export function destination(position: CataloguePosition, movement: PageMovement, next: string | null) {
  if (movement === 'first') return firstPage;
  if (movement === 'previous') {
    if (!position.previous.length) return;
    return {
      number: position.number - 1,
      cursor: position.previous.at(-1),
      previous: position.previous.slice(0, -1),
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
  const available = (direction: PageMovement) => !failed?.expired && retry?.direction !== direction;
  return (
    <div className="space-y-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span
          data-episode-page
          tabIndex={-1}
          className="me-auto scroll-mt-24 font-medium focus-visible:outline-offset-2"
        >
          {m.search_window_current({ number: numbers.format(position.number) })}
        </span>
        {position.number > 2 && available('first') ? (
          <Button
            type="button"
            className="ui-control"
            variant="ghost"
            disabled={disabled}
            onClick={() => move('first')}
          >
            {m.library_window_first()}
          </Button>
        ) : null}
        {position.previous.length && available('previous') ? (
          <Button
            type="button"
            className="ui-control"
            variant="outline"
            disabled={disabled}
            onClick={() => move('previous')}
          >
            {m.library_window_previous()}
          </Button>
        ) : null}
        {next && available('next') ? (
          <Button
            type="button"
            className="ui-control"
            variant="outline"
            disabled={disabled}
            onClick={() => move('next')}
          >
            {m.search_window_next()}
          </Button>
        ) : null}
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
