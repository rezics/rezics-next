import { bundledLibraryStateLabels } from '@rezics/definitions/bundled-display';
import { localizedLibraryLabel } from '../../../library/profiles';
import { AccountActionDialog } from '../../../session/account-action-dialog';
import { createContext, useContext, useMemo, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { pillClass } from '../action-bar';
import { BookmarkIcon } from 'lucide-react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { QueryClientContext } from '@tanstack/react-query';
import { browserObservation } from '../../../session/observation';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { createHomeWorkLibraryAdmission } from './admission';
import {
  homeWorkLibraryRow,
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

/** One existing Library destination plus only controls backed by a current, admitted work row. */
export function HomeWorkLibraryAction({
  rowKey,
  subjectId,
  subjectType,
  href,
  locale,
  signedIn: signedInProp,
}: {
  /** Omitted for catalogue navigation: a Subject ID never substitutes for a native occurrence. */
  rowKey?: string;
  subjectId: string;
  subjectType?: string | undefined;
  href: string;
  locale: string;
  signedIn?: boolean;
}) {
  const context = useContext(HomeWorkLibraryContext);
  const projection = context.projection;
  const signedIn = signedInProp ?? context.signedIn;
  const row = signedIn ? homeWorkLibraryRow(projection, rowKey, subjectId) : undefined;
  const options = { locale: locale as Locale };
  const state =
    row?.entry.state === 'present' && subjectType
      ? localizedLibraryLabel(bundledLibraryStateLabels(subjectType, row.entry.value.state), locale)
      : undefined;
  const entry =
    row?.entry.state === 'present' ? (
      <>
        {m.library_subject_entry({}, options)} ·{' '}
        <bdi lang={state?.lang}>{state?.text ?? m.library_other({}, options)}</bdi>
      </>
    ) : row?.entry.state === 'absent' ? (
      m.discovery_not_in_library({}, options)
    ) : null;
  const score =
    row?.score.state === 'present' && row.score.value.kind === 'ready'
      ? row.score.value.units === null
        ? m.subject_rating_control_unrated({}, options)
        : `${new Intl.NumberFormat(locale).format(row.score.value.units / 2)} / 10`
      : row?.score.state === 'absent'
        ? m.subject_rating_control_unrated({}, options)
        : null;
  const unavailable: { slot: string; reason: string }[] = [];
  if (signedIn) {
    if (entry === null) unavailable.push({ slot: 'entry', reason: m.library_rich_entry_unavailable({}, options) });
    if (score === null) unavailable.push({ slot: 'score', reason: m.library_my_ratings_unavailable({}, options) });
    if (row?.actions.state === 'unavailable')
      unavailable.push({ slot: 'actions', reason: m.collection_viewer_actions_unavailable({}, options) });
  }
  return (
    <div className="contents" data-slot="home-work-library-action">
      {signedIn ? (
        <a
          href={href}
          className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }), pillClass)}
          title={m.favorites_save({}, options)}
          data-slot="feed-library-action"
        >
          <BookmarkIcon aria-hidden />
          <span className="sr-only">
            {row?.entry.state === 'present'
              ? m.collection_viewer_heading({}, options)
              : m.feed_action_library({}, options)}
          </span>
        </a>
      ) : (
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
              <span className="sr-only">{m.feed_action_library({}, options)}</span>
            </Button>
          }
        />
      )}
      {entry !== null ? (
        <span className="text-xs" data-slot="home-work-library-entry">
          {entry}
        </span>
      ) : null}
      {score !== null ? (
        <span
          className="text-xs"
          aria-label={m.subject_rating_control_label({}, options)}
          data-slot="home-work-library-score"
        >
          {score}
        </span>
      ) : null}
      {unavailable.length ? (
        <span
          className="text-xs text-muted-foreground"
          role="status"
          title={unavailable.map(({ reason }) => reason).join(' ')}
          data-slot="home-work-library-unavailable"
        >
          <span aria-hidden>
            {unavailable.length === 1 && unavailable[0]?.slot === 'score'
              ? `${m.subject_rating_control_label({}, options)} · `
              : null}
            {m.library_subject_unavailable({}, options)}
          </span>
          {unavailable.map(({ slot, reason }) => (
            <span className="sr-only" key={slot} data-slot={`home-work-library-${slot}-unavailable`}>
              {reason}{' '}
            </span>
          ))}
        </span>
      ) : null}
    </div>
  );
}

export function useHomeWorkLibraryEnabled() {
  return useContext(HomeWorkLibraryContext).enabled;
}
