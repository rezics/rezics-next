import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { personalRead } from '../../kernel/query';
import { m } from '../../paraglide/messages.js';
import { cachedBrowserSession } from '../../session/browser-state';
import { browserObservation, type BrowserReader } from '../../session/observation';
import { PageHeading } from '../../shell/page-heading';
import { checkInSubjectFromInput, checkInSubjectInputLimit } from './address';
import { CheckInXpHistory, checkInXpHistoryKey } from './history';
import {
  readCheckIn,
  readCheckInRealm,
  readCheckInRealms,
  submitCheckIn,
  type CheckInAction,
  type CheckInScope,
} from './server';

type Viewer = { observation: BrowserReader; csrfToken: string | null; current: () => boolean };

function ScopePanel({
  title,
  scope,
  viewer,
  historyOpen,
  onToggleHistory,
}: {
  title: string;
  scope: CheckInScope;
  viewer: Viewer;
  historyOpen: boolean;
  onToggleHistory: () => void;
}) {
  const queryClient = useQueryClient();
  const heading = useId();
  const subjectInput = useId();
  const subjectHint = useId();
  const mounted = useRef(false);
  const inFlight = useRef(false);
  const [subjectAddress, setSubjectAddress] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<'ineligible' | 'denied' | 'unavailable' | null>(null);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const read = useQuery({
    ...personalRead,
    queryKey: ['check-in', viewer.observation.subject, viewer.observation.id, scope],
    queryFn: ({ signal }) => readCheckIn({ data: { scope, subject: viewer.observation.subject }, signal }),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  });
  const current = () => mounted.current && viewer.current();
  const data = !read.isError && viewer.current() && read.data?.kind === 'ready' ? read.data : null;
  const canSubmit = viewer.csrfToken !== null && !busy && !read.isFetching;
  const subjectId = checkInSubjectFromInput(
    subjectAddress,
    typeof window === 'undefined' ? undefined : window.location.origin,
  );
  async function run(action: CheckInAction) {
    if (!canSubmit || !viewer.csrfToken || inFlight.current || !current()) return;
    inFlight.current = true;
    setBusy(true);
    setResult(null);
    try {
      const outcome = await submitCheckIn({
        data: { scope, subject: viewer.observation.subject, action },
        headers: { 'X-CSRF-Token': viewer.csrfToken },
      });
      if (!current()) return;
      if (outcome.kind !== 'complete') setResult(outcome.kind);
      else if (action.kind === 'claim') {
        setSubjectAddress('');
        void queryClient.invalidateQueries({ queryKey: checkInXpHistoryKey(viewer, scope), exact: true });
      }
      await read.refetch({ cancelRefetch: false });
    } catch {
      if (current()) {
        setResult('unavailable');
        await read.refetch({ cancelRefetch: false });
      }
    } finally {
      inFlight.current = false;
      if (current()) setBusy(false);
    }
  }

  return (
    <section aria-labelledby={heading} aria-busy={read.isFetching || undefined} className="min-w-0 space-y-4">
      <h2 id={heading} className="text-lg font-semibold wrap-anywhere">
        {title}
      </h2>
      {read.isPending ? (
        <p role="status" className="text-sm text-muted-foreground">
          {m.checkin_scope_loading()}
        </p>
      ) : data ? (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Button
              type="button"
              disabled={!canSubmit || data.checkedIn}
              onClick={() => void run({ kind: 'check-in' })}
            >
              {data.checkedIn ? m.checkin_complete() : m.checkin_action()}
            </Button>
            <time dateTime={data.day} className="text-sm text-muted-foreground">
              {m.checkin_day({ day: data.day })}
            </time>
          </div>
          {data.xp ? (
            <div className="space-y-3 border-t pt-4">
              <h3 className="text-sm font-semibold">
                {data.xp.task.id === 'catalogue_adoption' ? m.checkin_task_catalogue() : m.checkin_task_space()}
              </h3>
              <p className="text-sm text-muted-foreground">
                {m.checkin_xp({ level: data.xp.progress.level, xp: data.xp.progress.totalXp })}
              </p>
              {data.xp.progress.nextLevelXp !== null && (
                <p className="text-sm text-muted-foreground">
                  {m.checkin_xp_to_level({
                    level: data.xp.progress.level + 1,
                    remaining: data.xp.progress.nextLevelXp - data.xp.progress.totalXp,
                  })}
                </p>
              )}
              {data.xp.task.completed ? (
                <p className="text-sm">{m.checkin_task_complete()}</p>
              ) : data.checkedIn ? (
                <form
                  className="space-y-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (subjectId) void run({ kind: 'claim', subjectId });
                  }}
                >
                  <label className="block text-sm font-medium" htmlFor={subjectInput}>
                    {m.checkin_subject()}
                  </label>
                  <p id={subjectHint} className="text-sm text-muted-foreground">
                    {m.checkin_subject_hint()} {scope.kind === 'realm' && m.checkin_realm_subject_hint()}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <input
                      id={subjectInput}
                      aria-describedby={subjectHint}
                      value={subjectAddress}
                      onChange={(event) => setSubjectAddress(event.currentTarget.value)}
                      maxLength={checkInSubjectInputLimit}
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      className="min-h-10 min-w-0 flex-1 basis-44 rounded-md border bg-background px-3 text-sm"
                      disabled={busy}
                    />
                    <Button type="submit" variant="outline" disabled={!canSubmit || !subjectId}>
                      {m.checkin_claim()}
                    </Button>
                  </div>
                </form>
              ) : (
                <p className="text-sm text-muted-foreground">{m.checkin_task_gate()}</p>
              )}
              <CheckInXpHistory scope={scope} viewer={viewer} open={historyOpen} onToggle={onToggleHistory} />
            </div>
          ) : data.xpUnavailable ? (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <p role="status">{m.checkin_xp_unavailable()}</p>
              <Button size="sm" type="button" variant="outline" onClick={() => void read.refetch()}>
                {m.checkin_retry()}
              </Button>
            </div>
          ) : null}
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <p role="status">{read.data?.kind === 'denied' ? m.checkin_denied() : m.checkin_unavailable()}</p>
          {read.data?.kind !== 'denied' && (
            <Button size="sm" type="button" variant="outline" onClick={() => void read.refetch()}>
              {m.checkin_retry()}
            </Button>
          )}
        </div>
      )}
      {busy ? (
        <p role="status" className="text-sm text-muted-foreground">
          {m.checkin_confirming()}
        </p>
      ) : null}
      {result ? (
        <p role="status" className="text-sm">
          {result === 'ineligible'
            ? m.checkin_ineligible()
            : result === 'denied'
              ? m.checkin_denied()
              : m.checkin_unavailable()}
        </p>
      ) : null}
    </section>
  );
}

