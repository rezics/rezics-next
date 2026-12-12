import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { Compass, Globe, LockKeyhole, UsersRound } from 'lucide-react';
import { Link, useLocation } from '@tanstack/react-router';
import { QueryClientContext, useQuery } from '@tanstack/react-query';
import { useContext, useEffect, useId, useMemo, useRef, useSyncExternalStore } from 'react';
import './realm-discovery/setup.css';
import { personalRead } from '../kernel/query';
import { useSession } from '../session/query';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { PageHeading } from '../shell/page-heading';
import { changeRealmSetup, readRealmSetup, resolveRealmSetupChoice, searchRealmSetupContexts } from './realm-actions';
import { managementOrigin } from './realm-management/address';
import { nativeContextChoiceSource } from './setup-context-native';
import { RealmSetupForm, type SetupTransport } from './realm-setup-form';
import { setupReaderMatches, type SetupSnapshot, type SetupFailure } from './realm-setup';
import {
  RealmSetupCallerLifetime,
  RealmSetupCallerLifetimeContext,
  type RealmSetupInitialAdmission,
  claimRealmSetupInitialSnapshot,
  realmSetupInitialAdmissionMatchesReader,
  realmSetupInitialSnapshotMatches,
  realmSetupSessionSource,
  realmSetupInitialSnapshotAvailable,
} from './realm-setup-lifetime';

const noSubscribe = () => () => {};
const noRevision = () => 0;
const noHydrationSubscribe = () => () => {};
const unavailable: SetupFailure = { kind: 'failure', reason: 'unavailable', status: 503 };
const denied: SetupFailure = { kind: 'failure', reason: 'denied', status: 401 };

function useHydrated() {
  return useSyncExternalStore(
    noHydrationSubscribe,
    () => true,
    () => false,
  );
}

function sessionMatches(
  cached: ReturnType<ReturnType<typeof realmSetupSessionSource>['read']>,
  expected: { state: string; subject?: string | null | undefined; csrfToken: string | null },
) {
  return (
    !!cached &&
    cached.state === expected.state &&
    (cached.subject ?? null) === (expected.subject ?? null) &&
    (cached.csrfToken ?? null) === expected.csrfToken
  );
}

function VisibilityGuide() {
  return (
    <dl className="space-y-4 text-sm leading-relaxed">
      <div>
        <dt className="flex items-center gap-2 font-semibold">
          <Globe aria-hidden="true" className="size-4 shrink-0" />
          {m.realm_setup_public()}
        </dt>
        <dd className="mt-1 text-muted-foreground">{m.realm_setup_public_hint()}</dd>
      </div>
      <div>
        <dt className="flex items-center gap-2 font-semibold">
          <LockKeyhole aria-hidden="true" className="size-4 shrink-0" />
          {m.realm_setup_protected()}
        </dt>
        <dd className="mt-1 text-muted-foreground">{m.realm_setup_protected_hint()}</dd>
      </div>
    </dl>
  );
}

const destinationClass = buttonVariants({
  variant: 'ghost',
  className: 'h-auto min-h-11 max-w-full whitespace-normal text-start',
});

