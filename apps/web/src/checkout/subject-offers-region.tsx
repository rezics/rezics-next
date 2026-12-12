import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useId, useMemo, useState, useSyncExternalStore } from 'react';
import { Alert, AlertDescription } from '@rezics/ui/shadcn/alert';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import type { SubjectPurchaseContext } from '../features/pages/subject-slots';
import { m } from '../paraglide/messages.js';
import { localizeHref, locales } from '../paraglide/runtime.js';
import type { BrowserSession } from '../session/index';
import { SubjectBuyButton } from './subject-buy-button';
import { SubjectOfferChoice } from './subject-offer-review';
import { readSubjectOffers, type SubjectOffersData, type SubjectOffersInput } from './subject-offers';

export function purchaseHref(path: string, locale: string): string | null {
  const language = locales.find((candidate) => candidate === locale);
  return language ? localizeHref(path, { locale: language }) : null;
}
export type SubjectOffersViewer = {
  subject: string | null;
  sessionKey: string | null;
  readScope?: string;
  readEpoch?: number;
  current?: () => boolean;
};

/** Cache events retire a read even when React batches an account change away and back. */
function useSubjectOffersReadBoundary() {
  const client = useQueryClient();
  const scope = useId();
  const boundary = useMemo(() => {
    let epoch = 0;
    return {
      snapshot: () => epoch,
      subscribe: (changed: () => void) =>
        client.getQueryCache().subscribe((event) => {
          const key = event.query.queryKey;
          if (
            (event.type !== 'updated' && event.type !== 'removed') ||
            !((key.length === 1 && key[0] === 'session') ||
              (key[0] === 'exposure' && (key[1] === 'viewer' || key[1] === 'anonymous')))
          )
            return;
          epoch += 1;
          // Cancel before notifying React: late reads cannot enter this mount's cache again.
          const queryKey = ['subject-offers', scope];
          void client.cancelQueries({ queryKey });
          client.removeQueries({ queryKey });
          changed();
        }),
    };
  }, [client, scope]);
  const epoch = useSyncExternalStore(boundary.subscribe, boundary.snapshot, () => 0);
  const current = useCallback(() => boundary.snapshot() === epoch, [boundary, epoch]);
  return { scope, epoch, current };
}
/** Browser-only and bound to the prepared actor/session, including cancellation of late personal responses. */
export function subjectOffersQuery(
  input: SubjectOffersInput,
  viewer: SubjectOffersViewer,
  read: (input: { data: SubjectOffersInput }) => Promise<SubjectOffersData> = readSubjectOffers,
) {
  return queryOptions({
    queryKey: [
      'subject-offers',
      viewer.readScope ?? null,
      viewer.readEpoch ?? 0,
      input.subjectId,
      input.locale,
      input.credentialMode,
      viewer.subject,
      viewer.sessionKey,
      input.cursor ?? '',
    ],
    queryFn: async ({ signal }) => {
      signal.throwIfAborted();
      if (viewer.current && !viewer.current()) throw new Error('Subject offers read retired');
      const page = await read({ data: input });
      signal.throwIfAborted();
      if (viewer.current && !viewer.current()) throw new Error('Subject offers read retired');
      return page;
    },
    enabled: typeof window !== 'undefined',
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

export function SubjectOffersView({
  page,
  locale,
  channels = [],
  canBuy = true,
  compact = false,
  onNext,
  onRestart,
  onRetry,
  pageVersion,
  current,
  origin,
}: {
  page: SubjectOffersData | { kind: 'pending' };
  locale: string;
  channels?: SubjectPurchaseContext['channels'];
  canBuy?: boolean;
  compact?: boolean;
  onNext?: (cursor: string) => void;
  onRestart?: () => void;
  onRetry?: () => void;
  pageVersion?: number;
  current?: () => boolean;
  origin?: object;
}) {
  const language = locales.find((candidate) => candidate === locale);
  if (!language) return null;
  const preparing = page.kind === 'preparing' || (page.kind === 'ready' && page.projectionState === 'preparing');
  const admitted = page.kind === 'ready' && page.projectionState === 'ready' && page.offers.length > 0;
  const state =
    page.kind === 'pending' || preparing ? (
      <p role="status" className="text-sm text-muted-foreground">
        {page.kind === 'pending'
          ? m.subject_purchase_pending({}, { locale: language })
          : m.subject_purchase_preparing({}, { locale: language })}
      </p>
    ) : page.kind === 'denied' || page.kind === 'unavailable' || page.kind === 'cursor-error' ? (
      <Alert role="alert">
        <AlertDescription>
          {page.kind === 'denied'
            ? m.subject_purchase_denied({}, { locale: language })
            : page.kind === 'cursor-error'
              ? m.subject_purchase_cursor_error({}, { locale: language })
              : m.subject_purchase_unavailable({}, { locale: language })}
        </AlertDescription>
      </Alert>
    ) : null;
  const next = page.kind === 'ready' && page.projectionState === 'ready' ? page.next : null;
  const retry = page.kind === 'pending' || page.kind === 'unavailable' || preparing ? onRetry : undefined;
  const controls =
    (next && onNext) || onRestart || retry ? (
      <div className="flex flex-wrap gap-2">
        {next && onNext && (
          <Button className="ui-control" type="button" variant="outline" onClick={() => onNext(next)}>
            {m.subject_purchase_next({}, { locale: language })}
          </Button>
        )}
        {onRestart && (
          <Button className="ui-control" type="button" variant="outline" onClick={onRestart}>
            {m.subject_purchase_restart({}, { locale: language })}
          </Button>
        )}
        {retry && (
          <Button className="ui-control" type="button" variant="outline" onClick={retry}>
            {m.subject_purchase_retry({}, { locale: language })}
          </Button>
        )}
      </div>
    ) : null;
  const buy = (
    <SubjectBuyButton
      key={pageVersion}
      locale={language}
      offers={admitted && canBuy ? page.offers : []}
      channels={channels}
      current={current}
    />
  );
  if (admitted) {
    const choices = (
      <section
        className="flex min-w-0 flex-col gap-3"
        aria-labelledby="subject-purchase-heading"
        data-slot="subject-public-offers"
      >
        <h2 id="subject-purchase-heading" className={compact ? 'sr-only' : 'text-lg font-semibold'}>
          {m.subject_purchase_heading({}, { locale: language })}
        </h2>
        <SubjectOfferChoice page={page} locale={language} version={pageVersion} current={current} origin={origin} />
        {controls}
      </section>
    );
    return (
      <div className="flex min-w-0 flex-col gap-2">
        {buy}
        {compact ? (
          <NativeDisclosure label={m.subject_purchase_heading({}, { locale: language })} open={Boolean(onRestart)}>
            {choices}
          </NativeDisclosure>
        ) : (
          choices
        )}
      </div>
    );
  }
  if (!state && !controls) return buy;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {buy}
      {state}
      {controls}
    </div>
  );
}

function PreparedSubjectOffersRegion({
  context,
  viewer,
  credentialMode,
}: {
  context: SubjectPurchaseContext;
  viewer: SubjectOffersViewer;
  credentialMode: SubjectOffersInput['credentialMode'];
}) {
  const [cursor, setCursor] = useState<string>();
  const client = useQueryClient();
  const options = useMemo(
    () =>
      subjectOffersQuery(
        {
          subjectId: context.subjectId,
          locale: context.locale,
          credentialMode,
          ...(cursor ? { cursor } : {}),
        },
        viewer,
      ),
    [context.subjectId, context.locale, credentialMode, viewer, cursor],
  );
  const query = useQuery(options);
  // Success and removal events retire a received page even when React batches A/B/A.
  // Counting events also covers equal structural sharing and removal/recreation with a reset data count.
  const pageBoundary = useMemo(() => {
    let epoch = 0;
    const key = JSON.stringify(options.queryKey);
    return {
      snapshot: () => epoch,
      subscribe: (changed: () => void) =>
        client.getQueryCache().subscribe((event) => {
          if (JSON.stringify(event.query.queryKey) !== key) return;
          if (event.type !== 'removed' && !(event.type === 'updated' && event.action.type === 'success')) return;
          epoch += 1;
          changed();
        }),
    };
  }, [client, options.queryKey]);
  const pageVersion = useSyncExternalStore(pageBoundary.subscribe, pageBoundary.snapshot, () => 0);
  const origin = pageBoundary;
  const pageCurrent = useCallback(() => {
    const source = client.getQueryState(options.queryKey);
    return (
      (!viewer.current || viewer.current()) &&
      source?.status === 'success' &&
      source.fetchStatus === 'idle' &&
      pageBoundary.snapshot() === pageVersion
    );
  }, [viewer, client, options.queryKey, pageBoundary, pageVersion]);
  useEffect(
    () => () => {
      void client.cancelQueries({ queryKey: options.queryKey, exact: true });
      client.removeQueries({ queryKey: options.queryKey, exact: true });
    },
    [client, options],
  );
  return (
    <SubjectOffersView
      page={
        !viewer.current?.() || query.isFetching
          ? { kind: 'pending' }
          : query.isError
            ? { kind: 'unavailable' }
            : (query.data ?? { kind: 'pending' })
      }
      locale={context.locale}
      channels={context.channels}
      canBuy={credentialMode === 'anonymous' || Boolean(viewer.sessionKey)}
      compact
      pageVersion={pageVersion}
      current={pageCurrent}
      origin={origin}
      onNext={(next) => {
        if (viewer.current?.()) setCursor(next);
      }}
      {...(cursor || query.data?.kind === 'cursor-error'
        ? {
            onRestart: () => {
              if (viewer.current?.()) {
                if (cursor) setCursor(undefined);
                else void query.refetch();
              }
            },
          }
        : {})}
      onRetry={() => {
        if (viewer.current?.()) void query.refetch();
      }}
    />
  );
}

/** Public presentation waits for session preparation so a denied actor never gets an anonymous fallback. */
export function SubjectOffersRegion({
  session = { state: 'unknown', csrfToken: null },
  ...context
}: SubjectPurchaseContext & { session?: BrowserSession | undefined }) {
  const { scope, epoch, current } = useSubjectOffersReadBoundary();
  const viewer = useMemo(
    () => ({
      subject: session.subject ?? null,
      sessionKey: session.csrfToken,
      readScope: scope,
      readEpoch: epoch,
      current,
    }),
    [session.subject, session.csrfToken, scope, epoch, current],
  );
  if (session.state === 'unknown')
    return <SubjectOffersView page={{ kind: 'pending' }} locale={context.locale} channels={context.channels} />;
  if (session.state === 'unavailable' || (session.state === 'signed-in' && !session.subject))
    return <SubjectOffersView page={{ kind: 'unavailable' }} locale={context.locale} channels={context.channels} />;
  return (
    <PreparedSubjectOffersRegion
      key={JSON.stringify([context.subjectId, context.locale, session.state, viewer.subject, viewer.sessionKey, epoch])}
      context={context}
      viewer={viewer}
      credentialMode={session.state === 'signed-in' ? 'session' : 'anonymous'}
    />
  );
}

/** The shared seam mounts this only after hydration and sign-in. No native bounded owned-benefit batch exists. */
export function SubjectOwnedBenefitsRegion({ locale }: SubjectPurchaseContext) {
  const language = locales.find((candidate) => candidate === locale);
  if (!language) return null;
  const href = purchaseHref('/entitlements', locale);
  return href ? (
    <a href={href} className="mt-4 inline-flex ui-control items-center text-sm underline underline-offset-4">
      {m.subject_purchase_records({}, { locale: language })}
    </a>
  ) : null;
}
