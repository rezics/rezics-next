import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { AuthoringDepartureBoundary, useAuthoringDeparture } from '../../threads/authoring-departure';
import { parseLabelsAddress } from '../labels-address';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useRouter } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { consolidationEnvelope } from '../label-consolidation/envelope';
import { consolidationTransport } from '../label-consolidation/route';
import { ConsolidationWorkspace } from '../label-consolidation/workspace';
import { m } from '../../paraglide/messages.js';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { ArrowLeftIcon, LockKeyholeIcon } from 'lucide-react';
import { usePrivateReportOrigin, usePrivateReportPayload } from '../activity/statistics/private-report-current-origin';
import { LabelShelfPage, type LabelShelfWindowLinks } from './entries-page';
import {
  admitLabelShelfWindow,
  emptyLabelShelfWindow,
  hasPreviousLabelShelfWindow,
  previousLabelShelfWindow,
  stageLabelShelfWindow,
  type LabelShelfWindowMove,
  type LabelShelfWindowState,
} from './label-shelf-window-navigation';
import {
  labelShelfSource,
  type CurrentLabelShelfData,
  type LabelShelfPageData,
  type LabelShelfSource,
} from './label-shelf-read';
import { explicitShelfDisplay, shelfHref, validateShelfSearch, type ShelfDisplay } from './shelf-params';
import type { ShelfPresentationResolution } from './shelf-preferences';

const routeId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// Keep the exact supplied result/Undo values; only valid native identifiers and revisions enter a read.
function sourceAt(search: Record<string, unknown>): LabelShelfSource {
  const shelf = validateShelfSearch(search);
  const revision =
    typeof search.undoRevision === 'number' ||
    (typeof search.undoRevision === 'string' && /^\d+$/.test(search.undoRevision))
      ? Number(search.undoRevision)
      : undefined;
  return labelShelfSource({
    labelId: shelf.label ?? '',
    ...(shelf.cursor ? { cursor: shelf.cursor } : {}),
    ...(typeof search.undoSubjectId === 'string' &&
    routeId.test(search.undoSubjectId) &&
    typeof search.undoAssignmentId === 'string' &&
    routeId.test(search.undoAssignmentId) &&
    typeof search.undoLabelId === 'string' &&
    routeId.test(search.undoLabelId) &&
    revision !== undefined &&
    Number.isSafeInteger(revision) &&
    revision > 0
      ? {
          undo: {
            subjectId: search.undoSubjectId,
            assignmentId: search.undoAssignmentId,
            labelId: search.undoLabelId,
            revision,
          },
        }
      : {}),
    ...(typeof search.labelResult === 'string' ? { labelResult: search.labelResult } : {}),
    ...(typeof search.undoKey === 'string' && routeId.test(search.undoKey) ? { undoKey: search.undoKey } : {}),
  });
}

function sourceKey(source: LabelShelfSource): string {
  return JSON.stringify([
    source.labelId,
    source.cursor,
    source.undo?.labelId ?? null,
    source.undo?.subjectId ?? null,
    source.undo?.assignmentId ?? null,
    source.undo?.revision ?? null,
    source.labelResult,
    source.undoKey,
  ]);
}

type ReadInput = {
  labelId: string;
  cursor?: string;
  undoLabelId?: string;
  undoSubjectId?: string;
  undoAssignmentId?: string;
  undoRevision?: number;
  undoKey?: string;
  labelResult?: string;
};
type ReadShelf = (options: { data: ReadInput }) => Promise<CurrentLabelShelfData>;
type Payload = { owner: number; value?: CurrentLabelShelfData };
const readGroups = ['personal_library', 'reading_progress', 'library_label.assignment_list'] as const;

function addressOf(source: LabelShelfSource, locale: string): string {
  return JSON.stringify([sourceKey(source), locale]);
}

function addressAt(href: string, locale: string): string {
  const url = new URL(href, 'https://report.invalid');
  const parts = url.pathname.replace(/\/$/, '').split('/').filter(Boolean);
  return parts.at(-1) === 'library' && parts.length <= 2
    ? addressOf(sourceAt(Object.fromEntries(url.searchParams)), parts.length === 2 ? parts[0]! : locale)
    : href;
}

