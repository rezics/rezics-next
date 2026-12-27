import { namedKinds, type KindChoice } from './kind-choice';
import { ResourceIdentifier } from '../resource-identifier';
import { ChevronDown } from 'lucide-react';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { useEffect, useLayoutEffect as useBrowserLayoutEffect, useRef, useState } from 'react';
import { pickText } from '@rezics/composition';
import { bundledTypeDescriptions } from '@rezics/definitions/bundled-display';
import { NativeCheckbox } from '@rezics/ui/native-checkbox';
import { Button } from '@rezics/ui/shadcn/button';
import { Label } from '@rezics/ui/shadcn/label';
import { m } from '../paraglide/messages.js';
import { locales } from '../paraglide/runtime.js';
import { discoveryMessage } from './discovery-results';
import type { DiscoveryKinds as Kinds, DiscoveryKindsState } from './discovery';
import { KindContinuationLedger } from './kind-continuation';
import type { SearchRecoveryState } from './search-recovery';
import { searchRecoveryMessage } from './search-recovery-view';
import { useRetryWait } from '../kernel/use-retry-wait';
import { DefinitionMeaning } from '../features/catalogue/definition-meaning';
import { filterApplicationCopy } from './filter-application-copy';

const useFocusLayoutEffect = typeof document === 'undefined' ? useEffect : useBrowserLayoutEffect;

function messageOptions(locale: string) {
  return { locale: locales.find((value) => value === locale) ?? 'en' };
}

function sameOmittedKinds(left: Kinds['omitted'], right: Kinds['omitted']) {
  const signature = (value: Kinds['omitted']) =>
    JSON.stringify(
      (value ?? []).map(({ id, state }) => ({ id, state })).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
    );
  return signature(left) === signature(right);
}

function retryableRecovery(state: SearchRecoveryState | undefined) {
  return state === undefined || ['unavailable', 'index-not-ready', 'source-not-ready'].includes(state.status);
}

function refusalState(state: DiscoveryKindsState, recovery?: SearchRecoveryState): SearchRecoveryState {
  if (recovery) return recovery;
  switch (state.status) {
    case 'closed':
      return { status: 'closed' };
    case 'denied':
      return { status: 'denied' };
    case 'restart':
      return { status: 'restart' };
    case 'invalid':
    case 'unsupported':
      return { status: 'invalid' };
    default:
      return { status: 'unavailable' };
  }
}

