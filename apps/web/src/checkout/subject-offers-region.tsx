import { usePreparationRead } from './use-preparation-read';
import { keepPreviousData, queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import { memo, useCallback, useEffect, useId, useMemo, useState, useSyncExternalStore } from 'react';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Alert, AlertDescription } from '@rezics/ui/shadcn/alert';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import type { SubjectPurchaseContext } from '../features/pages/subject-slots';
import { operationIsAdmitted, type ExposureResult } from '../kernel/exposure';
import { isPlatformClosedError } from '../kernel/platform-closed';
import type { ViewerExposure } from '../kernel/viewer-exposure';
import { m } from '../paraglide/messages.js';
import { localizeHref, locales } from '../paraglide/runtime.js';
import { browserObservation, cachedBrowserSession, type BrowserSession } from '../session/index';
import { readSparseWindows } from '../search/read-sparse-windows';
import { seenCursor, type CursorHistory } from '../search/visited-pages';
import { SubjectBuyButton } from './subject-buy-button';
import { SubjectOfferChoice } from './subject-offer-review';
import { readSubjectOffers, type SubjectOffersData, type SubjectOffersInput } from './subject-offers';

// Preserve the open inspection when only the network status changes. Actions still check the live page.
const OfferChoice = memo(SubjectOfferChoice);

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

/** Retire in-stack on a changed viewer or purchase gate, including A/B/A within one React update. */
function useSubjectOffersReadBoundary() {
  const client = useQueryClient();
  const scope = useId();
  const boundary = useMemo(() => {
    const observation = browserObservation(client);
    let session = cachedBrowserSession(client);
    // The site mounts this region only after admitting subject_offers.list.
    let admitted = true;
    let epoch = 0;
    return {
      snapshot: () => epoch,
      current: (version: number) => admitted && version === epoch,
      subscribe: (changed: () => void) =>
        observation.subscribeCache((event) => {
          if (event.type !== 'updated' && event.type !== 'removed') return;
          if (event.type === 'updated' && !['success', 'error', 'setState'].includes(event.action.type)) return;
          const key = event.query.queryKey;
          if (key[0] === 'session' && key.length === 1) {
            const next = cachedBrowserSession(client);
            if (
              session.state === next.state &&
              session.subject === next.subject &&
              session.csrfToken === next.csrfToken
            )
              return;
            session = next;
            admitted = true;
          } else if (key[0] === 'exposure') {
            const viewer = observation.getSnapshot();
            const matches =
              viewer.state === 'signed-in'
                ? key.length === 4 &&
                  key[1] === 'viewer' &&
                  key[2] === viewer.observation.subject &&
                  key[3] === viewer.observation.id
                : viewer.state === 'signed-out' && key.length === 2 && key[1] === 'anonymous';
            if (!matches) return;
            const source = client.getQueryState<ViewerExposure | ExposureResult>(key);
            const data = source?.status === 'success' ? source.data : undefined;
            const next =
              !!data &&
              (viewer.state !== 'signed-in' || ('subject' in data && data.subject === viewer.observation.subject)) &&
              (data.state === undefined || data.state === 'ready') &&
              operationIsAdmitted('subject_offers.list', data.admitted);
            if (admitted === next) return;
            admitted = next;
          } else return;
          epoch += 1;
          // Cancel before notifying React: late reads cannot enter this mount's cache again.
          const queryKey = ['subject-offers', scope];
          void client.cancelQueries({ queryKey });
          client.removeQueries({ queryKey });
          observation.publish(changed);
        }),
    };
  }, [client, scope]);
  const epoch = useSyncExternalStore(boundary.subscribe, boundary.snapshot, () => 0);
  const current = useCallback(() => boundary.current(epoch), [boundary, epoch]);
  return { scope, epoch, current };
}
type SubjectOffersWindow = SubjectOffersData & {
  position: { cursor: string | null; history: CursorHistory | undefined };
};

function preparingOffers(page: SubjectOffersData | undefined) {
  return page?.kind === 'preparing' || (page?.kind === 'ready' && page.projectionState === 'preparing');
}