function matches(data: CurrentLabelShelfData, subject: string, source: LabelShelfSource, locale: string): boolean {
  return (
    subject.trim().length > 0 &&
    data.provenance.subject === subject &&
    data.provenance.locale === locale &&
    sourceKey(data.provenance.source) === sourceKey(source) &&
    (data.state !== 'loaded' || data.label.id === source.labelId) &&
    (data.state !== 'cursor-rejected' || data.labelId === source.labelId)
  );
}

/** Own the entire private page, including its heading and native forms, above pure presentation. */
export function CurrentLabelShelf({
  initial,
  locale,
  display,
  presentation,
  read,
}: {
  initial: CurrentLabelShelfData;
  locale: string;
  display: ShelfDisplay;
  presentation?: ShelfPresentationResolution;
  read: ReadShelf;
}) {
  const location = useLocation();
  const search = location.search;
  const source = sourceAt(search);
  const { origin, value, hydrated } = usePrivateReportOrigin(
    addressOf(source, locale),
    locale,
    (href) => addressAt(href, locale),
    false,
  );
  // Accepted payloads survive healthy credential/admission refreshes without manufacturing new native intents.
  const payload = useRef<Payload>({ owner: value.owner });
  const seed = useRef(true);
  if (payload.current.owner !== value.owner) payload.current = { owner: value.owner };
  if (hydrated && value.subject && seed.current) {
    seed.current = false;
    if (matches(initial, value.subject, source, locale)) payload.current.value = initial;
  }
  if (!hydrated) {
    const serverPage: LabelShelfPageData =
      initial.state !== 'loaded' ||
      (initial.provenance.subject &&
        routeId.test(source.labelId) &&
        matches(initial, initial.provenance.subject, source, locale))
        ? initial
        : { state: 'preparing' };
    return (
      <LabelShelfPage
        page={serverPage}
        locale={locale}
        display={display}
        currentCursor={source.cursor}
        retryHref={location.publicHref}
        {...(presentation ? { presentation } : {})}
      />
    );
  }
  const enrolled = origin.capture(...readGroups);
  const current = () => enrolled() && origin.read().owner === value.owner && origin.read().subject === value.subject;
  if (!value.subject || !routeId.test(source.labelId) || !current()) {
    const page: LabelShelfPageData = {
      state:
        value.state === 'signed-out'
          ? 'signed-out'
          : value.unavailable || (!value.subject && value.state !== 'unknown')
            ? 'unavailable'
            : value.authority
              ? 'closed'
              : 'preparing',
    };
    return <LabelShelfPage page={page} locale={locale} display={display} {...(presentation ? { presentation } : {})} />;
  }
  const readAdmission = readGroups.map((group) => origin.capture(group)());
  const visit = JSON.stringify([
    source.labelId,
    locale,
    value.subject,
    value.csrfToken,
    value.authority,
    readAdmission,
    value.observation?.id,
  ]);
  return (
    <LabelShelfVisit
      key={visit}
      origin={origin}
      originatingRead={current}
      episode={origin.version(...readGroups)}
      payload={payload.current}
      subject={value.subject}
      source={source}
      locale={locale}
      display={display}
      {...(presentation ? { presentation } : {})}
      read={read}
    />
  );
}

type FocusHandoff = {
  target: string | null;
  action: HTMLElement;
  cancel: () => void;
};

