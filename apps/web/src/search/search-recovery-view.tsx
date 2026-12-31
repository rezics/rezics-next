import { useEffect, useEffectEvent, useRef, useState, type ReactNode, type Ref } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { EmptyState } from '@rezics/ui/empty-state';
import { m } from '../paraglide/messages.js';
import { getLocale, locales } from '../paraglide/runtime.js';
import { discoveryCollectionHref } from './discovery-public-links';
import type { SearchRecoveryState } from './search-recovery';
import type { SearchWindowNavigation } from './search-window';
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

/** One opt-in per mounted reader, preparation mode and exact window. */
function CollectionChecks({
  state,
  waiting,
  onRetry,
  options,
}: {
  state: Extract<SearchRecoveryState, { status: 'collection-preparing' }>;
  waiting: boolean;
  onRetry: () => void;
  options?: MessageOptions | undefined;
}) {
  const { retryAt, mode, receipt = retryAt } = state;
  const [checks, setChecks] = useState<number | 'stopped'>();
  const [sent, setSent] = useState<number>();
  const claimed = useRef<number | undefined>(undefined);
  const pending = sent === receipt;
  const watching = typeof checks === 'number' && (checks < checkLimit || pending);
  const check = () => {
    if (waiting || Date.now() < retryAt || claimed.current === receipt) return;
    if (document.visibilityState !== 'visible' || !navigator.onLine) return;
    claimed.current = receipt;
    setSent(receipt);
    if (watching) setChecks(checks + 1);
    onRetry();
  };
  const automatic = useEffectEvent((expected: number) => {
    if (watching && receipt === expected) check();
  });
  useEffect(() => {
    if (!watching || waiting || pending) return;
    // One cancellable turn per receipt. Yield even on zero advice, with a longer break every eight turns.
    const pause = mode === 'visitor' ? (checks && checks % 8 === 0 ? 400 : 40) : 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      clearTimeout(timer);
      if (document.visibilityState === 'visible' && navigator.onLine) timer = setTimeout(() => automatic(receipt), pause);
    };
    document.addEventListener('visibilitychange', schedule);
    window.addEventListener('online', schedule);
    window.addEventListener('offline', schedule);
    window.addEventListener('pageshow', schedule);
    schedule();
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', schedule);
      window.removeEventListener('online', schedule);
      window.removeEventListener('offline', schedule);
      window.removeEventListener('pageshow', schedule);
    };
  }, [watching, waiting, pending, receipt, mode, checks]);
  const limit = { count: String(checkLimit) };
  return (
    <div className="grid min-w-0 justify-items-center gap-3">
      <p className="max-w-prose text-sm text-muted-foreground">
        {watching
          ? m.search_collection_check_active({}, options)
          : checks === undefined
            ? m.search_collection_check_help(limit, options)
            : m.search_collection_check_paused(limit, options)}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button
          type="button"
          variant={watching ? 'outline' : 'default'}
          className="ui-control"
          onClick={() => setChecks(watching ? 'stopped' : 0)}
        >
          {watching ? m.search_collection_check_stop({}, options) : m.search_collection_check_start({}, options)}
        </Button>
        {!watching && (
          <Button
            type="button"
            variant="outline"
            className="ui-control"
            disabled={waiting || pending}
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
  const restart = searchRecoveryRestarts(state);
  let description =
    waiting && retry
      ? m.search_recovery_wait({}, options)
      : state.status === 'invalid'
        ? m.search_recovery_edit({}, options)
        : undefined;
  let action = state.status === 'closed' ? closedAction : undefined;
  if (state.status === 'collection-preparing' && onRetry) {
    action = (
      <CollectionChecks key={state.mode} state={state} waiting={waiting} onRetry={onRetry} options={options} />
    );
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
