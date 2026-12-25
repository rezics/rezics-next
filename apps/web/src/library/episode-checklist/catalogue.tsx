import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';

export type CataloguePosition = {
  number: number;
  cursor: string | undefined;
  previous: (string | undefined)[];
};
export const firstPage: CataloguePosition = { number: 1, cursor: undefined, previous: [] };
export type PageMovement = 'next' | 'previous' | 'first';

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
  failed: PageMovement | null;
  move: (direction: PageMovement) => void;
}) {
  const disabled = busy || dirty;
  return (
    <div className="space-y-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span data-episode-page tabIndex={-1} className="me-auto scroll-mt-24 font-medium">
          {m.search_window_current({ number: new Intl.NumberFormat(getLocale()).format(position.number) })}
        </span>
        {position.number > 2 || failed === 'first' ? (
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
        {position.previous.length && failed !== 'previous' && failed !== 'first' ? (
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
        {next && !failed ? (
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
        <div role="alert" tabIndex={-1} data-episode-error className="flex scroll-mt-24 flex-wrap items-center gap-2">
          {failed === 'first' ? m.library_progress_episode_page_expired() : m.library_progress_episode_page_failed()}
          {failed !== 'first' ? (
            <Button
              type="button"
              className="ui-control"
              variant="outline"
              disabled={disabled}
              onClick={() => move(failed)}
            >
              {m.library_progress_retry()}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