function LabelShelfVisit(props: {
  origin: ReturnType<typeof usePrivateReportOrigin>['origin'];
  originatingRead: () => boolean;
  episode: string;
  payload: Payload;
  subject: string;
  source: LabelShelfSource;
  locale: string;
  display: ShelfDisplay;
  presentation?: ShelfPresentationResolution;
  read: ReadShelf;
}) {
  const [windows, setWindows] = useState(emptyLabelShelfWindow);
  const focusHandoff = useRef<FocusHandoff | null>(null);
  const clearFocusHandoff = () => {
    focusHandoff.current?.cancel();
    focusHandoff.current = null;
  };
  useEffect(() => clearFocusHandoff, []);
  const stage = (move: LabelShelfWindowMove, target: string | null, action: HTMLElement, current: string | null) => {
    clearFocusHandoff();
    setWindows((state) => {
      const ready =
        move === 'next' && state.pending === null && state.current !== current
          ? admitLabelShelfWindow(state, current)
          : state;
      return stageLabelShelfWindow(ready, move, target);
    });
    const handoff: FocusHandoff = { target, action, cancel: () => {} };
    const onFocus = (next: FocusEvent) => {
      if (next.target === document.body || next.target === action) return;
      if (focusHandoff.current === handoff) clearFocusHandoff();
    };
    document.addEventListener('focusin', onFocus);
    handoff.cancel = () => document.removeEventListener('focusin', onFocus);
    focusHandoff.current = handoff;
  };
  const admit = (target: string | null) => {
    const committed = windows.pending?.target === target;
    if (committed) {
      const handoff = focusHandoff.current;
      if (
        handoff?.target === target &&
        (document.activeElement === handoff.action || document.activeElement === document.body)
      ) {
        const heading = document.querySelector<HTMLElement>('[data-label-shelf-heading]');
        heading?.focus({ preventScroll: true });
        heading?.scrollIntoView?.({ block: 'start' });
      }
      clearFocusHandoff();
    }
    setWindows((current) => admitLabelShelfWindow(current, target));
  };
  const fail = (target: string | null) => {
    clearFocusHandoff();
    setWindows((current) => {
      if (current.pending?.target === target) return current;
      if (current.current === target) return current.pending === null ? current : { ...current, pending: null };
      if (current.current === null && current.pending === null && current.predecessors.length === 0) return current;
      return emptyLabelShelfWindow();
    });
  };
  return (
    <AuthoringDepartureBoundary
      sessionBound={false}
      navigationContext={({ pathname, search }) => JSON.stringify([pathname, sourceKey(sourceAt(search))])}
    >
      <LabelShelfRead {...props} windows={windows} onStage={stage} onAdmitted={admit} onFailed={fail} />
    </AuthoringDepartureBoundary>
  );
}

function internalLibraryHref(href: string, locale: string): string {
  const prefix = `/${encodeURIComponent(locale)}`;
  return href.startsWith(`${prefix}/`) ? href.slice(prefix.length) : href;
}

