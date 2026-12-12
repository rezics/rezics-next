import { displayRating, PUBLIC_RATING_SCALE } from '../../../ratings/question-contract';
import { AccountActionDialog } from '../../../session/account-action-dialog';
import { createContext, useContext, useMemo, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { pillClass } from '../action-bar';
import { BookmarkIcon, StarIcon } from 'lucide-react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { QueryClientContext } from '@tanstack/react-query';
import { browserObservation } from '../../../session/observation';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { createHomeWorkLibraryAdmission } from './admission';
import {
  homeWorkLibraryRow,
  homeRatingScale,
  isValidProjection,
  sameHomeWorkLibraryScope,
  homeWorkLibraryFeedProjection,
  type HomeNativePersonalPage,
  type HomeWorkLibraryLease,
  type HomeWorkLibraryProjection,
  type HomeWorkLibraryScope,
} from './contract';

type HomeWorkLibraryContextValue = { projection?: HomeWorkLibraryProjection; signedIn: boolean; enabled: boolean };
const HomeWorkLibraryContext = createContext<HomeWorkLibraryContextValue>({ signedIn: false, enabled: false });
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
  const current =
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
      ? { ...projection, lease: admission.lease }
      : undefined;
  return (
    <HomeWorkLibraryContext.Provider value={{ ...(current ? { projection: current } : {}), signedIn, enabled }}>
      {children}
    </HomeWorkLibraryContext.Provider>
  );
}

/** An admitted personal score describes this work, independently of bookmark or voting permissions. */
export function HomeWorkRating({ rowKey, subjectId, locale }: { rowKey: string; subjectId: string; locale: string }) {
  const { projection } = useContext(HomeWorkLibraryContext);
  const score = homeWorkLibraryRow(projection, rowKey, subjectId)?.score;
  if (score?.state !== 'present' || score.value.kind !== 'ready' || score.value.units === null) return null;
  const number = new Intl.NumberFormat(locale);
  const value = number.format(displayRating(score.value.units, homeRatingScale));
  return (
    <span className="inline-flex items-center gap-1.5 tabular-nums" data-slot="home-work-library-score">
      <StarIcon aria-hidden className="size-3.5 shrink-0" />
      {m.subject_ratings_yours(
        { score: `${value} / ${number.format(PUBLIC_RATING_SCALE.max)}` },
        { locale: locale as Locale },
      )}
    </span>
  );
}

/** Catalogue links have no occurrence and cannot borrow a private fact from another row for this work. */
export function HomeWorkLibraryAction({
  rowKey,
  subjectId,
  href,
  locale,
  signedIn: signedInProp,
}: {
  rowKey?: string;
  subjectId: string;
  href: string;
  locale: string;
  signedIn?: boolean;
}) {
  const context = useContext(HomeWorkLibraryContext);
  const signedIn = signedInProp ?? context.signedIn;
  const options = { locale: locale as Locale };
  const label = m.feed_action_library({}, options);
  if (!signedIn)
    return (
      <AccountActionDialog
        returnTo={href}
        trigger={
          <Button
            type="button"
            variant="secondary"
            size="sm"
            title={m.favorites_save({}, options)}
            data-slot="feed-library-action"
            className={pillClass}
          >
            <BookmarkIcon aria-hidden />
            <span className="sr-only">{label}</span>
          </Button>
        }
      />
    );
  const entry = homeWorkLibraryRow(context.projection, rowKey, subjectId)?.entry.state;
  const saved = entry === 'present';
  const action = saved
    ? m.collection_viewer_heading({}, options)
    : entry === 'absent'
      ? label
      : m.library_heading({}, options);
  return (
    <a
      href={href}
      className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }), pillClass)}
      title={action}
      data-slot="feed-library-action"
    >
      <BookmarkIcon aria-hidden fill={saved ? 'currentColor' : 'none'} />
      <span className="sr-only">{action}</span>
    </a>
  );
}

export function useHomeWorkLibraryEnabled() {
  return useContext(HomeWorkLibraryContext).enabled;
}
