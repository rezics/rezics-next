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

type WindowClick = MouseEvent<HTMLButtonElement>;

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
  onMove: (move: WorkbenchWindowMove, event: WindowClick) => void;
  onRetry?: ((event: WindowClick) => void) | undefined;
}) {
  if (!hasNext && !windows?.previous && !windows?.refresh && !windows?.first && !(windows?.retry && onRetry))
    return null;
  return (
    <nav aria-label={label} className={`flex min-w-0 flex-wrap gap-2${bordered ? ' border-t pt-4' : ''}`}>
      {windows?.previous ? (
        <Button
          type="button"
          variant="outline"
          className={moderationControl}
          onClick={(event) => onMove('previous', event)}
        >
          {m.moderation_workbench_previous()}
        </Button>
      ) : null}
      {hasNext ? (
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
      {windows?.first ? (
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