function LabelShelfRead({
  origin,
  originatingRead,
  episode,
  payload,
  subject,
  source,
  locale,
  display,
  presentation,
  read,
  windows,
  onStage,
  onAdmitted,
  onFailed,
}: {
  origin: ReturnType<typeof usePrivateReportOrigin>['origin'];
  originatingRead: () => boolean;
  episode: string;
  payload: Payload;
  subject: string;
  source: LabelShelfSource;
  locale: string;
  display: ShelfDisplay;
  presentation?: ShelfPresentationResolution;
  read: ReadShelf;
  windows: LabelShelfWindowState;
  onStage: (move: LabelShelfWindowMove, target: string | null, action: HTMLElement, current: string | null) => void;
  onAdmitted: (target: string | null) => void;
  onFailed: (target: string | null) => void;
}) {
  const client = useQueryClient();
  const router = useRouter();
  const { requestNavigation } = useAuthoringDeparture(false, false, 'label-shelf-pages');
  const location = useLocation();
  const currentHref = location.publicHref;
  const directory = location.state?.labelDirectory;
  const back =
    directory?.subject === subject && directory.label === source.labelId ? parseLabelsAddress(directory) : null;
  const search = new URLSearchParams();
  if (back?.valid && back.query !== null) search.set('q', back.query);
  if (back?.valid && back.cursor !== null) search.set('cursor', back.cursor);
  const directoryHref = `/${encodeURIComponent(locale)}/library/labels${search.size ? '?' + search : ''}${back?.valid ? '#label-row-' + source.labelId : ''}`;
  const current = originatingRead;
  const key = ['library', 'label-shelf', subject, sourceKey(source), locale, episode];
  const query = useQuery({
    queryKey: key,
    enabled: current(),
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    ...(payload.value ? { initialData: payload.value } : {}),
    queryFn: async ({ signal }) => {
      signal.throwIfAborted();
      if (!current()) throw new Error('Obsolete label shelf read');
      const data = await read({
        data: {
          labelId: source.labelId,
          ...(source.cursor !== null ? { cursor: source.cursor } : {}),
          ...(source.undo
            ? {
                undoLabelId: source.undo.labelId,
                undoSubjectId: source.undo.subjectId,
                undoAssignmentId: source.undo.assignmentId,
                undoRevision: source.undo.revision,
              }
            : {}),
          ...(source.undoKey !== null ? { undoKey: source.undoKey } : {}),
          ...(source.labelResult !== null ? { labelResult: source.labelResult } : {}),
        },
      });
      signal.throwIfAborted();
      if (!current() || !matches(data, subject, source, locale))
        throw new Error('Label shelf read no longer matches its viewer and source');
      return data;
    },
  });
  const capturePayload = usePrivateReportPayload(client, key);
  const sameRead = capturePayload(query.data);
  const isCurrent = () => current() && sameRead();
  const payloadKey = JSON.stringify(key);
  const binding = useMemo(
    () => ({
      id: crypto.randomUUID(),
      // Creating the next page's cache entry must not retire the prior page again during render.
      envelope: consolidationEnvelope(origin, isCurrent, (notify) =>
        client.getQueryCache().subscribe(({ query }) => {
          if (JSON.stringify(query.queryKey) === payloadKey) notify();
        }),
      ),
    }),
    [origin, client, query.data, query.dataUpdatedAt, query.isError, payloadKey],
  );
  const [reopened, setReopened] = useState<{ binding: string; page: LabelShelfPageData } | null>(null);
  const [refreshState, setRefreshState] = useState<'idle' | 'loading' | 'unavailable'>('idle');
  const refreshing = useRef(false);
  const pendingRefresh = useRef<[string, string] | null>(null);
  const refreshReaders = async (sourceId: string, targetId: string) => {
    if (!isCurrent()) return;
    if (refreshing.current) {
      pendingRefresh.current = [sourceId, targetId];
      return;
    }
    const captured = origin.capture(...readGroups);
    const refreshSources = [
      labelShelfSource({ labelId: sourceId, ...(source.cursor !== null ? { cursor: source.cursor } : {}) }),
      labelShelfSource({ labelId: targetId }),
    ] as const;
    refreshing.current = true;
    setRefreshState('loading');
    try {
      const results = await Promise.allSettled(
        refreshSources.map((requested) =>
          read({
            data: {
              labelId: requested.labelId,
              ...(requested.cursor !== null ? { cursor: requested.cursor } : {}),
            },
          }),
        ),
      );
      if (!isCurrent() || !captured()) return;
      const sourceResult = results[0];
      if (
        sourceResult?.status === 'fulfilled' &&
        sourceResult.value.state === 'loaded' &&
        matches(sourceResult.value, subject, refreshSources[0], locale)
      ) {
        setReopened({
          binding: binding.id,
          page: {
            ...sourceResult.value,
            ...(query.data?.state === 'loaded' && query.data.undo
              ? {
                  undo: query.data.undo,
                  ...(query.data.undoKey ? { undoKey: query.data.undoKey } : {}),
                }
              : {}),
          },
        });
      }
      setRefreshState(
        results.every(
          (result, index) =>
            result.status === 'fulfilled' &&
            result.value.state === 'loaded' &&
            matches(result.value, subject, refreshSources[index]!, locale),
        )
          ? 'idle'
          : 'unavailable',
      );
    } catch {
      if (isCurrent()) setRefreshState('unavailable');
    } finally {
      refreshing.current = false;
      const pending = pendingRefresh.current;
      pendingRefresh.current = null;
      if (pending && isCurrent()) void refreshReaders(...pending);
    }
  };
  const write = origin.capture(...readGroups, 'library_label.unassign');
  const accepted = isCurrent() && query.data && matches(query.data, subject, source, locale) ? query.data : undefined;
  if (accepted?.state === 'loaded' || accepted?.state === 'cursor-rejected') payload.value = accepted;
  const page: LabelShelfPageData = accepted ?? { state: query.isError ? 'unavailable' : 'preparing' };
  const shown = reopened?.binding === binding.id ? reopened.page : page;
  useEffect(() => {
    if (!current() || query.isFetching) return;
    if (accepted?.state === 'loaded' && isCurrent()) {
      if (
        windows.pending?.target === source.cursor ||
        (windows.current !== source.cursor && windows.pending?.target !== source.cursor)
      )
        onAdmitted(source.cursor);
    } else onFailed(source.cursor);
  }, [accepted, current, isCurrent, onAdmitted, onFailed, query.isFetching, query.isError, source.cursor, windows]);
  const canUnassign = () => isCurrent() && page.state === 'loaded' && !!page.csrfToken?.trim() && write();
  const view = presentation?.intent ?? { label: source.labelId, ...explicitShelfDisplay(display) };
  const hrefAt = (cursor: string | null) => {
    const target = { ...view };
    if (cursor === null) delete target.cursor;
    else target.cursor = cursor;
    return shelfHref(locale, target);
  };
  const moveTo = (move: LabelShelfWindowMove, target: string | null, action: HTMLElement) => {
    if (!isCurrent()) return;
    requestNavigation(() => {
      if (!isCurrent()) return;
      onStage(move, target, action, source.cursor);
      void router.navigate({
        href: internalLibraryHref(hrefAt(target), locale),
        ...(back?.valid && directory ? { state: { labelDirectory: directory } } : {}),
      });
    });
  };
  const action = (move: LabelShelfWindowMove, target: string | null) => ({
    href: hrefAt(target),
    onClick: (event: MouseEvent<HTMLAnchorElement>) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      moveTo(move, target, event.currentTarget);
    },
  });
  const prior = previousLabelShelfWindow(windows);
  const number = source.cursor === null ? 1 : windows.current === source.cursor ? windows.number : undefined;
  const windowLinks: LabelShelfWindowLinks = {
    navigation:
      shown.state === 'loaded' && !windows.pending && number ? (
        <VisitedPageNavigation
          current={source.cursor ?? undefined}
          trail={{
            page: number,
            prior: source.cursor === null ? [] : windows.predecessors.map((cursor) => cursor ?? undefined),
          }}
          offered={shown.next}
          section={m.library_labels_heading()}
          locale={locale}
          href={(cursor) => hrefAt(cursor ?? null)}
          onMove={({ trigger }, target, movement) => moveTo(movement, target ?? null, trigger)}
        />
      ) : undefined,
    ...(hasPreviousLabelShelfWindow(windows) && prior !== undefined ? { previous: action('previous', prior) } : {}),
    ...(source.cursor !== null ||
    windows.current !== null ||
    windows.predecessors.length > 0 ||
    windows.pending?.move === 'first'
      ? { first: action('first', null) }
      : {}),
    ...(shown.state === 'loaded' && shown.next ? { next: action('next', shown.next) } : {}),
    ...((page.state === 'cursor-rejected' || page.state === 'unavailable' || page.state === 'preparing') &&
    !query.isFetching
      ? {
          retry: {
            href: currentHref,
            onClick: (event: MouseEvent<HTMLAnchorElement>) => {
              if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
              event.preventDefault();
              if (!isCurrent()) return;
              onStage('retry', source.cursor, event.currentTarget, source.cursor);
              void query.refetch();
            },
          },
        }
      : {}),
  };
  // CSRF, revisions and command keys remain exactly those captured by this payload's originating read.
  if (page.state !== 'loaded')
    return (
      <LabelShelfPage
        page={page}
        locale={locale}
        display={display}
        currentCursor={source.cursor}
        retryHref={currentHref}
        windowLinks={windowLinks}
        {...(presentation ? { presentation } : {})}
        isCurrent={isCurrent}
        canUnassign={canUnassign}
      />
    );
  return (
    <ConsolidationWorkspace
      key={binding.id}
      page={shown.state === 'loaded' ? shown : page}
      viewer={subject}
      locale={locale}
      envelope={binding.envelope}
      isCurrent={isCurrent}
      transport={(headers) => consolidationTransport(subject, source.labelId, headers)}
      refreshAssignments={(source, target) => {
        void refreshReaders(source, target);
      }}
    >
      {(move) => (
        <>
          <nav
            aria-label={m.library_labels_heading()}
            className="mb-2 flex min-w-0 flex-wrap items-center justify-between gap-3"
            data-label-detail-navigation
          >
            <a
              href={directoryHref}
              className={buttonVariants({
                variant: 'ghost',
                className: 'ui-control',
              })}
              onClick={(event) => {
                if (!isCurrent()) event.preventDefault();
              }}
            >
              <ArrowLeftIcon aria-hidden="true" className="shrink-0" />
              {m.library_labels_heading()}
            </a>
            <span className="flex items-center gap-2 text-sm text-muted-foreground">
              <LockKeyholeIcon aria-hidden="true" className="size-4 shrink-0" />
              {m.library_labels_private()}
            </span>
          </nav>
          {refreshState !== 'idle' ? (
            <p role="status">
              {refreshState === 'loading'
                ? m.library_consolidation_refreshing()
                : m.library_consolidation_refresh_failed()}
            </p>
          ) : null}
          <LabelShelfPage
            management={move}
            page={shown}
            locale={locale}
            display={display}
            currentCursor={source.cursor}
            retryHref={currentHref}
            windowLinks={windowLinks}
            {...(presentation ? { presentation } : {})}
            isCurrent={isCurrent}
            canUnassign={canUnassign}
          />
        </>
      )}
    </ConsolidationWorkspace>
  );
}
