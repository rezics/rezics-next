import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { readSparseWindows } from '../../../search/read-sparse-windows';
import { rememberCursor, seenCursor, type CursorHistory } from '../../../search/visited-pages';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../../../resource-identifier';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { cn } from '@rezics/ui/utils';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../../../paraglide/messages.js';
import { sourceObservationHref } from './contract';
import { ObservationFigures } from './figures';
import type {
  SourceObservationInspection,
  SourceObservationItem,
  SourceObservationOutcome,
  SourceObservationProvider,
  SourceObservationRequest,
  SourceObservationInspect,
} from './contract';

type Failure = Exclude<SourceObservationOutcome, { kind: 'ready' }>;
type RetainedSnapshot = {
  inspection?: SourceObservationInspection;
  selected: SourceObservationItem | null;
};
type State =
  | { kind: 'loading'; request: SourceObservationRequest; previous?: RetainedSnapshot }
  | { kind: 'failure'; outcome: Failure; request: SourceObservationRequest; selected: SourceObservationItem | null }
  | {
      kind: 'ready';
      inspection: SourceObservationInspection;
      selected: SourceObservationItem | null;
      request: SourceObservationRequest;
    };
const controlClass = 'ui-control justify-start text-start';
const linkClass = cn(buttonVariants({ variant: 'link' }), controlClass, 'underline');

