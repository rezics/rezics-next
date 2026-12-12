import type { ReactNode } from 'react';
import { EmptyState } from '@rezics/ui/empty-state';
import {
  CircleHelpIcon,
  CompassIcon,
  FilterIcon,
  KeyRoundIcon,
  ListEndIcon,
  LoaderCircleIcon,
  LockKeyholeIcon,
  RefreshCwIcon,
  SearchIcon,
  TriangleAlertIcon,
  UsersIcon,
} from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import type { FeedPage } from '../pages/home-feed-read';
import type { FeedResultsAvailability, FeedResultsMessages } from './feed-results';

export type FeedEmptyKind =
  | 'empty'
  | 'sparse'
  | 'partial'
  | 'loading'
  | 'request'
  | 'auth'
  | 'denied'
  | 'closed'
  | 'cursor'
  | 'deadline'
  | 'unavailable';
export type FeedEmptyContext = 'discovery' | 'following' | 'continuation' | 'filtered';

/** One bounded pass over supplied statuses. No source discovery or data access. */
export function feedAvailability(availability: FeedResultsAvailability) {
  let partial = availability.state !== 'complete';
  const sources: string[] = [];
  for (const [source, state] of Object.entries(availability.sources ?? {})) {
    if (state === 'not_requested') continue;
    sources.push(`${source}:${state}`);
    if (state === 'preparing' || state === 'unavailable') partial = true;
  }
  return { partial, sources: availability.sources ? sources.join(' ') : undefined };
}

const icons = {
  empty: SearchIcon,
  sparse: ListEndIcon,
  partial: CircleHelpIcon,
  loading: LoaderCircleIcon,
  request: TriangleAlertIcon,
  auth: KeyRoundIcon,
  denied: LockKeyholeIcon,
  closed: LockKeyholeIcon,
  cursor: RefreshCwIcon,
  deadline: TriangleAlertIcon,
  unavailable: CircleHelpIcon,
};

/** Feed composition only. Caller-owned actions and row presentation remain independent. */
export function FeedEmptyState({
  kind,
  messages,
  actions,
  headingLevel = 2,
  context,
}: {
  kind: FeedEmptyKind;
  messages: FeedResultsMessages;
  actions?: ReactNode;
  headingLevel?: 1 | 2 | 3 | 4 | 5 | 6;
  context?: FeedEmptyContext | undefined;
}) {
  const title =
    kind === 'empty' || kind === 'sparse' || kind === 'partial' || kind === 'loading'
      ? messages[kind]
      : messages.failure[kind];
  const Icon =
    kind === 'empty' && context
      ? { discovery: CompassIcon, following: UsersIcon, continuation: ListEndIcon, filtered: FilterIcon }[context]
      : icons[kind];
  const alert =
    kind === 'request' || kind === 'denied' || kind === 'cursor' || kind === 'deadline' || kind === 'unavailable';
  return (
    <div data-feed-empty-state={kind} data-feed-empty-context={context} className="[&_a]:min-h-11 [&_button]:min-h-11">
      <EmptyState
        title={title}
        description={kind === 'partial' ? messages.partialSources : undefined}
        icon={<Icon />}
        actions={actions}
        headingLevel={headingLevel}
        role={alert ? 'alert' : 'status'}
        density={kind === 'loading' ? 'compact' : 'page'}
        tone={alert || kind === 'partial' ? 'attention' : 'default'}
      />
    </div>
  );
}

/** Shared Home copy for route consumers and visibly prepared recovery stories. */
export function homeFeedRecoveryMessages(
  locale: string,
  context: FeedEmptyContext,
  sources?: FeedPage['sources'],
): FeedResultsMessages {
  const options = { locale: locale as Locale };
  const sourceStatuses = (['discovery', 'following', 'continue'] as const).flatMap((lane) => {
    const state = sources?.[lane];
    if (state !== 'preparing' && state !== 'unavailable') return [];
    const source =
      lane === 'discovery'
        ? m.home_feed_discovery({}, options)
        : lane === 'following'
          ? m.home_feed_following({}, options)
          : m.library_continue({}, options);
    const message =
      state === 'preparing'
        ? m.home_feed_source_preparing({ source }, options)
        : m.home_feed_source_unavailable({ source }, options);
    return [
      <span key={lane} className="block" data-home-feed-source-status={lane}>
        {message}
      </span>,
    ];
  });
  return {
    loading: m.home_feed_loading({}, options),
    partial: m.home_presentation_partial({}, options),
    partialSources: sourceStatuses.length ? sourceStatuses : undefined,
    empty: {
      discovery: m.home_feed_empty({}, options),
      following: m.home_empty_following_title({}, options),
      continuation: m.home_empty_end_title({}, options),
      filtered: m.home_empty_filtered_title({}, options),
    }[context],
    sparse: m.home_feed_sparse({}, options),
    retry: m.library_follow_retry({}, options),
    restart: m.home_feed_restart({}, options),
    failure: {
      request: m.home_feed_request({}, options),
      auth: m.home_feed_auth({}, options),
      denied: m.home_feed_denied({}, options),
      closed: m.home_feed_closed({}, options),
      cursor: m.home_feed_cursor({}, options),
      deadline: m.home_feed_deadline({}, options),
      unavailable: m.home_feed_unavailable({}, options),
    },
  };
}
