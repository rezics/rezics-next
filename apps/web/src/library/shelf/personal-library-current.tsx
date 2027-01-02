import { useSparseNavigation } from '../../search/use-sparse-navigation';
import { GameSelection, useGameSelection } from '../game-backlog/selection';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useNavigate, useRouter } from '@tanstack/react-router';
import {
  EntriesWindowNavigation,
  entriesWindowHref,
  type EntriesWindowControls,
  type ShelfPosition,
} from './entries-window-navigation';
import { Button } from '@rezics/ui/shadcn/button';
import { CancelledError, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSession } from '../../session';
import { useOperation } from '../../kernel/exposure';
import { personalRead } from '../../session/reading-policy';
import { m } from '../../paraglide/messages.js';
import { HostedCheckpointBooks } from '../continue/hosted-checkpoint-books';
import { InteractiveReading } from '../continue/interactive-reading';
import { hostedBookHref } from '../../books/reader/address';
import { getLocale } from '../../paraglide/runtime.js';
import { PersonalLibraryPage } from './entries-page';
import { shelfMutationLease, type ShelfMutationLease } from './shelf-rows';
import {
  personalLibraryAddress,
  samePersonalLibraryAddress,
  preparePersonalLibraryOrder,
  readPersonalLibraryCurrent,
  readShelfAfterBulk,
  readPersonalLibraryContinue,
  type PersonalLibraryCurrentRead,
  type PersonalLibraryAddress,
} from './personal-library-server';
import { shelfTitleFilter, type ShelfDisplay, type ShelfSearch } from './shelf-params';
import type { ShelfPresentationResolution } from './shelf-preferences';
import { PersonalShelfOrigin, usePersonalShelfObservation, type ShelfOrigin } from './personal-shelf-origin';
import { createShelfLabelSelection, createShelfLabelWork, PersonalShelfLabelSelection } from './shelf-label-selection';

import { ShelfSummaryAcknowledgement, useShelfSummaryCurrent } from './shelf-summary-current';
import type { ShelfSummaryPresentation } from './shelf-summary-view';

const subscribe = () => () => {};
function matches(value: PersonalLibraryCurrentRead | undefined, subject: string, address: PersonalLibraryAddress) {
  return value?.sessionSubject === subject && samePersonalLibraryAddress(value.requested, address);
}

