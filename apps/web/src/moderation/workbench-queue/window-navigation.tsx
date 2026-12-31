import { PageButton, numberedPageClass } from '@rezics/ui/page-navigation';
import { RetainedPageNumbers } from '../../search/visited-page-navigation';
import type { MouseEvent } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { moderationControl } from '../presentation';
import type { WorkbenchWindowMove, WorkbenchWindowRetry, WorkbenchWindowView } from './window-history';

const retryLabels = {
  previous: m.moderation_workbench_retry_previous,
  next: m.moderation_workbench_retry_next,
  refresh: m.moderation_workbench_retry_refresh,
  first: m.moderation_workbench_retry_first,
  current: m.moderation_workbench_retry_current,
} satisfies Record<WorkbenchWindowRetry, () => string>;

export type WindowClick = Pick<MouseEvent<HTMLButtonElement>, 'currentTarget' | 'detail'>;

export function WorkbenchWindowNavigation({
  label,
  windows,
  hasNext = false,
  bordered = false,
  onMove,
  onRetry,
}: {
  label: string;
  windows?: WorkbenchWindowView | undefined;
  hasNext?: boolean;
  bordered?: boolean;
  onMove: (move: WorkbenchWindowMove, event: WindowClick, targetPage?: number) => void;
  onRetry?: ((event: WindowClick) => void) | undefined;
}) {
  if (!hasNext && !windows?.previous && !windows?.refresh && !windows?.first && !(windows?.retry && onRetry))
    return null;
  const position = windows?.position;
  const select = (number: number, event: WindowClick) => {
    if (!position) return;
    if (number === 1) onMove('first', event);
    else if (number < position.page) onMove('previous', event, number);
    else if (number === position.page + 1 && hasNext) onMove('next', event);
  };
  return (
    <nav aria-label={label} className={`flex min-w-0 flex-wrap gap-2${bordered ? ' border-t pt-4' : ''}`}>
      {position && (hasNext || position.page > 1) ? (
        <RetainedPageNumbers
          page={position.page}
          from={position.from <= 2 ? 1 : position.from}
          to={position.page + Number(hasNext)}
          position={m.library_window_number({ page: position.page })}
          onJump={(number, currentTarget) => select(number, { currentTarget, detail: 0 })}
        >
          {(number) => (
            <PageButton
              className={numberedPageClass}
              aria-label={m.library_window_number({ page: number })}
              onClick={(event) => select(number, event)}
            >
              {number}
            </PageButton>
          )}
        </RetainedPageNumbers>
      ) : null}
      {!position && windows?.previous ? (
        <Button
          type="button"
          variant="outline"
          className={moderationControl}
          onClick={(event) => onMove('previous', event)}
        >
          {m.moderation_workbench_previous()}
        </Button>
      ) : null}
      {!position && hasNext ? (
        <Button
          type="button"
          variant="outline"
          className={moderationControl}
          onClick={(event) => onMove('next', event)}
        >
          {m.threads_next_page()}
        </Button>
      ) : null}
      {windows?.refresh ? (
        <Button
          type="button"
          variant="outline"
          className={moderationControl}
          onClick={(event) => onMove('refresh', event)}
        >
          {m.moderation_workbench_refresh_window()}
        </Button>
      ) : null}
      {windows?.first && (!position || position.from > 2) ? (
        <Button
          type="button"
          variant="outline"
          className={moderationControl}
          onClick={(event) => onMove('first', event)}
        >
          {m.moderation_workbench_first()}
        </Button>
      ) : null}
      {windows?.retry && onRetry ? (
        <Button type="button" variant="outline" className={moderationControl} data-workbench-retry onClick={onRetry}>
          {retryLabels[windows.retry]()}
        </Button>
      ) : null}
    </nav>
  );
}