export function RealmSetupPage({
  initial,
  admission,
  realmId,
}: {
  initial: SetupSnapshot | SetupFailure;
  admission?: RealmSetupInitialAdmission;
  realmId?: string | undefined;
}) {
  const { csrfToken, state, subject } = useSession();
  const hydrated = useHydrated();
  const locale = getLocale();
  const entry = useLocation({ select: ({ state }) => state });
  const queryClient = useContext(QueryClientContext) ?? null;
  const sessionSource = queryClient ? realmSetupSessionSource(queryClient) : null;
  const sessionRevision = useSyncExternalStore(
    sessionSource?.subscribe ?? noSubscribe,
    sessionSource?.snapshot ?? noRevision,
    sessionSource?.snapshot ?? noRevision,
  );
  const cached = sessionSource?.read();
  const initialLoaderMatches = realmSetupInitialAdmissionMatchesReader(initial, admission);
  const initialSessionMatches = realmSetupInitialSnapshotMatches(initial, sessionSource, cached, admission);
  const sessionDataUpdateCount = sessionSource?.dataUpdateCount() ?? 0;
  const sessionDataUpdatedAt = sessionSource?.dataUpdatedAt() ?? 0;
  const sessionObservation = sessionSource?.observation();
  const cacheMatches = sessionMatches(cached, { state, subject, csrfToken });
  const readReady =
    hydrated &&
    !!queryClient &&
    cacheMatches &&
    sessionObservation?.status === 'success' &&
    state === 'signed-in' &&
    typeof subject === 'string' &&
    subject.length > 0;
  const commandReady = readReady && typeof csrfToken === 'string' && csrfToken.length > 0;
  const targetRealmId = realmId ?? null;
  const targetMismatch = !!realmId && initial.kind === 'ready' && initial.realm?.id !== realmId;
  const initialIdentity = JSON.stringify(initial);
  const boundary = useMemo(
    () => ({}),
    [
      queryClient,
      sessionSource,
      sessionRevision,
      sessionDataUpdateCount,
      sessionDataUpdatedAt,
      state,
      subject,
      csrfToken,
      readReady,
      commandReady,
      locale,
      targetRealmId,
      initialIdentity,
    ],
  );
  const activeBoundary = useRef(boundary);
  activeBoundary.current = boundary;
  const capturedSession = { state, subject, csrfToken };
  const caller = useMemo(() => {
    const valid = () => {
      if (activeBoundary.current !== boundary || targetMismatch) return false;
      if (!queryClient) return sessionSource === null;
      if (!sessionSource || realmSetupSessionSource(queryClient) !== sessionSource) return false;
      const current = sessionSource.read();
      const observation = sessionSource.observation();
      return (
        observation.status === 'success' &&
        sessionSource.snapshot() === sessionRevision &&
        sessionSource.dataUpdateCount() === sessionDataUpdateCount &&
        sessionSource.dataUpdatedAt() === sessionDataUpdatedAt &&
        observation.errorUpdateCount === sessionObservation?.errorUpdateCount &&
        observation.errorUpdatedAt === sessionObservation?.errorUpdatedAt &&
        sessionMatches(current, capturedSession)
      );
    };
    return new RealmSetupCallerLifetime(
      {
        targetRealmId,
        subject: subject ?? null,
        csrfToken,
        readReady,
        commandReady,
        ready: commandReady,
        locale,
        sessionSource,
        sessionRevision,
        sessionDataUpdateCount,
        sessionDataUpdatedAt,
        sessionErrorUpdateCount: sessionObservation?.errorUpdateCount ?? 0,
        sessionErrorUpdatedAt: sessionObservation?.errorUpdatedAt ?? 0,
      },
      valid,
      sessionSource?.subscribe,
    );
  }, [
    boundary,
    queryClient,
    sessionSource,
    sessionRevision,
    sessionDataUpdateCount,
    sessionDataUpdatedAt,
    state,
    subject,
    csrfToken,
    readReady,
    commandReady,
    locale,
    targetRealmId,
    targetMismatch,
  ]);

  const transport = useMemo<SetupTransport>(() => {
    let createdRealmId: string | null = null;
    const readable = () => caller.binding.readReady && caller.current();
    const writable = () => caller.binding.commandReady && caller.current();
    const currentFailure = (): SetupFailure => (caller.current() ? denied : unavailable);
    return {
      contexts: nativeContextChoiceSource(
        async (input) => {
          const ticket = caller.ticket();
          if (!readable()) return { kind: caller.current() && caller.binding.subject ? 'denied' : 'unavailable' };
          const result = await searchRealmSetupContexts({
            data: { query: input.query, ...(input.cursor !== undefined ? { cursor: input.cursor } : {}) },
            ...(input.signal ? { signal: input.signal } : {}),
          });
          return caller.owns(ticket) && setupReaderMatches(result.reader, caller.binding.subject)
            ? result
            : { kind: 'unavailable' };
        },
        async (id) => {
          const ticket = caller.ticket();
          if (!readable()) return currentFailure();
          const result = await resolveRealmSetupChoice({ data: { kind: 'context', id } });
          return caller.owns(ticket) && setupReaderMatches(result.reader, caller.binding.subject)
            ? result
            : unavailable;
        },
        locale,
      ),
      command: async (data) => {
        const ticket = caller.ticket();
        if (!writable()) return currentFailure();
        const expectedRealmId = targetRealmId ?? createdRealmId;
        if (data.step === 'realm' ? expectedRealmId !== null : data.realmId !== expectedRealmId) return denied;
        const result = csrfToken ? await changeRealmSetup({ data, headers: { 'X-CSRF-Token': csrfToken } }) : denied;
        if (!caller.owns(ticket)) return unavailable;
        if (result.kind === 'failure') return result;
        if (data.step === 'realm') createdRealmId = result.realm.id;
        else if (result.realm.id !== expectedRealmId) return unavailable;
        return result;
      },
      read: async (id) => {
        const ticket = caller.ticket();
        if (!readable()) return currentFailure();
        const requested = id ?? targetRealmId ?? createdRealmId ?? undefined;
        if (targetRealmId && requested !== targetRealmId) return denied;
        if (!targetRealmId && createdRealmId && requested !== createdRealmId) return denied;
        if (!targetRealmId && !createdRealmId && id) return denied;
        const result = await readRealmSetup({ data: requested ? { realmId: requested } : {} });
        if (!caller.owns(ticket) || !setupReaderMatches(result.reader, caller.binding.subject)) return unavailable;
        const expected = targetRealmId ?? createdRealmId;
        if (expected && result.kind === 'ready' && result.realm?.id !== expected) return unavailable;
        return result;
      },
      choice: async (kind, id) => {
        const ticket = caller.ticket();
        if (!readable()) return currentFailure();
        const result = await resolveRealmSetupChoice({ data: { kind, id } });
        if (!caller.owns(ticket) || !setupReaderMatches(result.reader, caller.binding.subject)) return unavailable;
        if (!('kind' in result) && result.id !== id) return unavailable;
        return result;
      },
    };
  }, [caller, csrfToken, locale, targetRealmId]);

  useEffect(() => {
    if (hydrated) claimRealmSetupInitialSnapshot(initial);
  }, [initial, hydrated]);
  let formInitial: SetupSnapshot | SetupFailure;
  if (!hydrated) formInitial = initialLoaderMatches && initialSessionMatches && !targetMismatch ? initial : unavailable;
  else if (
    readReady &&
    initialLoaderMatches &&
    initialSessionMatches &&
    !targetMismatch &&
    realmSetupInitialSnapshotAvailable(initial)
  )
    formInitial = initial;
  else formInitial = targetMismatch ? denied : unavailable;

  return (
    <article className="@container/setup w-full min-w-0 max-w-5xl wrap-anywhere text-foreground">
      <header className="space-y-3 pb-5">
        <div className="flex flex-wrap items-center gap-x-2">
          <Link to="/realms/directory" search={{}} preload={false} className={destinationClass}>
            <Compass aria-hidden="true" />
            {m.realm_directory_heading()}
          </Link>
          <Link to="/realms" search={{}} preload={false} className={destinationClass}>
            <UsersRound aria-hidden="true" />
            {m.realms_heading()}
          </Link>
        </div>
        <PageHeading>{realmId ? m.realm_setup_entry() : m.realm_setup_create_realm()}</PageHeading>
      </header>
      <div data-slot="realm-setup-workspace" className="grid min-w-0 items-start gap-x-10 border-t border-border pt-5">
        <div data-slot="realm-setup-guide" className="min-w-0 space-y-3 pb-4">
          <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
            {realmId ? m.realm_setup_realm_hint() : m.realm_setup_title_hint()}
          </p>
          <NativeDisclosure label={m.realm_setup_details_heading()} className="@min-[48rem]/setup:hidden">
            <VisibilityGuide />
          </NativeDisclosure>
          <div className="hidden border-t border-border pt-4 @min-[48rem]/setup:block">
            <VisibilityGuide />
          </div>
        </div>
        <div className="min-w-0 [&_h2]:text-xl [&_h2]:font-semibold [&_[role=alert]]:border-s-2 [&_[role=alert]]:border-destructive [&_[role=alert]]:ps-3">
          <RealmSetupCallerLifetimeContext.Provider value={caller}>
            <RealmSetupForm
              key={caller.id}
              initial={formInitial}
              transport={transport}
              settingsOrigin={(realm) =>
                realm.id === realmId &&
                'realmSetupFrom' in entry &&
                'realmSetupContext' in entry &&
                entry.realmSetupContext === realm.contextId
                  ? managementOrigin(entry.realmSetupFrom, realm, locale)
                  : undefined
              }
            />
          </RealmSetupCallerLifetimeContext.Provider>
        </div>
      </div>
    </article>
  );
}