function CheckInScopes({ viewer, preselectedRealmId }: { viewer: Viewer; preselectedRealmId: string | undefined }) {
  const heading = useId();
  const selectId = useId();
  const [selected, select] = useState(preselectedRealmId ?? '');
  const [historyScope, setHistoryScope] = useState<string | null>(null);
  const [cursors, setCursors] = useState<string[]>([]);
  const cursor = cursors.at(-1);
  const query = useQuery({
    ...personalRead,
    queryKey: ['check-in-realms', viewer.observation.subject, viewer.observation.id, cursor],
    queryFn: ({ signal }) => readCheckInRealms({ data: { subject: viewer.observation.subject, cursor }, signal }),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  });
  const page =
    viewer.current() && !query.isFetching && !query.isError && query.data?.kind === 'ready' ? query.data : null;
  const preselection = useQuery({
    ...personalRead,
    queryKey: ['check-in-space', viewer.observation.subject, viewer.observation.id, preselectedRealmId],
    queryFn: preselectedRealmId
      ? ({ signal }) =>
          readCheckInRealm({ data: { subject: viewer.observation.subject, realmId: preselectedRealmId }, signal })
      : skipToken,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  });
  const preselected =
    preselectedRealmId &&
    viewer.current() &&
    !preselection.isFetching &&
    !preselection.isError &&
    preselection.data?.kind === 'ready' &&
    preselection.data.realm.id === preselectedRealmId
      ? preselection.data.realm
      : null;
  const pageRealms = page?.realms.filter((realm) => realm.id !== preselectedRealmId) ?? [];
  const realms = preselected ? [preselected, ...pageRealms] : pageRealms;
  const next = page?.next;
  const currentRealm = realms.find((realm) => realm.id === selected);
  function selectRealm(realmId: string) {
    select(realmId);
    setHistoryScope((active) => (active === 'global' ? active : null));
  }
  function toggleHistory(scopeId: string) {
    setHistoryScope((active) => (active === scopeId ? null : scopeId));
  }
  function showPage(next: string[]) {
    selectRealm('');
    setCursors(next);
  }
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2 lg:gap-8">
      <ScopePanel
        title={m.checkin_global()}
        scope={{ kind: 'global' }}
        viewer={viewer}
        historyOpen={historyScope === 'global'}
        onToggleHistory={() => toggleHistory('global')}
      />
      <div className="min-w-0 space-y-4">
        <section aria-labelledby={heading} className="space-y-3">
          <h2 id={heading} className="text-lg font-semibold">
            {m.checkin_realm()}
          </h2>
          {selected === preselectedRealmId && !preselected && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <p role="status">
                {preselection.isPending || preselection.isFetching
                  ? m.checkin_scope_loading()
                  : preselection.data?.kind === 'denied'
                    ? m.checkin_denied()
                    : m.checkin_unavailable()}
              </p>
              {!preselection.isPending && !preselection.isFetching && preselection.data?.kind !== 'denied' && (
                <Button size="sm" type="button" variant="outline" onClick={() => void preselection.refetch()}>
                  {m.checkin_retry()}
                </Button>
              )}
            </div>
          )}
          {realms.length ? (
            <div className="space-y-2">
              <label htmlFor={selectId} className="block text-sm font-medium">
                {m.checkin_realm_label()}
              </label>
              <select
                id={selectId}
                value={currentRealm?.id ?? ''}
                onChange={(event) => selectRealm(event.currentTarget.value)}
                className="min-h-10 w-full min-w-0 rounded-md border bg-background px-3 text-sm"
              >
                <option value="">{m.checkin_realm_choose()}</option>
                {realms.map((realm) => (
                  <option key={realm.id} value={realm.id}>
                    {realm.name}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <p role="status">
                {query.isPending || query.isFetching
                  ? m.checkin_scope_loading()
                  : page
                    ? m.checkin_no_realms()
                    : m.checkin_unavailable()}
              </p>
              {!page &&
                !query.isPending &&
                !query.isFetching &&
                query.data?.kind !== 'denied' &&
                (query.data?.kind === 'restart' ? (
                  <Button size="sm" type="button" variant="outline" onClick={() => showPage([])}>
                    {m.checkin_restart_realms()}
                  </Button>
                ) : (
                  <Button size="sm" type="button" variant="outline" onClick={() => void query.refetch()}>
                    {m.checkin_retry()}
                  </Button>
                ))}
            </div>
          )}
          {page && (cursors.length > 0 || next) && (
            <div className="flex flex-wrap gap-2">
              {cursors.length > 0 && (
                <Button size="sm" type="button" variant="outline" onClick={() => showPage(cursors.slice(0, -1))}>
                  {m.checkin_previous_realms()}
                </Button>
              )}
              {next && (
                <Button size="sm" type="button" variant="outline" onClick={() => showPage([...cursors, next])}>
                  {m.checkin_next_realms()}
                </Button>
              )}
            </div>
          )}
        </section>
        {currentRealm && (
          <ScopePanel
            key={currentRealm.id}
            title={currentRealm.name}
            scope={{ kind: 'realm', realmId: currentRealm.id }}
            viewer={viewer}
            historyOpen={historyScope === currentRealm.id}
            onToggleHistory={() => toggleHistory(currentRealm.id)}
          />
        )}
      </div>
    </div>
  );
}

export function CheckInCurrent({ preselectedRealmId }: { preselectedRealmId?: string | undefined }) {
  const queryClient = useQueryClient();
  const owner = browserObservation(queryClient);
  const snapshot = useSyncExternalStore(owner.subscribe, owner.getSnapshot, owner.getServerSnapshot);
  const session = cachedBrowserSession(queryClient);
  const observation =
    snapshot.state === 'signed-in' && snapshot.observation.subject === session.subject ? snapshot.observation : null;
  return (
    <div className="mx-auto w-full max-w-4xl space-y-5 pb-6">
      <header className="space-y-2">
        <PageHeading>{m.checkin_title()}</PageHeading>
        <p className="text-sm text-muted-foreground">{m.checkin_intro()}</p>
      </header>
      {observation ? (
        <CheckInScopes
          key={`${observation.subject}:${observation.id}:${preselectedRealmId ?? ''}`}
          preselectedRealmId={preselectedRealmId}
          viewer={{ observation, csrfToken: session.csrfToken, current: () => owner.getSnapshot() === snapshot }}
        />
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          {session.state === 'unavailable'
            ? m.checkin_unavailable()
            : session.state === 'signed-out'
              ? m.checkin_denied()
              : m.checkin_scope_loading()}
        </p>
      )}
    </div>
  );
}