/** The actual personal route's render boundary, including its native shelf children. */
export function PersonalLibraryCurrent({
  initial,
  search,
  locale,
  display,
  presentation,
  windows: suppliedWindows,
}: {
  windows?: EntriesWindowNavigation;
  initial: PersonalLibraryCurrentRead;
  search: ShelfSearch;
  locale: string;
  display: ShelfDisplay;
  presentation?: ShelfPresentationResolution;
}) {
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const session = useSession();
  useOperation('library_entry.list');
  useOperation('progress_session.list');
  const pins = useOperation('library_pin.list');
  const collections = useOperation('collection.list');
  useOperation('library_label.list');
  useOperation('library_continue.list');
  useOperation('library_label.assign');
  const [localWindows] = useState(() => new EntriesWindowNavigation());
  const windows = suppliedWindows ?? localWindows;
  windows.attach(useQueryClient());
  const address = personalLibraryAddress(search, locale);
  const { observation, value } = usePersonalShelfObservation(address, windows);
  useEffect(
    () => () => {
      if (!suppliedWindows) windows.leave();
    },
    [windows, suppliedWindows],
  );
  const browser = useRef(hydrated);
  browser.current = hydrated;
  const subject = hydrated ? value.subject : initial.sessionSubject;
  const admitted = !search.label;
  const { titleContains, titlePrefix, type, state, orderBy, direction } = address;
  const games = useGameSelection(
    search,
    value.labelPopulationScope,
    observation.epoch('library_entry.list', 'progress_session.list'),
  );
  const labelSelectionScope = value.labelSelectionScope;
  const labelSelection = useMemo(
    () =>
      createShelfLabelSelection({ ...shelfTitleFilter(address), type, state, orderBy, direction, locale }, () => {
        const actual = observation.read();
        return actual.labelSelectionScope === labelSelectionScope && actual.subject === subject;
      }),
    [titleContains, titlePrefix, direction, labelSelectionScope, locale, observation, orderBy, state, subject, type],
  );
  const retainsLabelSelection =
    hydrated &&
    (observation.retains('library_label.list', 'library_label.assign') ||
      observation.retains('library_label.list', 'library_label.unassign', 'library_label.assignment_list'));
  const labelWork = useMemo(createShelfLabelWork, [observation, subject, value.labelPopulationScope]);
  const labelContext = useMemo(
    () => ({
      address: labelSelection.address,
      selection: retainsLabelSelection ? labelSelection : null,
      work: labelWork,
    }),
    [labelSelection, labelWork, retainsLabelSelection],
  );
  const key = JSON.stringify([subject, value.scope, address]);
  const [scope, setScope] = useState({ key, generation: 0, seed: true, hydrated });
  const origin = useRef<{ key: string; active: boolean; mounted: boolean | undefined; authority: ShelfOrigin } | null>(
    null,
  );
  if (origin.current?.key !== key) {
    if (origin.current) origin.current.active = false;
    const lifetime = {
      key,
      active: true,
      mounted: undefined,
      authority: null as unknown as ShelfOrigin,
    };
    const current = () =>
      lifetime.active &&
      lifetime.mounted !== false &&
      (!browser.current ||
        (observation.read().scope === value.scope &&
          observation.read().subject === subject &&
          observation.at(address)));
    lifetime.authority = {
      current,
      viewer: () => (current() ? observation.read().subject : null),
      capture: (...ops) => {
        let version: string | undefined;
        if (browser.current) {
          observation.read();
          version = observation.epoch(...ops);
        }
        return () => {
          if (!current()) return false;
          if (!browser.current) return true;
          version ??= observation.epoch(...ops);
          return observation.allowed(...ops) && observation.epoch(...ops) === version;
        };
      },
      version: (...ops) => {
        observation.read();
        return observation.version(...ops);
      },
      epoch: observation.epoch,
      retains: observation.retains,
      watch: observation.watch,
      headers: observation.headers,
    };
    origin.current = lifetime;
  }
  if (scope.key !== key)
    setScope({
      key,
      generation: scope.generation + 1,
      seed: scope.seed && !scope.hydrated && !!subject && admitted,
      hydrated,
    });
  else if (scope.hydrated !== hydrated) setScope({ ...scope, hydrated });
  const summary = useShelfSummaryCurrent(origin.current.authority, subject, address.type, locale, hydrated);
  const mountedOrigin = origin.current;
  useLayoutEffect(() => {
    if (mountedOrigin.active) mountedOrigin.mounted = true;
    return () => {
      mountedOrigin.mounted = false;
    };
  }, [mountedOrigin]);
  const [lease, setLease] = useState(() => ({ key, value: shelfMutationLease() }));
  if (lease.key !== key) setLease({ key, value: shelfMutationLease() });
  if (subject && (titleContains || titlePrefix) && initial.sessionSubject !== subject)
    return (
      <a className="ui-control underline" href={`/${locale}/library`}>
        {m.library_heading()}
      </a>
    );
  if (!subject || !admitted || (hydrated && !observation.at(address)))
    return (
      <p role="status">
        {search.label
          ? m.library_sort_preparing()
          : session.state === 'signed-out'
            ? m.library_sign_in()
            : !admitted
              ? m.library_sort_denied()
              : m.library_sort_preparing()}
      </p>
    );
  return (
    <GameSelection.Provider value={games}>
      <PersonalShelfLabelSelection.Provider value={labelContext}>
        <ShelfSummaryAcknowledgement.Provider value={summary.acknowledge}>
          <PersonalLibraryRead
            summary={summary}
            windows={windows}
            key={scope.generation}
            subject={subject}
            address={address}
            initial={initial}
            seed={scope.seed}
            hydrated={hydrated}
            display={display}
            {...(presentation ? { presentation } : {})}
            origin={origin.current.authority}
            mutationLease={lease.value}
            input={search}
            pinsAdmitted={!hydrated || pins}
            collectionsAdmitted={!hydrated || collections}
          />
        </ShelfSummaryAcknowledgement.Provider>
      </PersonalShelfLabelSelection.Provider>
    </GameSelection.Provider>
  );
}