/** Share the current native setup result without adding a second admission read. */
export function useRealmSetupRead(realmId: string, enabled = true) {
  const session = useSession();
  const hydrated = useHydrated();
  const queryClient = useContext(QueryClientContext) ?? null;
  const sessionSource = queryClient ? realmSetupSessionSource(queryClient) : null;
  const sessionRevision = useSyncExternalStore(
    sessionSource?.subscribe ?? noSubscribe,
    sessionSource?.snapshot ?? noRevision,
    sessionSource?.snapshot ?? noRevision,
  );
  const cached = sessionSource?.read();
  const dataUpdateCount = sessionSource?.dataUpdateCount() ?? 0;
  const dataUpdatedAt = sessionSource?.dataUpdatedAt() ?? 0;
  const observation = sessionSource?.observation();
  const matches = sessionMatches(cached, session);
  const readReady =
    enabled &&
    hydrated &&
    !!queryClient &&
    matches &&
    observation?.status === 'success' &&
    session.state === 'signed-in' &&
    typeof session.subject === 'string' &&
    session.subject.length > 0;
  const boundary = useMemo(
    () => ({}),
    [
      queryClient,
      sessionSource,
      sessionRevision,
      dataUpdateCount,
      dataUpdatedAt,
      session.state,
      session.subject,
      session.csrfToken,
      observation?.errorUpdateCount,
      observation?.errorUpdatedAt,
      realmId,
    ],
  );
  const activeBoundary = useRef(boundary);
  activeBoundary.current = boundary;
  const current = () => {
    if (!readReady || activeBoundary.current !== boundary || !queryClient || !sessionSource) return false;
    const latest = sessionSource.read();
    const latestObservation = sessionSource.observation();
    return (
      latestObservation.status === 'success' &&
      realmSetupSessionSource(queryClient) === sessionSource &&
      sessionSource.snapshot() === sessionRevision &&
      sessionSource.dataUpdateCount() === dataUpdateCount &&
      sessionSource.dataUpdatedAt() === dataUpdatedAt &&
      latestObservation.errorUpdateCount === observation?.errorUpdateCount &&
      latestObservation.errorUpdatedAt === observation?.errorUpdatedAt &&
      sessionMatches(latest, session)
    );
  };
  const queryKey = useMemo(
    () =>
      [
        'realm-setup-entry',
        realmId,
        sessionSource?.id ?? null,
        sessionRevision,
        dataUpdateCount,
        dataUpdatedAt,
        observation?.errorUpdateCount ?? 0,
        observation?.errorUpdatedAt ?? 0,
        session.subject ?? null,
      ] as const,
    [
      realmId,
      sessionSource?.id,
      sessionRevision,
      dataUpdateCount,
      dataUpdatedAt,
      observation?.errorUpdateCount,
      observation?.errorUpdatedAt,
      session.subject,
    ],
  );
  useEffect(() => () => queryClient?.removeQueries({ queryKey, exact: true }), [queryClient, queryKey]);
  const { data, isError } = useQuery({
    queryKey,
    queryFn: async () => {
      if (!current()) throw new Error('Realm setup entry caller retired');
      const result = await readRealmSetup({ data: { realmId } });
      if (!current() || !setupReaderMatches(result.reader, session.subject ?? null))
        throw new Error('Realm setup entry caller retired');
      return result;
    },
    enabled: personalRead.enabled && readReady,
    staleTime: 0,
    retry: false,
  });
  return current() ? (isError ? unavailable : data) : undefined;
}

