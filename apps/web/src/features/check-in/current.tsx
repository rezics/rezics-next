import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { coverSrc } from '../../media/cover-src';
import { searchSubjectChoices } from '../../subject/choice-search';
import { identityPeers, identifierPreview } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../../resource-identifier';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { Progress } from '@rezics/ui/shadcn/progress';
import { Check } from 'lucide-react';
import { getLocale } from '../../paraglide/runtime.js';
import { keepPreviousData, skipToken, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ActivityLinks } from '../engagement/activity-links';
import { viewerExposureQuery } from '../../kernel/viewer-exposure';
import { personalRead } from '../../kernel/query';
import { m } from '../../paraglide/messages.js';
import { cachedBrowserSession } from '../../session/browser-state';
import { browserObservation, type BrowserReader } from '../../reader/lifetime/index';
import { PageHeading } from '../../shell/page-heading';
import { checkInSubjectFromInput, checkInSubjectInputLimit } from './address';
import { CheckInXpHistory, checkInXpHistoryKey, creditDay } from './history';
import {
  readCheckIn,
  readCheckInRealm,
  readCheckInRealms,
  submitCheckIn,
  type CheckInAction,
  type CheckInScope,
} from './server';

// Both version 1 daily tracks advance every 100 XP. Never derive a balance from the visible history.
const levelSpan = { 1: 100 } as const;

async function searchContributions(text: string, signal: AbortSignal) {
  if (text.length > checkInSubjectInputLimit) return [];
  const exact = checkInSubjectFromInput(text, location.origin);
  if (!exact && /^(?:\/|[a-z][a-z\d+.-]*:\/\/)/i.test(text.trim())) return [];
  return searchSubjectChoices(exact ?? text, signal);
}

type Viewer = { observation: BrowserReader; csrfToken: string | null; current: () => boolean };

type RealmPreview = ReturnType<typeof identifierPreview>;