/** Browser-only and bound to the prepared actor/session, including cancellation of late personal responses. */
export function subjectOffersQuery(
  input: SubjectOffersInput,
  viewer: SubjectOffersViewer,
  read: (input: {
    data: SubjectOffersInput;
    signal: AbortSignal;
    headers?: HeadersInit;
  }) => Promise<SubjectOffersData> = readSubjectOffers,
  history?: CursorHistory,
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
    queryFn: async ({ signal, client, queryKey }): Promise<SubjectOffersWindow> => {
      // A retry continues at the interrupted native window. Restart still begins at the first page.
      const last = client.getQueryData<SubjectOffersWindow>(queryKey);
      const resume = last?.kind === 'unavailable' || preparingOffers(last) ? last?.position : undefined;
      const { cursor, ...scope } = input;
      const result = await readSparseWindows({
        cursor: resume?.cursor ?? cursor ?? null,
        history: resume?.history ?? history,
        signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
        current: viewer.current ?? (() => true),
        read: async (at, signal): Promise<SubjectOffersData> => {
          try {
            return await read({
              data: at ? { ...scope, cursor: at } : scope,
              signal,
              headers: { 'X-Offers-Viewer': viewer.subject ?? 'anonymous' },
            });
          } catch (error) {
            if (signal.aborted || isPlatformClosedError(error)) throw error;
            return { kind: 'unavailable' };
          }
        },
        next: (page) =>
          page.kind === 'ready' && page.projectionState === 'ready' && !page.offers.length ? page.next : null,
      });
      const position = { cursor: result.cursor, history: result.history };
      if (result.reason === 'cycle') return { kind: 'cursor-error', position };
      const page = result.value;
      if (page.kind === 'ready' && page.next && seenCursor(result.history, page.next))
        return { ...page, next: null, position };
      return { ...page, position };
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
  checked = false,
  busy = false,
  following = false,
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
  checked?: boolean;
  busy?: boolean;
  following?: boolean;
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
        {page.kind === 'pending' || following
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
    ) : page.kind === 'ready' && !admitted && (page.next || onRestart) ? (
      <p role="status" className="text-sm text-muted-foreground">
        {page.next
          ? m.subject_purchase_partial({}, { locale: language })
          : m.subject_purchase_end({}, { locale: language })}
      </p>
    ) : null;
  const next = page.kind === 'ready' && page.projectionState === 'ready' ? page.next : null;
  const retry = page.kind === 'unavailable' || (preparing && !following) ? onRetry : undefined;
  // An automatic first read can be inconclusive even on a book that has never been sold.
  const initialCheck = compact && preparing && !checked && !onRestart && !!retry;
  const controls =
    (next && onNext) || onRestart || retry ? (
      <div className="flex flex-wrap gap-2">
        {next && onNext && (
          <Button
            className="ui-control"
            type="button"
            variant="outline"
            aria-disabled={busy}
            onClick={() => onNext(next)}
          >
            {m.subject_purchase_next({}, { locale: language })}
          </Button>
        )}
        {onRestart && (
          <Button className="ui-control" type="button" variant="outline" aria-disabled={busy} onClick={onRestart}>
            {m.subject_purchase_restart({}, { locale: language })}
          </Button>
        )}
        {retry && (
          <Button
            className={
              initialCheck ? 'ui-control-sm text-muted-foreground underline in-data-[detail-lead]:w-full' : 'ui-control'
            }
            type="button"
            variant={initialCheck ? 'link' : 'outline'}
            aria-disabled={busy}
            onClick={retry}
          >
            {initialCheck
              ? m.subject_purchase_check({}, { locale: language })
              : m.subject_purchase_retry({}, { locale: language })}
          </Button>
        )}
      </div>
    ) : null;
  const buy = (
    <SubjectBuyButton
      key={admitted && canBuy ? pageVersion : undefined}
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
        <OfferChoice page={page} locale={language} version={pageVersion} current={current} origin={origin} />
        {controls}
      </section>
    );
    return (
      <div className="flex min-w-0 flex-col gap-2">
        {buy}
        {compact ? (
          <NativeDisclosure label={m.subject_purchase_heading({}, { locale: language })} open={checked || !!onRestart}>
            {choices}
          </NativeDisclosure>
        ) : (
          choices
        )}
      </div>
    );
  }
  // Only an explicit check needs an empty receipt. A failed read is not a purchase destination.
  if (compact && page.kind === 'pending') return buy;
  if (compact && page.kind === 'unavailable') {
    return (
      <div className="flex min-w-0 flex-col gap-2">
        {buy}
        <div
          data-slot="subject-offers-recovery"
          className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground"
        >
          <span role="alert">{m.subject_purchase_unavailable({}, { locale: language })}</span>
          {controls}
        </div>
      </div>
    );
  }
  if (!state && !controls) {
    if (!checked || page.kind !== 'ready' || page.next) return buy;
    return (
      <div className="flex min-w-0 flex-col gap-2">
        {buy}
        <p role="status" className="text-sm text-muted-foreground">
          {m.subject_purchase_empty({}, { locale: language })}
        </p>
      </div>
    );
  }
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {buy}
      {!initialCheck && state}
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
  const [{ cursor, previous, history }, setPage] = useState<{
    cursor: string;
    previous: string;
    history?: CursorHistory | undefined;
  }>({ cursor: '', previous: '' });
  const [{ checking, checked }, setCheck] = useState({ checking: false, checked: false });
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
        readSubjectOffers,
        history,
      ),
    [context.subjectId, context.locale, credentialMode, viewer, cursor, history],
  );
  // This component is keyed by the complete read scope. Only the cursor can change in place.
  const query = useQuery({ ...options, placeholderData: keepPreviousData });
  const displayedCursor = query.isPlaceholderData ? previous : cursor;
  const busy = query.fetchStatus !== 'idle';
  useLoadingFeedback(busy && (query.isPlaceholderData || checking));
  // Success and removal events retire a received page even when React batches A/B/A.
  // Counting events also covers equal structural sharing and removal/recreation with a reset data count.
  const pageBoundary = useMemo(() => {
    let epoch = 0;
    const { queryHash } = client.defaultQueryOptions({ queryKey: options.queryKey });
    return {
      snapshot: () => epoch,
      subscribe: (changed: () => void) =>
        client.getQueryCache().subscribe((event) => {
          if (event.query.queryHash !== queryHash) return;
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
      !query.isPlaceholderData &&
      source?.status === 'success' &&
      source.data === query.data &&
      source.fetchStatus === 'idle' &&
      pageBoundary.snapshot() === pageVersion
    );
  }, [viewer, client, options.queryKey, pageBoundary, pageVersion, query.isPlaceholderData, query.data]);
  useEffect(
    () => () => {
      void client.cancelQueries({ queryKey: options.queryKey, exact: true });
      client.removeQueries({ queryKey: options.queryKey, exact: true });
    },
    [client, options],
  );
  const [presented, setPresented] = useState(false);
  if (!presented && query.data?.kind === 'ready' && query.data.projectionState === 'ready') setPresented(true);
  // Projection rows are provisional until the directory marks them ready.
  // Never refresh an offer that a buyer could already have reviewed.
  const first = !presented && !cursor && !previous && !checked && !query.isPlaceholderData && !query.isError;
  const preparing = preparingOffers(query.data);
  const following = usePreparationRead(first && preparing, busy, () => {
    if (pageCurrent()) void query.refetch({ cancelRefetch: false });
  });
  function retry() {
    if (busy || !viewer.current?.()) return;
    // Keep the last answer and its focused action in place during another check.
    setCheck({ checking: true, checked });
    void query.refetch({ cancelRefetch: false }).finally(() => setCheck({ checking: false, checked: true }));
  }
  return (
    <SubjectOffersView
      page={
        !viewer.current?.()
          ? { kind: 'pending' }
          : query.isError
            ? { kind: 'unavailable' }
            : (query.data ?? { kind: 'pending' })
      }
      locale={context.locale}
      channels={context.channels}
      canBuy={credentialMode === 'anonymous' || Boolean(viewer.sessionKey)}
      compact
      checked={!displayedCursor && (checked || !!previous)}
      busy={busy}
      following={following}
      pageVersion={pageVersion}
      current={pageCurrent}
      origin={origin}
      onNext={(next) => {
        if (!busy && pageCurrent()) setPage({ cursor: next, previous: cursor, history: query.data?.position?.history });
      }}
      {...(displayedCursor || query.data?.kind === 'cursor-error'
        ? {
            onRestart: () => {
              if (busy || !viewer.current?.()) return;
              if (cursor) setPage({ cursor: '', previous: cursor });
              else retry();
            },
          }
        : {})}
      onRetry={retry}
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
  if (session.state === 'unknown' || !current())
    return <SubjectOffersView compact page={{ kind: 'pending' }} locale={context.locale} channels={context.channels} />;
  if (session.state === 'unavailable' || (session.state === 'signed-in' && !session.subject))
    return (
      <SubjectOffersView compact page={{ kind: 'unavailable' }} locale={context.locale} channels={context.channels} />
    );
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
