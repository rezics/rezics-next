import type { AnyRouter } from '@tanstack/react-router';
import type { ReactElement } from 'react';
import type { BrowserObservationSnapshot } from '../../reader/lifetime/index';

export type RecoveryOwner = { visit: string | undefined; reader: BrowserObservationSnapshot };

// Invalidation can replace the error boundary with the router's pending outlet.
export const pendingRouteRetries = new WeakMap<AnyRouter, { current: () => boolean; content: ReactElement }>();

type FailedRetry = Pick<RecoveryOwner, 'visit'> & { error: unknown; current: () => boolean };

function createRetryFailure(router: AnyRouter) {
  const listeners = new Set<() => void>();
  let failure: FailedRetry | undefined;
  let stopNavigation: (() => void) | undefined;

  function publish(next?: FailedRetry) {
    if (failure === next) return;
    stopNavigation?.();
    failure = next;
    stopNavigation = next
      ? router.subscribe('onBeforeNavigate', ({ toLocation }) => {
          if (toLocation.state.key !== next.visit) publish();
        })
      : undefined;
    listeners.forEach((notify) => notify());
  }

  return {
    publish,
    matches: (error: unknown) => Boolean(failure?.current() && failure.error === error),
    subscribe(notify: () => void) {
      listeners.add(notify);
      return () => {
        listeners.delete(notify);
      };
    },
  };
}

const retryFailures = new WeakMap<AnyRouter, ReturnType<typeof createRetryFailure>>();

/** The pending outlet may replace the error component before the original loader settles. */
export function routeRetryFailure(router: AnyRouter) {
  let failure = retryFailures.get(router);
  if (!failure) {
    failure = createRetryFailure(router);
    retryFailures.set(router, failure);
  }
  return failure;
}

/** A retry can settle only for the visit and reader incarnation that own its pending request. */
export function recoveryOwnerIsCurrent(expected: RecoveryOwner, current: RecoveryOwner, mounted: boolean): boolean {
  if (!mounted || expected.visit !== current.visit || expected.reader.state !== current.reader.state) return false;
  if (expected.reader.state !== 'signed-in' || current.reader.state !== 'signed-in') return true;
  return (
    expected.reader.observation.id === current.reader.observation.id &&
    expected.reader.observation.subject === current.reader.observation.subject
  );
}