function ObservationDetails({
  item,
  source,
  locale,
  compared = false,
}: {
  item: SourceObservationItem;
  source: SourceObservationProvider;
  locale: string;
  compared?: boolean;
}) {
  const options = { locale: locale as never };
  const number = new Intl.NumberFormat(locale, { maximumSignificantDigits: 17 }).format;
  const payload = item.payload;
  const distributionLabel =
    'scale' in payload && payload.figures?.distribution
      ? m.source_observation_distribution(
          {
            completeness:
              payload.figures.distribution.completeness === 'complete'
                ? m.source_observation_complete({}, options)
                : m.source_observation_partial({}, options),
          },
          options,
        )
      : undefined;
  return (
    <div data-slot="source-observation-item" className="min-w-0 space-y-2 text-sm wrap-anywhere">
      {!compared && (
        <p className="flex min-w-0 flex-wrap items-center gap-x-2">
          {source === 'vndb' ? 'VNDB' : 'Bangumi'}
          <ResourceIdentifier
            label={m.source_observation_record({}, options)}
            value={item.sourceRecordId}
            locale={locale}
          />
          <span className="text-muted-foreground">
            {m.rwsourcechange_date({}, options)} · <bdi>{item.asOf}</bdi>
          </span>
        </p>
      )}
      {!('scale' in payload) && <p role="status">{m.source_observation_cleared({}, options)}</p>}
      {'scale' in payload && !compared && (
        <>
          <p>
            {m.source_observation_units({ min: number(payload.scale.min), max: number(payload.scale.max) }, options)}
          </p>
          <p>{m.source_observation_mean({ mean: number(payload.mean) }, options)}</p>
          <p>{m.source_observation_count({ count: number(payload.count) }, options)}</p>
          {payload.figures?.distribution && (
            <div className="space-y-1">
              <p>{distributionLabel}</p>
              <ul className="flex flex-wrap gap-x-3 gap-y-1" aria-label={distributionLabel}>
                {payload.figures.distribution.bins.map((bin) => (
                  <li key={bin.score}>
                    {m.source_observation_bin({ score: number(bin.score), count: number(bin.count) }, options)}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {payload.figures?.rank && (
            <p>
              {m.source_observation_rank({ position: number(payload.figures.rank.position) }, options)}
              {' · '}
              {payload.figures.rank.population === undefined
                ? `${m.rwsourcechange_population({}, options)} · ${m.rwsourcechange_unknown({}, options)}`
                : m.source_observation_population({ population: number(payload.figures.rank.population) }, options)}
            </p>
          )}
        </>
      )}
      {'scale' in payload && (
        <>
          <p>{m.rating_import_licence({ licence: payload.licence }, options)}</p>
          <p>{m.source_observation_attribution({ attribution: payload.attribution }, options)}</p>
        </>
      )}
      <details key={item.digest}>
        <NativeDisclosureSummary className="min-h-11 cursor-pointer py-2 font-medium md:pointer-fine:min-h-8">
          {m.rating_source_details({}, options)}
          {compared && (
            <>
              {' '}
              · <bdi>{item.asOf}</bdi>
            </>
          )}
        </NativeDisclosureSummary>
        <dl className="grid min-w-0 grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-3 gap-y-1">
          <dt className="font-medium">{m.source_observation_provider({}, options)}</dt>
          <dd>{source === 'vndb' ? 'VNDB' : 'Bangumi'}</dd>
          <dt className="font-medium">{m.source_observation_alias({}, options)}</dt>
          <dd>{item.sourceAlias}</dd>
          <dt className="font-medium">{m.source_observation_record({}, options)}</dt>
          <dd>
            <ResourceIdentifier
              full
              label={m.source_observation_record({}, options)}
              value={item.sourceRecordId}
              locale={locale}
            />
          </dd>
          <dt className="font-medium">{m.rwsourcechange_date({}, options)}</dt>
          <dd>{item.asOf}</dd>
          <dt className="font-medium">{m.source_observation_provenance({}, options)}</dt>
          <dd>{m.source_observation_unversioned({}, options)}</dd>
          <dt className="font-medium">
            {m.source_observation_payload_version({ version: item.payloadVersion }, options)}
          </dt>
          <dd>
            {item.legacy ? m.source_observation_legacy({}, options) : m.source_observation_immutable({}, options)}
          </dd>
          <dt className="font-medium">{m.source_observation_native_order({}, options)}</dt>
          <dd>
            {item.nativeOrder === null
              ? m.source_observation_legacy_order({}, options)
              : `${item.nativeOrder} · ${m.source_observation_native_order_note({}, options)}`}
          </dd>
        </dl>
        <div className="mt-2 flex min-w-0 flex-wrap items-baseline gap-x-2">
          <span className="font-medium">{m.source_observation_digest({}, options)}</span>
          <ResourceIdentifier
            full
            label={m.source_observation_digest({}, options)}
            value={item.digest}
            locale={locale}
          />
        </div>
      </details>
    </div>
  );
}

// One history choice can match either side of the active comparison.
function observationLabels(items: readonly SourceObservationItem[], locale: string) {
  const options = { locale: locale as never };
  const records = items.map((item) => item.sourceRecordId);
  const number = new Intl.NumberFormat(locale, { maximumSignificantDigits: 17 }).format;
  const matches = identityPeers(
    items,
    (item) => item.digest,
    (item) => [item.sourceRecordId, item.asOf],
  );
  const choices = items.map((item) => {
    const title = m.source_observation_select(
      { record: shortenIdentifier(item.sourceRecordId, records), date: item.asOf },
      options,
    );
    const facts = !matches.has(item.digest)
      ? ''
      : 'scale' in item.payload
        ? [
            m.source_observation_mean({ mean: number(item.payload.mean) }, options),
            m.source_observation_count({ count: number(item.payload.count) }, options),
          ].join(' · ')
        : m.source_observation_cleared({}, options);
    return { item, title, facts };
  });
  const peers = identityPeers(
    choices,
    (choice) => choice.item.digest,
    (choice) => [choice.title, choice.facts],
  );
  return new Map(
    choices.map(({ item, title, facts }) => [item.digest, { title, facts, peers: peers.get(item.digest) }] as const),
  );
}

function failureMessage(outcome: Failure, locale: string) {
  const options = { locale: locale as never };
  if (outcome.kind === 'denied') return m.sources_denied({}, options);
  if (outcome.kind === 'missing') return m.not_found_message({}, options);
  if (outcome.kind === 'invalid') return m.sources_invalid({}, options);
  if (outcome.kind === 'conflict') return m.sources_conflict({}, options);
  return m.sources_unavailable({}, options);
}

/**
 * This reader holds at most the current head, one selected payload and one
 * native history page. History replaces the prior page; cursors stay in
 * component memory and retry with the same operands.
 */
export function SourceObservationReader({
  subjectId,
  source,
  digest,
  locale,
  sourcesHref,
  inspect,
}: {
  subjectId: string;
  source: SourceObservationProvider;
  digest: string;
  locale: string;
  sourcesHref: string;
  inspect: SourceObservationInspect;
}) {
  const titleId = useId();
  const comparison = useRef<HTMLHeadingElement>(null);
  const history = useRef<HTMLHeadingElement>(null);
  const focusComparison = useRef(false);
  const initialRequest = useMemo<SourceObservationRequest>(
    () => ({ subjectId, source, digest }),
    [digest, source, subjectId],
  );
  const [state, setState] = useState<State>({ kind: 'loading', request: initialRequest });
  const controller = useRef<AbortController | null>(null);
  const visited = useRef<CursorHistory | undefined>(undefined);
  const generation = useRef(0);
  const active = useRef(true);
  const run = useCallback(
    async (request: SourceObservationRequest, previous?: RetainedSnapshot) => {
      if (!active.current) return;
      const attempt = ++generation.current;
      controller.current?.abort();
      const control = new AbortController();
      controller.current = control;
      const current = () => active.current && generation.current === attempt;
      const historyRequest = request.history === true || request.cursor !== undefined;
      if (!request.cursor) visited.current = undefined;
      setState({ kind: 'loading', request, ...(previous ? { previous } : {}) });
      let outcome: SourceObservationOutcome;
      try {
        if (!historyRequest) outcome = await inspect(request);
        else {
          const turn = await readSparseWindows<SourceObservationOutcome>({
            cursor: request.cursor ?? null,
            history: visited.current,
            signal: control.signal,
            current,
            read: async (cursor) => {
              if (cursor) request = { subjectId: request.subjectId, source: request.source, cursor };
              const value = await inspect(request);
              if (current() && cursor && value.kind === 'ready')
                visited.current = rememberCursor(visited.current, cursor);
              return value;
            },
            next: (value) =>
              value.kind === 'ready' && !value.inspection.history?.items.length
                ? value.inspection.history?.nextCursor
                : null,
          });
          outcome = turn.value;
        }
      } catch {
        outcome = { kind: 'unavailable' };
      }
      if (!current()) return;
      if (outcome.kind === 'ready') {
        setState({
          kind: 'ready',
          inspection: outcome.inspection,
          selected: historyRequest
            ? (previous?.selected ?? null)
            : request.digest === undefined
              ? null
              : (outcome.inspection.selectedObservation ?? null),
          request,
        });
      } else {
        const canRetrySameSelection = outcome.kind === 'conflict' || outcome.kind === 'unavailable';
        setState({
          kind: 'failure',
          outcome,
          request,
          selected: canRetrySameSelection ? (previous?.selected ?? null) : null,
        });
      }
    },
    [inspect],
  );

  useEffect(() => {
    active.current = true;
    void run(initialRequest);
    return () => {
      active.current = false;
      controller.current?.abort();
      generation.current += 1;
    };
  }, [digest, initialRequest, run, source, subjectId]);

  const options = { locale: locale as never };
  const retry = () => {
    if (
      state.kind === 'failure' &&
      state.outcome.kind !== 'denied' &&
      state.outcome.kind !== 'missing' &&
      state.outcome.kind !== 'invalid'
    )
      void run(state.request, { selected: state.selected });
  };
  const chooseHistory = (item: SourceObservationItem) => {
    if (state.kind !== 'ready') return;
    focusComparison.current = true;
    setState((current) => (current.kind === 'ready' ? { ...current, selected: item } : current));
  };
  useLayoutEffect(() => {
    if (!focusComparison.current) return;
    focusComparison.current = false;
    if (state.kind === 'ready') comparison.current?.focus();
  }, [state]);
  const loadHistory = () => {
    if (state.kind !== 'ready') return;
    history.current?.focus();
    const cursor = state.inspection.history?.nextCursor;
    const request =
      cursor && !seenCursor(visited.current, cursor)
        ? { subjectId: state.request.subjectId, source: state.request.source, cursor }
        : { subjectId: state.request.subjectId, source: state.request.source, history: true as const };
    void run(request, { inspection: state.inspection, selected: state.selected });
  };
  const retained = state.kind === 'ready' ? state : state.kind === 'loading' ? state.previous : undefined;
  const next = retained?.inspection?.history?.nextCursor;
  const cycle = !!next && seenCursor(visited.current, next);
  const current = retained?.inspection?.head.observation;
  const selected = retained?.selected;
  const same = !!selected && current?.digest === selected.digest;
  const labels = observationLabels(
    [...(current ? [current] : []), ...(selected ? [selected] : []), ...(retained?.inspection?.history?.items ?? [])],
    locale,
  );
  const compared = !!current && !!selected && !same && 'scale' in current.payload && 'scale' in selected.payload;
  function heading(id: string, label: string, item: SourceObservationItem | null | undefined) {
    const peers = item && labels.get(item.digest)?.peers;
    return (
      <div className="flex min-w-0 flex-wrap items-center gap-x-2">
        <h3 id={id} className="text-base font-semibold">
          {label}
        </h3>
        {item && peers && (
          <ResourceIdentifier
            label={m.source_observation_digest({}, options)}
            value={item.digest}
            peers={peers}
            locale={locale}
          />
        )}
      </div>
    );
  }
  const sourcePath = sourcesHref.split('#', 1)[0]!;
  const selectedHref =
    selected && selected.digest !== digest && sourceObservationHref(sourcePath, source, selected.digest);
  const originalHref = selectedHref && sourceObservationHref(sourcePath, source, digest);

  return (
    <section
      data-slot="subject-source-observation"
      aria-labelledby={titleId}
      aria-busy={state.kind === 'loading'}
      className="min-w-0 space-y-4 border-t border-border pt-4 [overflow-wrap:anywhere]"
    >
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
        <h2
          id={titleId}
          ref={comparison}
          tabIndex={-1}
          className="min-w-0 scroll-mt-24 text-xl font-semibold focus-visible:outline-2 focus-visible:outline-ring"
        >
          {m.source_observation_title({}, options)}
        </h2>
        <a className={linkClass} href={sourcesHref}>
          {m.source_observation_back({}, options)}
        </a>
      </div>
      {state.kind === 'loading' && !state.previous?.inspection ? (
        <p role="status" aria-busy="true">
          {m.sources_loading({}, options)}
        </p>
      ) : state.kind === 'failure' ? (
        <div className="space-y-3">
          <p role="alert">{failureMessage(state.outcome, locale)}</p>
          {state.outcome.kind !== 'denied' &&
            state.outcome.kind !== 'missing' &&
            state.outcome.kind !== 'invalid' &&
            !(state.outcome.kind === 'unavailable' && state.outcome.capability) && (
              <Button className={controlClass} variant="outline" onClick={retry}>
                {m.sources_retry({}, options)}
              </Button>
            )}
        </div>
      ) : null}
      {retained && (
        <div className="min-w-0 space-y-5" data-slot="source-observation-snapshot">
          {retained.inspection && (
            <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              <Button
                type="button"
                variant="link"
                className={linkClass}
                aria-controls={`${titleId}-history`}
                onClick={() => {
                  if (retained.inspection?.history) history.current?.focus();
                  else loadHistory();
                }}
              >
                {m.source_observation_history({}, options)}
              </Button>
              {selectedHref && (
                <a className={linkClass} href={selectedHref}>
                  {m.rwsourcechange_open({}, options)}
                </a>
              )}
              {originalHref && (
                <a className={linkClass} href={originalHref}>
                  {m.rwsourcechange_return({}, options)}
                </a>
              )}
            </div>
          )}
          <div id={`${titleId}-comparison`} className="min-w-0 space-y-4">
            {same && <p role="status">{m.rwsourcechange_same({}, options)}</p>}
            {compared && <ObservationFigures current={current} selected={selected} source={source} locale={locale} />}
            <div className={cn('grid min-w-0 gap-x-6 gap-y-4', selected && !same && 'sm:grid-cols-2')}>
              {selected && !same && (
                <section aria-labelledby={`${titleId}-selected`} className="min-w-0 space-y-1">
                  {heading(`${titleId}-selected`, m.source_observation_selected({}, options), selected)}
                  <ObservationDetails item={selected} source={source} locale={locale} compared={compared} />
                </section>
              )}
              {retained.inspection && (
                <section aria-labelledby={`${titleId}-current`} className="min-w-0 space-y-1">
                  {heading(`${titleId}-current`, m.source_observation_current({}, options), current)}
                  {retained.inspection.head.state === 'empty' && (
                    <p role="status">{m.source_observation_head_empty({}, options)}</p>
                  )}
                  {retained.inspection.head.state === 'cleared' && (
                    <p role="status">{m.source_observation_head_cleared({}, options)}</p>
                  )}
                  {current && <ObservationDetails item={current} source={source} locale={locale} compared={compared} />}
                </section>
              )}
            </div>
          </div>

          {retained.inspection && (
            <section aria-labelledby={`${titleId}-history`} className="min-w-0 space-y-3">
              <h3
                id={`${titleId}-history`}
                ref={history}
                tabIndex={-1}
                className="scroll-mt-24 text-lg font-semibold focus-visible:outline-2 focus-visible:outline-ring"
              >
                {m.source_observation_history({}, options)}
              </h3>
              {state.kind === 'loading' ? (
                <p role="status">{m.sources_loading({}, options)}</p>
              ) : !retained.inspection.history ? (
                <Button
                  className={controlClass}
                  variant="outline"
                  disabled={state.kind !== 'ready'}
                  onClick={loadHistory}
                >
                  {m.source_observation_load_history({}, options)}
                </Button>
              ) : (
                <div className="space-y-3" data-slot="source-observation-history-page">
                  {cycle && <p role="status">{m.search_window_repeated({}, options)}</p>}
                  {retained.inspection.history.items.length === 0 ? (
                    cycle ? null : (
                      <p role="status">
                        {retained.inspection.history.nextCursor
                          ? m.source_observation_no_visible_item({}, options)
                          : m.source_observation_exhausted({}, options)}
                      </p>
                    )
                  ) : (
                    <ul className="space-y-2">
                      {retained.inspection.history.items.map((item) => {
                        const { title, facts, peers } = labels.get(item.digest)!;
                        return (
                          <li key={item.digest} className="min-w-0">
                            <Button
                              size="sm"
                              className="ui-control-sm h-auto max-w-full flex-wrap justify-start gap-x-2 gap-y-0 py-2 text-start whitespace-normal wrap-anywhere"
                              variant={retained.selected?.digest === item.digest ? 'default' : 'outline'}
                              aria-pressed={retained.selected?.digest === item.digest}
                              aria-controls={`${titleId}-comparison`}
                              disabled={state.kind !== 'ready'}
                              onClick={() => chooseHistory(item)}
                            >
                              <bdi>{title}</bdi>
                              {facts && <span className="text-xs">{facts}</span>}
                              {peers && (
                                <bdi dir="ltr" className="font-mono text-xs">
                                  {shortenIdentifier(item.digest, peers)}
                                </bdi>
                              )}
                            </Button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  {retained.inspection.history.nextCursor ? (
                    <Button
                      className={controlClass}
                      variant="outline"
                      disabled={state.kind !== 'ready'}
                      onClick={loadHistory}
                    >
                      {cycle
                        ? m.source_observation_load_history({}, options)
                        : m.source_observation_continue({}, options)}
                    </Button>
                  ) : (
                    retained.inspection.history.items.length > 0 && (
                      <p role="status">{m.source_observation_exhausted({}, options)}</p>
                    )
                  )}
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </section>
  );
}
