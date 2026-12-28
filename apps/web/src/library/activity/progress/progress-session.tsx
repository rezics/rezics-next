import { measureInput, measureText } from './elapsed-time';
import { ReaderPositionFile } from './reader-position';
import { ProgressReadingAction, completionLabel } from '../reading-finish/action';
import { bookSessionSubject } from '../reading-finish/target';
import { ResourceIdentifier } from '../../../resource-identifier';
import { ResourceDetails } from '../../../resource-details';
import { LibraryDisclosureSummary } from '../../disclosure-summary';
import { ResultEmptyState } from '../../../search/result-empty-state';
import { hostedBookHref } from '../../../books/reader/address';
import { hostedCheckpointHref } from '../../continue/hosted-checkpoint-source';
import { parseRecord, progressDecimalPlaces } from '@rezics/progress';
import { progressDecimalIssue, progressLocatorIssue } from './progress-decimal-input';
import { ProgressDecimalInput, ProgressInputError } from './progress-decimal-input-field';
import { ProgressAddressCorrection } from './progress-address-correction';
import * as exposure from '../../../kernel/exposure';
import { useQuery } from '@tanstack/react-query';
import { personalRead } from '../../../session/reading-policy';
import { useReadingAuthority } from './reading-detail-current-origin';
import type { GatedOperation } from '../../../kernel/exposure';
import type { ProgressDetail, ProgressDetailAddress } from './progress-detail-server';
import { ProgressLogs } from '../logs/logs-progress';
import {
  PublicationNoteDraftNavigation,
  usePublicationNoteDraftNavigation,
} from '../../publication-note-draft-navigation';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import type { MouseEvent, ReactNode } from 'react';
import { RelativeTime } from '../logs/logs-progress';
import { ProgressRow } from '@rezics/ui/progress-row';
import { MetaLine } from '@rezics/ui/meta-line';
import { fullDateTime } from '../../../threads/byline-time';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { isNotFound, Link, useLocation, useRouter } from '@tanstack/react-router';
import { createContext, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  admitHistory,
  historyPaths,
  historySearch,
  type HistoryPaths,
  type HistorySection,
  type HistoryTarget,
} from './progress-history-windows/coordinates';
import { ContentItem } from '@rezics/ui/content-item';
import { m } from '../../../paraglide/messages.js';
import { subjectHref } from '../../../subject/subject-href';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageHeading } from '../../../shell/page-heading';
import { csrfHeaders } from '../../../session/browser-state';
import {
  parseUnitBatch,
  type ProgressChange,
  type ProgressFailure,
  type ProgressSessionPage as ProgressSessionPageRead,
  type ProgressState,
  type ProgressRecordInput,
  type ProgressFinishInput,
  type ProgressSessionView,
  type ProgressSnapshot,
  applyProgressSnapshot,
} from './progress-reads';
import { finishProgressSession, recordProgressSession, readProgressSession } from './progress-server';
import { rowRatio, SubjectCover } from '../../subject-row';
import { displayLibraryTitle, LibraryTitle } from '../../title';
import { progressFailureMessage, progressRecord } from './progress-label';
import { scalarRecordingValue } from './progress-view';
import { ProgressCorrectionReview } from './progress-actions';
import { progressIndexSelectionLocationState, type ProgressReturnContext } from './progress-start-draft-navigation';
import { subjectProgressEntryLocationState, subjectSlotReturnTo } from '../../subject-slot-return-context';
import { PrivateOccurrenceControls } from '../private-diary/occurrence-detail';
import { diaryRouteSearch, historyReturn } from '../private-diary/address';
import { recordedDay, recordedDayLabel } from '../private-diary/timeline';
import { isPlatformClosedError } from '../../../session/reading-policy';
import {
  IndependentMeasuresReadout,
  IndependentMeasuresVisit,
  projectIndependentMeasures,
  sessionHasIndependentMeasures,
} from '../../independent-measures';
import { EpisodeChecklistVisit, bindFromDetail } from '../../episode-checklist';
import {
  continueCanonicalEpisodes,
  inspectCanonicalEpisodes,
  loadCanonicalEpisodeChecklist,
  recordCanonicalEpisodes,
} from '../../episode-checklist/server';
import { progressSessionAddress } from './progress-address';
import { acceptsProgressCorrection, progressHistoryRecord } from './progress-history-restore';
import { ProgressSessionWorkspace } from './progress-session-workspace';

const buttonClass = cn(buttonVariants({ variant: 'outline' }), 'ui-control');
const returnLink = cn(buttonVariants({ variant: 'link' }), 'ui-control px-0');

const { Exposure } = exposure;
const readDetail = async (data: ProgressDetailAddress, isCurrent: () => boolean) => {
  if (!isCurrent()) throw new Error('Progress detail read retired');
  const { readProgressDetail } = await import('./progress-detail-server');
  if (!isCurrent()) throw new Error('Progress detail read retired');
  const result = await readProgressDetail({ data });
  if (!isCurrent()) throw new Error('Progress detail read retired');
  return result;
};

const detailOperations = [
  'progress_session.read',
  'progress_session.changes',
  'progress_session.units',
  'published_log.list',
  'progress_session.record',
  'progress_session.complete',
  'progress_session.abandon',
  'published_log.create',
] as const;
function sameAddress(a: ProgressDetailAddress, b: ProgressDetailAddress) {
  return a.id === b.id && a.changes === b.changes && a.units === b.units && a.logs === b.logs;
}

function matchingDetail(
  detail: ProgressDetail | undefined,
  viewer: string | null,
  address: ProgressDetailAddress,
): detail is Extract<ProgressDetail, { state: 'ready' }> {
  return (
    detail?.state === 'ready' &&
    detail.viewer === viewer &&
    sameAddress(detail.address, address) &&
    detail.progress.signedIn &&
    detail.logs.signedIn &&
    detail.progress.session.id === address.id
  );
}

export type ProgressCommandGuard = {
  isCurrent: () => boolean;
  headers: () => HeadersInit | null;
};

/** Compatible standalone callers may omit the mounted command capture. */
export type ProgressDetailOrigin = {
  viewer: string;
  address: ProgressDetailAddress;
  publicHref?: string;
  isCurrent: (write?: boolean) => boolean;
  refresh: () => Promise<ProgressSessionPageRead>;
  capture?: (operation?: GatedOperation) => ProgressCommandGuard;
  observation?: object | undefined;
  /** Private intent custody survives admission/read replacement, never viewer or address replacement. */
  lifetime?: object | undefined;
};
const detailReads = detailOperations.slice(0, 4);
type HistoryNavigation = {
  blockedTraversal: () => void;
  paths: HistoryPaths;
  refresh: (changes: string | undefined, units: string | undefined) => void;
  stage: (target: HistoryTarget, address: ProgressDetailAddress, keyboard: boolean) => () => void;
};
const HistoryNavigationContext = createContext<HistoryNavigation | undefined>(undefined);

