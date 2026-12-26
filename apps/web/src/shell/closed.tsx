import { useRouter } from '@tanstack/react-router';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { isPlatformClosedError } from '../kernel/platform-closed.ts';
import { pageHead, type HeadContext } from './head.ts';
import { needsModuleReload, routeRetry } from './error-state';
import { RouteState } from './route-state';
import { browserObservation } from '../reader/lifetime/index';
import { sessionQuery } from '../session/query';
import { isDependencyUnavailableError, isSessionUnavailableError, isPreparingReadError } from '../session/unavailable';
import { SessionUnavailablePrompt } from '../session/private-page';
import { DependencyUnavailablePage } from './dependency-recovery/page';
import {
  pendingRouteRetries,
  recoveryOwnerIsCurrent,
  routeRetryFailure,
  type RecoveryOwner,
} from './dependency-recovery/retry-owner';

export function closedPageHead(context: HeadContext) {
  return pageHead({ robots: 'noindex' }, context);
}

export function ClosedPage() {
  return <RouteState kind="closed" />;
}

/** The error boundary keeps its original loader and never retains a failed loader's payload. */
export function ClosedErrorPage({
  error,
  reset,
  genericRecovery,
}: {
  error: unknown;
  reset?: () => void;
  genericRecovery?: ReactNode;
}) {
  const router = useRouter();
  const active = useRef(false);
  const mounted = useRef(true);
  const [retrying, setRetrying] = useState(false);
  useLoadingFeedback(retrying);
  const failure = routeRetryFailure(router);
  const retryFailed = useSyncExternalStore(
    failure.subscribe,
    () => failure.matches(error),
    () => false,
  );
  const policy = useMemo(() => routeRetry(error), [error]);
  const [releasedFor, setReleasedFor] = useState<unknown>();
  const waiting = policy.delay > 0 && releasedFor !== error;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (!policy.allowed || policy.delay <= 0 || policy.deferred) return;
    setReleasedFor(undefined);
    // One bounded wake-up enables an explicit action; it never makes a request.
    const timer = setTimeout(() => setReleasedFor(error), policy.delay * 1000);
    return () => clearTimeout(timer);
  }, [error, policy]);

  const client = router.options.context.queryClient;
  const observation = browserObservation(client);
  async function retry() {
    if (active.current || pendingRouteRetries.get(router)?.current() || !policy.allowed || waiting || policy.deferred)
      return;
    // A route retry reuses the rejected module. The reader's explicit click can retry the current
    // document while preserving its address, history entry and the previous reading position.
    if (needsModuleReload(error)) {
      window.location.reload();
      return;
    }
    active.current = true;
    let owner: RecoveryOwner = { visit: router.latestLocation.state.key, reader: observation.getSnapshot() };
    let leftVisit = false;
    const stopNavigation = router.subscribe('onBeforeNavigate', ({ toLocation }) => {
      if (toLocation.state.key !== owner.visit) leftVisit = true;
    });
    const currentVisit = () => !leftVisit && router.latestLocation.state.key === owner.visit;
    const current = () =>
      recoveryOwnerIsCurrent(
        owner,
        { visit: router.latestLocation.state.key, reader: observation.getSnapshot() },
        !leftVisit,
      );
    const hadPageFocus = Boolean(
      document.querySelector<HTMLElement>('[data-route-state]')?.contains(document.activeElement),
    );
    setRetrying(true);
    failure.publish();
    const pending = { current, content: errorContent(error, { onRetry: retry, retrying: true }) };
    try {
      if (isSessionUnavailableError(error)) {
        await client.fetchQuery({ ...sessionQuery, staleTime: 0 });
        if (!mounted.current || !currentVisit()) return;
        // This explicit retry adopts the newly read session incarnation before the private loader runs.
        owner = { visit: owner.visit, reader: observation.getSnapshot() };
      }
      // Invalidation reruns the original bounded loader; reset alone only rerenders its failed match.
      pendingRouteRetries.set(router, pending);
      await router.invalidate({ sync: true });
      if (!current()) return;
      const failedMatch = router.state.matches.find((match) => match.status === 'error' || match.status === 'notFound');
      if (failedMatch) {
        failure.publish({ visit: owner.visit, error: failedMatch.error, current });
      } else {
        if (mounted.current) reset?.();
        const activeElement = document.activeElement;
        if (hadPageFocus && (activeElement === document.body || activeElement?.matches('[data-route-retry]')))
          document.getElementById('main-content')?.focus({ preventScroll: true });
      }
    } catch {
      if (current()) failure.publish({ visit: owner.visit, error, current });
    } finally {
      stopNavigation();
      if (pendingRouteRetries.get(router) === pending) pendingRouteRetries.delete(router);
      active.current = false;
      if (mounted.current) setRetrying(false);
    }
  }
  const recovery = !policy.allowed
    ? m.route_retry_unavailable()
    : policy.deferred
      ? m.route_retry_later()
      : waiting
        ? m.route_retry_after({ seconds: policy.delay })
        : undefined;
  return errorContent(
    error,
    {
      onRetry: policy.allowed && !policy.deferred ? retry : undefined,
      retrying,
      retryDisabled: waiting,
      retryFailed,
      ...(recovery ? { recovery } : {}),
    },
    genericRecovery,
  );
}

function errorContent(
  error: unknown,
  retryProps: Pick<
    Parameters<typeof DependencyUnavailablePage>[0],
    'onRetry' | 'retrying' | 'retryDisabled' | 'retryFailed' | 'recovery'
  >,
  genericRecovery?: ReactNode,
) {
  if (isPlatformClosedError(error)) return <ClosedPage />;
  if (
    error &&
    typeof error === 'object' &&
    'name' in error &&
    error.name === 'PageReadError' &&
    'status' in error &&
    (error.status === 401 || error.status === 403)
  )
    return (
      <RouteState kind="error" heading={m.public_read_denied()} message={m.public_read_denied()} {...retryProps} />
    );
  if (isSessionUnavailableError(error)) return <SessionUnavailablePrompt retryPolicy={retryProps} />;
  if (isPreparingReadError(error))
    return (
      <RouteState
        kind="unavailable"
        heading={m.public_read_preparing()}
        message={m.collection_filter_preparing()}
        {...retryProps}
      />
    );
  return isDependencyUnavailableError(error) ? (
    <DependencyUnavailablePage {...retryProps} />
  ) : (
    <RouteState kind="error" {...retryProps} recovery={retryProps.recovery ?? genericRecovery} />
  );
}
