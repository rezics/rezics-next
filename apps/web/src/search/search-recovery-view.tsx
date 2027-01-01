import { useState, type ReactNode, type Ref } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { EmptyState } from '@rezics/ui/empty-state';
import { m } from '../paraglide/messages.js';
import { getLocale, locales } from '../paraglide/runtime.js';
import { discoveryCollectionHref } from './discovery-public-links';
import type { SearchRecoveryState } from './search-recovery';
import type { SearchWindowNavigation } from './search-window';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { useRetryWait } from '@rezics/ui/hooks/use-retry-wait';

type MessageOptions = { locale: (typeof locales)[number] };

function messageOptions(locale: string): MessageOptions {
  return { locale: locales.find((value) => value === locale) ?? 'en' };
}

export function searchRecoveryRestarts(state: SearchRecoveryState | undefined) {
  return !!state && ['restart', 'invalid-cursor', 'sparse', 'exhausted'].includes(state.status);
}

/** Callers may omit locale so existing ambient selection stays compatible. */
export function searchRecoveryMessage(state: SearchRecoveryState, locale?: string): string {
  const options = locale === undefined ? undefined : messageOptions(locale);
  switch (state.status) {
    case 'loading':
      return m.discovery_loading({}, options);
    case 'collection-preparing':
      return m.search_collection_preparing({}, options);
    case 'collection-order-unsupported':
      return m.search_population_collection_unsupported({}, options);
    case 'invalid':
      return state.problem?.code === 'unsupported_query'
        ? m.discovery_unsupported({}, options)
        : m.discovery_invalid({}, options);
    case 'invalid-cursor':
      return m.search_recovery_cursor({}, options);
    case 'sparse':
      return m.search_recovery_sparse({}, options);
    case 'exhausted':
      return m.search_recovery_exhausted({}, options);
    case 'session':
      return m.search_recovery_session({}, options);
    case 'closed':
      return m.discovery_closed({}, options);
    case 'denied':
      return m.discovery_denied({}, options);
    case 'restart':
      return m.discovery_restart({}, options);
    case 'index-not-ready':
    case 'source-not-ready':
      return m.search_reader_results_not_ready({}, options);
    default:
      return m.search_reader_results_unavailable({}, options);
  }
}

const checkLimit = 128;

// A committed preparation receipt permits one further read of this exact window.
function CollectionChecks({
  state,
  onRetry,
  options,
}: {
  state: Extract<SearchRecoveryState, { status: 'collection-preparing' }>;
  onRetry: () => void;
  options?: MessageOptions | undefined;
}) {
  const { mode, receipt = state.retryAt } = state;
  const [checks, setChecks] = useState({ mode, count: 0, sent: undefined as number | undefined, stopped: false });
  const pending = checks.sent === receipt;
  const watching = !checks.stopped && checks.mode === mode && (checks.count < checkLimit || pending);
  const pause = mode === 'visitor' ? (checks.count && checks.count % 8 === 0 ? 400 : 40) : 0;
  useVisibleRead(receipt, watching && !pending ? Math.max(state.delay, pause) : null, () => {
    setChecks({ ...checks, count: checks.count + 1, sent: receipt });
    onRetry();
  });
  return (
    <Button
      type="button"
      variant="outline"
      className="ui-control"
      onClick={() => setChecks({ ...checks, mode, count: 0, stopped: watching })}
    >
      {watching ? m.search_collection_check_stop({}, options) : m.search_collection_check_start({}, options)}
    </Button>
  );
}

/** Ordinary failures only enable a manual action when their native delay expires. */
export function SearchRecovery({
  headingLevel = 3,
  state,
  retryHref,
  restartHref,
  windowNavigation,
  onRetry,
  onRestart,
  locale,
  retryRef,
  onRetryFocus,
  closedAction,
}: {
  closedAction?: ReactNode;
  headingLevel?: 2 | 3;
  state: SearchRecoveryState;
  retryHref: string;
  restartHref: string;
  windowNavigation?: SearchWindowNavigation | undefined;
  onRetry?: ((source?: HTMLButtonElement) => void) | undefined;
  onRestart?: () => void;
  locale?: string;
  retryRef?: Ref<HTMLButtonElement | null> | undefined;
  onRetryFocus?: ((source: HTMLButtonElement) => void) | undefined;
}) {
  const retryAt = state.status !== 'collection-preparing' && 'retryAt' in state ? state.retryAt : undefined;
  const waiting = useRetryWait(retryAt);
  if (state.status === 'ready') return null;
  const options = locale === undefined ? undefined : messageOptions(locale);
  const retry = ['index-not-ready', 'source-not-ready', 'unavailable'].includes(state.status);
  const restart = searchRecoveryRestarts(state);
  let description =
    waiting && retry
      ? m.search_recovery_wait({}, options)
      : state.status === 'invalid'
        ? m.search_recovery_edit({}, options)
        : undefined;
  let action = state.status === 'closed' ? closedAction : undefined;
  if (state.status === 'collection-preparing' && onRetry) {
    action = <CollectionChecks state={state} onRetry={onRetry} options={options} />;
  } else if (state.status === 'collection-order-unsupported') {
    description = m.search_population_collection_details({}, options);
    action = (
      <a
        href={discoveryCollectionHref(state.collectionId, options?.locale ?? getLocale())}
        className={buttonVariants({ variant: 'outline', className: 'ui-control' })}
      >
        {m.search_population_collection_open({}, options)}
      </a>
    );
  } else if (retry) {
    action = onRetry ? (
      <Button
        ref={retryRef}
        type="button"
        variant="outline"
        disabled={waiting}
        onClick={(event) => {
          onRetryFocus?.(event.currentTarget);
          onRetry(event.currentTarget);
        }}
      >
        {m.search_facet_retry({}, options)}
      </Button>
    ) : (
      <a
        href={retryHref}
        aria-disabled={waiting || undefined}
        tabIndex={waiting ? -1 : undefined}
        onClick={(event) => {
          if (waiting) event.preventDefault();
        }}
        className={buttonVariants({ variant: 'outline' })}
      >
        {m.search_facet_retry({}, options)}
      </a>
    );
  } else if (restart) {
    action = onRestart ? (
      <Button variant="outline" onClick={onRestart}>
        {m.discovery_restart_action({}, options)}
      </Button>
    ) : (
      <a
        href={restartHref}
        className={buttonVariants({ variant: 'outline' })}
        data-window-action={windowNavigation ? 'first' : undefined}
        aria-disabled={windowNavigation?.busy || undefined}
        onClick={(event) => windowNavigation?.activate(event, undefined, 'first')}
      >
        {m.discovery_restart_action({}, options)}
      </a>
    );
  } else if (state.status === 'session') {
    action = (
      <a
        href={`/auth/sign-in?return_to=${encodeURIComponent(retryHref)}`}
        className={buttonVariants({ variant: 'outline' })}
      >
        {m.account_sign_in({}, options)}
      </a>
    );
  }
  return (
    <div data-search-recovery={state.status}>
      <EmptyState
        title={
          state.status === 'closed' && closedAction
            ? m.search_general_closed({}, options)
            : searchRecoveryMessage(state, locale)
        }
        description={description}
        actions={action}
        headingLevel={headingLevel}
        density="compact"
        role={state.status === 'loading' || state.status === 'collection-preparing' || retry ? 'status' : 'alert'}
        busy={state.status === 'loading'}
      />
    </div>
  );
}