/** Keep opaque selections visible even when their directory rows have not been loaded. */
export function RetainedKindSelections({
  rows,
  locale,
  hydrated,
  onRemove,
}: {
  rows: readonly KindChoice[];
  locale: string;
  hydrated: boolean;
  onRemove: (id: string, source: HTMLButtonElement) => void;
}) {
  if (!rows.length) return null;
  const copy = filterApplicationCopy(locale);
  return (
    <section aria-label={copy.retainedKinds} className="min-w-0 space-y-2">
      <p className="text-sm font-medium">{copy.retainedKinds}</p>
      <ul role="list" className="divide-y divide-border">
        {rows.map(({ id, text, lang, name, matches, short }) => (
          <li key={id} className="min-w-0 py-2">
            <input type="hidden" name="kinds" value={id} />
            <div className="flex min-w-0 items-center justify-between gap-2">
              <span className="min-w-0 text-sm wrap-anywhere">
                <bdi lang={lang}>{text}</bdi>
                {short && (
                  <>
                    {' '}
                    <ResourceIdentifier value={id} peers={matches} locale={locale} label={text} />
                  </>
                )}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!hydrated}
                aria-label={`${copy.removeKind} · ${name}`}
                onClick={(event) => onRemove(id, event.currentTarget)}
              >
                {copy.removeKind}
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Registry pages are explicit bounded reads; rows and initial count evidence remain in place. */
export function DiscoveryKinds({
  initial,
  checkpoint,
  selected,
  locale,
  hydrated,
  load,
  onRefresh,
  onRefreshFocus,
  onRefusalFocus,
  onRefusal,
  onSelectionChange,
}: {
  initial: Kinds;
  checkpoint: string;
  selected: string[];
  locale: string;
  hydrated: boolean;
  load: (cursor: string, signal: AbortSignal) => Promise<DiscoveryKindsState & { recovery?: SearchRecoveryState }>;
  /** Re-read the complete currently executed Search request through its existing reader owner. */
  onRefresh?: (() => void) | undefined;
  onRefreshFocus?: ((source: HTMLButtonElement) => void) | undefined;
  onRefusalFocus?: ((source: HTMLButtonElement) => void) | undefined;
  onRefusal?: ((state: SearchRecoveryState) => void) | undefined;
  /** A composing owner stages these choices until its own Apply. */
  onSelectionChange?: ((selected: string[]) => void) | undefined;
}) {
  const [continuation, setContinuation] = useState<Kinds>();
  const [retained, setRetained] = useState<Kinds['values']>([]);
  const [localChosen, setChosen] = useState(() => new Set(selected));
  const chosen = onSelectionChange ? new Set(selected) : localChosen;
  const [stopped, setStopped] = useState(false);
  const [refused, setRefused] = useState(false);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [refreshPending, setRefreshPending] = useState(false);
  const [retryable, setRetryable] = useState(false);
  const [continuations] = useState(() => new KindContinuationLedger(initial.values.map((kind) => kind.id)));
  const [status, setStatus] = useState<DiscoveryKindsState['status']>();
  const [recovery, setRecovery] = useState<SearchRecoveryState>();
  const waiting = useRetryWait(recovery && 'retryAt' in recovery ? recovery.retryAt : undefined);
  const pending = useRef<AbortController | undefined>(undefined);
  const moreButton = useRef<HTMLButtonElement>(null);
  const restartButton = useRef<HTMLButtonElement>(null);
  const refreshButton = useRef<HTMLButtonElement>(null);
  const recoveryRegion = useRef<HTMLElement>(null);
  const focusAction = useRef<
    | {
        source: HTMLButtonElement;
        document: Document;
        moved: boolean;
        complete: boolean;
        onFocusIn: (event: FocusEvent) => void;
      }
    | undefined
  >(undefined);
  function clearFocusAction(action: NonNullable<typeof focusAction.current>) {
    action.document.removeEventListener('focusin', action.onFocusIn, true);
    if (focusAction.current === action) focusAction.current = undefined;
  }
  function beginFocusAction(source: HTMLButtonElement) {
    const document = source.ownerDocument;
    if (document.activeElement !== source) return undefined;
    const action: NonNullable<typeof focusAction.current> = {
      source,
      document,
      moved: false,
      complete: false,
      onFocusIn: (event) => {
        if (event.target !== source) action.moved = true;
      },
    };
    document.addEventListener('focusin', action.onFocusIn, true);
    focusAction.current = action;
    return action;
  }
  useEffect(
    () => () => {
      pending.current?.abort();
      if (focusAction.current) clearFocusAction(focusAction.current);
    },
    [],
  );
  useFocusLayoutEffect(() => {
    const action = focusAction.current;
    if (!action?.complete) return;
    clearFocusAction(action);
    if (action.moved) return;
    const target = action.source.isConnected
      ? action.source
      : (moreButton.current ?? refreshButton.current ?? restartButton.current ?? recoveryRegion.current);
    if (target?.isConnected) target.focus();
  });
  const values = refused || needsRefresh ? [] : [...initial.values, ...(continuation?.values ?? [])];
  const loaded = new Set(values.map((kind) => kind.id));
  const outside = retained.filter(({ id }) => chosen.has(id) && !loaded.has(id));
  const optionsById = namedKinds(
    refused || needsRefresh ? undefined : { values: [...values, ...outside], omitted: initial.omitted },
    [...chosen],
    locale,
  );
  const next = continuation ? continuation.next : initial.next;
  const atBoundary = !refused && !needsRefresh && (stopped || continuations.limited || continuation?.next === null);
  const canRetryCursor =
    !refused &&
    !needsRefresh &&
    !!next &&
    retryableRecovery(recovery) &&
    (status === 'preparing' || status === 'not-ready' || (status === 'unavailable' && retryable));

  function restart(source: HTMLButtonElement) {
    const action = beginFocusAction(source);
    // Keep the names of selected types when their checkboxes leave this directory page.
    setRetained([...outside, ...(continuation?.values ?? []).filter(({ id }) => chosen.has(id))]);
    continuations.restart();
    setContinuation(undefined);
    setStopped(false);
    setStatus(undefined);
    setRecovery(undefined);
    setRetryable(false);
    if (action) action.complete = true;
  }

  function refreshDirectory(source: HTMLButtonElement) {
    if (!onRefresh || waiting || refreshPending || pending.current || refused) return;
    onRefreshFocus?.(source);
    setRefreshPending(true);
    setStatus('loading');
    setRecovery(undefined);
    setRetryable(false);
    onRefresh();
  }

  async function more(source: HTMLButtonElement) {
    if (!next || pending.current || waiting || stopped || continuations.limited || refused || needsRefresh) return;
    const action = beginFocusAction(source);
    const controller = new AbortController();
    pending.current = controller;
    setStatus('loading');
    setRecovery(undefined);
    setRetryable(false);
    try {
      const result = await load(next, controller.signal);
      if (controller.signal.aborted) return;
      setRecovery(result.recovery);
      if (result.status === 'ready') {
        if (result.asOf !== checkpoint || !sameOmittedKinds(initial.omitted, result.kinds.omitted)) {
          setContinuation(undefined);
          setNeedsRefresh(true);
          setStatus('restart');
          setRecovery({ status: 'restart' });
        } else if (
          !continuations.accept(
            next,
            result.kinds.values.map((kind) => kind.id),
            result.kinds.next,
          )
        ) {
          setStopped(true);
          setStatus(undefined);
          setRecovery(undefined);
        } else {
          setContinuation((previous) => ({
            ...result.kinds,
            values: [...(previous?.values ?? []), ...result.kinds.values],
          }));
          setStatus(undefined);
          setRecovery(undefined);
        }
      } else if (
        result.status === 'restart' ||
        result.recovery?.status === 'restart' ||
        result.recovery?.status === 'invalid-cursor'
      ) {
        setContinuation(undefined);
        setNeedsRefresh(true);
        setStatus(result.status);
      } else if (
        ['session', 'closed', 'denied', 'invalid'].includes(result.recovery?.status ?? '') ||
        result.status === 'closed' ||
        result.status === 'denied' ||
        result.status === 'invalid' ||
        result.status === 'unsupported' ||
        (result.status === 'unavailable' && result.retryable !== true) ||
        !retryableRecovery(result.recovery)
      ) {
        setContinuation(undefined);
        setRefused(true);
        setStatus(result.status);
        onRefusalFocus?.(source);
        onRefusal?.(refusalState(result, result.recovery));
      } else {
        setRetryable(result.status === 'unavailable' && result.retryable === true);
        setStatus(result.status);
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      if (!(error instanceof TypeError)) throw error;
      setRecovery({ status: 'unavailable' });
      setRetryable(true);
      setStatus('unavailable');
    } finally {
      if (pending.current === controller) pending.current = undefined;
      if (action) {
        if (controller.signal.aborted) clearFocusAction(action);
        else action.complete = true;
      }
    }
  }

  const options = messageOptions(locale);
  const directoryMessage = needsRefresh
    ? m.result_kind_refresh_required({}, options)
    : recovery && ['session', 'closed', 'denied'].includes(recovery.status)
      ? searchRecoveryMessage(recovery, locale)
      : status === 'preparing' || status === 'not-ready'
        ? m.result_kind_preparing({}, options)
        : status === 'unavailable' && (!recovery || recovery.status === 'unavailable')
          ? m.result_kind_unavailable({}, options)
          : recovery
            ? searchRecoveryMessage(recovery, locale)
            : status
              ? discoveryMessage(status, locale)
              : undefined;
  return (
    <section ref={recoveryRegion} className="space-y-3" aria-label={m.search_result_kinds({}, options)} tabIndex={-1}>
      {refused ? (
        [...chosen].map((id) => <input type="hidden" key={id} name="kinds" value={id} />)
      ) : (
        <RetainedKindSelections
          rows={[...optionsById.values()].filter((kind) => !loaded.has(kind.id))}
          locale={locale}
          hydrated={hydrated}
          onRemove={(id, source) => {
            const updated = [...chosen].filter((value) => value !== id);
            if (onSelectionChange) onSelectionChange(updated);
            else {
              const form = source.form;
              setChosen(new Set(updated));
              if (hydrated) requestAnimationFrame(() => form?.requestSubmit());
            }
          }}
        />
      )}
      <details open={chosen.size > 0} className="group/kinds">
        <NativeDisclosureSummary className="flex cursor-pointer items-center justify-between gap-2 text-sm font-medium">
          <span>{m.search_choose_kinds({}, options)}</span>
          <ChevronDown aria-hidden="true" className="size-4 shrink-0 group-open/kinds:rotate-180" />
        </NativeDisclosureSummary>
        <p className="pt-2 text-sm text-muted-foreground">{m.search_result_kinds_help({}, options)}</p>
        {chosen.size === 0 && (
          <p role="status" className="sr-only">
            {m.search_all_kinds({}, options)}
          </p>
        )}
        <ul className="pt-2">
          {values.map(({ id }) => {
            const kind = optionsById.get(id)!;
            const description = pickText(bundledTypeDescriptions(kind.id) ?? {}, locale);
            const count = initial.values.find((value) => value.id === kind.id)?.count;
            const evidence =
              count && 'value' in count
                ? `${new Intl.NumberFormat(locale).format(count.value)}${count.exact ? '' : '+'}`
                : m.discovery_count_unavailable({}, options);
            return (
              <li key={kind.id}>
                <Label className="ui-touch-target w-full items-center gap-2 text-sm">
                  <NativeCheckbox
                    aria-label={m.search_kind_choice({ value: kind.name }, options)}
                    name="kinds"
                    value={kind.id}
                    checked={chosen.has(kind.id)}
                    className="mt-0.5 shrink-0"
                    onChange={(event) => {
                      const { value, checked } = event.currentTarget;
                      if (onSelectionChange) {
                        const updated = new Set(chosen);
                        if (checked) updated.add(value);
                        else updated.delete(value);
                        onSelectionChange([...updated]);
                        return;
                      }
                      setChosen((previous) => {
                        const updated = new Set(previous);
                        if (checked) updated.add(value);
                        else updated.delete(value);
                        return updated;
                      });
                      if (hydrated) event.currentTarget.form?.requestSubmit();
                    }}
                  />
                  <span className="min-w-0 wrap-anywhere">
                    <bdi lang={kind.lang}>{kind.text}</bdi>
                    {kind.short && (
                      <bdi dir="ltr" className="ms-1 font-mono text-xs text-muted-foreground">
                        {kind.short}
                      </bdi>
                    )}
                  </span>
                  {count && <span className="text-muted-foreground">{evidence}</span>}
                </Label>
                {description.text && (
                  <p className="ms-6 max-w-prose text-xs text-muted-foreground">
                    <DefinitionMeaning
                      text={description.text}
                      language={description.lang ?? undefined}
                      locale={locale}
                    />
                  </p>
                )}
              </li>
            );
          })}
        </ul>
        {atBoundary && (
          <div className="space-y-2 pt-3">
            <p role="status" className="text-sm text-muted-foreground">
              {stopped
                ? m.result_kind_window_progress({}, options)
                : continuations.limited
                  ? m.result_kind_window_limit({}, options)
                  : m.result_kind_window_end({}, options)}
            </p>
            {(continuation || stopped) && (
              <Button
                ref={restartButton}
                type="button"
                variant="outline"
                className="h-auto min-h-9 max-w-full whitespace-normal"
                disabled={!hydrated || status === 'loading'}
                onClick={(event) => restart(event.currentTarget)}
              >
                {m.result_kind_window_restart({}, options)}
              </Button>
            )}
          </div>
        )}
        {next && !atBoundary && !refused && !needsRefresh && !canRetryCursor && (
          <Button
            ref={moreButton}
            type="button"
            variant="outline"
            className="mt-3"
            disabled={!hydrated || status === 'loading' || waiting}
            onClick={(event) => void more(event.currentTarget)}
          >
            {m.discovery_more_kinds({}, options)}
          </Button>
        )}
      </details>
      {status && (
        <p
          role={status === 'loading' || status === 'preparing' || status === 'not-ready' ? 'status' : 'alert'}
          className="text-sm text-muted-foreground"
        >
          {directoryMessage}
        </p>
      )}
      {waiting && <p className="text-sm text-muted-foreground">{m.search_recovery_wait({}, options)}</p>}
      {needsRefresh && onRefresh && (
        <Button
          ref={refreshButton}
          type="button"
          variant="outline"
          disabled={!hydrated || refreshPending || waiting}
          onClick={(event) => refreshDirectory(event.currentTarget)}
        >
          {m.result_kind_refresh({}, options)}
        </Button>
      )}
      {canRetryCursor && (
        <Button
          ref={moreButton}
          type="button"
          variant="outline"
          disabled={!hydrated || waiting}
          onClick={(event) => void more(event.currentTarget)}
        >
          {m.result_kind_retry({}, options)}
        </Button>
      )}
    </section>
  );
}