function RealmSetupEntryLink({ realmId, read }: { realmId: string; read: SetupSnapshot | SetupFailure | undefined }) {
  const hintId = useId();
  const origin = useLocation({ select: ({ search }) => ('from' in search ? search.from : undefined) });
  if (read?.kind !== 'ready' || !Object.values(read.permitted).some(Boolean)) return null;
  const from = read.realm?.id === realmId ? managementOrigin(origin, read.realm, getLocale()) : undefined;
  const canEnable =
    read.permitted.settings &&
    read.realm?.id === realmId &&
    !read.realm.governanceReadOnly &&
    read.realm.contextId === null;
  return (
    <div className="space-y-1">
      <Link
        to="/realms/new"
        search={{ realmId }}
        state={(previous) => ({ ...previous, realmSetupFrom: from, realmSetupContext: read.realm?.contextId })}
        aria-describedby={canEnable ? hintId : undefined}
        className="inline-flex items-center text-primary underline underline-offset-4"
      >
        {m.realm_setup_entry()}
      </Link>
      {canEnable ? (
        <p id={hintId} className="text-sm text-muted-foreground">
          {m.arc_entry_realm_catalogue_hint()}
        </p>
      ) : null}
    </div>
  );
}

function NativeRealmSetupEntry({ realmId }: { realmId: string }) {
  const read = useRealmSetupRead(realmId);
  return <RealmSetupEntryLink realmId={realmId} read={read} />;
}

/** Home shares its read; standalone entries retain their original guarded native reader. */
export function RealmSetupEntry(props: { realmId: string; read?: SetupSnapshot | SetupFailure | undefined }) {
  return 'read' in props ? (
    <RealmSetupEntryLink realmId={props.realmId} read={props.read} />
  ) : (
    <NativeRealmSetupEntry realmId={props.realmId} />
  );
}
