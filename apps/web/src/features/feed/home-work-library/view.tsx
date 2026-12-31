import { StarIcon } from 'lucide-react';
import { CatalogueLibrarySignedIn, WorkLibraryAction } from './action';
import { displayRating } from '../../../ratings/question-contract';
import { PersonalRating } from '../../../shell/reader-facts';
import { createContext, useContext, useMemo, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { browserObservation } from '../../../reader/lifetime/index';
import { createHomeWorkLibraryAdmission } from './admission';
import {
  homeWorkLibraryRows,
  homeRatingScale,
  isValidProjection,
  sameHomeWorkLibraryScope,
  homeWorkLibraryFeedProjection,
  type HomeNativePersonalPage,
  type HomeWorkLibraryLease,
  type HomeWorkLibraryProjection,
  type HomeWorkLibraryScope,
} from './contract';

type HomeWorkLibraryContextValue = { row?: ReturnType<typeof homeWorkLibraryRows>; signedIn: boolean };
const HomeWorkLibraryContext = createContext<HomeWorkLibraryContextValue>({ signedIn: false });
const subscribeNothing = () => () => {};
const snapshotNothing = () => 0;
const readerNothing = () => undefined;

export function HomeWorkLibraryProvider({
  expectedScope,
  projection: explicitProjection,
  personal,
  feedLease,
  signedIn,
  enabled,
  children,
}: {
  expectedScope: HomeWorkLibraryScope;
  projection?: HomeWorkLibraryProjection;
  /** The installed feed page's personal facts, admitted only under this window's lease. */
  personal?: HomeNativePersonalPage;
  feedLease?: HomeWorkLibraryLease;
  signedIn: boolean;
  enabled: boolean;
  children: ReactNode;
}) {
  const derivedProjection = useMemo(
    () =>
      personal && feedLease && expectedScope.reader
        ? homeWorkLibraryFeedProjection({ native: personal, scope: expectedScope, lease: feedLease })
        : undefined,
    [personal, feedLease, expectedScope],
  );
  const projection = explicitProjection ?? derivedProjection;
  const hydrated = useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false,
  );
  const lease = projection?.lease;
  const client = useContext(QueryClientContext);
  const observation = useMemo(() => (client ? browserObservation(client) : undefined), [client]);
  const reading = useSyncExternalStore(
    observation?.subscribe ?? subscribeNothing,
    observation?.getSnapshot ?? readerNothing,
    observation?.getServerSnapshot ?? readerNothing,
  );
  const sourceKey = projection
    ? JSON.stringify([
        projection.scope.reader,
        projection.scope.credentialEpoch,
        projection.scope.source,
        projection.scope.observation,
        projection.scope.locale,
        projection.scope.route,
      ])
    : undefined;
  const admissions = useMemo(
    () => new WeakMap<NonNullable<typeof lease>, Map<string, ReturnType<typeof createHomeWorkLibraryAdmission>>>(),
    [observation],
  );
  const admission = useMemo(() => {
    if (!projection || sourceKey === undefined) return;
    let scopes = admissions.get(projection.lease);
    if (!scopes) {
      scopes = new Map();
      admissions.set(projection.lease, scopes);
    }
    let retained = scopes.get(sourceKey);
    if (!retained) {
      retained = createHomeWorkLibraryAdmission(projection, observation);
      scopes.set(sourceKey, retained);
    }
    return retained;
  }, [admissions, lease, sourceKey]);
  const previousAdmission = useRef(admission);
  if (previousAdmission.current !== admission) previousAdmission.current?.retire();
  previousAdmission.current = admission;
  if (
    hydrated &&
    projection &&
    (!enabled ||
      !signedIn ||
      !sameHomeWorkLibraryScope(expectedScope, projection.scope) ||
      !projection.lease.isCurrent())
  )
    admission?.retire();
  const subscribe = useMemo(
    () => (admission ? (listener: () => void) => admission.lease.subscribe(listener) : subscribeNothing),
    [admission],
  );
  const snapshot = useMemo(() => (lease ? () => lease.snapshot() : snapshotNothing), [lease]);
  const revision = useSyncExternalStore(subscribe, snapshot, snapshotNothing);
  const row =
    hydrated &&
    enabled &&
    signedIn &&
    projection &&
    admission?.lease.isCurrent() &&
    (!client || reading?.state === 'signed-in') &&
    revision >= 0 &&
    projection.lease.isCurrent() &&
    sameHomeWorkLibraryScope(expectedScope, projection.scope) &&
    isValidProjection(projection)
      ? homeWorkLibraryRows({ ...projection, lease: admission.lease })
      : undefined;
  return (
    <CatalogueLibrarySignedIn.Provider value={enabled ? signedIn : undefined}>
      <HomeWorkLibraryContext.Provider value={{ ...(row ? { row } : {}), signedIn }}>
        {children}
      </HomeWorkLibraryContext.Provider>
    </CatalogueLibrarySignedIn.Provider>
  );
}

/** An admitted personal score describes this work, independently of bookmark or voting permissions. */
export function HomeWorkRating({ rowKey, subjectId, locale }: { rowKey: string; subjectId: string; locale: string }) {
  const { row } = useContext(HomeWorkLibraryContext);
  const score = row?.(rowKey, subjectId)?.score;
  if (
    score?.state !== 'present' ||
    score.value.kind !== 'ready' ||
    score.value.provisional ||
    score.value.units === null
  )
    return null;
  return (
    <span className="inline-flex items-center gap-1.5 tabular-nums" data-slot="home-work-library-score">
      <StarIcon aria-hidden className="size-3.5 shrink-0" />
      <PersonalRating locale={locale} score={displayRating(score.value.units, homeRatingScale)} />
    </span>
  );
}

/** Catalogue links have no occurrence and cannot borrow a private fact from another row for this work. */
export function HomeWorkLibraryAction({
  rowKey,
  subjectId,
  subjectType,
  href,
  locale,
  signedIn: signedInProp,
  title,
}: {
  rowKey?: string;
  subjectId: string;
  subjectType: string;
  href: string;
  locale: string;
  signedIn?: boolean;
  title: string;
}) {
  const context = useContext(HomeWorkLibraryContext);
  const row = context.row?.(rowKey, subjectId);
  if (
    !row ||
    row.actions.state !== 'current' ||
    !row.actions.allowed.some(
      ({ action, operations }) => action === 'library_entry:update' && operations.includes('library_entry.put'),
    )
  )
    return null;
  const entry =
    row.entry.state === 'present' ? { state: 'present' as const, entryState: row.entry.value.state } : row.entry;
  return (
    <WorkLibraryAction
      signedIn={signedInProp ?? context.signedIn}
      entry={entry}
      subjectType={subjectType}
      href={href}
      locale={locale}
      title={title}
    />
  );
}