/** The actual viewer observation owns the read; loader identity only rejects mismatches. */
export function CurrentProgressDetail({
  loaded,
  address,
  returnContext,
}: {
  loaded: ProgressDetail;
  address: ProgressDetailAddress;
  returnContext?: ProgressReturnContext | undefined;
}) {
  const { client, browser, store, snapshot } = useReadingAuthority(detailOperations);
  const viewer = browser ? snapshot.viewer : loaded.viewer;
  const locale = getLocale();
  const location = useLocation();
  const router = useRouter();
  const historyScope = JSON.stringify([
    viewer,
    address.id,
    address.logs,
    locale,
    location.pathname,
    location.hash,
    location.search.history,
    detailReads.map((op) => snapshot.admissions.get(op)?.id),
  ]);
  const historyAuthority = useMemo(() => ({}), [historyScope, snapshot.identity, snapshot.observation]);
  type Visit = {
    authority: object;
    location: typeof location;
    address: ProgressDetailAddress;
    paths: HistoryPaths;
    staged?: {
      target: HistoryTarget;
      address: ProgressDetailAddress;
      keyboard: boolean;
      focus: Element | null;
      entered?: boolean;
    };
    admitted?: string;
  };
  const visitRef = useRef<Visit | null>(null);
  let visit = visitRef.current;
  const changedLocation = visit?.location !== location;
  const carrying = visit?.staged && sameAddress(visit.staged.address, address);
  if (
    !visit ||
    visit.authority !== historyAuthority ||
    ((changedLocation || !sameAddress(visit.address, address)) && !carrying)
  ) {
    visit = {
      authority: historyAuthority,
      location,
      address,
      paths: historyPaths(),
    };
    visitRef.current = visit;
  }
  visit.location = location;
  visit.address = address;
  useLayoutEffect(() => {
    const cancelFocus = () => {
      if (visitRef.current?.staged) visitRef.current.staged.keyboard = false;
    };
    document.addEventListener('focusin', cancelFocus);
    return () => document.removeEventListener('focusin', cancelFocus);
  }, []);
  const custodySignature = JSON.stringify([
    browser ? snapshot.owner : viewer,
    address.id,
    address.changes,
    address.units,
    address.logs,
    locale,
  ]);
  const custody = useRef<{ signature: string; identity: object; value: object } | null>(null);
  if (custody.current?.signature !== custodySignature || custody.current.identity !== snapshot.identity)
    custody.current = { signature: custodySignature, identity: snapshot.identity, value: {} };
  const readEpisode = detailReads.map((operation) => snapshot.admissions.get(operation)?.id);
  const signature = JSON.stringify([
    viewer,
    address.id,
    address.changes,
    address.units,
    address.logs,
    locale,
    readEpisode,
    location.state.key,
  ]);
  const [instance] = useState(() => crypto.randomUUID());
  type Boundary = {
    signature: string;
    identity: object;
    location: object;
    active: boolean;
    epoch: number;
    seed?: ProgressDetail;
  };
  const ref = useRef<Boundary | null>(null);
  const enrolled = useRef(false);
  if (
    !ref.current ||
    !ref.current.active ||
    ref.current.signature !== signature ||
    ref.current.identity !== snapshot.identity ||
    ref.current.location !== location
  ) {
    const previous = ref.current;
    if (previous) previous.active = false;
    const seed =
      (!browser || (!enrolled.current && snapshot.viewer && snapshot.ready)) && matchingDetail(loaded, viewer, address)
        ? loaded
        : undefined;
    if (browser && snapshot.viewer && snapshot.ready) enrolled.current = true;
    ref.current = {
      signature,
      identity: snapshot.identity,
      location,
      active: true,
      epoch: (previous?.epoch ?? 0) + 1,
      ...(seed ? { seed } : {}),
    };
  }
  const boundary = ref.current;
  const blockedEntry = useRef<typeof router.history.location | undefined>(undefined);
  useLayoutEffect(
    () =>
      router.subscribe('onBeforeNavigate', ({ toLocation }) => {
        const currentVisit = visitRef.current;
        // A blocked browser traversal re-emits the original entry when the reader chooses Stay.
        // Only this notification carries the visit. A replace, even at the same URL, has a new entry.
        const retained = blockedEntry.current;
        blockedEntry.current = undefined;
        if (
          retained &&
          retained === router.history.location &&
          currentVisit &&
          ref.current?.active &&
          toLocation.publicHref === currentVisit.location.publicHref &&
          toLocation.state.__TSR_key === currentVisit.location.state.__TSR_key
        ) {
          currentVisit.location = toLocation;
          ref.current.location = toLocation;
          return;
        }
        const staged = currentVisit?.staged;
        // Only one deliberate navigation carries coordinates. A second event,
        // including equal replacement and A/B/A, retires them before React publishes.
        const eligible =
          currentVisit &&
          staged &&
          !staged.entered &&
          toLocation.pathname === currentVisit.location.pathname &&
          toLocation.hash === currentVisit.location.hash &&
          (toLocation.search as Record<string, unknown>).history === currentVisit.location.search.history &&
          sameAddress(progressSessionAddress({ ...toLocation.search, id: staged.address.id }), staged.address);
        if (eligible) staged.entered = true;
        else visitRef.current = null;
        if (ref.current) ref.current.active = false;
      }),
    [router],
  );
  const mounted = useRef(0);
  useLayoutEffect(() => {
    mounted.current++;
    return () => {
      mounted.current--;
    };
  }, []);
  const sameBoundary = () => ref.current === boundary && boundary.active && getLocale() === locale;
  const isCurrent = () => sameBoundary() && (!browser || store.current(snapshot, detailReads));
  const allowed = !browser || store.current(snapshot, detailReads);
  const queryKey = ['progress-detail', instance, signature, boundary.epoch] as const;
  const query = useQuery({
    ...personalRead,
    queryKey,
    queryFn: () => readDetail(address, isCurrent),
    enabled: personalRead.enabled && browser && !!viewer && allowed,
    initialData: boundary.seed,
    staleTime: Infinity,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const [, renderRetired] = useState(0);
  const evidence = useRef<{ boundary: Boundary; query: object; version: number; retired: boolean } | null>(null);
  const checkEvidence = () => {
    const enrolled = evidence.current;
    if (!enrolled || enrolled.boundary !== boundary || enrolled.retired) return false;
    const query = client.getQueryCache().find({ queryKey, exact: true });
    const state = client.getQueryState<ProgressDetail>(queryKey);
    if (
      query === enrolled.query &&
      state?.status === 'success' &&
      state.dataUpdateCount === enrolled.version &&
      matchingDetail(state.data, viewer, address)
    )
      return true;
    enrolled.retired = true;
    return false;
  };
  const actualQuery = client.getQueryCache().find({ queryKey, exact: true });
  const actualState = client.getQueryState<ProgressDetail>(queryKey);
  if (
    actualQuery &&
    actualState?.status === 'success' &&
    matchingDetail(actualState.data, viewer, address) &&
    (evidence.current?.boundary !== boundary ||
      evidence.current.query !== actualQuery ||
      evidence.current.version !== actualState.dataUpdateCount)
  ) {
    if (evidence.current) evidence.current.retired = true;
    evidence.current = { boundary, query: actualQuery, version: actualState.dataUpdateCount, retired: false };
  }
  useLayoutEffect(() => {
    const observe = () => {
      const accepted = evidence.current;
      if (accepted?.boundary === boundary && !accepted.retired && !checkEvidence()) renderRetired((value) => value + 1);
    };
    const release = client.getQueryCache().subscribe(observe);
    observe();
    return release;
  }, [boundary, client, actualQuery]);
  const originRef = useRef<{ boundary: Boundary; value: ProgressDetailOrigin } | null>(null);
  if (originRef.current?.boundary !== boundary && viewer) {
    // These methods retain the owning viewer/address, while captures enroll a particular
    // successful observation and operation. Churn cannot replace the editor's exact intent.
    const owns = () => mounted.current > 0 && sameBoundary();
    const currentReads = () =>
      owns() &&
      checkEvidence() &&
      store.current(store.read(), detailReads) &&
      store.read().identity === boundary.identity;
    originRef.current = {
      boundary,
      value: {
        viewer,
        address,
        publicHref: location.publicHref,
        lifetime: custody.current.value,
        isCurrent: (write = false) =>
          currentReads() && (!write || store.current(store.read(), ['published_log.create'])),
        capture: (operation) => {
          const enrolled = store.read();
          const actualRead = evidence.current;
          const operations = operation ? [...detailReads, operation] : detailReads;
          const current = () =>
            owns() &&
            actualRead === evidence.current &&
            checkEvidence() &&
            enrolled.identity === boundary.identity &&
            store.current(enrolled, operations, true);
          return { isCurrent: current, headers: () => (current() ? store.headers(enrolled, operations) : null) };
        },
        get observation() {
          return store.read().observation;
        },
        refresh: async () => {
          const enrolled = store.read();
          const actualRead = evidence.current;
          const current = () =>
            owns() &&
            actualRead === evidence.current &&
            checkEvidence() &&
            enrolled.identity === boundary.identity &&
            store.current(enrolled, detailReads, true);
          if (!current()) return { signedIn: false, idempotencyKey: '' };
          const admittedAddress = { ...address };
          delete admittedAddress.changes;
          delete admittedAddress.units;
          const paths = visitRef.current!.paths;
          if (paths.changes.current !== undefined) admittedAddress.changes = paths.changes.current;
          if (paths.units.current !== undefined) admittedAddress.units = paths.units.current;
          const fresh = await readDetail(admittedAddress, current);
          // A refused editor refresh retires the entire admitted visit, including its history and journal.
          if (current() && (fresh.state === 'forbidden' || fresh.state === 'refused')) {
            client.setQueryData<ProgressDetail>(queryKey, { ...fresh, address });
            return { signedIn: false, idempotencyKey: '' };
          }
          if (!current() || !matchingDetail(fresh, viewer, admittedAddress))
            return { signedIn: false, idempotencyKey: '' };
          return fresh.progress;
        },
      },
    };
  }
  let detail = (!browser || checkEvidence()) && matchingDetail(query.data, viewer, address) ? query.data : undefined;
  if (
    detail &&
    matchingDetail(loaded, viewer, address) &&
    loaded.progress.session.revision > detail.progress.session.revision
  )
    detail = loaded;
  // A healthy same-viewer rotation pauses dispatch while its new scoped read is pending.
  // Keeping this already accepted read mounted preserves the existing publication editor.
  const healthyPause = browser && snapshot.healthyPause;
  if (query.isError && visit.staged) visit.staged.keyboard = false;
  // Admission consumes actual returned cursors: a stale native cursor may have restarted.
  const focus = useRef<{ visit: Visit; section: HistorySection; element: Element | null } | null>(null);
  const admission = `${boundary.epoch}:${actualState?.dataUpdateCount}`;
  if (detail && isCurrent() && (!browser || checkEvidence()) && visit.admitted !== admission) {
    const staged = visit.staged;
    const target = staged && sameAddress(staged.address, address) ? staged.target : undefined;
    if (visit.admitted && !target) visit.paths = historyPaths();
    admitHistory(visit.paths, target, detail.progress.changesCursor, detail.progress.unitsCursor);
    visit.admitted = admission;
    if (target && staged?.keyboard) focus.current = { visit, section: target.section, element: staged.focus };
    delete visit.staged;
  }
  function originatingCurrent() {
    return originRef.current?.value.isCurrent();
  }
  useLayoutEffect(() => {
    const pending = focus.current;
    focus.current = null;
    if (
      pending &&
      pending.visit === visitRef.current &&
      originatingCurrent() &&
      (document.activeElement === pending.element || !pending.element?.isConnected)
    ) {
      document.querySelector<HTMLElement>(`[data-progress-history-heading="${pending.section}"]`)?.focus();
    }
  });
  if (query.data?.state === 'invalid' && sameAddress(query.data.address, address) && isCurrent())
    return <ProgressAddressCorrection address={address} issue={query.data.issue} />;
  if (!viewer || (!allowed && !healthyPause) || !detail)
    return (
      <article className="max-w-4xl space-y-6">
        <PageHeading>{m.library_progress_heading()}</PageHeading>
        <p role="status">
          {query.isFetching && viewer && allowed
            ? m.library_progress_discovery_loading()
            : viewer &&
                allowed &&
                !query.isError &&
                query.data?.state === 'forbidden' &&
                sameAddress(query.data.address, address)
              ? m.library_progress_discovery_forbidden()
              : m.library_progress_unavailable()}
        </p>
        <Link to="/library/progress" search={{}} className={buttonClass}>
          {m.library_progress_return_to_progress()}
        </Link>
        {viewer && allowed ? (
          <Button
            className="ui-control"
            variant="outline"
            disabled={query.isFetching}
            onClick={() => {
              if (isCurrent()) void query.refetch();
            }}
          >
            {m.library_progress_retry()}
          </Button>
        ) : null}
      </article>
    );
  const originating = originRef.current!.value;
  const session = detail.progress.session;
  const currentReturnContext =
    returnContext &&
    originating.isCurrent() &&
    returnContext.locale === locale &&
    returnContext.sessionId === session.id &&
    returnContext.subjectId === session.subjectId &&
    (!returnContext.startedAt || returnContext.startedAt === session.startedAt)
      ? returnContext
      : undefined;
  return (
    <HistoryNavigationContext.Provider
      value={{
        paths: visit.paths,
        blockedTraversal: () => {
          if (ref.current === boundary && boundary.active && visitRef.current === visit)
            blockedEntry.current = router.history.location;
        },
        refresh: (changes, units) => {
          if (visitRef.current === visit && originating.isCurrent())
            admitHistory(visit.paths, undefined, changes, units);
        },
        stage: (target, destination, keyboard) => {
          const from = router.state.location;
          const staged = { target, address: destination, keyboard, focus: document.activeElement };
          visit.staged = staged;
          return () => {
            if (visit.staged === staged && router.state.location === from) delete visit.staged;
          };
        },
      }}
    >
      <ProgressSessionPage
        key={`${instance}:${boundary.epoch}`}
        page={detail.progress}
        logsCursor={address.logs}
        originating={originating}
        returnContext={currentReturnContext}
      >
        <ProgressLogs progress={detail.progress} logs={detail.logs} search={address} originating={originating} />
      </ProgressSessionPage>
    </HistoryNavigationContext.Provider>
  );
}

type LoadedPage = Extract<ProgressSessionPageRead, { signedIn: true }>;
type CapturedIntent =
  | { kind: 'record' | 'add' | 'remove'; data: ProgressRecordInput }
  | { kind: 'finish'; data: ProgressFinishInput };
function freezeCapturedIntent(intent: CapturedIntent): CapturedIntent {
  if (intent.kind === 'finish')
    return Object.freeze({ kind: 'finish', data: Object.freeze(structuredClone(intent.data)) });
  const data = structuredClone(intent.data);
  if (data.add) Object.freeze(data.add);
  if (data.remove) Object.freeze(data.remove);
  return Object.freeze({ kind: intent.kind, data: Object.freeze(data) });
}
type EditorLifetime = {
  page: LoadedPage;
  originating?: ProgressDetailOrigin | undefined;
  custody: EditorCustody;
  history: symbol | null;
};
type EditorCustody = { conflict?: boolean; retry?: CapturedIntent; credential?: HeadersInit; flight?: object };
type ProgressDraftBaseline = {
  amount: string;
  locator: string;
  position: string;
  addText: string;
  removeText: string;
};

function hasUnsavedProgressDraft(
  mode: LoadedPage['session']['mode'],
  baseline: ProgressDraftBaseline,
  draft: ProgressDraftBaseline,
): boolean {
  if (mode === 'scalar_amount') return draft.amount.trim() !== baseline.amount.trim();
  if (mode === 'cursor_position')
    return draft.locator !== baseline.locator || draft.position.trim() !== baseline.position.trim();
  return draft.addText.trim() !== baseline.addText.trim() || draft.removeText.trim() !== baseline.removeText.trim();
}

const editors = new WeakMap<object, EditorCustody>();
function editorLifetime(page: LoadedPage, originating?: ProgressDetailOrigin): EditorLifetime {
  const key = originating?.lifetime ?? originating;
  const custody = (key && editors.get(key)) || {};
  if (key) editors.set(key, custody);
  return { page, originating, history: null, custody };
}

function stateLabel(state: ProgressState): string {
  if (state === 'completed') return m.library_progress_state_completed();
  if (state === 'abandoned') return m.library_progress_state_abandoned();
  return m.library_progress_state_active();
}

const historyTextLimit = 160;
const historyUnitLimit = 4;
const historyDisclosureClass =
  'cursor-pointer text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
const historyPreviewClass = 'min-w-0 [&:has(>details[open])>[data-history-preview]]:hidden';

function longHistoryText(value: string): boolean {
  return value.length > historyTextLimit || value.split(/\r\n|\r|\n/, 4).length > 3;
}

function historyExcerpt(value: string): string {
  // Do not split a surrogate pair. Only the preview is shortened; disclosure uses the original.
  const end = (value.codePointAt(historyTextLimit - 1) ?? 0) > 0xffff ? historyTextLimit - 1 : historyTextLimit;
  return value.length > end ? `${value.slice(0, end)}…` : value;
}

function mergeIndependentSnapshot(current: ProgressSessionView, snapshot: ProgressSnapshot): ProgressSessionView {
  return applyProgressSnapshot(current, snapshot);
}

/** Resolve only the measure that owns this history event. The command always retains its exact ID. */
function historyMeasureLabel(session: ProgressSessionView, id: string | undefined) {
  if (id === undefined) return;
  const measure = session.measures?.find((item) => item.unit === id) ?? (session.unit === id ? session : undefined);
  return measure?.meaning === 'known' && measure.unitLabel ? measure.unitLabel : id;
}

function ProgressHistoryFacts({
  change,
  unit,
  preview = false,
}: {
  change: ProgressChange;
  unit: string | undefined;
  preview?: boolean;
}) {
  return (
    <dl className="flex min-w-0 flex-wrap gap-x-8 gap-y-3">
      {(
        [
          [m.library_progress_unit(), unit],
          [m.library_progress_amount(), change.amount],
          [m.library_progress_locator(), change.locator],
          [m.library_progress_position(), change.position],
          [m.library_progress_clear(), change.cleared ? m.library_progress_measure_clear() : null],
        ] as const
      )
        .filter(([, value]) => value != null)
        .map(([label, value]) => (
          <div key={label} className="min-w-0 max-w-full space-y-1">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className={`whitespace-pre-wrap [overflow-wrap:anywhere] ${preview ? 'line-clamp-2' : ''}`}>
              {preview ? historyExcerpt(value!) : value}
            </dd>
          </div>
        ))}
      {(
        [
          [m.library_progress_units_added(), change.add],
          [m.library_progress_units_removed(), change.remove],
        ] as const
      ).map(([label, units]) =>
        units.length ? (
          <div key={label} className="min-w-0 max-w-full space-y-1">
            <dt className="text-muted-foreground">{label}</dt>
            <dd>
              <ul className="space-y-1">
                {(preview ? units.slice(0, 2) : units).map((unit, occurrence) => (
                  // Each immutable change owns its ordered occurrences, including duplicates.
                  <li
                    key={occurrence}
                    className={`whitespace-pre-wrap [overflow-wrap:anywhere] ${preview ? 'line-clamp-2' : ''}`}
                  >
                    {preview ? historyExcerpt(unit) : unit}
                  </li>
                ))}
              </ul>
              {preview && units.length > 2 ? <span aria-hidden="true">…</span> : null}
            </dd>
          </div>
        ) : null,
      )}
    </dl>
  );
}

function progressHistoryPreview(session: ProgressSessionView, change: ProgressChange, occurrence: number) {
  const values = [change.amount, change.locator, change.position];
  if (!change.cleared && !values.some((value) => value !== null) && !change.add.length && !change.remove.length)
    return null;
  const unit = historyMeasureLabel(session, change.measureId);
  const measure =
    !change.measureId || session.unit === change.measureId
      ? session
      : session.measures?.find((item) => item.unit === change.measureId);
  const shown = change.amount === null ? change : { ...change, amount: measureText(change.amount, measure?.dimension) };
  const expandable =
    values.some((value) => value !== null && longHistoryText(value)) ||
    [change.add, change.remove].some((units) => units.length > historyUnitLimit || units.some(longHistoryText));
  if (!expandable) return <ProgressHistoryFacts change={shown} unit={unit} />;
  return (
    <div className={historyPreviewClass}>
      <div data-history-preview>
        <ProgressHistoryFacts change={shown} unit={unit} preview />
      </div>
      <details className="min-w-0 space-y-3">
        <LibraryDisclosureSummary className={historyDisclosureClass}>
          {m.library_progress_history_reader_change_details({ number: occurrence })}
        </LibraryDisclosureSummary>
        <ProgressHistoryFacts change={shown} unit={unit} />
      </details>
    </div>
  );
}

function ProgressHistoryUnit({ value, occurrence }: { value: string; occurrence: number }) {
  if (!longHistoryText(value)) return <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">{value}</span>;
  return (
    <div className={historyPreviewClass}>
      <p data-history-preview className="line-clamp-2 whitespace-pre-wrap [overflow-wrap:anywhere]">
        {historyExcerpt(value)}
      </p>
      <details className="min-w-0 space-y-3">
        <LibraryDisclosureSummary className={historyDisclosureClass}>
          {m.library_progress_history_reader_unit_details({ number: occurrence })}
        </LibraryDisclosureSummary>
        <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{value}</p>
      </details>
    </div>
  );
}

/** Read-only navigation captures this render's current authority without joining editor custody. */
function ProgressHistoryLink({
  operation,
  id,
  search,
  originating,
  children,
  target,
}: {
  operation: 'progress_session.changes' | 'progress_session.units';
  id: string;
  search: { changes?: string; units?: string; logs?: string };
  originating: ProgressDetailOrigin | undefined;
  children: ReactNode;
  target?: HistoryTarget;
}) {
  const navigation = useContext(HistoryNavigationContext);
  const router = useRouter();
  const admitted = exposure.useOperation(operation);
  const locale = getLocale();
  const guard = originating?.capture?.();
  const token = {};
  const rendered = useRef(token);
  rendered.current = token;
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const current = () =>
    mounted.current &&
    rendered.current === token &&
    admitted &&
    getLocale() === locale &&
    (guard ? guard.isCurrent() : !originating || originating.isCurrent());
  if (!admitted) return null;
  return (
    <Link
      to="/library/progress/$id"
      params={{ id }}
      search={(previous) => {
        if (!target || !navigation) return search;
        return historySearch(previous, search);
      }}
      state={(previous) => previous}
      hash={true}
      preload={false}
      onClick={(event) => {
        if (!current()) {
          event.preventDefault();
          return;
        }
        if (
          navigation &&
          target &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.altKey &&
          !event.shiftKey &&
          event.button === 0
        ) {
          event.preventDefault();
          const previous = router.state.location.search;
          const destination = { id, ...search };
          const nextSearch = historySearch(previous, search);
          const cancel = navigation.stage(target, destination, event.detail === 0);
          void router
            .navigate({
              to: '/library/progress/$id',
              params: { id },
              search: nextSearch,
              state: (previous) => previous,
              hash: true,
            })
            .then(cancel);
        }
      }}
      onAuxClick={(event) => {
        if (!current()) event.preventDefault();
      }}
      className={buttonClass}
    >
      {children}
    </Link>
  );
}

function ProgressHistoryControls({
  section,
  cursor,
  next,
  id,
  originating,
  search,
}: {
  section: HistorySection;
  cursor: string | undefined;
  next: string | null;
  id: string;
  originating: ProgressDetailOrigin | undefined;
  search: { changes?: string; units?: string; logs?: string };
}) {
  const navigation = useContext(HistoryNavigationContext);
  const path = navigation?.paths[section];
  const link = (movement: HistoryTarget['movement'], at: string | undefined, label: string) => {
    const destination = { ...search };
    delete destination[section];
    if (at !== undefined) destination[section] = at;
    return (
      <ProgressHistoryLink
        operation={section === 'changes' ? 'progress_session.changes' : 'progress_session.units'}
        id={id}
        originating={originating}
        search={destination}
        target={{ section, movement, cursor: at }}
      >
        {label}
      </ProgressHistoryLink>
    );
  };
  return (
    <>
      {originating?.address[section] && !cursor ? <p role="status">{m.library_progress_history_restarted()}</p> : null}
      <div className="flex flex-wrap gap-3">
        {path?.previous.length ? link('previous', path.previous.at(-1), m.library_window_previous()) : null}
        {cursor ? link('first', undefined, m.library_collections_first_page()) : null}
        {next ? link('more', next, m.library_progress_more()) : null}
      </div>
    </>
  );
}

export function ProgressSessionPage({
  page,
  children,
  logsCursor,
  originating,
  returnContext,
}: {
  page: ProgressSessionPageRead;
  children?: ReactNode;
  logsCursor?: string | undefined;
  originating?: ProgressDetailOrigin | undefined;
  returnContext?: ProgressReturnContext | undefined;
}) {
  const historyNavigation = useContext(HistoryNavigationContext);
  if (!page.signedIn) return null;
  return (
    <PublicationNoteDraftNavigation messages="progress" onBlockedTraversal={historyNavigation?.blockedTraversal}>
      <SessionEditor page={page} logsCursor={logsCursor} originating={originating} returnContext={returnContext}>
        {children}
      </SessionEditor>
    </PublicationNoteDraftNavigation>
  );
}

function SessionChapter({
  session,
  originating,
}: {
  session: ProgressSessionView;
  originating?: ProgressDetailOrigin | undefined;
}) {
  const locale = getLocale();
  const chapterHref = session.hostedSource
    ? hostedCheckpointHref({ ...session.hostedSource, subjectId: session.subjectId }, locale, hostedBookHref)
    : undefined;
  const chapterLink = useRef<HTMLAnchorElement>(null);
  const chapterReturn =
    chapterHref && originating?.publicHref
      ? JSON.stringify([originating.publicHref, originating.viewer, session.startedAt, chapterHref])
      : undefined;
  useEffect(() => {
    const saved: unknown = window.history.state?.progressChapterReturn;
    if (typeof saved !== 'string' || !originating) return;
    const frame = window.requestAnimationFrame(() => {
      if (!originating.isCurrent() || window.history.state?.progressChapterReturn !== saved) return;
      if (!replaceChapterReturn(window.history) || saved !== chapterReturn) return;
      const navigation = window.performance.getEntriesByType('navigation')[0] as
        | PerformanceNavigationTiming
        | undefined;
      if (navigation?.type === 'reload') return;
      const active = document.activeElement;
      if (active === document.body || active === document.documentElement || active?.id === 'main-content')
        chapterLink.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [chapterReturn, originating]);
  function openChapter(event: MouseEvent<HTMLAnchorElement>) {
    if (originating && !originating.isCurrent()) {
      event.preventDefault();
      return;
    }
    if (
      !chapterReturn ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    )
      return;
    const history = event.currentTarget.ownerDocument.defaultView?.history;
    if (history) replaceChapterReturn(history, chapterReturn);
  }
  return chapterHref ? (
    <a
      ref={chapterLink}
      href={chapterHref}
      hrefLang={session.hostedSource?.bodyLanguage}
      className={cn(buttonVariants(), 'ui-control')}
      onClick={openChapter}
    >
      {m.book_reader_open_chapter()}
    </a>
  ) : null;
}

function ProgressSessionReturnControls({
  session,
  returnContext,
  originating,
}: {
  session: ProgressSessionView;
  returnContext?: ProgressReturnContext | undefined;
  originating?: ProgressDetailOrigin | undefined;
}) {
  const locale = getLocale();
  const diary = historyReturn(useLocation().search.history);
  const listable = exposure.useOperation('progress_session.list');
  const context =
    returnContext &&
    returnContext.locale === locale &&
    returnContext.sessionId === session.id &&
    returnContext.subjectId === session.subjectId &&
    (!returnContext.startedAt || returnContext.startedAt === session.startedAt)
      ? returnContext
      : undefined;
  const subjectReturn = session.subject
    ? subjectSlotReturnTo(
        context?.sourceReturnTo,
        { id: session.subject.id, label: displayLibraryTitle(session.subject.label, locale).text },
        locale,
      )
    : undefined;
  return (
    <nav
      className="flex w-full min-w-0 flex-wrap items-center justify-between gap-x-6"
      aria-label={m.library_progress_return_to_progress()}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-4">
        {listable && diary?.focus === session.id ? (
          <Link
            to="/library/history"
            search={diaryRouteSearch(diary)}
            preload={false}
            className={returnLink}
            onClick={(event) => {
              if (originating && !originating.isCurrent()) event.preventDefault();
            }}
          >
            {m.rwdiaryspot_back({ date: recordedDayLabel(recordedDay(session.startedAt), locale) })}
          </Link>
        ) : null}
        <Link
          to="/library/progress"
          search={context ? context.indexSearch : {}}
          {...(context
            ? {
                state: (previous) =>
                  ({ ...previous, ...progressIndexSelectionLocationState(context, session.startedAt) }) as never,
              }
            : {})}
          className={returnLink}
        >
          {m.library_progress_return_to_progress()}
        </Link>
        {subjectReturn ? (
          <a href={subjectReturn} className={returnLink}>
            {m.library_progress_return_to_subject()}
          </a>
        ) : null}
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 [&>a]:text-muted-foreground">
        <Exposure operation="progress_session.create">
          <Link
            to="/library/progress"
            search={progressRestartSearch(context, session.subjectId)}
            {...(subjectReturn && context?.sourceReturnTo
              ? { state: subjectProgressEntryLocationState(subjectReturn) as never }
              : {})}
            className={returnLink}
          >
            {session.subject?.type === 'schema:Movie' ? m.library_film_new() : m.library_progress_new_session()}
          </Link>
        </Exposure>
        <Link to="/my/footprints" search={{ progressSessionId: session.id }} className={returnLink}>
          {m.footprint_title()}
        </Link>
      </div>
    </nav>
  );
}

/** Store only a focus receipt on this detail entry. The chapter anchor supplies its own URL. */
function replaceChapterReturn(history: History, receipt?: string): boolean {
  try {
    const { progressChapterReturn: _previous, ...state } = history.state ?? {};
    history.replaceState(receipt ? { ...state, progressChapterReturn: receipt } : state, '');
    return true;
  } catch {
    return false;
  }
}

function progressRestartSearch(context: ProgressReturnContext | undefined, subjectId: string) {
  const search = context ? { ...context.indexSearch } : {};
  delete search.cursor;
  return { ...search, subjectId };
}

function SessionEditor({
  page,
  children,
  logsCursor,
  originating,
  returnContext,
}: {
  page: LoadedPage;
  children?: ReactNode;
  logsCursor?: string | undefined;
  originating?: ProgressDetailOrigin | undefined;
  returnContext?: ProgressReturnContext | undefined;
}) {
  const historyNavigation = useContext(HistoryNavigationContext);
  const [positions, setPositions] = useState({ changes: page.changesCursor, units: page.unitsCursor });
  const lifetime = useRef<EditorLifetime | null>(null);
  const draftBaseline = useRef<ProgressDraftBaseline | null>(null);
  lifetime.current ??= editorLifetime(page, originating);
  const retained = lifetime.current.custody.retry;
  const retainedRecord = retained && retained.kind !== 'finish' ? retained.data : undefined;
  const [session, setSession] = useState(page.session);
  const [seenPage, setSeenPage] = useState(page);
  const [key, setKey] = useState(retained?.data.idempotencyKey ?? page.idempotencyKey);
  const [amount, setAmount] = useState(retainedRecord?.amount ?? '');
  const [locator, setLocator] = useState(retainedRecord?.locator ?? '');
  const [position, setPosition] = useState(retainedRecord?.position ?? '');
  const [validateRecord, setValidateRecord] = useState(false);
  const [addText, setAddText] = useState(retainedRecord?.add?.join('\n') ?? '');
  const [removeText, setRemoveText] = useState(retainedRecord?.remove?.join('\n') ?? '');
  const [alert, setAlert] = useState<string | null>(null);
  const [nativeField, setNativeField] = useState<string | null>(null);
  const [acknowledged, setAcknowledged] = useState<number | null>(null);
  const [confirming, setConfirming] = useState<ProgressFinishInput | null>(
    retained?.kind === 'finish' ? retained.data : null,
  );
  const [editing, setEditing] = useState(!!retainedRecord);
  const [editingMeasures, setEditingMeasures] = useState(false);
  const [measuresUnavailable, setMeasuresUnavailable] = useState(false);
  const [episodesOpened, setEpisodesOpened] = useState(false);
  const [review, setReview] = useState<CapturedIntent | null>(retained && retained.kind !== 'finish' ? retained : null);
  const [busy, setBusy] = useState(false);
  const conflict = !!lifetime.current.custody.conflict;
  const [draftOpened, setDraftOpened] = useState(false);
  const [unsupported, setUnsupported] = useState(false);
  const [readDenied, setReadDenied] = useState(false);
  const completeAllowed = exposure.useOperation('progress_session.complete');
  const abandonAllowed = exposure.useOperation('progress_session.abandon');
  const offered = !unsupported && session.meaning === 'known' && session.recordingState === 'supported';
  const [phone, setPhone] = useState(false);
  const addId = useId();
  const removeId = useId();
  const unitsHint = useId();
  const changesHeading = useId();
  const unitsHeading = useId();
  const amountHint = useId();
  const locatorError = useId();
  const amountId = useId();
  const locatorId = useId();
  const positionId = useId();
  const structureHint = useId();
  const taskOpenerRef = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    // Restore an identity after React's development effect cleanup/setup cycle.
    const origin = (lifetime.current ??= editorLifetime(page, originating));
    return () => {
      if (lifetime.current === origin) lifetime.current = null;
    };
  }, [originating ?? page]);

  useEffect(() => {
    // Changing dialog hosts mid-edit would remount the local draft and its retry credential.
    if (editing) return;
    const query = window.matchMedia('(max-width: 767px), (pointer: coarse)');
    const update = () => setPhone(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, [editing]);

  const viewGuard = originating?.capture?.();
  const canEdit = () => !originating || (viewGuard ? viewGuard.isCurrent() : originating.isCurrent());
  const commandGuards = {
    record: originating?.capture?.('progress_session.record'),
    complete: originating?.capture?.('progress_session.complete'),
    abandon: originating?.capture?.('progress_session.abandon'),
  };
  const renderToken = {};
  const rendered = useRef(renderToken);
  // An interrupted or no-op render cannot retire handlers belonging to the visible draft.
  // Only a committed replacement owns the next set of browser events.
  useLayoutEffect(() => {
    rendered.current = renderToken;
  });
  const canHandle = () => rendered.current === renderToken && canEdit();
  function edit(change: () => void) {
    if (canHandle()) change();
  }
  function editRecord(change: () => void) {
    if (lifetime.current?.custody.retry || lifetime.current?.custody.flight || review) return;
    if (!commandGuards.record || commandGuards.record.isCurrent())
      edit(() => {
        setNativeField(null);
        setAcknowledged(null);
        change();
      });
  }

  function openUpdate(opener: HTMLButtonElement) {
    if (!canHandle() || confirming || (commandGuards.record && !commandGuards.record.isCurrent())) return;
    taskOpenerRef.current = opener;
    const retry = lifetime.current?.custody.retry;
    const recording = retry && retry.kind !== 'finish' ? retry.data : undefined;
    if (!draftOpened) {
      const baseline = {
        amount: measureText(recording?.amount ?? session.amount ?? '', session.dimension),
        locator: recording?.locator ?? session.locator ?? '',
        position: recording?.position ?? session.position ?? '',
        addText: recording?.add?.join('\n') ?? '',
        removeText: recording?.remove?.join('\n') ?? '',
      };
      draftBaseline.current = baseline;
      setValidateRecord(false);
      setAmount(baseline.amount);
      setLocator(baseline.locator);
      setPosition(baseline.position);
      setAddText(baseline.addText);
      setRemoveText(baseline.removeText);
      setDraftOpened(true);
    }
    setEditingMeasures(sessionHasIndependentMeasures(session));
    if (retry) setReview(retry);
    setEditing(true);
  }

  const originChanged = lifetime.current !== null && lifetime.current.originating !== originating;
  if (page !== seenPage || originChanged) {
    setSeenPage(page);
    setPositions({ changes: page.changesCursor, units: page.unitsCursor });
    if (originating && !originChanged) {
      // A current refresh reconciles revision without rebuilding an unresolved command.
      if (page.session.revision >= session.revision) setSession(page.session);
      if (lifetime.current) lifetime.current.history = null;
      setReadDenied(false);
    } else {
      // Compatible standalone pages retain their page replacement fence.
      lifetime.current = editorLifetime(page, originating);
      setUnsupported(false);
      setEditingMeasures(false);
      setMeasuresUnavailable(false);
      setEpisodesOpened(false);
      setReadDenied(false);
      setSession(page.session);
      const retry = lifetime.current.custody.retry;
      setKey(retry?.data.idempotencyKey ?? page.idempotencyKey);
      setValidateRecord(false);
      setAmount('');
      setLocator('');
      setPosition('');
      setAddText('');
      setRemoveText('');
      draftBaseline.current = null;
      setEditing(!!retry && retry.kind !== 'finish');
      setReview(retry && retry.kind !== 'finish' ? retry : null);
      setBusy(false);
      setDraftOpened(false);
      setAlert(null);
      setConfirming(retry?.kind === 'finish' ? retry.data : null);
    }
  }

  function isCurrent(origin: EditorLifetime | null): origin is EditorLifetime {
    return (
      origin !== null &&
      lifetime.current === origin &&
      canEdit() &&
      origin.originating === originating &&
      (originating ? originating.isCurrent() : origin.page === page)
    );
  }

  // Descendants consult the retained reader during rendering as well as in async callbacks.
  // Event-handler custody changes at commit; reader custody changes only with its source.
  const currentReader = lifetime.current;
  const readerIsCurrent = () => isCurrent(currentReader);

  const pendingCommand =
    lifetime.current?.custody.retry !== undefined || lifetime.current?.custody.flight !== undefined;
  const baseline = draftBaseline.current;
  const draftDirty =
    draftOpened &&
    baseline !== null &&
    hasUnsavedProgressDraft(session.mode, baseline, { amount, locator, position, addText, removeText });
  const stagedIntent = review !== null && !pendingCommand;
  const progressDraftDirty = () => draftDirty || stagedIntent || confirming !== null;
  const departure = usePublicationNoteDraftNavigation({
    identity: lifetime.current!,
    state: {
      active: !readDenied && isCurrent(lifetime.current),
      dirty: progressDraftDirty(),
      locked: pendingCommand,
    },
    getState: () => ({
      active: !readDenied && isCurrent(lifetime.current),
      dirty: progressDraftDirty(),
      locked: lifetime.current?.custody.flight !== undefined || lifetime.current?.custody.retry !== undefined,
    }),
    discard: () => {
      const origin = lifetime.current;
      if (!isCurrent(origin) || origin.custody.flight || origin.custody.retry) return;
      draftBaseline.current = null;
      setValidateRecord(false);
      setAmount(session.amount ?? '');
      setLocator(session.locator ?? '');
      setPosition(session.position ?? '');
      setAddText('');
      setRemoveText('');
      setDraftOpened(false);
      setEditing(false);
      setReview(null);
      setConfirming(null);
      setAlert(null);
    },
  });
  function closeUpdate() {
    const origin = lifetime.current;
    if (!canHandle() || !isCurrent(origin)) return;
    void departure.requestNavigation().then((stay) => {
      if (!stay && canHandle() && isCurrent(origin)) setEditing(false);
    });
  }

  function explain(reason: ProgressFailure['reason'], recording = false) {
    setAlert(reason === 'unavailable' ? m.library_progress_measures_uncertain() : progressFailureMessage(reason));
    const rejectedRecording = recording && reason === 'unsupported_library_profile';
    if (rejectedRecording || reason === 'forbidden' || reason === 'closed') {
      draftBaseline.current = null;
      setDraftOpened(false);
      setAmount('');
      setLocator('');
      setPosition('');
      setAddText('');
      setRemoveText('');
      setReview(null);
      setEditing(false);
      if (rejectedRecording) {
        setUnsupported(true);
      } else {
        setSession((current) => ({ ...current, subject: null, versionSubject: null, recordingState: 'unavailable' }));
      }
    }
  }

  async function refreshHistory(origin = lifetime.current) {
    if (!isCurrent(origin)) return;
    const request = Symbol();
    origin.history = request;
    const isLatest = () => isCurrent(origin) && origin.history === request;
    try {
      const fresh = originating
        ? await originating.refresh()
        : await readProgressSession({
            data: {
              id: session.id,
              ...(positions.changes ? { changes: positions.changes } : {}),
              ...(positions.units ? { units: positions.units } : {}),
            },
          });
      if (!isLatest()) return;
      if (fresh.signedIn && fresh.session.id === session.id) {
        if (fresh.session.revision >= session.revision) {
          setPositions({ changes: fresh.changesCursor, units: fresh.unitsCursor });
          historyNavigation?.refresh(fresh.changesCursor, fresh.unitsCursor);
        }
        setSession((current) => (fresh.session.revision >= current.revision ? fresh.session : current));
        setMeasuresUnavailable(false);
        setReadDenied(false);
        setAlert(null);
        return fresh;
      } else {
        setReadDenied(true);
        setAlert(m.library_progress_refused());
      }
    } catch (error) {
      if (!isLatest()) return;
      if (isNotFound(error) || isPlatformClosedError(error)) {
        setReadDenied(true);
        setAlert(m.library_progress_refused());
      } else {
        setSession((current) => ({ ...current, subject: null, versionSubject: null, recordingState: 'unavailable' }));
        setAlert(m.library_progress_unavailable());
      }
      if (editingMeasures && !isNotFound(error) && !isPlatformClosedError(error)) setMeasuresUnavailable(true);
      else if (!conflict && !draftOpened && !origin.custody.retry) setEditing(false);
    }
  }

  async function dispatch(intent: CapturedIntent, origin: EditorLifetime) {
    const guard = commandGuards[intent.kind === 'finish' ? intent.data.action : 'record'];
    if (
      !isCurrent(origin) ||
      (guard && !guard.isCurrent()) ||
      (originating && !guard && !originating.isCurrent(true)) ||
      origin.custody.conflict ||
      origin.custody.flight
    )
      return;
    const headers = guard ? guard.headers() : csrfHeaders();
    if (!headers) return;
    origin.custody.retry ??= freezeCapturedIntent(intent);
    const captured = origin.custody.retry;
    const credential = (origin.custody.credential ??= Object.freeze(Object.fromEntries(new Headers(headers))));
    if (
      captured.kind !== intent.kind ||
      (captured.kind === 'finish' && intent.kind === 'finish' && captured.data.action !== intent.data.action)
    )
      return;
    setAlert(null);
    setBusy(true);
    const flight = {};
    origin.custody.flight = flight;
    const currentAttempt = () => isCurrent(origin) && origin.custody.flight === flight && (!guard || guard.isCurrent());
    origin.history = null;
    try {
      const result =
        captured.kind === 'finish'
          ? await finishProgressSession({ data: captured.data, headers: credential })
          : await recordProgressSession({ data: captured.data, headers: credential });
      // Native work may commit after retirement; its completion has no replacement UI authority.
      if (!currentAttempt()) return;
      if (!result.ok) {
        if (result.reason === 'conflict') {
          // Keep the rejected revision until an explicit current read. It must never be resubmitted.
          origin.custody.conflict = true;
        } else if (result.reason !== 'unavailable') {
          delete origin.custody.retry;
          delete origin.custody.credential;
          setKey(crypto.randomUUID());
          setConfirming(null);
          if (result.reason === 'invalid') {
            setNativeField(result.field ?? 'record');
            setReview(null);
            if (!draftOpened) setEditing(false);
          }
        }
        explain(result.reason, captured.kind !== 'finish');
        return;
      }
      if (result.session.id !== captured.data.sessionId) {
        setReadDenied(true);
        return;
      }
      delete origin.custody.retry;
      delete origin.custody.credential;
      setNativeField(null);
      setAcknowledged(result.session.revision);
      setReview(null);
      // Each manual batch button submits one direction. The other textarea is still a draft.
      const pendingUnits =
        (captured.kind === 'add' && !!removeText.trim()) || (captured.kind === 'remove' && !!addText.trim());
      setDraftOpened(pendingUnits);
      setKey(crypto.randomUUID());
      if (captured.kind === 'record') {
        if (captured.data.clear) {
          setAddText('');
          setRemoveText('');
        }
        setAmount('');
        setLocator('');
        setPosition('');
      }
      if (captured.kind === 'add') setAddText('');
      if (captured.kind === 'remove') setRemoveText('');
      if (captured.kind === 'finish') setConfirming(null);
      if (!pendingUnits) draftBaseline.current = null;
      setSession((current) =>
        result.session.revision >= current.revision ? applyProgressSnapshot(current, result.session) : current,
      );
      await refreshHistory(origin);
      if (!currentAttempt()) return;
      setEditing(pendingUnits);
    } catch {
      if (!currentAttempt()) return;
      setAlert(m.library_progress_measures_uncertain());
    } finally {
      // This physical latch belongs to the dispatched command, not an admission render.
      if (origin.custody.flight === flight) delete origin.custody.flight;
      if (isCurrent(origin)) setBusy(false);
    }
  }

  async function onRecord() {
    const origin = lifetime.current;
    if (!canHandle() || !isCurrent(origin) || session.state !== 'active' || !offered) return;
    if (origin.custody.retry) {
      stage(origin.custody.retry);
      return;
    }
    setValidateRecord(true);
    if (session.mode === 'cursor_position') {
      if (progressLocatorIssue(locator) || progressDecimalIssue(position, session.inputRules)) return;
    } else if (progressDecimalIssue(amountInput, session.inputRules)) return;
    const intent =
      session.mode === 'cursor_position' ? { locator, position: position.trim() } : { amount: amountInput };
    const checked = parseRecord(
      session.mode,
      intent,
      { unit: session.unit, state: session.state },
      {
        ...(session.inputRules?.min === undefined ? {} : { minimum: session.inputRules.min }),
        ...(session.inputRules?.max === undefined ? {} : { maximum: session.inputRules.max }),
        ...(session.inputRules?.step === undefined || session.inputRules.step === 'any'
          ? {}
          : {
              precision: progressDecimalPlaces(session.inputRules.step),
            }),
      },
    );
    if (!checked.ok) {
      setNativeField(checked.field);
      return;
    }
    stage({
      kind: 'record',
      data: { sessionId: session.id, revision: session.revision, idempotencyKey: key, ...intent },
    });
  }

  async function onUnits(kind: 'add' | 'remove') {
    const origin = lifetime.current;
    if (!canHandle() || !isCurrent(origin) || origin.custody.flight || session.state !== 'active' || !offered) return;
    if (origin.custody.retry) {
      if (origin.custody.retry.kind === kind) stage(origin.custody.retry);
      return;
    }
    const parsed = parseUnitBatch(kind === 'add' ? addText : removeText);
    if (!parsed.ok) {
      setAlert(parsed.reason === 'limit' ? m.library_progress_batch_limit() : m.library_progress_invalid());
      return;
    }
    stage({
      kind,
      data: {
        sessionId: session.id,
        revision: session.revision,
        idempotencyKey: key,
        ...(kind === 'add' ? { add: parsed.ids } : { remove: parsed.ids }),
      },
    });
  }

  function stage(intent: CapturedIntent, opener?: HTMLButtonElement) {
    const origin = lifetime.current;
    if (!canHandle() || confirming || !isCurrent(origin) || origin.custody.flight) return;
    if (opener) {
      taskOpenerRef.current = opener;
      setEditingMeasures(false);
    }
    setReview(origin.custody.retry ?? freezeCapturedIntent(intent));
    setEditing(true);
  }

  async function reviewLatest() {
    const origin = lifetime.current;
    if (!canHandle() || !isCurrent(origin) || !conflict || origin.custody.flight) return;
    setBusy(true);
    const fresh = await refreshHistory(origin);
    if (!isCurrent(origin)) return;
    setBusy(false);
    if (!fresh) return;
    if (fresh.session.revision < session.revision) {
      setAlert(m.library_progress_measures_stale());
      return;
    }
    delete origin.custody.conflict;
    delete origin.custody.retry;
    delete origin.custody.credential;
    const newKey = crypto.randomUUID();
    setKey(newKey);
    if (confirming) {
      // Reviewing the current occurrence never authorizes finishing its newer revision.
      setConfirming(null);
      return;
    }
    if (
      review &&
      review.kind !== 'finish' &&
      (!draftOpened || !acceptsProgressCorrection(fresh.session, review.data.measureId, review.data.clear))
    ) {
      // History, clear and newly unsupported proposals have no editable form to fall back to.
      setReview(
        freezeCapturedIntent({
          ...review,
          data: { ...review.data, revision: fresh.session.revision, idempotencyKey: newKey },
        }),
      );
    } else setReview(null);
  }

  function beginFinish(action: ProgressFinishInput['action']) {
    if (!canHandle() || pendingCommand || editing || !(commandGuards[action]?.isCurrent() ?? true)) return;
    setAlert(null);
    setConfirming({ sessionId: session.id, action, revision: session.revision, idempotencyKey: key });
  }

  function confirmFinish(data: ProgressFinishInput) {
    const origin = lifetime.current;
    if (!canHandle() || !isCurrent(origin) || conflict || busy) return;
    if (!origin.custody.retry && (data.revision !== session.revision || session.state !== 'active')) {
      setAlert(m.library_progress_measures_stale());
      setConfirming(null);
      return;
    }
    void dispatch({ kind: 'finish', data }, origin);
  }

  if (readDenied) {
    return (
      <article className="max-w-4xl space-y-6">
        <PageHeading>{m.library_progress_heading()}</PageHeading>
        <p role="alert">{m.library_progress_refused()}</p>
        <Button
          className="ui-control"
          variant="outline"
          onClick={() => {
            if (canHandle()) void refreshHistory();
          }}
        >
          {m.library_progress_retry()}
        </Button>
      </article>
    );
  }

  const locatorIssue = validateRecord ? progressLocatorIssue(locator) : null;
  const ratio = rowRatio([session.subject, session.versionSubjectId ? session.versionSubject : session.subject]);
  const progress = progressRecord(session, getLocale());
  const currentAmount = scalarRecordingValue(session, session.amount, getLocale());
  const amountInput = measureInput(amount, session.dimension);
  const resultingAmount = scalarRecordingValue(session, amountInput, getLocale());
  const sessionTotal = scalarRecordingValue(session, session.total, getLocale());
  const multi = editing && editingMeasures;
  const checklist = (
    <EpisodeChecklistVisit
      binding={bindFromDetail({
        viewer: originating?.viewer ?? null,
        locale: getLocale(),
        subjectId: session.subjectId,
        sessionId: session.id,
        revision: session.revision,
      })}
      credential={() => commandGuards.record?.headers() ?? csrfHeaders()}
      isCurrent={() => readerIsCurrent() && (commandGuards.record?.isCurrent() ?? true)}
      onRevision={(revision) => {
        if (!canHandle()) return;
        setSession((current) => (revision > current.revision ? { ...current, revision } : current));
      }}
      sender={async ({ sessionId, credential, key, revision, intent }) =>
        recordCanonicalEpisodes({
          data: { sessionId, revision, key, intent },
          headers: credential,
        })
      }
      load={async (page) => {
        const loaded = await loadCanonicalEpisodeChecklist({
          data: {
            ...page,
            sessionId: session.id,
            subjectId: session.subjectId,
            revision: session.revision,
            locale: getLocale(),
            viewer: originating?.viewer ?? null,
          },
          headers: commandGuards.record?.headers() ?? csrfHeaders(),
        });
        return loaded.visit;
      }}
      inspect={async (ids) =>
        inspectCanonicalEpisodes({
          data: { sessionId: session.id, ids },
          headers: commandGuards.record?.headers() ?? csrfHeaders(),
        })
      }
      continueRetained={async (cursor) =>
        continueCanonicalEpisodes({
          data: { sessionId: session.id, ...(cursor ? { cursor } : {}) },
          headers: commandGuards.record?.headers() ?? csrfHeaders(),
        })
      }
      embedded
    />
  );
  const target = (
    <div className="space-y-1">
      <p className="text-lg font-medium break-words">
        {session.subject ? (
          <LibraryTitle label={session.subject.label} locale={getLocale()} />
        ) : (
          m.library_subject_unavailable()
        )}
      </p>
      {session.versionSubjectId && (session.subject || session.versionSubject) ? (
        <p className="text-sm text-muted-foreground">
          {session.versionSubject ? (
            <LibraryTitle label={session.versionSubject.label} locale={getLocale()} />
          ) : (
            m.library_subject_unavailable()
          )}
        </p>
      ) : null}
    </div>
  );
  const recordForm = (
    <Exposure operation="progress_session.record">
      <section aria-labelledby="record-progress-heading" className="space-y-4">
        <h2 id="record-progress-heading" className={multi ? 'sr-only' : 'text-xl font-semibold'}>
          {m.library_progress_record_heading()}
        </h2>
        {!review ? target : null}
        {acknowledged !== null && !review && session.mode === 'completed_units' ? (
          <p role="status">{m.library_progress_saved_revision({ revision: acknowledged })}</p>
        ) : null}
        {!multi ? (
          <p className="text-sm">
            {m.library_progress_unit()}: {session.unitLabel || m.library_progress_unit_unspecified()}
          </p>
        ) : null}
        {session.mode === 'completed_units' || session.mode === 'cursor_position' ? (
          <p className="text-sm text-muted-foreground">{m.library_progress_structure_unverified()}</p>
        ) : null}
        {!multi ? <ProgressRecordingMeaning session={session} /> : null}
        {nativeField ? (
          <p role="alert">{m.library_journal_native_refusal({ field: progressFieldLabel(nativeField) })}</p>
        ) : null}
        {session.state !== 'active' ? <p className="text-muted-foreground">{stateLabel(session.state)}</p> : null}
        {session.state === 'active' && multi ? (
          <IndependentMeasuresVisit
            session={session}
            credential={() => (commandGuards.record ? commandGuards.record.headers() : csrfHeaders())}
            isCurrent={() => readerIsCurrent() && (commandGuards.record?.isCurrent() ?? true)}
            onAcknowledged={(snapshot) => {
              if (!canHandle()) return;
              setSession((current) =>
                snapshot.revision >= current.revision ? mergeIndependentSnapshot(current, snapshot) : current,
              );
              void refreshHistory();
            }}
            onRefresh={() => refreshHistory()}
            unavailable={measuresUnavailable}
          />
        ) : null}
        {!multi &&
        offered &&
        session.state === 'active' &&
        session.mode !== 'completed_units' &&
        !sessionHasIndependentMeasures(session) ? (
          <form
            className="space-y-4 border-t border-border pt-4"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void onRecord();
            }}
          >
            {session.mode === 'scalar_amount' ? (
              <div className="space-y-3">
                <p className="text-sm">
                  {m.library_progress_current_total({ value: currentAmount ?? m.library_progress_unrecorded() })}
                </p>
                <div className="space-y-1">
                  <label htmlFor={amountId} className="text-sm font-medium">
                    {m.library_progress_amount()}
                  </label>
                  <ProgressDecimalInput
                    id={amountId}
                    dimension={session.dimension}
                    rules={session.inputRules}
                    issue={validateRecord ? progressDecimalIssue(amountInput, session.inputRules) : null}
                    required
                    aria-describedby={amountHint}
                    value={amount}
                    onChange={(event) => editRecord(() => setAmount(event.target.value))}
                  />
                </div>
                <p id={amountHint} className="text-sm text-muted-foreground">
                  {m.library_progress_replace_total()}
                </p>
                <p role="status" className="text-sm font-medium">
                  {resultingAmount === null
                    ? m.library_progress_total_preview_empty()
                    : m.library_progress_resulting_total({ value: resultingAmount })}
                </p>
                {!review && (
                  <ReaderPositionFile
                    session={session}
                    disabled={busy || pendingCommand || draftDirty}
                    stage={(changes) => {
                      const change = changes[0];
                      if (
                        change &&
                        change.revision === session.revision &&
                        change.measureId === session.unit &&
                        !draftDirty
                      )
                        editRecord(() => setAmount(measureText(change.amount, session.dimension)));
                    }}
                  />
                )}
                {sessionTotal !== null ? (
                  <p className="text-sm text-muted-foreground">
                    {m.library_progress_session_total({ value: sessionTotal })}
                  </p>
                ) : null}
              </div>
            ) : (
              <>
                <div className="space-y-1">
                  <label htmlFor={locatorId} className="text-sm font-medium">
                    {m.library_progress_locator()}
                  </label>
                  <Input
                    id={locatorId}
                    value={locator}
                    required
                    aria-invalid={locatorIssue ? true : undefined}
                    aria-describedby={locatorIssue ? locatorError : undefined}
                    onChange={(event) => editRecord(() => setLocator(event.target.value))}
                  />
                  <ProgressInputError id={locatorError} issue={locatorIssue} />
                </div>
                <div className="space-y-1">
                  <label htmlFor={positionId} className="text-sm font-medium">
                    {m.library_progress_position()}
                  </label>
                  <ProgressDecimalInput
                    id={positionId}
                    rules={session.inputRules}
                    issue={validateRecord ? progressDecimalIssue(position, session.inputRules) : null}
                    required
                    value={position}
                    onChange={(event) => editRecord(() => setPosition(event.target.value))}
                  />
                </div>
              </>
            )}
            <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
              <Button className="ui-control" type="submit">
                {m.library_progress_record()}
              </Button>
              {session.mode === 'cursor_position' ? (
                <p className="text-sm text-muted-foreground">{m.library_progress_cursor_meaning()}</p>
              ) : null}
            </div>
          </form>
        ) : null}
        {offered && session.state === 'active' && session.mode === 'completed_units' ? (
          <div className="space-y-4">
            <p id={unitsHint} className="text-sm text-muted-foreground">
              {m.library_progress_batch_limit()}
            </p>
            <div className="space-y-2">
              <label htmlFor={addId} className="text-sm font-medium">
                {m.library_progress_add_units()}
              </label>
              <Textarea
                id={addId}
                aria-describedby={unitsHint}
                value={addText}
                onChange={(event) => editRecord(() => setAddText(event.target.value))}
              />
              <Button className="ui-control" variant="outline" onClick={() => void onUnits('add')}>
                {m.library_progress_add_units()}
              </Button>
            </div>
            <div className="space-y-2">
              <label htmlFor={removeId} className="text-sm font-medium">
                {m.library_progress_remove_units()}
              </label>
              <Textarea
                id={removeId}
                aria-describedby={unitsHint}
                value={removeText}
                onChange={(event) => editRecord(() => setRemoveText(event.target.value))}
              />
              <Button className="ui-control" variant="outline" onClick={() => void onUnits('remove')}>
                {m.library_progress_remove_units()}
              </Button>
            </div>
          </div>
        ) : null}
        {session.state !== 'active' ? (
          <p>
            <a
              href={`/${getLocale()}/library/progress?subjectId=${encodeURIComponent(session.subjectId)}`}
              className="text-primary underline-offset-4 hover:underline"
            >
              {m.library_progress_restart()}
            </a>
          </p>
        ) : null}
      </section>
    </Exposure>
  );

  const proposal = review && review.kind !== 'finish' ? review.data : null;
  const retrying = !!retained && !busy && !conflict;
  const clearAllMeasures =
    proposal?.clear && proposal.measureId === undefined && sessionHasIndependentMeasures(session);
  const measure =
    proposal?.measureId === undefined
      ? session
      : (session.measures?.find((item) => item.unit === proposal.measureId) ??
        (proposal.measureId === session.unit ? session : undefined));
  const reviewAllowed = proposal && acceptsProgressCorrection(session, proposal.measureId, proposal.clear);
  const saved =
    measure && session.mode === 'scalar_amount'
      ? measure.amount === null
        ? m.library_progress_unrecorded()
        : measureText(measure.amount, measure.dimension)
      : progress.text;
  const editorContent = (
    <>
      {review && review.kind !== 'finish' ? (
        <section className="mt-5 space-y-4">
          <ProgressCorrectionReview
            data={review.data}
            dimension={measure?.dimension}
            measureLabel={historyMeasureLabel(session, review.data.measureId)}
            busy={busy}
            retry={retrying}
            allowed={!!reviewAllowed}
            savedAmount={measure && !conflict && !retrying ? saved : undefined}
            conflict={conflict}
            onConfirm={() => {
              const origin = lifetime.current;
              if (canHandle() && isCurrent(origin)) void dispatch(review, origin);
            }}
            onCancel={() =>
              edit(() => {
                if (lifetime.current?.custody.retry || lifetime.current?.custody.flight) return;
                setReview(null);
                setAlert(null);
                if (!draftOpened) setEditing(false);
              })
            }
            onReload={() => void reviewLatest()}
          >
            {target}
            {clearAllMeasures && !conflict && !retrying ? (
              <IndependentMeasuresReadout measures={projectIndependentMeasures(session)} revision={session.revision} />
            ) : !clearAllMeasures && review.data.measureId === undefined && session.unitLabel ? (
              <p>
                {m.library_progress_unit()}: {session.unitLabel}
              </p>
            ) : null}
            {measure && !clearAllMeasures && !conflict && !retrying && review.data.amount === undefined ? (
              <p className="text-sm text-muted-foreground whitespace-pre-wrap">
                {m.library_progress_current_total({ value: saved })}
                {session.mode === 'cursor_position' && session.locator ? (
                  <span className="block">{session.locator}</span>
                ) : null}
              </p>
            ) : null}
            {!retrying && !reviewAllowed && !conflict ? (
              <p role="status">
                {session.state !== 'active' ? stateLabel(session.state) : m.library_progress_no_longer_offered()}
              </p>
            ) : null}
          </ProgressCorrectionReview>
        </section>
      ) : null}
      {!review && draftOpened && session.recordingState === 'unavailable' && !multi ? (
        <Button
          className="ui-control"
          variant="outline"
          onClick={() => {
            if (canHandle()) void refreshHistory();
          }}
        >
          {m.library_progress_retry()}
        </Button>
      ) : null}
      {draftOpened || (!review && offered) ? (
        <fieldset disabled={busy || pendingCommand || review !== null} className="min-w-0">
          {recordForm}
        </fieldset>
      ) : null}
      {returnContext && !multi ? (
        <Link
          to="/library/progress"
          search={returnContext.indexSearch}
          state={(previous) =>
            ({ ...previous, ...progressIndexSelectionLocationState(returnContext, session.startedAt) }) as never
          }
          className={returnLink}
        >
          {m.library_progress_return_to_progress()}
        </Link>
      ) : null}
    </>
  );

  const identity = (
    <div className="flex min-w-0 items-start gap-4 sm:gap-6">
      <div className="w-[4.5rem] shrink-0 sm:w-28">
        <SubjectCover subject={session.subject} ratio={ratio} size="fill" priority />
      </div>
      <div className="min-w-0 flex-1 space-y-2">
        <div className="space-y-1">
          <p className="text-2xl font-semibold tracking-tight [overflow-wrap:anywhere] sm:text-3xl">
            {session.subject ? (
              <Link
                to={
                  subjectHref(
                    { id: session.subject.id, label: displayLibraryTitle(session.subject.label, getLocale()).text },
                    getLocale(),
                  ).to
                }
                params={
                  subjectHref(
                    { id: session.subject.id, label: displayLibraryTitle(session.subject.label, getLocale()).text },
                    getLocale(),
                  ).params
                }
                className="underline-offset-4 hover:underline"
              >
                <LibraryTitle label={session.subject.label} locale={getLocale()} />
              </Link>
            ) : (
              m.library_subject_unavailable()
            )}
          </p>
          <MetaLine
            items={[
              session.subject?.typeLabel,
              session.subject?.type === 'schema:Movie' ? (
                <ResourceIdentifier value={session.subjectId} label={m.library_progress_subject()} />
              ) : null,
              <span>
                {session.subject?.type === 'schema:Movie'
                  ? m.library_diary_recorded_start()
                  : m.library_progress_started()}
                : <time dateTime={session.startedAt}>{fullDateTime(session.startedAt, getLocale())}</time>
              </span>,
            ]}
          />
          {session.versionSubjectId ? (
            <div className="flex min-w-0 flex-wrap gap-x-2 text-sm">
              {!sessionHasIndependentMeasures(session) ? (
                <p className="text-muted-foreground">
                  {session.subject?.type === 'schema:Movie'
                    ? m.library_diary_film_edition()
                    : m.library_progress_version()}
                </p>
              ) : null}
              {session.versionSubject ? (
                <Link
                  to={
                    subjectHref(
                      {
                        id: session.versionSubject.id,
                        label: displayLibraryTitle(session.versionSubject.label, getLocale()).text,
                      },
                      getLocale(),
                    ).to
                  }
                  params={
                    subjectHref(
                      {
                        id: session.versionSubject.id,
                        label: displayLibraryTitle(session.versionSubject.label, getLocale()).text,
                      },
                      getLocale(),
                    ).params
                  }
                  className="font-medium underline-offset-4 hover:underline"
                >
                  <LibraryTitle label={session.versionSubject.label} locale={getLocale()} />
                </Link>
              ) : (
                <p>{m.library_subject_unavailable()}</p>
              )}
            </div>
          ) : null}
        </div>
        <p data-progress-state={session.state} className="text-sm font-semibold">
          {stateLabel(session.state)}
        </p>
        {!sessionHasIndependentMeasures(session) &&
        !(
          session.subject?.type === 'schema:Movie' &&
          session.mode === 'scalar_amount' &&
          session.amount === null &&
          session.total === null
        ) ? (
          <ProgressRow
            value={session.meaning !== 'known' || progress.percent == null ? null : progress.percent / 100}
            label={progress.text}
          />
        ) : null}
        {session.meaning !== 'known' ? (
          <p role="status" className="text-sm text-muted-foreground">
            {session.meaning === 'unknown' ? m.library_progress_meaning_unknown() : m.library_history_unavailable()}
          </p>
        ) : null}
        {session.mode === 'completed_units' || session.mode === 'cursor_position' ? (
          <p id={structureHint} className="text-sm text-muted-foreground">
            {m.library_progress_structure_unverified()}
          </p>
        ) : null}
        {session.mode === 'cursor_position' && session.position !== null && session.locator ? (
          <dl className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
            <div className="space-y-1">
              <dt className="text-muted-foreground">{m.library_progress_locator()}</dt>
              <dd className="whitespace-pre-wrap [overflow-wrap:anywhere]">{session.locator}</dd>
            </div>
          </dl>
        ) : null}
        {session.meaning !== 'known' ? (
          <ResourceDetails label={m.library_progress_details()} className="text-sm">
            <dl className="grid min-w-0 grid-cols-2 gap-3">
              <div>
                <dt>{m.library_progress_mode()}</dt>
                <dd>
                  <code>{session.mode}</code>
                </dd>
              </div>
              <div>
                <dt>{m.library_progress_unit()}</dt>
                <dd>
                  <code className="whitespace-pre-wrap">{session.unit}</code>
                </dd>
              </div>
            </dl>
          </ResourceDetails>
        ) : null}
        {session.total && session.mode === 'scalar_amount' && session.amount === null ? (
          <p className="text-sm text-muted-foreground">
            {m.library_progress_total()}: {session.total}
          </p>
        ) : null}
      </div>
    </div>
  );

  const taskStatus = (
    <>
      {sessionHasIndependentMeasures(session) ? (
        <IndependentMeasuresReadout measures={projectIndependentMeasures(session)} revision={session.revision} />
      ) : null}
      {unsupported || session.recordingState === 'unsupported' ? (
        <p role="status">{m.library_progress_no_longer_offered()}</p>
      ) : session.recordingState !== 'supported' && !retained ? (
        <div className="space-y-2">
          <p role="status">{m.library_progress_recording_unavailable()}</p>
          <Button
            className="ui-control"
            variant="outline"
            onClick={() => {
              if (canHandle()) void refreshHistory();
            }}
          >
            {m.library_progress_retry()}
          </Button>
        </div>
      ) : null}
      {acknowledged !== null && !retained ? (
        <p role="status">{m.library_progress_saved_revision({ revision: acknowledged })}</p>
      ) : null}
      {alert && !editing ? <p role="alert">{alert}</p> : null}
    </>
  );

  const book = bookSessionSubject(session);
  const taskActions = confirming ? (
    <Exposure operation={confirming.action === 'complete' ? 'progress_session.complete' : 'progress_session.abandon'}>
      {retrying ? (
        <span className="font-medium">
          {confirming.action === 'complete' ? completionLabel(session) : m.library_progress_abandon()}
        </span>
      ) : null}
      {conflict ? (
        <Button className="ui-control" disabled={busy} onClick={() => void reviewLatest()}>
          {m.library_progress_finish_recovery_review()}
        </Button>
      ) : (
        <Button
          className={book ? 'ui-control h-auto whitespace-normal' : 'ui-control'}
          disabled={busy}
          onClick={() => confirmFinish(confirming)}
        >
          {retrying
            ? m.library_progress_measures_retry()
            : confirming.action === 'complete'
              ? completionLabel(session, true)
              : m.library_progress_confirm_abandon()}
        </Button>
      )}
      {!retrying && !conflict ? (
        <Button
          className="ui-control"
          variant="outline"
          disabled={busy}
          onClick={() =>
            edit(() => {
              setConfirming(null);
              setAlert(null);
            })
          }
        >
          {m.library_progress_cancel()}
        </Button>
      ) : null}
    </Exposure>
  ) : (
    <>
      <SessionChapter session={session} originating={originating} />
      {session.state === 'active' ? (
        <>
          {offered || sessionHasIndependentMeasures(session) ? (
            <Exposure operation="progress_session.record">
              <Button className="ui-control" onClick={(event) => openUpdate(event.currentTarget)}>
                {m.library_progress_update()}
              </Button>
            </Exposure>
          ) : null}
          {completeAllowed && book && !pendingCommand && !editing && !conflict && (
            <ProgressReadingAction
              subject={book}
              session={session}
              current={() => readerIsCurrent() && (commandGuards.complete?.isCurrent() ?? true)}
              refresh={() => void refreshHistory()}
            />
          )}
          {completeAllowed ? (
            <Button
              className={book ? 'ui-control h-auto whitespace-normal' : 'ui-control'}
              variant="outline"
              onClick={() => beginFinish('complete')}
            >
              {completionLabel(session)}
            </Button>
          ) : null}
          {abandonAllowed ? (
            <Button className="ui-control" variant="outline" onClick={() => beginFinish('abandon')}>
              {m.library_progress_abandon()}
            </Button>
          ) : null}
          {!sessionHasIndependentMeasures(session) ? (
            <Exposure operation="progress_session.record">
              <Button
                className="ui-control"
                variant="outline"
                onClick={(event) =>
                  stage(
                    {
                      kind: 'record',
                      data: { sessionId: session.id, revision: session.revision, idempotencyKey: key, clear: true },
                    },
                    event.currentTarget,
                  )
                }
              >
                {m.library_progress_clear()}
              </Button>
            </Exposure>
          ) : null}
        </>
      ) : (
        <Exposure operation="progress_session.record">
          <Button
            className="ui-control"
            variant="outline"
            onClick={(event) =>
              stage(
                {
                  kind: 'record',
                  data: { sessionId: session.id, revision: session.revision, idempotencyKey: key, clear: true },
                },
                event.currentTarget,
              )
            }
          >
            {m.library_progress_clear()}
          </Button>
        </Exposure>
      )}
    </>
  );

  const secondary = (
    <>
      {/* Canonical episodes belong to the session's original primary unit, independent of the scalar editor. */}
      {session.unit === 'episode' && session.state === 'active' ? (
        <Exposure operation="progress_session.record">
          <details
            onToggle={(event) => {
              if (event.currentTarget.open) setEpisodesOpened(true);
            }}
          >
            <LibraryDisclosureSummary className="text-base font-semibold">
              {m.library_progress_episodes_heading()}
            </LibraryDisclosureSummary>
            {episodesOpened ? checklist : null}
          </details>
        </Exposure>
      ) : null}
      <PrivateOccurrenceControls
        refreshOccurrence={async (reopenedRevision) => {
          // The mounted reader owns this observation. Invalidating the route alone cannot
          // replace its session, and replacing the whole visit would discard private drafts.
          if (reopenedRevision !== undefined) {
            setSession((current) =>
              current.id === session.id && current.revision < reopenedRevision
                ? { ...current, revision: reopenedRevision, state: 'active', completedAt: null }
                : current,
            );
          }
          await refreshHistory();
        }}
        session={session}
        isCurrent={readerIsCurrent}
        lifetime={originating?.lifetime ?? originating}
      />
      {session.meaning === 'known' || session.inputRules || session.measures?.length ? (
        <ProgressRecordingMeaning session={session} />
      ) : null}
    </>
  );

  const changes = (
    <section role="region" aria-labelledby={changesHeading} className="space-y-3">
      <h2 id={changesHeading} data-progress-history-heading="changes" tabIndex={-1} className="text-xl font-semibold">
        {m.library_progress_changes()}
      </h2>
      {session.changes.length ? (
        <ol key={JSON.stringify([session.id, positions.changes])} className="divide-y">
          {session.changes.map((change, occurrence) => {
            const record = progressHistoryRecord(session, change);
            return (
              <ContentItem
                key={change.id}
                headingLevel={3}
                title={
                  change.action
                    ? stateLabel(change.action === 'complete' ? 'completed' : 'abandoned')
                    : m.library_progress_change_recorded()
                }
                metadata={<RelativeTime value={change.createdAt} />}
                preview={
                  <>
                    {progressHistoryPreview(session, change, occurrence + 1)}
                    {record ? (
                      <Exposure operation="progress_session.record">
                        <Button
                          className="ui-control-sm"
                          size="sm"
                          variant="outline"
                          disabled={busy || pendingCommand || !!confirming}
                          onClick={(event) =>
                            stage(
                              {
                                kind: 'record',
                                data: {
                                  sessionId: session.id,
                                  revision: session.revision,
                                  idempotencyKey: key,
                                  ...record,
                                },
                              },
                              event.currentTarget,
                            )
                          }
                        >
                          {m.library_progress_review()}
                        </Button>
                      </Exposure>
                    ) : null}
                  </>
                }
              />
            );
          })}
        </ol>
      ) : (
        <ResultEmptyState
          locale={getLocale()}
          title={
            positions.changes || session.changesNext
              ? m.library_progress_history_reader_changes_page_empty()
              : m.library_progress_changes_empty()
          }
        />
      )}
      <ProgressHistoryControls
        section="changes"
        cursor={positions.changes}
        next={session.changesNext}
        id={session.id}
        originating={originating}
        search={{
          ...(logsCursor ? { logs: logsCursor } : {}),
          ...(positions.units ? { units: positions.units } : {}),
        }}
      />
    </section>
  );

  const units = (
    <section
      role="region"
      aria-labelledby={unitsHeading}
      aria-describedby={session.mode === 'completed_units' ? structureHint : undefined}
      className="space-y-3"
    >
      <h2 id={unitsHeading} data-progress-history-heading="units" tabIndex={-1} className="text-xl font-semibold">
        {m.library_progress_units()}
      </h2>
      {session.units.length ? (
        <ul
          // Native unit rows have no IDs. Scope occurrence identity to this exact ordered page,
          // so an open disclosure cannot migrate to another record after page replacement.
          key={JSON.stringify([session.id, positions.units, session.units])}
          className="space-y-3"
        >
          {session.units.map((unit, occurrence) => (
            <li key={occurrence} className="min-w-0 py-2">
              <ProgressHistoryUnit value={unit} occurrence={occurrence + 1} />
            </li>
          ))}
        </ul>
      ) : (
        <ResultEmptyState
          locale={getLocale()}
          title={
            positions.units || session.unitsNext
              ? m.library_progress_history_reader_units_page_empty()
              : m.library_progress_units_empty()
          }
        />
      )}
      <ProgressHistoryControls
        section="units"
        cursor={positions.units}
        next={session.unitsNext}
        id={session.id}
        originating={originating}
        search={{
          ...(logsCursor ? { logs: logsCursor } : {}),
          ...(positions.changes ? { changes: positions.changes } : {}),
        }}
      />
    </section>
  );

  return (
    <ProgressSessionWorkspace
      identity={identity}
      returnControls={
        <ProgressSessionReturnControls session={session} returnContext={returnContext} originating={originating} />
      }
      taskHeading={m.library_progress_discovery_actions()}
      taskStatus={taskStatus}
      taskActions={taskActions}
      secondary={secondary}
      changes={changes}
      units={
        session.mode === 'completed_units' ||
        session.units.length ||
        session.completedUnitCount ||
        positions.units ||
        session.unitsNext
          ? units
          : null
      }
      logs={children}
      editor={editorContent}
      editing={editing}
      phone={phone}
      alert={alert}
      idempotencyKey={key}
      taskOpenerRef={taskOpenerRef}
      onEditorOpenChange={(value) => (value ? edit(() => setEditing(true)) : closeUpdate())}
    />
  );
}

function progressFieldLabel(field: string): string {
  if (field === 'amount') return m.library_progress_amount();
  if (field === 'locator') return m.library_progress_locator();
  if (field === 'position') return m.library_progress_position();
  if (field === 'measureId' || field === 'unit') return m.library_progress_unit();
  if (field === 'add' || field === 'remove') return m.library_progress_units();
  return m.library_progress_record_heading();
}

/** Explain only the facts supplied for this occurrence, without inventing profile choices or conversions. */
function ProgressRecordingMeaning({ session }: { session: ProgressSessionView }) {
  const measures =
    session.mode === 'scalar_amount' && session.measures?.length
      ? session.measures
      : [{ unit: session.unit, unitLabel: session.unitLabel, inputRules: session.inputRules }];
  const meaning =
    session.mode === 'scalar_amount'
      ? m.library_progress_scalar_meaning()
      : session.mode === 'cursor_position'
        ? m.library_progress_cursor_meaning()
        : m.library_progress_units_meaning();
  return (
    <ResourceDetails label={m.library_progress_profile_rules()} className="text-sm">
      <p>
        {m.library_progress_mode()}: <code className="break-all">{session.mode}</code>
        {measures.some((measure) => measure.unit === session.unit) ? null : (
          <span>
            {' · '}
            {m.library_progress_unit()}:{' '}
            <ResourceIdentifier full label={m.library_insights_unit_id()} value={session.unit} />
          </span>
        )}
      </p>
      <p>{meaning}</p>
      {session.mode === 'scalar_amount' && measures.length > 1 ? (
        <p className="text-sm">{m.library_progress_independent_meaning()}</p>
      ) : null}
      <ul className="space-y-4">
        {measures.map((measure) => (
          <li key={measure.unit} className="space-y-2">
            <p className="flex min-w-0 flex-wrap items-center gap-x-2 font-medium">
              {measure.unitLabel !== measure.unit ? (
                <bdi>{measure.unitLabel || m.library_progress_unit_unspecified()}</bdi>
              ) : null}
              <ResourceIdentifier full label={m.library_insights_unit_id()} value={measure.unit} />
            </p>
            {measure.inputRules ? (
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                {measure.inputRules.min !== undefined ? (
                  <div>
                    <dt className="text-muted-foreground">{m.library_progress_minimum()}</dt>
                    <dd>{measure.inputRules.min}</dd>
                  </div>
                ) : null}
                {measure.inputRules.max !== undefined ? (
                  <div>
                    <dt className="text-muted-foreground">{m.library_progress_maximum()}</dt>
                    <dd>{measure.inputRules.max}</dd>
                  </div>
                ) : null}
                <div>
                  <dt className="text-muted-foreground">{m.library_progress_precision()}</dt>
                  <dd>
                    {measure.inputRules.step === 'any'
                      ? m.library_progress_precision_any()
                      : m.library_progress_precision_digits({ digits: progressDecimalPlaces(measure.inputRules.step) })}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">{m.library_progress_total_policy()}</dt>
                  <dd>
                    {measure.inputRules.total === 'required'
                      ? m.library_progress_total_required()
                      : measure.inputRules.total === 'forbidden'
                        ? m.library_progress_total_forbidden()
                        : m.library_progress_total_optional()}
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="text-sm text-muted-foreground">{m.library_progress_recording_unavailable()}</p>
            )}
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted-foreground">{m.library_progress_completion_explicit()}</p>
    </ResourceDetails>
  );
}