function ScopePanel({
  title,
  summary,
  preview,
  scope,
  viewer,
  historyOpen,
  onHistoryChange,
}: {
  title: string;
  summary?: string | undefined;
  preview?: RealmPreview | undefined;
  scope: CheckInScope;
  viewer: Viewer;
  historyOpen: boolean;
  onHistoryChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const heading = useId();
  const detailId = useId();
  const context = summary || preview ? `${heading} ${detailId}` : heading;
  const scopeHeading = useRef<HTMLHeadingElement>(null);
  const claimInput = useRef<HTMLDivElement>(null);
  const activityButton = useRef<HTMLButtonElement>(null);
  const keyboardHandoff = useRef(false);
  const mounted = useRef(false);
  const inFlight = useRef(false);
  const [selection, setSelection] = useState<EntityPickerSubject[]>([]);
  const [pendingAction, setPendingAction] = useState<CheckInAction['kind'] | null>(null);
  const busy = pendingAction !== null;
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
  const readingScope = read.isPending || (!read.isFetchedAfterMount && read.isFetching);
  const data = !readingScope && !read.isError && viewer.current() && read.data?.kind === 'ready' ? read.data : null;
  useLayoutEffect(() => {
    if (historyOpen && !readingScope && !data?.xp) onHistoryChange(false);
  }, [historyOpen, readingScope, data?.xp, onHistoryChange]);
  // Re-read from the owner at rollover. A local clock cannot itself advance the recorded UTC day.
  const day = data?.day;
  const refresh = read.refetch;
  useEffect(() => {
    setResult(null);
  }, [day, data?.xp?.task.completed, data?.checkedIn]);
  useEffect(() => {
    if (!day || busy) return;
    const remaining = Date.parse(day + 'T00:00:00Z') + 86_400_000 - Date.now();
    if (!(remaining > 0 && remaining <= 86_400_000)) return;
    const timer = window.setTimeout(() => {
      if (mounted.current && viewer.current()) void refresh();
    }, remaining);
    return () => window.clearTimeout(timer);
  }, [day, refresh, busy, viewer]);
  const canSubmit = viewer.csrfToken !== null && !busy && !read.isFetching;
  const subjectId = selection[0]?.id;
  useLayoutEffect(() => {
    if (busy || read.isFetching || !keyboardHandoff.current) return;
    keyboardHandoff.current = false;
    const anchor = scopeHeading.current;
    if (!anchor || anchor.ownerDocument.activeElement !== anchor || !viewer.current()) return;
    if (data?.checkedIn && data.xp)
      (claimInput.current?.querySelector<HTMLInputElement>('input') ?? activityButton.current)?.focus();
  }, [busy, read.isFetching, data, viewer]);

  async function run(action: CheckInAction, keyboard: boolean) {
    if (!canSubmit || !viewer.csrfToken || inFlight.current || !current()) return;
    inFlight.current = true;
    // The submitting control may disappear. A reader who moves elsewhere keeps their new focus.
    keyboardHandoff.current = keyboard;
    if (keyboard) scopeHeading.current?.focus({ preventScroll: true });
    setPendingAction(action.kind);
    setResult(null);
    try {
      const outcome = await submitCheckIn({
        data: { scope, subject: viewer.observation.subject, action },
        headers: { 'X-CSRF-Token': viewer.csrfToken },
      }).catch(() => ({ kind: 'unavailable' as const }));
      if (!current()) return;
      // A response can be lost after commit. Only the independent read settles today's display.
      const refreshed = await read.refetch({ cancelRefetch: true });
      if (!current()) return;
      const observed = !refreshed.isError && refreshed.data?.kind === 'ready' ? refreshed.data : null;
      if (outcome.kind !== 'complete' && observed && observed.day === day) {
        const unconfirmed = action.kind === 'claim' ? observed.xp?.task.completed === false : !observed.checkedIn;
        if (unconfirmed) setResult(outcome.kind);
      }
      if (action.kind === 'claim' && observed?.xp?.task.completed) {
        setSelection([]);
        // Only a previously expanded activity list can be read again.
        void queryClient.resetQueries({ queryKey: checkInXpHistoryKey(viewer, scope), exact: true });
      }
    } finally {
      inFlight.current = false;
      if (current()) setPendingAction(null);
    }
  }

  const retryScope = (
    <Button
      size="sm"
      type="button"
      variant="outline"
      className="ui-control-sm"
      disabled={read.isFetching}
      onClick={() => {
        if (!current()) return;
        scopeHeading.current?.focus();
        void read.refetch();
      }}
    >
      {m.checkin_retry()}
    </Button>
  );
  return (
    <section aria-labelledby={heading} aria-busy={read.isFetching || undefined} className="min-w-0 space-y-4">
      <div className="space-y-1">
        <h2
          aria-describedby={summary || preview ? detailId : undefined}
          id={heading}
          ref={scopeHeading}
          tabIndex={-1}
          className="min-w-0 scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] text-xl font-semibold wrap-anywhere"
        >
          {scope.kind === 'realm' && data ? (
            <a
              href={`/${getLocale()}/realms/${encodeURIComponent(scope.realmId)}`}
              className="rounded-sm underline-offset-4 hover:underline focus-visible:underline"
            >
              {title}
            </a>
          ) : (
            title
          )}
        </h2>
        {(summary || preview) && (
          <p id={detailId} className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
            {summary}
            {preview && <ResourceIdentifier value={preview.value} preview={preview} label={title} />}
          </p>
        )}
      </div>

      {readingScope ? (
        <div role="status" className="space-y-3">
          <span className="sr-only">{m.checkin_scope_loading()}</span>
          <Skeleton aria-hidden="true" className="h-11 w-28 rounded-full motion-reduce:animate-none" />
          <Skeleton aria-hidden="true" className="h-4 w-3/4 motion-reduce:animate-none" />
        </div>
      ) : data ? (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {data.checkedIn ? (
              <p role="status" className="flex items-center gap-2 font-medium">
                <Check aria-hidden="true" className="size-4" />
                {m.checkin_complete()}
              </p>
            ) : (
              <Button
                type="button"
                className="ui-control"
                aria-describedby={context}
                disabled={!canSubmit}
                onClick={(event) => void run({ kind: 'check-in' }, event.detail === 0)}
              >
                {m.checkin_action()}
              </Button>
            )}
            <time dateTime={data.day} className="text-sm text-muted-foreground">
              {creditDay(data.day)}
            </time>
          </div>
          {data.xp ? (
            <div className="space-y-3">
              <div className="space-y-2 border-y py-4 text-sm tabular-nums">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <p className="font-semibold">
                    {m.checkin_xp({ level: data.xp.progress.level, xp: data.xp.progress.totalXp })}
                  </p>
                  {data.xp.progress.nextLevelXp !== null && (
                    <p className="text-muted-foreground">
                      {m.checkin_xp_to_level({
                        level: data.xp.progress.level + 1,
                        remaining: data.xp.progress.nextLevelXp - data.xp.progress.totalXp,
                      })}
                    </p>
                  )}
                </div>
                {data.xp.progress.nextLevelXp !== null && (
                  <Progress
                    className="[&_[data-slot=progress-track]]:h-1.5"
                    aria-label={m.checkin_xp({ level: data.xp.progress.level, xp: data.xp.progress.totalXp })}
                    aria-valuetext={m.checkin_xp_to_level({
                      level: data.xp.progress.level + 1,
                      remaining: data.xp.progress.nextLevelXp - data.xp.progress.totalXp,
                    })}
                    min={data.xp.progress.nextLevelXp - levelSpan[data.xp.progress.version]}
                    max={data.xp.progress.nextLevelXp}
                    value={data.xp.progress.totalXp}
                  />
                )}
              </div>
              <div className="space-y-1">
                <h3 className="font-medium leading-snug">
                  {data.xp.task.id === 'catalogue_adoption' ? m.checkin_task_catalogue() : m.rw_personal_realm_task()}
                </h3>
                <p className="text-sm text-muted-foreground">{m.checkin_award_rule()}</p>
              </div>
              {data.xp.task.completed ? (
                <p className="flex items-center gap-2 text-sm" role="status">
                  <Check aria-hidden="true" className="size-4" />
                  {m.checkin_task_complete()}
                </p>
              ) : data.checkedIn ? (
                <form
                  className="space-y-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (subjectId)
                      void run({ kind: 'claim', subjectId }, !!event.currentTarget.querySelector(':focus-visible'));
                  }}
                >
                  <div ref={claimInput} className="max-w-lg space-y-2">
                    <p className="text-sm font-medium">{m.checkin_subject()}</p>
                    <p className="text-sm text-muted-foreground">
                      {m.checkin_subject_hint()} {scope.kind === 'realm' && m.checkin_realm_subject_hint()}
                    </p>
                    <EntityPicker
                      label={m.checkin_subject()}
                      placeholder={m.checkin_subject()}
                      src={coverSrc}
                      search={searchContributions}
                      canSearchAll={(text) =>
                        text.length <= checkInSubjectInputLimit && searchSubjectChoices.canSearchAll(text)
                      }
                      searchPage={searchSubjectChoices.page}
                      value={selection}
                      onValueChange={(selected) => {
                        setResult(null);
                        setSelection(selected);
                      }}
                      disabled={busy}
                    />
                  </div>
                  <Button
                    type="submit"
                    className="ui-control"
                    aria-describedby={context}
                    disabled={!canSubmit || !subjectId}
                  >
                    {m.checkin_claim()}
                  </Button>
                </form>
              ) : (
                <p className="text-sm text-muted-foreground">{m.checkin_task_gate()}</p>
              )}
              <CheckInXpHistory
                scope={scope}
                title={preview ? `${title} · ${preview.text}` : title}
                heading={context}
                triggerRef={activityButton}
                viewer={viewer}
                open={historyOpen}
                refreshing={pendingAction === 'claim'}
                onOpenChange={onHistoryChange}
                onReturn={() => {
                  if (!current()) return;
                  onHistoryChange(false);
                  scopeHeading.current?.focus();
                }}
              />
            </div>
          ) : data.xpUnavailable ? (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <p role="status">{m.checkin_xp_unavailable()}</p>
              {retryScope}
            </div>
          ) : null}
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <p role="status">{read.data?.kind === 'denied' ? m.checkin_denied() : m.checkin_unavailable()}</p>
          {read.data?.kind !== 'denied' && retryScope}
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

type RealmSelection = {
  preselectedRealmId?: string | undefined;
  changingRealm?: boolean;
  onSelectRealm?: ((realm: string) => void) | undefined;
};

function CheckInScopes({
  viewer,
  preselectedRealmId,
  changingRealm,
  onSelectRealm,
}: RealmSelection & { viewer: Viewer }) {
  const heading = useId();
  const pickerHeading = useRef<HTMLHeadingElement>(null);
  const picker = useRef<HTMLButtonElement>(null);
  const pageFocus = useRef(false);
  const selectId = useId();
  const [realmFirst] = useState(!!preselectedRealmId);
  const [localRealm, select] = useState(preselectedRealmId ?? '');
  const selected = onSelectRealm ? (preselectedRealmId ?? '') : localRealm;
  // Keep only the selected abbreviation when its comparison page leaves the picker.
  const [retained, retain] = useState<RealmPreview>();
  const [historyScope, setHistoryScope] = useState<string | null>(null);
  const [cursors, setCursors] = useState<string[]>([]);
  const cursor = cursors.at(-1);
  const query = useQuery({
    ...personalRead,
    placeholderData: keepPreviousData,
    queryKey: ['check-in-realms', viewer.observation.subject, viewer.observation.id, cursor],
    queryFn: ({ signal }) => readCheckInRealms({ data: { subject: viewer.observation.subject, cursor }, signal }),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  });
  useLoadingFeedback(query.isPlaceholderData);
  const page = viewer.current() && !query.isError && query.data?.kind === 'ready' ? query.data : null;
  // A URL hint always needs an exact membership read. A local choice outside its page does too.
  const exactRealmId =
    selected && (selected === preselectedRealmId || !page?.realms.some((realm) => realm.id === selected))
      ? selected
      : undefined;
  const preselection = useQuery({
    ...personalRead,
    queryKey: ['check-in-realm', viewer.observation.subject, viewer.observation.id, exactRealmId],
    queryFn: exactRealmId
      ? ({ signal }) =>
          readCheckInRealm({ data: { subject: viewer.observation.subject, realmId: exactRealmId }, signal })
      : skipToken,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  });
  const preselected =
    exactRealmId &&
    viewer.current() &&
    preselection.isFetchedAfterMount &&
    !preselection.isError &&
    preselection.data?.kind === 'ready' &&
    preselection.data.realm.id === exactRealmId
      ? preselection.data.realm
      : null;
  const pageRealms = page?.realms.filter((realm) => realm.id !== exactRealmId) ?? [];
  const realms = preselected ? [preselected, ...pageRealms] : pageRealms;
  const next = page?.next;
  const currentRealm = changingRealm ? undefined : realms.find((realm) => realm.id === selected);
  const namesakes = identityPeers(
    realms,
    (realm) => realm.id,
    (realm) => [realm.name],
  );
  const ties = identityPeers(
    realms,
    (realm) => realm.id,
    (realm) => [realm.name, realm.summary],
  );
  function previewFor(id: string) {
    const peers = ties.get(id);
    if (peers) return identifierPreview(id, peers);
    return id === selected && retained?.value === id ? retained : undefined;
  }
  const resolving = changingRealm || (!!exactRealmId && !preselected && preselection.isFetching);
  const pageFailed = query.isError || query.data?.kind === 'unavailable';
  useLayoutEffect(() => {
    if (historyScope && historyScope !== 'global' && historyScope !== currentRealm?.id) setHistoryScope(null);
  }, [currentRealm?.id, historyScope]);
  useLayoutEffect(() => {
    if (!pageFocus.current || query.isPlaceholderData || query.isPending || query.isFetching) return;
    pageFocus.current = false;
    const target = pickerHeading.current;
    if (target && target.ownerDocument.activeElement === target && page?.realms.length) picker.current?.focus();
  }, [cursor, page, query.isPlaceholderData, query.isPending, query.isFetching]);
  function selectRealm(realmId: string) {
    if (!viewer.current() || query.isPlaceholderData) return;
    if (!realmId && !page?.realms.length) pickerHeading.current?.focus();
    retain(previewFor(realmId));
    if (onSelectRealm) onSelectRealm(realmId);
    else select(realmId);
    setHistoryScope((active) => (active === 'global' ? active : null));
  }
  function changeHistory(scopeId: string, open: boolean) {
    if (viewer.current()) setHistoryScope((active) => (open ? scopeId : active === scopeId ? null : active));
  }
  function anchorPicker() {
    // A page control can disappear. Only move on to the picker if focus stays at this heading.
    pickerHeading.current?.focus();
    pageFocus.current = true;
  }
  function showPage(next: string[]) {
    if (!viewer.current() || query.isPlaceholderData) return;
    anchorPicker();
    retain(previewFor(selected));
    setCursors(next);
  }
  const globalPanel = (
    <ScopePanel
      title={m.checkin_global()}
      scope={{ kind: 'global' }}
      viewer={viewer}
      historyOpen={historyScope === 'global'}
      onHistoryChange={(open) => changeHistory('global', open)}
    />
  );
  const realmPanel = (
    <div className="min-w-0 space-y-4">
      <section
        aria-labelledby={heading}
        aria-busy={query.isPlaceholderData || resolving || undefined}
        className="space-y-3"
      >
        <h2
          ref={pickerHeading}
          tabIndex={-1}
          id={heading}
          className="scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] text-xl font-semibold"
        >
          {m.checkin_realm()}
        </h2>
        {(changingRealm || (exactRealmId && !preselected)) && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <p role="status">
              {changingRealm || preselection.isPending || preselection.isFetching
                ? m.checkin_scope_loading()
                : preselection.data?.kind === 'denied'
                  ? m.checkin_denied()
                  : m.checkin_unavailable()}
            </p>
            {!resolving && !preselection.isPending && preselection.data?.kind !== 'denied' && (
              <Button
                size="sm"
                type="button"
                variant="outline"
                className="ui-control-sm"
                onClick={() => {
                  if (!viewer.current()) return;
                  pickerHeading.current?.focus();
                  void preselection.refetch();
                }}
              >
                {m.checkin_retry()}
              </Button>
            )}
          </div>
        )}
        {realms.length || resolving ? (
          <div className="space-y-2">
            <label htmlFor={selectId} className="sr-only">
              {m.checkin_realm_label()}
            </label>
            <ChoiceField
              wrap
              disabled={query.isPlaceholderData}
              ref={picker}
              id={selectId}
              value={currentRealm?.id ?? ''}
              onValueChange={selectRealm}
              className="scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)]"
              items={[
                { value: '', label: resolving ? m.checkin_scope_loading() : m.checkin_realm_choose() },
                ...realms.map(({ id, name, summary }) => {
                  const preview = previewFor(id);
                  const detail = namesakes.has(id) && summary;
                  return {
                    value: id,
                    label:
                      detail || preview ? (
                        <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 text-start">
                          <span>{name}</span>
                          {detail && (
                            <span className="order-last basis-full text-sm text-muted-foreground [[data-slot=select-value]_&]:sr-only">
                              {detail}
                            </span>
                          )}
                          {preview && (
                            <bdi dir="ltr" className="font-mono text-xs">
                              {preview.text}
                            </bdi>
                          )}
                        </span>
                      ) : (
                        name
                      ),
                  };
                }),
              ]}
            />
          </div>
        ) : null}
        {(!page || (!page.realms.length && !resolving)) && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <p role="status">
              {query.isPending || query.isFetching
                ? m.checkin_scope_loading()
                : !page
                  ? m.rwchecklogs_list_unavailable()
                  : next || cursor || selected
                    ? m.rwchecklogs_empty_page()
                    : m.checkin_no_realms()}
            </p>
            {!page &&
              !query.isPending &&
              !query.isFetching &&
              query.data?.kind !== 'denied' &&
              (query.data?.kind === 'restart' ? (
                <Button
                  size="sm"
                  type="button"
                  variant="outline"
                  className="ui-control-sm"
                  onClick={() => showPage([])}
                >
                  {m.checkin_restart_realms()}
                </Button>
              ) : (
                <Button
                  size="sm"
                  type="button"
                  variant="outline"
                  className="ui-control-sm"
                  onClick={() => {
                    if (!viewer.current()) return;
                    anchorPicker();
                    void query.refetch();
                  }}
                >
                  {m.checkin_retry()}
                </Button>
              ))}
          </div>
        )}
        {(page || pageFailed) && (cursors.length > 0 || next) && (
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span role="status" className="me-auto text-sm tabular-nums text-muted-foreground">
              {query.isPlaceholderData || (pageFailed && query.isFetching)
                ? m.checkin_scope_loading()
                : m.subject_connections_page_status({ page: cursors.length + 1 })}
            </span>
            {cursors.length > 0 && (
              <Button
                size="sm"
                type="button"
                variant="outline"
                className="ui-control-sm"
                disabled={query.isPlaceholderData || (pageFailed && query.isFetching)}
                onClick={() => showPage(cursors.slice(0, -1))}
              >
                {m.checkin_previous_realms()}
              </Button>
            )}
            {next && (
              <Button
                size="sm"
                type="button"
                variant="outline"
                className="ui-control-sm"
                disabled={query.isPlaceholderData}
                onClick={() => showPage([...cursors, next])}
              >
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
          summary={currentRealm.summary}
          preview={previewFor(currentRealm.id)}
          scope={{ kind: 'realm', realmId: currentRealm.id }}
          viewer={viewer}
          historyOpen={historyScope === currentRealm.id}
          onHistoryChange={(open) => changeHistory(currentRealm.id, open)}
        />
      )}
    </div>
  );
  return (
    <div className="grid min-w-0 items-start gap-6 border-t pt-5 lg:grid-cols-2 lg:gap-8">
      {realmFirst ? realmPanel : globalPanel}
      <div className="min-w-0 border-t pt-5 lg:border-s lg:border-t-0 lg:ps-8 lg:pt-0">
        {realmFirst ? globalPanel : realmPanel}
      </div>
    </div>
  );
}

export function CheckInCurrent({ preselectedRealmId, onSelectRealm, changingRealm = false }: RealmSelection) {
  const queryClient = useQueryClient();
  const owner = browserObservation(queryClient);
  const snapshot = useSyncExternalStore(owner.subscribe, owner.getSnapshot, owner.getServerSnapshot);
  const session = cachedBrowserSession(queryClient);
  const observation =
    snapshot.state === 'signed-in' && snapshot.observation.subject === session.subject ? snapshot.observation : null;
  const exposure = useQuery(viewerExposureQuery(observation ?? undefined));
  return (
    <div className="mx-auto w-full min-w-0 max-w-4xl space-y-5 pb-6 wrap-anywhere">
      <header className="space-y-2">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-5">
          <PageHeading>{m.checkin_title()}</PageHeading>
          {observation &&
            !exposure.isFetching &&
            !exposure.isError &&
            exposure.data?.state === 'ready' &&
            exposure.data.subject === observation.subject && (
              <ActivityLinks
                owner={JSON.stringify([observation.subject, observation.id])}
                from="check-in"
                admitted={exposure.data.admitted}
              />
            )}
        </div>
        <p className="text-sm text-muted-foreground">{m.checkin_intro()}</p>
      </header>
      {observation ? (
        <CheckInScopes
          key={`${observation.subject}:${observation.id}`}
          onSelectRealm={onSelectRealm}
          changingRealm={changingRealm}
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