function PersonalLibraryRead({
  windows,
  summary,
  subject,
  address,
  initial,
  seed,
  hydrated,
  display,
  presentation,
  origin,
  input,
  pinsAdmitted,
  collectionsAdmitted,
  mutationLease,
}: {
  windows: EntriesWindowNavigation;
  summary: ShelfSummaryPresentation;
  subject: string;
  address: PersonalLibraryAddress;
  initial: PersonalLibraryCurrentRead;
  seed: boolean;
  hydrated: boolean;
  display: ShelfDisplay;
  presentation?: ShelfPresentationResolution;
  origin: ShelfOrigin;
  input: ShelfSearch;
  pinsAdmitted: boolean;
  collectionsAdmitted: boolean;
  mutationLease: ShelfMutationLease;
}) {
  const navigate = useNavigate();
  const router = useRouter();
  const position = address.page ?? address.cursor;
  const windowHref = (target: ShelfPosition) => entriesWindowHref(router.latestLocation.publicHref, target, address);
  const [, redraw] = useState(0);
  const client = useQueryClient();
  const [lifetime] = useState(() => crypto.randomUUID());
  const queryKey = ['personal-library-current', subject, address, lifetime];
  const browser = useRef(hydrated);
  browser.current = hydrated;
  const seedVersions = useRef({ entries: null as string | null, continue: null as string | null });
  const envelope = (value: PersonalLibraryCurrentRead) => ({
    value,
    entries: browser.current ? origin.version('library_entry.list', 'progress_session.list') : null,
    continue: browser.current ? origin.version('library_continue.list', 'progress_session.list') : null,
  });
  const regionAdmitted = (region: 'entries' | 'continue') => {
    if (!origin.current()) return false;
    if (!browser.current) return true;
    const ops = [
      region === 'entries' ? 'library_entry.list' : 'library_continue.list',
      'progress_session.list',
    ] as const;
    return origin.capture(...ops)();
  };
  const regionCurrent = (read: ReturnType<typeof envelope>, region: 'entries' | 'continue') => {
    const version = origin.version(
      region === 'entries' ? 'library_entry.list' : 'library_continue.list',
      'progress_session.list',
    );
    seedVersions.current[region] ??= version;
    return regionAdmitted(region) && version === (read[region] ?? seedVersions.current[region]);
  };
  const [initialData] = useState(() => (seed && matches(initial, subject, address) ? envelope(initial) : undefined));
  const enabled =
    hydrated &&
    personalRead.enabled &&
    (origin.capture('library_entry.list', 'progress_session.list')() ||
      origin.capture('library_continue.list', 'progress_session.list')());
  const query = useQuery({
    ...personalRead,
    queryKey,
    enabled,
    queryFn: async () => {
      if (!origin.current()) throw new CancelledError({ silent: true, revert: true });
      const guards = envelope(initial);
      const entriesCurrent = origin.capture('library_entry.list', 'progress_session.list');
      const continueCurrent = origin.capture('library_continue.list', 'progress_session.list');
      if (!regionCurrent(guards, 'entries') && !regionCurrent(guards, 'continue'))
        throw new Error('Unadmitted personal Library read');
      let value: PersonalLibraryCurrentRead;
      try {
        value = await readPersonalLibraryCurrent({ data: input });
      } catch (error) {
        if (!origin.current() || (!entriesCurrent() && !continueCurrent()))
          throw new CancelledError({ silent: true, revert: true });
        throw error;
      }
      if (!origin.current() || (!entriesCurrent() && !continueCurrent()))
        throw new CancelledError({ silent: true, revert: true });
      if (!matches(value, subject, address)) throw new Error('Unaccepted personal Library read');
      return {
        ...guards,
        value: {
          ...value,
          page:
            entriesCurrent() && regionCurrent(guards, 'entries')
              ? value.page
              : {
                  signedIn: true,
                  entries: [],
                  next: null,
                  readState: 'denied',
                  sort: { orderBy: address.orderBy, direction: address.direction },
                  ...(address.type ? { type: address.type } : {}),
                  ...(address.state ? { state: address.state } : {}),
                },
          continueEntries:
            continueCurrent() && regionCurrent(guards, 'continue')
              ? value.continueEntries
              : { state: 'denied', status: 403 },
        } satisfies PersonalLibraryCurrentRead,
      };
    },
    initialData,
    staleTime: Infinity,
    refetchOnMount: false,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const previousLoader = useRef(initial);
  useEffect(() => {
    const previous = previousLoader.current;
    previousLoader.current = initial;
    if (previous !== initial) {
      if (
        enabled &&
        origin.current() &&
        (origin.capture('library_entry.list', 'progress_session.list')() ||
          origin.capture('library_continue.list', 'progress_session.list')())
      )
        void query.refetch();
    }
  }, [initial, enabled, query.refetch, origin]);
  const actualRead = client.getQueryState<ReturnType<typeof envelope>>(queryKey);
  const accepted =
    !query.isError &&
    actualRead?.status === 'success' &&
    matches(actualRead.data?.value, subject, address) &&
    matches(query.data?.value, subject, address)
      ? query.data
      : undefined;
  const readLifetime = useMemo(() => {
    let generation = 0;
    let token = { sequence: 0 };
    let previousValue: unknown;
    let invalid = false;
    let seen = false;
    const listeners = new Set<() => void>();
    const read = () => {
      const actual = client.getQueryState<ReturnType<typeof envelope>>(queryKey);
      const valid = actual?.status === 'success' && matches(actual.data?.value, subject, address);
      const next = actual?.status === 'error' || (seen && !valid) || (actual?.status === 'success' && !valid);
      if (seen && actual?.data !== previousValue) token = { sequence: token.sequence + 1 };
      previousValue = actual?.data;
      seen ||= valid;
      if (next && !invalid) generation++;
      invalid = next;
      return generation;
    };
    return {
      read,
      token: () => {
        read();
        return token;
      },
      server: () => 0,
      watch: (listener: () => void) => {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
      subscribe: (notify: () => void) => {
        listeners.add(notify);
        const unsubscribe = client.getQueryCache().subscribe(({ query }) => {
          if (query.queryKey[0] !== 'personal-library-current' || query.queryKey.at(-1) !== lifetime) return;
          const before = generation;
          const beforeToken = token;
          read();
          if (generation !== before || token !== beforeToken) listeners.forEach((listener) => listener());
        });
        return () => {
          listeners.delete(notify);
          unsubscribe();
        };
      },
    };
  }, [client, origin]);
  const readGeneration = useSyncExternalStore(readLifetime.subscribe, readLifetime.read, readLifetime.server);
  const readToken = readLifetime.token();
  const isCurrent = useMemo(
    () => () => {
      const actual = client.getQueryState<ReturnType<typeof envelope>>(queryKey);
      return (
        origin.current() &&
        readLifetime.read() === readGeneration &&
        readLifetime.token() === readToken &&
        actual?.status === 'success' &&
        actual.data === accepted &&
        matches(actual.data?.value, subject, address)
      );
    },
    [origin, readGeneration, readToken, accepted],
  );
  const pageOrigin = useMemo<ShelfOrigin>(
    () => ({
      ...origin,
      current: isCurrent,
      capture: (...ops) => {
        const current = origin.capture('library_entry.list', 'progress_session.list', ...ops);
        return () => isCurrent() && current();
      },
      watch: (listener) => {
        const authority = origin.watch(listener);
        const read = readLifetime.watch(listener);
        return () => {
          authority();
          read();
        };
      },
    }),
    [origin, isCurrent],
  );
  const continueEpoch = origin.epoch?.('library_continue.list', 'progress_session.list');
  const continueCurrent = useMemo(() => {
    const current = origin.capture('library_continue.list', 'progress_session.list');
    return () => isCurrent() && current();
  }, [origin, isCurrent, continueEpoch]);
  const readContinue = useMemo(() => {
    const currentRead = () =>
      continueCurrent() && client.getQueryData(queryKey) === accepted && !!accepted && regionAdmitted('continue');
    return async (position?: string) => {
      if (!currentRead()) return { state: 'unavailable' } as const;
      const result = await readPersonalLibraryContinue({
        data: {
          ...(position ? { continuePosition: position } : {}),
          ...shelfTitleFilter(address),
          type: address.type ?? undefined,
          state: address.state ?? undefined,
          cursor: address.cursor ?? undefined,
          ...(address.page ? { page: String(address.page) } : {}),
          orderBy: address.orderBy,
          direction: address.direction,
        },
      });
      return currentRead() && result.sessionSubject === subject && samePersonalLibraryAddress(result.requested, address)
        ? result.result
        : ({ state: 'unavailable' } as const);
    };
  }, [origin, accepted, continueCurrent]);
  const [afterBulk, setAfterBulk] = useState<{ base: object; page: PersonalLibraryCurrentRead['page'] }>();
  const shelfPage = afterBulk && afterBulk.base === accepted ? afterBulk.page : accepted?.value.page;
  const refreshAfterBulk = async () => {
    const current = pageOrigin.capture('library_entry.list');
    if (!accepted || !current()) return null;
    const next = await readShelfAfterBulk({ data: input });
    if (
      !current() ||
      !next ||
      next.sessionSubject !== subject ||
      !samePersonalLibraryAddress(next.requested, address) ||
      !next.page.signedIn ||
      next.page.readState ||
      next.page.addressIssues?.length
    )
      return null;
    // Commit only after the caller has released its read lease. Unresolved row edits retain their own operands.
    return () => {
      if (current()) setAfterBulk({ base: accepted, page: next.page });
    };
  };
  const entriesAccepted =
    !!accepted && regionCurrent(accepted, 'entries') && !!shelfPage?.signedIn && !shelfPage.readState;
  const reset = !!shelfPage?.signedIn && !!shelfPage.cursorReset;
  const empty =
    entriesAccepted &&
    shelfPage?.signedIn &&
    !reset &&
    !shelfPage.addressIssues?.length &&
    !shelfPage.entries.length &&
    shelfPage === accepted?.value.page &&
    !query.isFetching &&
    !mutationLease.current &&
    windows.follows(position, readToken);
  const next = empty
    ? shelfPage.navigation && shelfPage.navigation.page < shelfPage.navigation.through
      ? shelfPage.navigation.page + 1
      : shelfPage.next
    : null;
  const sparse = useSparseNavigation<string | number>({
    turn: windows.sparse,
    cursor: position,
    next,
    prior: windows.visited,
    replace: (target) => {
      if (!isCurrent() || !regionAdmitted('entries') || mutationLease.current || !windows.follows(position, readToken))
        return;
      if (!windows.stage('skip', target, windows.takeFocus(position))) return;
      redraw((value) => value + 1);
      void navigate({ href: windowHref(target), replace: true });
    },
  });
  useLayoutEffect(() => {
    if (!entriesAccepted || !isCurrent()) {
      if (query.isError || (accepted && !entriesAccepted)) windows.failed();
      return;
    }
    windows.admit(position, reset, next === null ? undefined : readToken);
    redraw((value) => value + 1);
    if (!sparse.pending && windows.takeFocus(reset ? null : position)) {
      const heading = document.getElementById('tracked-entries-heading');
      heading?.focus({ preventScroll: true });
      heading?.scrollIntoView?.({ block: 'start' });
    }
  }, [accepted, entriesAccepted, reset, isCurrent, windows, position, next, readToken, sparse.pending]);
  useEffect(() => {
    const cancel = () => {
      windows.cancelFocus();
      if (windows.stopFollowing()) redraw((value) => value + 1);
    };
    document.addEventListener('pointerdown', cancel);
    document.addEventListener('keydown', cancel);
    document.addEventListener('focusin', cancel);
    return () => {
      document.removeEventListener('pointerdown', cancel);
      document.removeEventListener('keydown', cancel);
      document.removeEventListener('focusin', cancel);
    };
  }, [windows]);
  const move: EntriesWindowControls['move'] = (kind, cursor, keyboard) => {
    if (!isCurrent() || !regionAdmitted('entries') || !windows.stage(kind, cursor, keyboard)) return;
    redraw((value) => value + 1);
    void navigate({
      href: windowHref(cursor),
    });
  };
  const retry = () => {
    if (!origin.capture('library_entry.list', 'progress_session.list')() || query.isFetching) return;
    windows.cancelFocus();
    void query.refetch();
  };
  const retryControl = (
    <Button className="ui-control" type="button" variant="outline" disabled={query.isFetching} onClick={retry}>
      {m.library_window_retry()}
    </Button>
  );
  const preparationEpoch = origin.epoch?.('library_entry.list', 'progress_session.list');
  const prepareOrder = useCallback(
    async (key: string) => {
      const current = origin.capture('library_entry.list', 'progress_session.list');
      const headers = origin.headers();
      if (
        !subject ||
        !current() ||
        !isCurrent() ||
        origin.epoch?.('library_entry.list', 'progress_session.list') !== preparationEpoch ||
        !headers.has('x-csrf-token')
      )
        throw new CancelledError({ silent: true, revert: true });
      const result = await preparePersonalLibraryOrder({
        data: { search: input, key, viewer: subject, locale: address.locale },
        headers,
      });
      if (
        !current() ||
        !isCurrent() ||
        result.sessionSubject !== subject ||
        !samePersonalLibraryAddress(result.requested, address)
      )
        throw new CancelledError({ silent: true, revert: true });
      return result.preparation;
    },
    [address, input, isCurrent, subject, origin, preparationEpoch],
  );
  const refreshOrder = useCallback(async () => {
    if (isCurrent()) await query.refetch();
  }, [isCurrent, query.refetch]);
  if (!accepted)
    return (
      <PersonalLibraryPage
        page={{
          signedIn: true,
          entries: [],
          next: null,
          ...(address.type ? { type: address.type } : {}),
          ...(address.state ? { state: address.state } : {}),
          sort: { orderBy: address.orderBy, direction: address.direction },
          readState: query.isError || query.data ? 'unavailable' : 'preparing',
        }}
        summary={summary}
        locale={address.locale}
        display={display}
        {...(presentation ? { presentation } : {})}
        {...(address.cursor ? { cursor: address.cursor } : {})}
        acceptedNavigation={{ pins: { state: 'preparing' }, collections: [], collectionsState: 'preparing' }}
        continueState={{ state: 'loaded', entries: [], next: null }}
        windowRetry={query.isError || query.data ? retryControl : undefined}
        isCurrent={isCurrent}
      />
    );
  return (
    <div>
      <PersonalShelfOrigin.Provider value={pageOrigin}>
        <PersonalLibraryPage
          key={readGeneration}
          windowControls={{
            href: windowHref,
            previous: windows.previous,
            visited: windows.visited,
            number: windows.number,
            first: !reset && position !== null,
            busy: query.isFetching || !!windows.pending || sparse.pending,
            finding: sparse.pending || windows.pending?.kind === 'skip',
            cycle: sparse.cycle,
            move,
          }}
          windowRetry={!entriesAccepted ? retryControl : undefined}
          summary={summary}
          page={shelfPage ?? accepted.value.page}
          refreshAfterBulk={refreshAfterBulk}
          entriesAdmitted={regionAdmitted('entries')}
          locale={address.locale}
          display={display}
          {...(presentation ? { presentation } : {})}
          {...(address.cursor ? { cursor: address.cursor } : {})}
          acceptedNavigation={{
            pins: pinsAdmitted ? accepted.value.navigation.pins : { state: 'closed' },
            collections: collectionsAdmitted ? accepted.value.navigation.collections : [],
            collectionsState: collectionsAdmitted ? (accepted.value.navigation.collectionsState ?? 'loaded') : 'loaded',
          }}
          savedChapters={
            <>
              <HostedCheckpointBooks preview locale={getLocale()} bookHref={hostedBookHref} />
              <InteractiveReading preview locale={getLocale()} />
            </>
          }
          continueState={accepted.value.continueEntries}
          continueAdmitted={regionAdmitted('continue')}
          continueRead={readContinue}
          continueCurrent={continueCurrent}
          continueScope={JSON.stringify([address, continueEpoch, readGeneration])}
          isCurrent={isCurrent}
          orderPreparation={{
            identity: JSON.stringify([readToken.sequence, preparationEpoch]),
            prepare: prepareOrder,
            refresh: refreshOrder,
          }}
          originatingLease={mutationLease}
        />
      </PersonalShelfOrigin.Provider>
    </div>
  );
}
