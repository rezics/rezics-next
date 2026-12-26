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
  partial: undefined,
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
    <div data-feed-empty-state={kind} data-feed-empty-context={context}>
      <EmptyState
        title={title}
        icon={Icon && <Icon />}
        actions={actions}
        headingLevel={headingLevel}
        role={alert ? 'alert' : 'status'}
        density={kind === 'loading' || kind === 'partial' ? 'compact' : 'page'}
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
  const affected: Record<'preparing' | 'unavailable', { lane: string; name: string }[]> = {
    preparing: [],
    unavailable: [],
  };
  for (const lane of ['discovery', 'following', 'continue'] as const) {
    const state = sources?.[lane];
    if (state !== 'preparing' && state !== 'unavailable') continue;
    const name =
      lane === 'discovery'
        ? m.home_feed_discovery({}, options)
        : lane === 'following'
          ? m.home_feed_following({}, options)
          : m.library_continue({}, options);
    affected[state].push({ lane, name });
  }
  const sourceStatuses = (['preparing', 'unavailable'] as const).flatMap((state) => {
    const lanes = affected[state];
    if (!lanes.length) return [];
    const plural = lanes.length > 1;
    const source = plural ? new Intl.ListFormat(locale).format(lanes.map(({ name }) => name)) : lanes[0]!.name;
    const message =
      state === 'preparing'
        ? plural
          ? m.home_feed_sources_preparing
          : m.home_feed_source_preparing
        : plural
          ? m.home_feed_sources_unavailable
          : m.home_feed_source_unavailable;
    return [
      <span key={state} className="block" data-home-feed-source-status={lanes.map(({ lane }) => lane).join(' ')}>
        {message({ source }, options)}
      </span>,
    ];
  });
  return {
    loading: m.home_feed_loading({}, options),
    partial: sourceStatuses.length ? sourceStatuses : m.home_presentation_partial({}, options),
    empty: {
      discovery: m.home_feed_empty({}, options),
      following: m.home_empty_following_title({}, options),
      continuation: m.home_empty_end_title({}, options),
      filtered: m.home_empty_filtered_title({}, options),
    }[context],
    sparse: m.home_feed_sparse({}, options),
    retry: m.home_feed_retry_page({}, options),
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
