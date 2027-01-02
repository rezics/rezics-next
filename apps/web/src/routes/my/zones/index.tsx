import { requireSignedIn } from '../../../session/guard';
import { createFileRoute, useLocation, useRouter } from '@tanstack/react-router';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { useSession } from '../../../session/query';
import { listHref } from '../../../features/zones/manage/model';
import { ZonesOwnerWorkspace } from '../../../features/zones/manage/workspace';
import { changeMyZone, duplicateMyZone, listInput, readMyZones } from '../../../features/zones/manage/actions';
import { getLocale } from '../../../paraglide/runtime.js';
import { ZonesPending, ZonesRouteError } from '../../../features/zones/manage/route-feedback';
import { captureOwnerRead, sameOwnerRead, useOwnerLifetime } from '../../../features/zones/editor/owner-lifetime';

export const Route = createFileRoute('/my/zones/')({
  beforeLoad: requireSignedIn,
  validateSearch: listInput,
  loaderDeps: ({ search }) => ({ input: listInput(search), locale: getLocale() }),
  loader: async ({ context, deps, abortController }) => {
    const requestedOwner = captureOwnerRead(context.queryClient, abortController.signal);
    const outcome: Awaited<ReturnType<typeof readMyZones>> = requestedOwner
      ? await readMyZones({
          data: { ...deps.input, expectedReader: requestedOwner.reader, admission: requestedOwner.admission },
        })
      : { kind: 'signed-out' };
    return { outcome, requestedOwner, input: deps.input, locale: deps.locale };
  },
  pendingComponent: ZonesPending,
  errorComponent: ZonesRouteError,
  component: MyZonesRoute,
});

function MyZonesRoute() {
  const router = useRouter();
  const { state: sessionState } = useSession();
  const location = useLocation();
  const input = listInput(Route.useSearch());
  const { outcome, requestedOwner, input: loadedInput, locale: loadedLocale } = Route.useLoaderData();
  const locale = getLocale();
  const routeKey = JSON.stringify([locale, location.pathname, location.search, input]);
  const { lifetime, snapshot } = useOwnerLifetime(routeKey, requestedOwner);
  const invalidated = useRef<string | null>(null);
  const loaderMatchesRoute =
    loadedLocale === locale && loadedInput.deleted === input.deleted && loadedInput.cursor === input.cursor;
  const invalidationKey = `${routeKey}:${snapshot.incarnation}:${requestedOwner?.admission ?? 'none'}`;
  const requestedCurrent = sameOwnerRead(requestedOwner, snapshot.capture?.observation);
  const currentRead = loaderMatchesRoute && requestedCurrent && lifetime.owns(outcome.ownerObservation);
  const visibleOutcome = sessionState === 'signed-out' ? { kind: 'signed-out' as const } : outcome;
  useLayoutEffect(() => {
    const capture = snapshot.capture;
    if (!capture || !requestedCurrent || currentRead || !lifetime.isCurrent(capture)) return;
    lifetime.retire(capture);
  }, [currentRead, lifetime, requestedCurrent, snapshot]);
  useEffect(() => {
    const capture = snapshot.capture;
    if (!capture || !loaderMatchesRoute || (requestedCurrent && currentRead) || !lifetime.isCurrent(capture)) return;
    if (invalidated.current === invalidationKey) return;
    invalidated.current = invalidationKey;
    void router.invalidate();
  }, [currentRead, invalidationKey, lifetime, loaderMatchesRoute, requestedCurrent, router, snapshot]);
  return (
    <ZonesOwnerWorkspace
      key={`${routeKey}:${snapshot.incarnation}`}
      locale={locale}
      input={input}
      outcome={sessionState === 'signed-out' ? visibleOutcome : currentRead ? visibleOutcome : null}
      owner={lifetime}
      replaceEmpty={(cursor) => {
        if (router.state.status === 'pending') return;
        void router.navigate({ href: listHref(locale, { ...input, cursor }), replace: true, resetScroll: false });
      }}
      onChange={(command, capture) => {
        if (!lifetime.isCurrent(capture)) return Promise.resolve({ kind: 'stale' as const });
        return changeMyZone({
          data: {
            ...command,
            expectedReader: capture.observation.reader,
            admission: capture.observation.admission,
          },
          headers: { 'X-CSRF-Token': capture.csrfToken ?? '' },
        });
      }}
      onReload={() => router.invalidate({ sync: true, filter: (match) => match.routeId === Route.id })}
      duplicateLayout={{
        submit: (command, capture) => {
          if (!lifetime.isCurrent(capture)) return Promise.resolve({ kind: 'stale' as const });
          return duplicateMyZone({
            data: {
              ...command,
              expectedReader: capture.observation.reader,
              admission: capture.observation.admission,
            },
            headers: { 'X-CSRF-Token': capture.csrfToken ?? '' },
          });
        },
        navigate: (href) => window.location.assign(href),
      }}
    />
  );
}
