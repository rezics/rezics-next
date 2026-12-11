import type { MouseEvent } from 'react';
import { m } from '../../paraglide/messages.js';
import { localizeHref } from '../../paraglide/runtime.js';
import { ModerationTaskNavigation, type ModerationDestination } from '../board-moderation-header';
import { publicationSignalsHref } from '../publication-signals/model';
import { openWorkbenchHistory, returnFromWorkbenchHistory } from '../workbench-history';
import {
  workbenchDirectorySearch,
  workbenchQueueHref,
  workbenchSearch,
  workbenchWithoutContinuation,
  type WorkbenchQueueKind,
  type WorkbenchSearch,
} from './scope';
import type { workbenchQueueScope } from './read';

export function queueLabel(queue: WorkbenchQueueKind) {
  if (queue === 'appeals') return m.moderation_workbench_queue_appeals();
  if (queue === 'resolved') return m.moderation_workbench_queue_resolved();
  return m.moderation_workbench_queue_reports();
}

export function WorkbenchNavigation({
  search,
  scope,
  navigate,
}: {
  search: WorkbenchSearch;
  scope: NonNullable<ReturnType<typeof workbenchQueueScope>>;
  navigate: (event: MouseEvent<HTMLAnchorElement>, href: string, next?: WorkbenchSearch) => void;
}) {
  const destination = (
    task: ModerationDestination['task'],
    label: string,
    next: WorkbenchSearch,
    current = false,
  ): ModerationDestination => ({
    task,
    label,
    current,
    href: localizeHref(workbenchQueueHref(next)),
    onNavigate: (event, href) => navigate(event, href, next),
  });
  const destinations: ModerationDestination[] = [];
  for (const queue of ['reports', 'appeals', 'resolved'] as const) {
    if (queue === 'appeals' && scope.kind !== 'board') continue;
    const selected = queue === search.queue;
    const next = selected
      ? search.history
        ? returnFromWorkbenchHistory(search)
        : workbenchSearch({ ...search, case: undefined })
      : workbenchSearch({
          ...workbenchWithoutContinuation(search),
          queue,
          status: queue === 'resolved' ? 'resolved' : 'pending',
        });
    destinations.push(destination(queue, queueLabel(queue), next, selected && !search.history));
  }
  if (scope.kind === 'board') {
    destinations.push(
      destination(
        'history',
        m.moderation_workbench_history(),
        search.history ? search : openWorkbenchHistory(search),
        !!search.history,
      ),
      {
        task: 'signals',
        label: m.moderation_signals_title(),
        href: localizeHref(publicationSignalsHref(scope.boardId, undefined, 'pending', search.publicationKind)),
        onNavigate: navigate,
      },
    );
  }
  if (scope.kind === 'catalogue')
    destinations.push({
      task: 'accounts',
      label: m.catalogue_reports_account_reports(),
      href: localizeHref('/moderation/catalogue?targetKind=account'),
      onNavigate: navigate,
    });
  destinations.push(destination('directory', m.moderation_directory_return(), workbenchDirectorySearch(search)));
  return <ModerationTaskNavigation destinations={destinations} />;
}
