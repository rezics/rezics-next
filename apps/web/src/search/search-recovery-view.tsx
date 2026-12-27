import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { EmptyState } from '@rezics/ui/empty-state';
import { m } from '../paraglide/messages.js';
import { getLocale, locales } from '../paraglide/runtime.js';
import { discoveryCollectionHref } from './discovery-public-links';
import type { SearchRecoveryState } from './search-recovery';
import { useRetryWait } from '../kernel/use-retry-wait';

type MessageOptions = { locale: (typeof locales)[number] };

function messageOptions(locale: string): MessageOptions {
  return { locale: locales.find((value) => value === locale) ?? 'en' };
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

/** One opt-in per mounted reader and exact window. Recheck only a fresh, committed checkpoint. */
function CollectionChecks({
  retryAt,
  waiting,
  onRetry,
  options,
}: {
  retryAt: number;
  waiting: boolean;
  onRetry: () => void;
  options?: MessageOptions | undefined;
}) {
  const [watching, setWatching] = useState(false);
  const [sent, setSent] = useState<number>();
  const claimed = useRef<number | undefined>(undefined);
  const check = () => {
    if (waiting || Date.now() < retryAt || claimed.current === retryAt) return;
    if (document.visibilityState !== 'visible' || !navigator.onLine) return;
    claimed.current = retryAt;
    setSent(retryAt);
    onRetry();
  };
  useEffect(() => {
    if (!watching || waiting || sent === retryAt) return;
    document.addEventListener('visibilitychange', check);
    window.addEventListener('online', check);
    window.addEventListener('pageshow', check);
    check();
    return () => {
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('online', check);
      window.removeEventListener('pageshow', check);
    };
  }, [watching, waiting, retryAt, sent, onRetry]);
  return (
    <div className="grid min-w-0 justify-items-center gap-3">
      <p className="max-w-prose text-sm text-muted-foreground">
        {watching ? m.search_collection_check_active({}, options) : m.search_collection_check_help({}, options)}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button
          type="button"
          variant={watching ? 'outline' : 'default'}
          className="ui-control"
          onClick={() => setWatching(!watching)}
        >
          {watching ? m.search_collection_check_stop({}, options) : m.search_collection_check_start({}, options)}
        </Button>
        {!watching && (
          <Button
            type="button"
            variant="outline"
            className="ui-control"
            disabled={waiting || sent === retryAt}
            onClick={check}
          >
            {m.search_collection_check_once({}, options)}
          </Button>
        )}
      </div>
    </div>
  );
}

/** Ordinary failures only enable a manual action when their native delay expires. */
export function SearchRecovery({
  headingLevel = 3,
  state,
  retryHref,
  restartHref,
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
  onRetry?: (() => void) | undefined;
  onRestart?: () => void;
  locale?: string;
  retryRef?: Ref<HTMLButtonElement | null> | undefined;
  onRetryFocus?: ((source: HTMLButtonElement) => void) | undefined;
}) {
  const retryAt = 'retryAt' in state ? state.retryAt : undefined;
  const waiting = useRetryWait(retryAt);
  if (state.status === 'ready') return null;
  const options = locale === undefined ? undefined : messageOptions(locale);
  const retry = ['index-not-ready', 'source-not-ready', 'unavailable'].includes(state.status);
  const restart = ['restart', 'invalid-cursor', 'sparse', 'exhausted'].includes(state.status);
  let description =
    waiting && retry
      ? m.search_recovery_wait({}, options)
      : state.status === 'invalid'
        ? m.search_recovery_edit({}, options)
        : undefined;
  let action = state.status === 'closed' ? closedAction : undefined;
  if (state.status === 'collection-preparing' && onRetry) {
    action = <CollectionChecks retryAt={state.retryAt} waiting={waiting} onRetry={onRetry} options={options} />;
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
          onRetry();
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
      <a href={restartHref} className={buttonVariants({ variant: 'outline' })}>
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
