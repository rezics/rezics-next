import { useRetryWait } from '@rezics/ui/hooks/use-retry-wait';
import { SearchProgress, preparationDelay } from '../../search/search-window/progress';
import { rememberCursor, seenCursor, type CursorHistory } from '../../search/visited-pages';
import { CataloguePageNavigation } from '../../search/catalogue-page-navigation';
import { ResourceIdentifier } from '../../resource-identifier';
import * as SharedSelect from '@rezics/ui/shadcn/select';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ArrowUp, Check, ChevronRight } from 'lucide-react';
import { FilterButton } from '@rezics/ui/filter-panel';
import {
  ProviderReviewActions,
  providerOutcomeText,
  type ProviderReviewTransport,
} from './provider-review-actions-view';
import { Button } from '@rezics/ui/shadcn/button';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { PageHeading } from '../../shell/page-heading';
import { EmptyState } from '@rezics/ui/empty-state';
import { Field, FieldGroup, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { pageText } from '../pages/reading-values';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { subjectHref } from '../../subject/subject-href';
import {
  globalReviewContext,
  firstProviderQueuePage,
  nextProviderQueuePage,
  previousProviderQueuePage,
  providerQueueCursor,
  providerQueueHistoryLimit,
  validQueueScope,
  type QueuePageHistory,
  type QueueScope,
  type QueueState,
  type QueueTransport,
  type ProviderQueuePage,
  type ProviderQueueRead,
  type ProviderQueueReturnVisit,
  type ProviderQueueRow,
} from './provider-queue';
import {
  providerRowAllows,
  providerRowIsConcealed,
  providerRowIsSelectable,
  providerRowKey,
} from './provider-review-actions';
import { ProviderContextChoiceField } from './provider-context-choice-view';
import {
  providerSourceLabel,
  providerChoices,
  unavailableProviderContexts,
  type ProviderContextChoice,
  type ProviderContextLookup,
  type ProviderContextSource,
} from './provider-context-choice';
import { providerAlwaysCurrent, useProviderVisit, type ProviderVisit } from './provider-visit';

type QueueLoad = {
  visitId: string;
  id: string;
  scope: QueueScope;
  choice: ProviderContextChoice;
  initial: QueueState;
  initialReturn?: ProviderQueueReturnVisit;
};

/** Private event-owned reads retain the original no-private-SSR contract. */
export function ProviderQueue({
  transport,
  contexts = unavailableProviderContexts,
  initial = { state: 'idle' },
  initialScope,
  initialChoice,
  initialReturn,
  onReviewCandidate,
  activeTab = true,
  hideHeading = false,
  canWrite = true,
  current = providerAlwaysCurrent,
}: {
  transport: QueueTransport;
  contexts?: ProviderContextSource;
  initial?: QueueState;
  initialScope?: QueueScope;
  initialChoice?: ProviderContextChoice;
  initialReturn?: ProviderQueueReturnVisit | undefined;
  activeTab?: boolean;
  hideHeading?: boolean;
  onReviewCandidate?: ((visit: Omit<ProviderQueueReturnVisit, 'id'>) => boolean | void) | undefined;
  canWrite?: boolean;
  current?: () => boolean;
}) {
  const id = useId();
  const locale = getLocale();
  const identity = useMemo(
    () => ({}),
    [transport, contexts, canWrite, initialScope?.source, initialScope?.context, initialScope?.status],
  );
  const visit = useProviderVisit(current, identity);
  const startingScope = initialScope ?? initialReturn?.scope;
  const startingChoice =
    initialChoice ??
    (startingScope?.context === globalReviewContext
      ? { id: globalReviewContext, label: m.prq_global() }
      : initialReturn
        ? { id: initialReturn.scope.context, label: initialReturn.contextLabel }
        : null);
  const [source, setSource] = useState(startingScope?.source ?? '');
  const [custom, setCustom] = useState(!!source && !providerChoices.has(source));
  const [choice, setChoice] = useState<ProviderContextChoice | null>(startingChoice);
  const [status, setStatus] = useState<QueueScope['status']>(startingScope?.status ?? 'pending');
  const [invalidSource, setInvalidSource] = useState(false);
  const [choiceDenied, setChoiceDenied] = useState(false);
  const [changingContext, setChangingContext] = useState(false);
  const [actionHeld, setActionHeld] = useState(false);
  const [openFilters, setOpenFilters] = useState(false);
  const filterButton = useRef<HTMLButtonElement>(null);
  const filters = useRef<HTMLFormElement>(null);
  const formVersion = useRef(0);
  const choiceVersion = useRef(0);
  const lookup = useRef<ProviderContextLookup>({ query: '' });
  const [choiceEpoch, setChoiceEpoch] = useState(0);
  const renderedForm = formVersion.current;
  const renderedChoice = choiceVersion.current;
  const chooserCurrent = useMemo(() => {
    const generation = formVersion.current;
    return () => visit.live() && generation === formVersion.current;
  }, [visit, choiceEpoch]);
  function replaceForm() {
    formVersion.current++;
    setChangingContext(false);
    setChoiceEpoch((value) => value + 1);
  }
  const [load, setLoad] = useState<QueueLoad | null>(() =>
    startingScope && startingChoice
      ? {
          visitId: visit.id,
          id: crypto.randomUUID(),
          scope: startingScope,
          choice: startingChoice,
          initial: initialReturn ? { state: 'loading' } : initial,
          ...(initialReturn ? { initialReturn } : {}),
        }
      : null,
  );
  const active = useRef(load?.id);
  const owned = useRef(visit);
  if (owned.current !== visit) {
    owned.current = visit;
    active.current = undefined;
    lookup.current = { query: '' };
    setChangingContext(false);
    setChoiceDenied(false);
    setLoad(null);
    setChoice(null);
  }
  const replace = (next: QueueLoad | null) => {
    active.current = next?.id;
    setOpenFilters(false);
    setLoad(next);
  };
  const invalidate = () => {
    if (visit.live()) replace(null);
  };
  function chooseSource(next: string) {
    if (!visit.live() || renderedForm !== formVersion.current || actionHeld || next === source) return;
    replaceForm();
    invalidate();
    setSource(next);
    setInvalidSource(false);
  }
  const loadedCurrent = useMemo(() => () => visit.live() && active.current === load?.id, [visit, load?.id]);
  return (
    <section className="@container/queue mx-auto flex w-full max-w-5xl min-w-0 flex-col gap-5 wrap-anywhere">
      {!hideHeading && <PageHeading>{m.prq_title()}</PageHeading>}
      <form
        id={id + '-filters'}
        ref={filters}
        hidden={!!load && (!openFilters || actionHeld)}
        className="scroll-mt-24 pb-4"
        onKeyDown={(event) => {
          if (
            event.key !== 'Escape' ||
            event.defaultPrevented ||
            event.nativeEvent.isComposing ||
            !openFilters ||
            !loadedCurrent() ||
            actionHeld ||
            changingContext
          )
            return;
          event.preventDefault();
          setOpenFilters(false);
          filterButton.current?.focus();
        }}
        onSubmit={(event) => {
          event.preventDefault();
          if (
            !visit.live() ||
            renderedForm !== formVersion.current ||
            renderedChoice !== choiceVersion.current ||
            active.current !== load?.id ||
            changingContext ||
            actionHeld
          )
            return;
          const scope = { source: source.trim(), context: choice?.id ?? '', status };
          if (!validQueueScope(scope)) {
            filters.current?.querySelector<HTMLInputElement>('[data-code]')?.focus();
            setInvalidSource(!/^[a-z][a-z0-9_-]{0,31}$/.test(source.trim()));
            return;
          }
          if (!choice) return;
          setInvalidSource(false);
          replace({
            visitId: visit.id,
            id: crypto.randomUUID(),
            scope,
            choice: { ...choice },
            initial: { state: 'loading' },
          });
        }}
      >
        <fieldset disabled={actionHeld} className="min-w-0">
          <FieldGroup className="grid min-w-0 items-start gap-5 @min-[44rem]/queue:grid-cols-2">
            <Field className="min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span id={id + '-providers'} className="text-sm font-medium">
                  {m.prq_source()}
                </span>
                <Button
                  type="button"
                  className="ui-control-sm whitespace-normal px-0 text-end"
                  variant="link"
                  aria-expanded={custom}
                  aria-controls={id + '-code'}
                  onClick={() => {
                    if (!visit.live() || renderedForm !== formVersion.current) return;
                    setCustom(!custom);
                    if (custom && !providerChoices.has(source)) chooseSource('');
                    if (!custom)
                      requestAnimationFrame(() => {
                        const code = filters.current?.querySelector<HTMLInputElement>('[data-code]');
                        code?.focus();
                        code?.select();
                      });
                  }}
                >
                  {custom ? m.prq_cancel() : m.provider_scope_source_help()}
                </Button>
              </div>
              <div role="group" aria-labelledby={id + '-providers'} className="grid grid-cols-2 gap-2">
                {Array.from(providerChoices, ([key, label]) => (
                  <Button
                    type="button"
                    key={key}
                    data-provider
                    aria-pressed={source === key}
                    variant={source === key ? 'default' : 'outline'}
                    className="ui-control w-full"
                    onClick={() => {
                      chooseSource(key);
                      setCustom(false);
                    }}
                  >
                    {source === key && <Check aria-hidden className="size-4" />}
                    {label}
                  </Button>
                ))}
              </div>
              <div id={id + '-code'} hidden={!custom}>
                <FieldLabel className="sr-only" htmlFor={id + '-source'}>
                  {m.prq_source()}
                </FieldLabel>
                <Input
                  data-code
                  id={id + '-source'}
                  value={source}
                  maxLength={32}
                  autoComplete="off"
                  aria-invalid={invalidSource}
                  aria-describedby={invalidSource ? id + '-source-help' : undefined}
                  autoCapitalize="none"
                  spellCheck={false}
                  onChange={(event) => chooseSource(event.target.value)}
                />
                {invalidSource && (
                  <p role="alert" id={id + '-source-help'} className="mt-2 text-sm text-destructive">
                    {m.provider_scope_source_invalid()}
                  </p>
                )}
              </div>
            </Field>
            <ProviderContextChoiceField
              key={`${visit.id}:${choiceEpoch}`}
              source={contexts}
              locale={locale}
              current={chooserCurrent}
              selected={choice}
              editing={changingContext}
              onEditingChange={(editing) => {
                if (!chooserCurrent()) return;
                choiceVersion.current++;
                setChangingContext(editing);
              }}
              initialLookup={lookup.current}
              remember={(next) => {
                if (chooserCurrent()) lookup.current = next;
              }}
              onChange={(next) => {
                if (!chooserCurrent()) return;
                choiceVersion.current++;
                invalidate();
                setChangingContext(false);
                setChoice(next);
                setChoiceDenied(false);
              }}
            />
            <Field>
              <FieldLabel htmlFor={`${id}-status`}>{m.prq_status()}</FieldLabel>
              <SharedSelect.Select
                value={status}
                items={[
                  { value: 'pending', label: m.prq_pending() },
                  { value: 'accepted_unselected', label: m.prq_accepted() },
                ]}
                onValueChange={(value) => {
                  if (value === null) return;
                  if (!visit.live() || renderedForm !== formVersion.current) return;
                  replaceForm();
                  invalidate();
                  setStatus(value as QueueScope['status']);
                }}
              >
                <SharedSelect.SelectTrigger id={`${id}-status`} className="w-full">
                  <SharedSelect.SelectValue />
                </SharedSelect.SelectTrigger>
                <SharedSelect.SelectContent>
                  <SharedSelect.SelectGroup>
                    <SharedSelect.SelectItem value="pending">{m.prq_pending()}</SharedSelect.SelectItem>
                    <SharedSelect.SelectItem value="accepted_unselected">{m.prq_accepted()}</SharedSelect.SelectItem>
                  </SharedSelect.SelectGroup>
                </SharedSelect.SelectContent>
              </SharedSelect.Select>
            </Field>
            <div className="self-end">
              <Button
                className="ui-control w-full"
                type="submit"
                disabled={!choice || changingContext || !source.trim()}
              >
                {m.prq_load()}
              </Button>
            </div>
          </FieldGroup>
        </fieldset>
      </form>
      {load && load.visitId === visit.id && visit.live() ? (
        <ProviderQueueResults
          key={`${load.id}:${visit.id}`}
          filterTrigger={
            <FilterButton
              ref={filterButton}
              label={m.search_filters()}
              className="ms-auto"
              aria-expanded={openFilters && !actionHeld}
              aria-controls={id + '-filters'}
              disabled={actionHeld || changingContext}
              onClick={() => {
                if (!loadedCurrent()) return;
                setOpenFilters(!openFilters);
                if (!openFilters)
                  requestAnimationFrame(() => {
                    if (!loadedCurrent() || !filters.current || filters.current.hidden) return;
                    filters.current
                      .querySelector<HTMLElement>(custom ? '[data-code]' : '[data-provider][aria-pressed=true]')
                      ?.focus({ preventScroll: true });
                    filters.current.scrollIntoView({ block: 'nearest' });
                  });
              }}
            />
          }
          transport={transport}
          contexts={contexts}
          scope={load.scope}
          choice={load.choice}
          initial={load.initial}
          initialReturn={load.initialReturn}
          current={loadedCurrent}
          canWrite={canWrite}
          locale={locale}
          onReviewCandidate={onReviewCandidate}
          activeTab={activeTab}
          actionHeld={actionHeld}
          onActionHeldChange={setActionHeld}
          onChoiceResolved={(next) => {
            if (loadedCurrent())
              setChoice((previous) => (previous?.id === next.id ? { ...previous, label: next.label } : next));
          }}
          onChoiceRefused={() => {
            if (loadedCurrent()) {
              lookup.current = { query: '' };
              replaceForm();
              replace(null);
              setChoice(null);
              setChoiceDenied(true);
            }
          }}
        />
      ) : choiceDenied ? (
        <p role="status">{m.provider_scope_denied()}</p>
      ) : null}
    </section>
  );
}

function suggestionStatus({ candidate }: ProviderQueueRow) {
  if (candidate.retracted !== null) return m.candidate_retracted();
  if (candidate.decision === 'rejected') return m.candidate_rejected_state();
  if (candidate.decision !== 'accepted') return m.prq_pending();
  return candidate.rank === 'normal' || candidate.rank === 'preferred' ? m.candidate_selected() : m.prq_accepted();
}

function ProviderQueueResults({
  filterTrigger,
  transport,
  contexts,
  scope,
  choice: originalChoice,
  initial,
  initialReturn,
  current,
  canWrite,
  locale,
  onReviewCandidate,
  activeTab,
  actionHeld,
  onActionHeldChange,
  onChoiceResolved,
  onChoiceRefused,
}: {
  filterTrigger: ReactNode;
  transport: QueueTransport;
  contexts: ProviderContextSource;
  scope: QueueScope;
  choice: ProviderContextChoice;
  initial: QueueState;
  initialReturn?: ProviderQueueReturnVisit | undefined;
  current: () => boolean;
  canWrite: boolean;
  locale: string;
  onReviewCandidate?: ((visit: Omit<ProviderQueueReturnVisit, 'id'>) => boolean | void) | undefined;
  activeTab: boolean;
  actionHeld: boolean;
  onActionHeldChange: (held: boolean) => void;
  onChoiceResolved: (choice: ProviderContextChoice) => void;
  onChoiceRefused: () => void;
}) {
  const visit = useProviderVisit(current, transport);
  const results = useRef<HTMLDivElement>(null);
  const scopeHeading = useRef<HTMLHeadingElement>(null);
  const jumpList = useRef<HTMLDetailsElement>(null);
  const [page, setPage] = useState(initial);
  const [choice, setChoice] = useState(originalChoice);
  const [history, setHistory] = useState<QueuePageHistory>(initialReturn?.history ?? firstProviderQueuePage());
  const historyRef = useRef(history);
  const [returnCandidate, setReturnCandidate] = useState(initialReturn?.candidate);
  const [busy, setBusy] = useState(false);
  const focusOnRead = useRef(false);
  const focusReturn = useRef(!!initialReturn);
  useEffect(() => {
    if (!busy && focusOnRead.current) {
      focusOnRead.current = false;
      const restore = focusReturn.current;
      focusReturn.current = false;
      if (returned && restore) {
        jumpTo(returned, true);
      } else focusQueue();
    }
  }, [busy, page]);
  function focusQueue() {
    if (!visit.live()) return;
    scopeHeading.current?.focus({ preventScroll: true });
    scopeHeading.current?.scrollIntoView?.({ block: 'start' });
  }
  useLoadingFeedback(busy);
  const refreshed = useRef(new WeakMap<ProviderQueueRead, QueueState>());
  const running = useRef(false);
  const requests = useRef(0);
  const requestAtRender = requests.current;
  const [actionEpoch, setActionEpoch] = useState(0);
  const actionOwned = useRef(false);
  const custodyBusy = useRef(false);
  const [custodyLocked, setCustodyLocked] = useState(false);
  const [showingResults, setShowingResults] = useState(false);
  const rowsLive = useRef(true);
  const actionCurrent = useMemo(() => () => visit.live() && rowsLive.current, [visit, actionEpoch]);
  const session = useRef(
    initialReturn?.session ??
      (initial.state === 'ready' || initial.state === 'preparing' ? initial.session : undefined),
  );
  const activeProgress = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => activeProgress.current?.abort(), [visit]);
  const progressHistory = useRef<CursorHistory | undefined>(undefined);
  const waiting = useRetryWait(page.state === 'unavailable' ? page.retryAt : undefined);
  const started = useRef<ProviderVisit | null>(null);
  const lastVisit = useRef(visit);
  if (lastVisit.current !== visit) {
    lastVisit.current = visit;
    running.current = false;
    rowsLive.current = true;
  }
  useEffect(() => {
    if (initial.state === 'loading' && started.current !== visit && visit.live()) {
      started.current = visit;
      queueMicrotask(() => {
        if (visit.live()) void read();
      });
    }
  }, [visit]);
  async function resolved(signal?: AbortSignal): Promise<boolean> {
    if (!visit.live()) return false;
    if (contexts === unavailableProviderContexts) return true; // Typed standalone recording seam only.
    const result = await contexts.resolve(scope.context);
    if (signal?.aborted || !visit.live()) return false;
    if ('kind' in result || result.context.id !== scope.context || result.context.state !== 'active') {
      if ('kind' in result && result.kind === 'unavailable') setPage({ state: 'unavailable' });
      else onChoiceRefused();
      return false;
    }
    const label = pageText(result.context.labels, locale).text;
    const confirmed = {
      preview: choice.preview,
      id: scope.context,
      label: scope.context === globalReviewContext ? m.prq_global() : label || m.provider_scope_unnamed(),
    };
    setChoice(confirmed);
    onChoiceResolved(confirmed);
    return true;
  }
  function rememberHistory(next: QueuePageHistory) {
    historyRef.current = next;
    setHistory(next);
  }
  function advance() {
    if (page.state !== 'preparing' || !visit.live() || actionOwned.current || running.current || custodyBusy.current)
      return;
    const current = historyRef.current;
    const controller = new AbortController();
    activeProgress.current = controller;
    if (!page.next) {
      void read(current, providerQueueCursor(current), controller.signal);
      return;
    }
    if (current.addresses.includes(page.next) || seenCursor(progressHistory.current, page.next)) {
      setPage({ state: 'invalid' });
      return;
    }
    const cursor = providerQueueCursor(current);
    if (cursor) progressHistory.current = rememberCursor(progressHistory.current, cursor);
    // Replace this unfinished page, keeping Previous on the last usable page.
    const addresses = current.addresses.slice();
    addresses[current.index] = page.next;
    void read({ ...current, addresses }, page.next, controller.signal);
  }
  async function read(
    targetHistory = historyRef.current,
    cursor = providerQueueCursor(targetHistory),
    checking?: AbortSignal,
  ) {
    if (!visit.live() || running.current || custodyBusy.current || requestAtRender !== requests.current) return;
    if (cursor !== undefined && (!cursor || cursor.length > 4096)) {
      setPage({ state: 'invalid' });
      return;
    }
    requests.current++;
    const retaining = (checking || page.state === 'ready') && !actionOwned.current;
    if (!checking) progressHistory.current = undefined;
    if (!retaining) rememberHistory(targetHistory);
    if (!actionOwned.current) rowsLive.current = false;
    running.current = true;
    setBusy(true);
    if (!retaining) setPage({ state: 'loading' });
    try {
      if (!(await resolved(checking)) || checking?.aborted || !visit.live()) return;
      const result = await transport.read(scope, cursor, session.current, checking);
      if (checking?.aborted || !visit.live()) return;
      rememberHistory(targetHistory);
      rowsLive.current = true;
      if (!actionOwned.current) setActionEpoch((value) => value + 1);
      if (result.state === 'preparing' && result.session) session.current = result.session;
      const requested = checking && page.state === 'preparing' && page.requested;
      if (requested && result.state === 'unavailable' && result.notReady) {
        setPage({ state: 'preparing', requested: true, waiting: true, retryAt: result.retryAt });
      } else setPage(result);
      if (result.state === 'ready') {
        session.current = result.session;
        focusOnRead.current =
          !actionOwned.current &&
          (!checking || focusReturn.current || !!results.current?.contains(document.activeElement));
      }
    } catch {
      if (!checking?.aborted && visit.live()) {
        if (checking) rememberHistory(targetHistory);
        setPage({ state: 'unavailable' });
      }
    } finally {
      if (visit.live()) {
        activeProgress.current = undefined;
        running.current = false;
        setBusy(false);
      }
    }
  }
  async function prepare() {
    if (!visit.live() || running.current || custodyBusy.current || !canWrite || requestAtRender !== requests.current)
      return;
    requests.current++;
    if (!actionOwned.current) rowsLive.current = false;
    running.current = true;
    setBusy(true);
    try {
      if (!(await resolved()) || !visit.live()) return;
      const next = await transport.prepare(scope);
      if (visit.live()) {
        progressHistory.current = undefined;
        if (next.state === 'preparing' && next.session) session.current = next.session;
        rowsLive.current = true;
        if (!actionOwned.current) setActionEpoch((value) => value + 1);
        setPage(next);
      }
    } catch {
      if (visit.live()) setPage({ state: 'unavailable' });
    } finally {
      if (visit.live()) {
        running.current = false;
        setBusy(false);
      }
    }
  }
  function prepared(state: QueueState): ProviderQueueRead {
    if (state.state !== 'ready')
      return {
        ok: false,
        reason:
          state.state === 'denied' || state.state === 'missing'
            ? state.state
            : state.state === 'invalid'
              ? 'invalid'
              : 'unavailable',
      };
    const related = Object.fromEntries(Object.entries(state.names).map(([key, labels]) => [key, { labels }]));
    return {
      ok: true,
      page: {
        scope,
        sourceLabel: providerSourceLabel(scope.source),
        contextLabel: choice.preview ? choice.label + ' · ' + choice.preview.text : choice.label,
        statusLabel: scope.status === 'pending' ? m.prq_pending() : m.prq_accepted(),
        pageAddress: providerQueueCursor(historyRef.current) ?? '',
        ...(returnCandidate ? { returnCandidate } : {}),
        rows: state.page.candidates.map(({ subject, candidate }) => {
          const reading = state.readings?.find((entry) => entry.subject === subject)?.result ?? {
            ok: false as const,
            reason: 'unavailable' as const,
          };
          const current = reading.ok ? reading.current : undefined;
          const label = pageText(current?.subject.labels, locale).text || m.prq_subject();
          return {
            subject,
            candidate,
            label,
            href: subjectHref({ id: subject, label }, locale).href,
            propertyLabel:
              pageText(
                current?.related[candidate.statement.property.id]?.labels ??
                  state.names[candidate.statement.property.id],
                locale,
              ).text || m.candidate_field(),
            related: { ...related, ...current?.related },
            reading,
            operations:
              state.page.actions?.state === 'available' && state.page.actions.context === scope.context
                ? state.page.actions.operations
                : [],
          };
        }),
        ...(state.session ? { session: state.session } : {}),
      },
    };
  }
  const reviewTransport = useMemo<ProviderReviewTransport>(
    () => ({
      confirm: async (command) => {
        visit.assert();
        const result = await transport.decide({ ...scope, ...command });
        visit.assert();
        return result.ok ? { ...result, kind: command.operation === 'accept' ? 'accepted' : 'rejected' } : result;
      },
      refresh: async (batch) => {
        visit.assert();
        const commands = batch.attempts.map(({ command, result }) => ({
          ...command,
          ...(result?.ok && result.session ? { session: result.session } : {}),
        }));
        // Read unknown decisions with their immutable original Context/Subject/session before refreshing labels.
        const readings = await transport.readings(commands);
        visit.assert();
        const observed = commands.findLast((command) => command.session)?.session;
        let next: QueueState;
        try {
          next = await transport.read(
            { ...batch.scope, status: batch.scope.status as QueueScope['status'] },
            providerQueueCursor(historyRef.current),
            observed,
          );
        } catch {
          next = { state: 'unavailable' };
        }
        visit.assert();
        const queue = prepared(next);
        refreshed.current.set(queue, next);
        return { queue, readings };
      },
    }),
    [visit, transport],
  );
  const presentation = prepared(page);
  const messages = {
    idle: m.prq_start,
    loading: m.prq_loading,
    preparing: m.prq_preparing,
    denied: m.prq_denied,
    missing: m.prq_unavailable,
    invalid: m.prq_invalid,
    unavailable: m.prq_unavailable,
  };
  const rows = presentation.ok ? presentation.page.rows : [];
  const concealed = new Set(rows.filter(providerRowIsConcealed).map((row) => row.subject));
  const entries = rows.filter((row) => !concealed.has(row.subject));
  const returned =
    returnCandidate &&
    entries.find(
      (row) =>
        row.subject === returnCandidate.subject &&
        row.candidate.id === returnCandidate.candidate &&
        row.candidate.statement.property.id === returnCandidate.property,
    );
  // Batch readback can withdraw individual rows independently of the queue response.
  const browsing = !actionHeld && !custodyLocked && !busy;
  const showJump = browsing && entries.length > 1;
  function canBrowse() {
    return (
      browsing &&
      visit.live() &&
      rowsLive.current &&
      !running.current &&
      !actionOwned.current &&
      requestAtRender === requests.current
    );
  }
  function jumpTo(row: ProviderQueueRow, restore = false) {
    if (!canBrowse()) return;
    const marker = results.current?.querySelector<HTMLElement>(`[data-queue-entry="${rows.indexOf(row)}"]`);
    const item = marker?.closest('li');
    if (!item || !marker) return;
    if (jumpList.current) jumpList.current.open = false;
    const target =
      (restore && marker.querySelector<HTMLElement>('a')) ||
      item.querySelector<HTMLElement>('[data-slot="list-row-link"]') ||
      marker;
    target.focus({ preventScroll: true });
    item.scrollIntoView({ block: 'start' });
    if (restore) target.scrollIntoView({ block: 'nearest' });
  }
  const operations =
    page.state === 'ready' && page.page.actions?.state === 'available' && page.page.actions.context === scope.context
      ? page.page.actions.operations
      : null;
  const selectable = canWrite ? entries.filter((row) => providerRowIsSelectable(row, scope)) : [];
  const decisions = [
    ...(selectable.some((row) => providerRowAllows(row, 'accept')) ? [m.candidate_accept()] : []),
    ...(selectable.some((row) => providerRowAllows(row, 'reject')) ? [m.candidate_reject()] : []),
  ];
  function reviewLink(row: ProviderQueueRow, reviewSelection: boolean, fromResult = false) {
    if (!row.href.startsWith('/') || row.href.startsWith('//') || row.href.includes('\\')) return null;
    const address = {
      subject: row.subject,
      property: row.candidate.statement.property.id,
      candidate: row.candidate.id,
    };
    const query = new URLSearchParams({
      reviewProperty: address.property,
      candidate: address.candidate,
      context: scope.context,
      returnTo: 'queue',
    });
    const href = `${row.href.replace(/\/$/, '')}/edit?${query.toString()}`;
    return (
      <Link
        className="inline-flex ui-touch-target min-h-9 max-w-full items-center gap-1 rounded-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
        to={href as never}
        onClick={(event) => {
          if (!(fromResult ? visit.live() && actionOwned.current && !custodyBusy.current : canBrowse())) {
            event.preventDefault();
            return;
          }
          const saved = onReviewCandidate?.({
            scope,
            contextLabel: choice.label,
            history: historyRef.current,
            candidate: address,
            ...(session.current ? { session: session.current } : {}),
          });
          if (saved === false) event.preventDefault();
        }}
      >
        {reviewSelection ? m.wikiqueue_review_selection() : m.prq_open_candidate()}
        <ChevronRight aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
      </Link>
    );
  }
  const startOver = () => {
    if (!visit.live()) return;
    setReturnCandidate(undefined);
    void read(firstProviderQueuePage());
  };
  const nextPage = () => {
    if (!visit.live() || page.state !== 'ready' || !page.page.next) return;
    const next = nextProviderQueuePage(historyRef.current, page.page.next);
    if (next !== historyRef.current) void read(next);
  };
  const previousPage = () => {
    if (!visit.live()) return;
    const previous = previousProviderQueuePage(historyRef.current);
    if (previous !== historyRef.current) void read(previous);
  };
  // A retained page is a read-only copy. The previous visit's command callbacks
  // are retired synchronously, even before the pending render commits.
  const retainingRows = busy && page.state === 'ready' && !actionOwned.current;
  const returnedEmpty = page.state === 'preparing' && page.filtered && focusReturn.current;
  const canRetry = page.state === 'invalid' || page.state === 'unavailable';
  const hasRecovery = canRetry || page.state === 'preparing' || page.state === 'idle' || history.index > 0;
  if (!visit.live()) return null;
  return (
    <div ref={results} className="flex min-w-0 flex-col gap-3 [&_li[data-slot=list-row]]:scroll-mt-24" aria-busy={busy}>
      {!showingResults && (
        <>
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <div className="min-w-0 flex-1">
              <h2 ref={scopeHeading} tabIndex={-1} className="scroll-mt-20 text-xl font-semibold">
                {providerSourceLabel(scope.source)} · {choice.label}{' '}
                {choice.preview && (
                  <ResourceIdentifier
                    value={choice.id}
                    preview={choice.preview}
                    label={m.prq_context()}
                    locale={locale}
                  />
                )}
              </h2>
              <p className="text-sm text-muted-foreground">
                {scope.status === 'pending' ? m.prq_pending() : m.prq_accepted()}
              </p>
            </div>
            {retainingRows && (
              <p role="status" className="text-sm text-muted-foreground">
                {m.prq_loading()}
              </p>
            )}
            {filterTrigger}
          </div>
          {page.state !== 'ready' ? (
            <EmptyState
              title={returnedEmpty ? m.prq_return_moved() : messages[page.state]()}
              description={page.state === 'invalid' && returnCandidate ? m.prq_return_unavailable() : undefined}
              density="compact"
              tone={page.state === 'invalid' || page.state === 'unavailable' ? 'attention' : 'default'}
              role={page.state === 'invalid' || page.state === 'unavailable' ? 'alert' : 'status'}
              busy={busy}
              actions={
                hasRecovery && (
                  <>
                    {page.state === 'unavailable' && (
                      <Button
                        className="ui-control"
                        type="button"
                        disabled={waiting || busy || custodyLocked || actionHeld || !canWrite}
                        onClick={() => void prepare()}
                      >
                        {m.prq_prepare()}
                      </Button>
                    )}
                    {page.state === 'preparing' && !returnedEmpty && (
                      <SearchProgress
                        receipt={page}
                        read={advance}
                        onStop={() => activeProgress.current?.abort()}
                        canRead={() => visit.live() && !running.current && !custodyBusy.current && !actionOwned.current}
                        suspended={!activeTab || busy || actionHeld || custodyLocked}
                        retryAt={page.retryAt}
                        limit={page.requested ? 8 : 16}
                        delay={page.waiting ? preparationDelay : 0}
                        locale={locale}
                      />
                    )}
                    {(canRetry || returnedEmpty) && (
                      <Button
                        className="ui-control"
                        type="button"
                        variant="outline"
                        disabled={waiting || busy || custodyLocked || actionHeld}
                        onClick={() => {
                          if (page.state === 'preparing' && page.next) {
                            setReturnCandidate(undefined);
                            focusReturn.current = false;
                            void read(nextProviderQueuePage(historyRef.current, page.next), page.next);
                          } else void read();
                        }}
                      >
                        {page.state === 'preparing' && page.next ? m.prq_continue() : m.prq_retry()}
                      </Button>
                    )}
                    {page.state === 'invalid' && (
                      <Button
                        className="ui-control"
                        type="button"
                        variant="outline"
                        disabled={busy || custodyLocked || actionHeld}
                        onClick={startOver}
                      >
                        {m.prq_start_over()}
                      </Button>
                    )}
                    {history.index > 0 && (
                      <Button
                        className="ui-control"
                        type="button"
                        variant="outline"
                        disabled={busy || custodyLocked || actionHeld}
                        onClick={previousPage}
                      >
                        {m.prq_previous()}
                      </Button>
                    )}
                    {page.state === 'idle' && (
                      <Button
                        className="ui-control"
                        type="button"
                        variant="outline"
                        disabled={busy || custodyLocked || actionHeld}
                        onClick={() => void read()}
                      >
                        {m.prq_refresh()}
                      </Button>
                    )}
                  </>
                )
              }
            />
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                {(page.page.candidates.length > 0 || providerQueueCursor(history) !== undefined) && (
                  <Button
                    className="ui-control"
                    type="button"
                    variant="outline"
                    disabled={busy || custodyLocked || actionHeld}
                    onClick={() => void read()}
                  >
                    {m.prq_refresh_page()}
                  </Button>
                )}
                {(!page.page.candidates.length || history.index > 0 || history.truncated) && (
                  <Button
                    className="ui-control"
                    type="button"
                    variant="ghost"
                    disabled={busy || custodyLocked || actionHeld}
                    onClick={startOver}
                  >
                    {page.page.candidates.length ? m.prq_start_over() : m.prq_refresh()}
                  </Button>
                )}
                {!history.truncated && history.addresses[0] === undefined ? (
                  <CataloguePageNavigation
                    page={history.index + 1}
                    pages={history.index + 1 + Number(!!page.page.next)}
                    disabled={busy || custodyLocked || actionHeld}
                    labels={{
                      navigation: m.prq_title(),
                      page: (page) => m.library_window_number({ page }),
                      previous: m.prq_previous(),
                      next: m.prq_next(),
                    }}
                    onPageChange={(number) => {
                      if (!visit.live() || historyRef.current !== history) return;
                      if (number === history.index + 2) nextPage();
                      else void read({ ...history, index: number - 1 });
                    }}
                  />
                ) : (
                  <>
                    {history.index > 0 && (
                      <Button
                        className="ui-control"
                        type="button"
                        variant="outline"
                        disabled={busy || custodyLocked || actionHeld}
                        onClick={previousPage}
                      >
                        {m.prq_previous()}
                      </Button>
                    )}
                    {page.page.next && (
                      <Button
                        className="ui-control"
                        type="button"
                        variant="outline"
                        disabled={busy || custodyLocked || actionHeld}
                        onClick={nextPage}
                      >
                        {m.prq_next()}
                      </Button>
                    )}
                  </>
                )}
              </div>
              {history.truncated && <p role="status">{m.prq_history_truncated()}</p>}
              {returnCandidate && browsing && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                  <p role="status">{returned ? m.prq_return_found() : m.prq_return_moved()}</p>
                  {returned && entries.length > 1 && (
                    <Button className="ui-control" type="button" variant="link" onClick={() => jumpTo(returned)}>
                      {m.wikiqueue_returned()}
                    </Button>
                  )}
                </div>
              )}
              {!page.page.freshness.caught_up && <p role="status">{m.prq_lagging()}</p>}
              {!page.page.candidates.length && <EmptyState density="compact" role="status" title={m.prq_empty()} />}
            </>
          )}
          {page.state === 'ready' && entries.length > 0 && !operations && (
            <p role="status" className="text-sm text-muted-foreground">
              {m.prq_actions_unavailable()}
            </p>
          )}
          {browsing && entries.length > 0 && operations && (
            <p role="status" className="text-sm text-muted-foreground">
              {decisions.length > 0 ? (
                <span className="block font-medium text-foreground">
                  {m.prq_actions_current()} {new Intl.ListFormat(locale).format(decisions)}
                </span>
              ) : (
                m.wikiqueue_compare_only()
              )}{' '}
              {operations.includes('subject.adopt') ? m.prq_selection_separate() : m.prq_selection_not_allowed()}
            </p>
          )}
          {showJump && (
            <NativeDisclosure ref={jumpList} label={m.wikiqueue_jump()} className="scroll-mt-24">
              <div className="grid min-w-0 gap-1 @min-[40rem]/queue:grid-cols-2">
                {entries.map((row) => (
                  <Button
                    key={providerRowKey(row)}
                    type="button"
                    variant="ghost"
                    className="min-w-0 justify-start gap-3 rounded-md px-2 py-2 text-start"
                    onClick={() => jumpTo(row)}
                  >
                    <span className="shrink-0 tabular-nums text-muted-foreground">{rows.indexOf(row) + 1}</span>
                    <span className="min-w-0 flex-1 wrap-anywhere">
                      {row.label} · {row.propertyLabel}
                    </span>
                    <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
                  </Button>
                ))}
              </div>
            </NativeDisclosure>
          )}
        </>
      )}
      <ProviderReviewActions
        key={retainingRows ? 'retained' : actionEpoch}
        page={presentation.ok ? presentation.page : undefined}
        currentScope={scope}
        renderAccepted={(row) =>
          operations?.includes('subject.adopt') && onReviewCandidate ? reviewLink(row, true, true) : null
        }
        renderDetails={(row, locked) => {
          const reviewSelection =
            row.candidate.decision === 'accepted' &&
            row.candidate.rank !== 'normal' &&
            row.candidate.rank !== 'preferred' &&
            providerRowIsSelectable(row, scope) &&
            operations?.includes('subject.adopt');
          return (
            <div
              data-queue-entry={rows.indexOf(row)}
              tabIndex={-1}
              className="ms-auto flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-sm"
            >
              <strong
                className={
                  entries.length === 1 ? 'sr-only' : 'me-auto min-w-0 font-medium wrap-anywhere text-muted-foreground'
                }
              >
                {suggestionStatus(row)}
              </strong>
              {!locked && browsing && reviewLink(row, !!reviewSelection)}
              {showJump && (
                <Button
                  className="ui-control"
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    const list = jumpList.current;
                    if (!list || !canBrowse()) return;
                    list.open = true;
                    list.querySelector('summary')?.focus();
                    list.scrollIntoView({ block: 'start' });
                  }}
                >
                  <ArrowUp aria-hidden className="size-4" />
                  {m.wikiqueue_back()}
                </Button>
              )}
            </div>
          );
        }}
        locale={locale}
        disabled={retainingRows || !canWrite}
        current={retainingRows ? visit.live : actionCurrent}
        onCustodyChange={(held, phase) => {
          if (visit.live()) {
            actionOwned.current = held;
            setShowingResults(held && phase !== 'confirmation');
            onActionHeldChange(held);
            custodyBusy.current = held && phase !== 'settled';
            setCustodyLocked(custodyBusy.current);
          }
        }}
        concealRows={page.state === 'denied' || page.state === 'missing'}
        transport={reviewTransport}
        onFinish={focusQueue}
        onRefresh={(queue) => {
          if (!visit.live()) return;
          const next = refreshed.current.get(queue) ?? { state: 'unavailable' as const };
          setPage(next);
          progressHistory.current = undefined;
          if (next.state === 'ready' || (next.state === 'preparing' && next.session)) session.current = next.session;
        }}
      />
    </div>
  );
}
/** Thin queue insertion seam; producer reads and native decision drafts have separate lifetimes. */
export function ProviderQueueView({
  result,
  locale,
  transport,
  onRetry,
  onRead,
}: {
  result: ProviderQueueRead | { ok: false; reason: 'loading' };
  locale: string;
  transport: ProviderReviewTransport;
  onRetry: () => Promise<ProviderQueueRead>;
  onRead: (read: ProviderQueueRead) => void;
}) {
  const o = { locale: locale as never };
  const heading = useRef<HTMLHeadingElement>(null);
  const current = result;
  const [resultScope, setResultScope] = useState<ProviderQueuePage['scope']>();
  const visit = useProviderVisit(providerAlwaysCurrent, transport);
  const [busy, setBusy] = useState(false);
  async function retry() {
    if (!visit.live() || busy) return;
    setBusy(true);
    try {
      const next = await onRetry();
      if (visit.live()) onRead(next);
    } catch {
      if (visit.live()) onRead({ ok: false, reason: 'unavailable' });
    } finally {
      if (visit.live()) setBusy(false);
    }
  }
  return (
    <article className="mx-auto w-full max-w-5xl flex flex-col gap-6 p-4 sm:p-8">
      <h1 ref={heading} tabIndex={-1} className="text-2xl font-semibold sm:text-3xl">
        {m.provider_title({}, o)}
      </h1>
      {!resultScope &&
        (current.ok ? (
          <>
            <p>
              {current.page.sourceLabel} · {current.page.contextLabel} · {current.page.statusLabel}
            </p>
            {!current.page.rows.length && (
              <EmptyState density="compact" role="status" title={m.provider_empty({}, o)} />
            )}
          </>
        ) : current.reason === 'loading' ? (
          <EmptyState density="compact" role="status" busy title={m.candidate_loading({}, o)} />
        ) : (
          <EmptyState
            density="compact"
            tone="attention"
            role="alert"
            title={providerOutcomeText(current, locale)}
            actions={
              <Button className="ui-control" variant="outline" disabled={busy} onClick={() => void retry()}>
                {m.provider_refresh({}, o)}
              </Button>
            }
          />
        ))}
      <ProviderReviewActions
        onCustodyChange={(held, phase) => {
          if (!held) setResultScope(undefined);
          else if (phase === 'writing' && current.ok) setResultScope(current.page.scope);
        }}
        {...(!current.ok && current.reason === 'unavailable' && resultScope ? { currentScope: resultScope } : {})}
        page={current.ok ? current.page : undefined}
        locale={locale}
        transport={transport}
        current={visit.live}
        onFinish={() => heading.current?.focus()}
        onRefresh={(next) => {
          if (visit.live()) onRead(next);
        }}
        concealRows={!current.ok && (current.reason === 'denied' || current.reason === 'missing')}
      />
    </article>
  );
}
