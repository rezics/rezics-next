import { ArrowDown, ArrowUp, RefreshCw } from 'lucide-react';
import { websiteSignInHref } from '../session/return-target';
import { pageBand, pageBody, useRankingPages } from './ranking-pages';
import {
  compareBenchmarks,
  cohortKey,
  type BenchmarkDetail,
  type BenchmarkPage,
  type BenchmarkQuery,
} from '@rezics/document/benchmarks';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { useRouter } from '@tanstack/react-router';
import { useQueries } from '@tanstack/react-query';
import { useState, useLayoutEffect, useMemo, useCallback, useRef, type MouseEventHandler, type RefObject } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { searchPageHref } from '../search/search-address';
import { PageHeading } from '../shell/page-heading';
import { SubjectLink, useSubjectLabels } from '../subject/public-labels';
import { readBenchmarks } from './api';
import { conditions, Identity, originName, Summary } from './evidence';
import { useRegisterHeaderSearchPreset } from '../search/header-search/preset';
import { rememberHistoryReturnTarget, restoreHistoryReturnFocus } from '../shell/history-return-focus';
import { openVersion, returnedChoices } from './navigation';
import { readSelection, type Selection } from './selection';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { columns, heading, help, href, link, modes, number, row, SubjectField, Text } from './shared';

type Comparison = { detail: BenchmarkDetail; weight: number };

type Open = MouseEventHandler<HTMLAnchorElement>;
type Scope = {
  releaseId: string | undefined;
  open: Open;
  restore: (link: HTMLAnchorElement | null) => void;
  anchor: string | undefined;
  showVersions: () => void;
  locate: (key: string | undefined) => void;
};
function series(item: BenchmarkPage['items'][number]) {
  return JSON.stringify([item.subjectId, item.publisher, item.mode]);
}

function Index({
  selection,
  releaseId,
  open,
  restore,
  anchor,
  locate,
  showVersions,
  shared,
}: Scope & { selection: Comparison[]; shared: boolean }) {
  const Direction = shared ? ArrowDown : ArrowUp;
  const rows = compareBenchmarks(selection).filter((model) => !releaseId || model.releaseId === releaseId);
  const byVersion = selection.map(({ detail }) => new Map(detail.rankings.map((item) => [cohortKey(item), item])));
  const { start, offset, visible, status, controls } = useRankingPages(rows, anchor, locate, m.benchmark_index());
  const labels = useSubjectLabels([...new Set(visible.map((model) => model.releaseId))]);
  const matrix = selection.length <= 3;
  const tracks =
    selection.length === 2 ? '@3xl:grid-cols-[1.4fr_0.8fr_1fr_1fr]' : '@3xl:grid-cols-[1.5fr_1fr_1fr_1fr_1fr]';
  const title = (detail: BenchmarkDetail) => [detail.title, detail.version, detail.publisher].join(' · ');
  if (!rows.length) return <p>{m.benchmark_empty()}</p>;
  return (
    <>
      {selection.some(({ detail }) => series(detail) !== series(selection[0]!.detail)) && (
        <p className={help}>{m.benchmark_mixed()}</p>
      )}
      {rows.some((model) => model.score === null) && <p className={help}>{m.benchmark_incomplete()}</p>}
      <div ref={start} className={pageBody}>
        {(status || matrix) && (
          <div
            className={
              (status ? pageBand : 'hidden @3xl:grid pb-2') +
              ' gap-4 text-sm items-center ' +
              (matrix ? '@3xl:grid ' + tracks : '')
            }
          >
            {status ? (
              <div className="flex flex-wrap items-center gap-x-2 justify-between @3xl:justify-start">
                {status}
                <Button variant="ghost" size="sm" onClick={showVersions}>
                  {m.benchmark_versions()}
                  <Direction aria-hidden />
                </Button>
              </div>
            ) : (
              <span>{m.conversation_release()}</span>
            )}
            {matrix && (
              <>
                <span className="hidden @3xl:block">{m.benchmark_index()}</span>
                {selection.map(({ detail, weight }) => (
                  <div key={detail.id} className="hidden @3xl:block min-w-0 wrap-anywhere">
                    <strong>
                      {detail.title} · {detail.version}
                    </strong>
                    <p className={help}>
                      {detail.publisher} · ×{weight}
                    </p>
                  </div>
                ))}
              </>
            )}
          </div>
        )}
        <ul className={'divide-y border-b tabular-nums ' + (status ? '' : 'border-t')} aria-label={m.benchmark_index()}>
          {visible.map((model, position) => {
            const key = cohortKey(model);
            return (
              <li
                key={key}
                data-index-key={key}
                className={
                  'grid min-w-0 focus-within:bg-muted/55 content-start grid-cols-[1fr_auto] gap-x-4 gap-y-2 py-3 ' +
                  (matrix ? tracks : '')
                }
              >
                <Identity model={model} labels={labels} position={offset + position + 1} />
                <div className={'text-right ' + (matrix ? '@3xl:text-left' : '')}>
                  <span className={help + (matrix ? ' @3xl:sr-only' : '')}>{m.benchmark_index()}</span>
                  <p className="text-xl font-semibold">{number(model.score, 6)}</p>
                  <p className={help}>
                    {m.benchmark_complete_versions()} {model.versions} / {selection.length}
                  </p>
                </div>
                <ol className={'col-span-full divide-y ' + (matrix ? '@3xl:contents @3xl:divide-y-0' : '')}>
                  {selection.map(({ detail, weight }, i) => {
                    const item = byVersion[i]?.get(key);
                    const previous = byVersion[i - 1]?.get(key);
                    const prior = selection[i - 1]?.detail;
                    const delta =
                      prior &&
                      item?.score != null &&
                      previous?.score != null &&
                      item.tasks === detail.taskCount &&
                      previous.tasks === prior.taskCount &&
                      series(prior) === series(detail)
                        ? item.score - previous.score
                        : null;
                    if (!item)
                      return (
                        <li key={detail.id} className="py-1 text-sm">
                          <span className={matrix ? '@3xl:sr-only' : undefined}>{title(detail)} · </span>—
                        </li>
                      );
                    return (
                      <li key={detail.id} className="min-w-0 py-1">
                        <a
                          href={href({
                            id: detail.id,
                            ...(detail.mode === 'arena' ? {} : { releaseId: model.releaseId }),
                          })}
                          ref={restore}
                          data-history-return-key={'index-' + detail.id + '-' + key}
                          data-cohort={detail.mode !== 'arena' ? key : undefined}
                          onClick={open}
                          className={
                            'ui-touch-target grid w-full focus:outline-2 focus:outline-ring grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 py-1 text-sm font-medium ' +
                            (matrix ? '@3xl:block' : '')
                          }
                        >
                          <span className={matrix ? '@3xl:sr-only' : undefined}>
                            {detail.title} · {detail.version}
                            <span className="block text-muted-foreground">
                              {detail.publisher} · ×{weight}
                            </span>
                            <span className="sr-only">
                              {' '}
                              ·{' '}
                              {labels.get(model.releaseId) ??
                                shortenIdentifier(
                                  model.releaseId,
                                  visible.map((item) => item.releaseId),
                                )}{' '}
                              · {model.provider} · {originName(model.origin)} · {conditions(model)} ·{' '}
                            </span>
                          </span>
                          <span
                            className={
                              'text-right text-base font-semibold underline decoration-muted-foreground/50 underline-offset-4 ' +
                              (matrix ? '@3xl:text-left' : '')
                            }
                          >
                            {number(item?.score, 6)}{' '}
                            {delta != null && delta !== 0 && (
                              <span className={help + ' block font-normal ' + (matrix ? '@3xl:inline' : '')}>
                                ({delta > 0 ? '+' : ''}
                                {number(delta, 6)})
                              </span>
                            )}
                          </span>
                        </a>
                        <Summary item={item} total={detail.taskCount} />
                        {item?.costUsd != null && (
                          <span className={help}>
                            {m.benchmark_cost()} {number(item.costUsd, 8)}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </li>
            );
          })}
        </ul>
      </div>
      {controls}
    </>
  );
}

function ShareIndex({ address }: { address: string }) {
  const [copied, setCopied] = useState(false);
  const [fallback, setFallback] = useState('');
  async function copy() {
    const url = new URL(address, window.location.origin).href;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setFallback('');
    } catch {
      setFallback(url);
      setCopied(false);
    }
  }
  return (
    <div className="grid gap-2 justify-items-start">
      <Button variant="outline" size="sm" onClick={copy}>
        {m.thread_content_copy_link()}
      </Button>
      {copied && (
        <span role="status" className={help}>
          {m.board_feed_link_copied()}
        </span>
      )}
      {fallback && (
        <div className="w-full">
          <Text
            label={m.following_reading_copy_failed()}
            value={fallback}
            readOnly
            onFocus={(e) => e.currentTarget.select()}
          />
        </div>
      )}
    </div>
  );
}

function CompareVersions({
  selected,
  accountId,
  update,
  releaseId,
  open,
  restore,
  opener,
  anchor,
  locate,
  showVersions,
  shared,
  onReady,
}: Scope & {
  opener: string | undefined;
  onReady: () => void;
  shared: boolean;
  selected: Selection[];
  accountId: string | null;
  update: (next: Selection[]) => void;
}) {
  const locale = getLocale();
  const results = useQueries({
    queries: selected.map(({ id }) => ({
      queryKey: ['benchmarks', locale, accountId, { id }],
      queryFn: ({ signal }: { signal: AbortSignal }) => readBenchmarks({ data: { accountId, query: { id } }, signal }),
      gcTime: 0,
      retry: false,
    })),
  });
  const pending = results.some((result) => result.isPending);
  useLoadingFeedback(pending);
  useLayoutEffect(() => {
    if (!pending) onReady();
  }, [pending, onReady]);
  const validWeight = (weight: string) =>
    Number.isInteger(Number(weight)) && Number(weight) > 0 && Number(weight) <= 100;
  const selection = results
    .flatMap((result, index) => {
      const detail = result.data?.ok && result.data.value.detail;
      const weight = Number(selected[index]!.weight);
      return detail && detail.mode !== 'reported' && validWeight(selected[index]!.weight) ? [{ detail, weight }] : [];
    })
    .toSorted((a, b) => a.detail.createdAt.localeCompare(b.detail.createdAt));
  const [editing, setEditing] = useState(!!opener?.startsWith('selection-'));
  const complete = selection.length > 1 && selection.length === selected.length;
  const failed = results.some(
    (result) =>
      !result.isPending &&
      (!result.data?.ok || !result.data.value.detail || result.data.value.detail.mode === 'reported'),
  );
  const address = href({ compare: selection.map(({ detail, weight }) => detail.id + '~' + weight).join(',') });
  return (
    <section className="grid min-w-0 gap-3">
      <div className={row + ' justify-between'}>
        {shared ? <PageHeading>{m.benchmark_index()}</PageHeading> : <h2 className={heading}>{m.benchmark_index()}</h2>}
        {complete && !releaseId && selection.every(({ detail }) => detail.visibility === 'public') && (
          <ShareIndex key={address} address={address} />
        )}
      </div>
      <NativeDisclosure
        label={m.benchmark_edit_weights()}
        open={editing || failed || selected.length < 2 || selected.some((item) => !validWeight(item.weight))}
        onToggle={(e) => {
          if (!failed && selected.length >= 2) setEditing(e.currentTarget.open);
        }}
      >
        <div className="grid gap-3">
          <p className={help}>{m.benchmark_index_help()}</p>
          {selected.map((item, i) => {
            const result = results[i]!;
            const detail = result.data?.ok && result.data.value.detail;
            return (
              <div key={item.id} className={row}>
                {detail && detail.mode !== 'reported' ? (
                  <>
                    <a
                      className={link + ' grow'}
                      ref={restore}
                      data-history-return-key={'selection-' + detail.id}
                      onClick={open}
                      href={href({ id: detail.id, ...(releaseId && detail.mode !== 'arena' ? { releaseId } : {}) })}
                    >
                      {detail.title} · {detail.version} · {detail.publisher}
                    </a>
                    <div className="w-36">
                      <Text
                        label={m.benchmark_weight() + ' (1–100)'}
                        aria-label={[
                          m.benchmark_weight() + ' (1–100)',
                          detail.title,
                          detail.version,
                          detail.publisher,
                        ].join(' · ')}
                        aria-invalid={!validWeight(item.weight)}
                        type="number"
                        min={1}
                        max={100}
                        value={item.weight}
                        onChange={(e) =>
                          update(selected.map((s, n) => (n === i ? { id: item.id, weight: e.currentTarget.value } : s)))
                        }
                      />
                    </div>
                  </>
                ) : detail && detail.mode === 'reported' ? (
                  <p role="alert">
                    {detail.title} · {detail.version} · {m.benchmark_unscaled()}
                  </p>
                ) : result.isPending ? (
                  <p>{m.candidate_loading()}</p>
                ) : (
                  <>
                    <p role="alert">{m.benchmark_unavailable()}</p>
                    <Button variant="outline" onClick={() => void result.refetch()}>
                      {m.knowledge_retry()}
                    </Button>
                  </>
                )}
                <Button variant="outline" size="sm" onClick={() => update(selected.filter((s) => s !== item))}>
                  {m.condition_remove()}
                </Button>
              </div>
            );
          })}
          {selected.some((item) => !validWeight(item.weight)) && (
            <p role="alert" className="text-sm text-destructive">
              {m.benchmark_invalid()} · {m.benchmark_weight()} 1–100
            </p>
          )}
        </div>
      </NativeDisclosure>
      {complete && (
        <Index
          anchor={anchor}
          locate={locate}
          shared={shared}
          showVersions={showVersions}
          restore={restore}
          selection={selection}
          releaseId={releaseId}
          open={open}
        />
      )}
    </section>
  );
}

export function Directory({
  refresh,
  refreshing,
  pageStart,
  returned,
  history,
  initialComparison,
  page,
  query,
  canPublish,
  accountId,
}: {
  refresh: () => void;
  refreshing: boolean;
  pageStart: RefObject<HTMLElement | null>;
  returned: ReturnType<typeof returnedChoices>;
  history: string[];
  initialComparison: string | undefined;
  page: BenchmarkPage;
  query: BenchmarkQuery;
  canPublish: boolean;
  accountId: string | null;
}) {
  const locale = getLocale();
  const selected = query.subjectId ?? query.releaseId;
  const labels = useSubjectLabels(selected ? [selected] : []);
  const router = useRouter();
  const [comparison, update] = useState<Selection[]>(
    () => returned?.selected ?? readSelection(initialComparison ?? ''),
  );
  const [term, setTerm] = useState(returned?.query ?? '');
  const normalized = term.trim().toLocaleLowerCase(locale);
  const items = page.items.filter((item) =>
    [item.title, item.version, item.publisher, item.category].join(' ').toLocaleLowerCase(locale).includes(normalized),
  );
  const groups = new Map<string, typeof items>();
  for (const item of items) {
    const key = JSON.stringify([series(item), item.title]);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  const showVersions = useCallback(() => {
    pageStart.current?.focus({ preventScroll: true });
    pageStart.current?.scrollIntoView({ block: 'start' });
  }, [pageStart]);
  const preset = useMemo(
    () => ({
      list: {
        label: m.benchmark_find(),
        placeholder: m.favorites_filter_page(),
        scopeLabel: m.benchmark_versions(),
        query: term,
        maxLength: 160,
        onSubmit: (query: string) => {
          setTerm(query);
          if (query) requestAnimationFrame(showVersions);
        },
      },
    }),
    [term, showVersions],
  );
  const inHeader = useRegisterHeaderSearchPreset(preset);
  const [anchor, locate] = useState(returned?.indexAnchor);
  const open: Open = (event) =>
    openVersion(router, event, accountId, {
      history,
      query: term,
      selected: comparison,
      indexAnchor: event.currentTarget.closest<HTMLElement>('[data-index-key]')?.dataset.indexKey ?? anchor,
    });
  const index = useRef<HTMLDivElement>(null);
  const showResults = useRef<HTMLButtonElement | null>(null);
  // A shared index loads above the directory. Wait until it has occupied its space
  // before restoring the version link's viewport position.
  const [waitingForIndex, setWaitingForIndex] = useState(!!initialComparison && !!returned?.selected.length);
  function showComparison() {
    if (waitingForIndex) setWaitingForIndex(false);
    const trigger = showResults.current;
    if (!trigger) return;
    showResults.current = null;
    const { activeElement, body } = trigger.ownerDocument;
    if (activeElement !== trigger && activeElement !== body) return;
    index.current?.focus({ preventScroll: true });
    index.current?.scrollIntoView({ block: 'start' });
  }
  const restore = useCallback(
    (node: HTMLAnchorElement | null) => {
      if (waitingForIndex || !node || !returned || node.dataset.historyReturnKey !== returned.opener) return;
      const owner = accountId ?? undefined;
      if (!restoreHistoryReturnFocus(router, 'benchmark-versions', node, owner, () => node)) return;
      // Forward can reopen the score without clicking. Only rearm a freshly admitted, focused row.
      requestAnimationFrame(() => {
        if (
          node.isConnected &&
          node.ownerDocument.activeElement === node &&
          returnedChoices(router, accountId)?.opener === returned.opener
        )
          rememberHistoryReturnTarget(router, 'benchmark-versions', returned.opener, owner, node);
      });
    },
    [router, accountId, returned, waitingForIndex],
  );
  const publish = href({ publish: '1', ...(query.subjectId ? { subjectId: query.subjectId } : {}) });
  const create = '/' + locale + '/catalogue/new';
  const comparisonView = comparison.length > 0 && (
    <div ref={index} tabIndex={-1} className="min-w-0 scroll-mt-20 focus:outline-none">
      <CompareVersions
        onReady={showComparison}
        showVersions={showVersions}
        shared={!!initialComparison}
        restore={restore}
        opener={returned?.opener}
        anchor={anchor}
        locate={locate}
        selected={comparison}
        accountId={accountId}
        update={(next) => {
          update(next);
          if (next.length < comparison.length)
            requestAnimationFrame(() => {
              if (document.activeElement !== document.body) return;
              const target =
                next.length < 2
                  ? (pageStart.current?.querySelector<HTMLElement>('button[aria-pressed="false"]:enabled') ??
                    pageStart.current)
                  : index.current?.querySelector('summary');
              target?.focus({ preventScroll: true });
              target?.scrollIntoView({ block: 'center' });
            });
        }}
        open={open}
        releaseId={query.releaseId}
      />
    </div>
  );
  return (
    <div className="grid min-w-0 gap-4">
      {initialComparison && !comparison.length && <PageHeading>{m.benchmark_versions()}</PageHeading>}
      {selected && (
        <div>
          <PageHeading>{query.subjectId ? m.benchmark_versions() : m.search_results()}</PageHeading>
          <SubjectLink labels={labels} id={selected} />
        </div>
      )}
      {initialComparison && comparisonView}
      <section
        ref={pageStart}
        tabIndex={-1}
        aria-label={m.benchmark_versions()}
        className="grid min-w-0 gap-2 scroll-mt-24"
      >
        <div className={row + ' justify-between'}>
          {!query.subjectId && (!initialComparison || comparison.length > 0) && (
            <h2 className={heading}>{m.benchmark_versions()}</h2>
          )}
          <a
            className={buttonVariants({ variant: 'outline', className: 'ui-control ms-auto' })}
            href={canPublish ? publish : websiteSignInHref(publish)}
            aria-description={canPublish ? undefined : m.account_sign_in()}
          >
            {m.benchmark_publish()}
          </a>
          <Button
            variant="ghost"
            size="icon"
            onClick={refresh}
            disabled={refreshing}
            aria-label={m.managed_refresh()}
            title={m.managed_refresh()}
          >
            <RefreshCw className="size-4" aria-hidden />
          </Button>
        </div>
        <div className={row + ' justify-between'}>
          <p className={help}>{m.benchmark_choose_versions()}</p>
          {!!comparison.length && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                const editor = index.current?.querySelector('details');
                if (editor) {
                  editor.open = true;
                  editor.querySelector('summary')?.focus({ preventScroll: true });
                  index.current?.scrollIntoView({ block: 'start' });
                }
              }}
            >
              {m.benchmark_edit_weights()} · {comparison.length}
            </Button>
          )}
        </div>
        {!inHeader && (
          <Text
            type="search"
            label={m.benchmark_find()}
            value={term}
            maxLength={160}
            onChange={(e) => setTerm(e.currentTarget.value)}
          />
        )}
        {term && (
          <div className={row}>
            <p role="status" className={help}>
              {m.favorites_filter_page()} · <bdi>{term}</bdi> · {items.length} / {page.items.length}
            </p>
            <Button variant="ghost" size="sm" onClick={() => setTerm('')}>
              {m.header_search_clear()}
            </Button>
          </div>
        )}
        {!items.length && (
          <p className={help}>{normalized ? m.editor_workbench_no_matches() : m.benchmark_no_versions()}</p>
        )}
        <ul className="divide-y border-y">
          {Array.from(groups, ([id, group]) => {
            const first = group[0]!;
            const pair = group.slice(0, 2);
            return (
              <li key={id} className="grid min-w-0 gap-x-8 gap-y-2 py-4 @3xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                <div className="grid min-w-0 content-start justify-items-start gap-2">
                  <div className="min-w-0">
                    <h3 className="text-lg font-semibold">{first.title}</h3>
                    <p className={help}>
                      {first.publisher} · {first.category} · {modes()[first.mode]}
                    </p>
                  </div>
                  {first.mode === 'reported' ? (
                    <p className={help}>{m.benchmark_unscaled()}</p>
                  ) : (
                    pair.length === 2 &&
                    !comparison.length && (
                      <Button
                        size="sm"
                        className="ui-control-sm max-w-full min-h-9 h-auto whitespace-normal wrap-anywhere"
                        onClick={(event) => {
                          showResults.current = event.currentTarget;
                          update(pair.map((item) => ({ id: item.id, weight: '1' })));
                        }}
                      >
                        {m.board_compare_action()} {pair[1]!.version} ↔ {pair[0]!.version}
                        <span className="sr-only">
                          {first.title} · {first.publisher}
                        </span>
                      </Button>
                    )
                  )}
                </div>
                <ul className="divide-y divide-border/60">
                  {group.map((item) => {
                    const included = comparison.some((s) => s.id === item.id);
                    return (
                      <li
                        key={item.id}
                        className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 py-1"
                      >
                        <div className="relative flex flex-wrap min-h-11 min-w-0 items-center justify-between gap-x-3 text-base font-medium">
                          <a
                            ref={restore}
                            id={'version-' + item.id}
                            data-history-return-key={item.id}
                            onClick={open}
                            href={href({
                              id: item.id,
                              ...(query.releaseId && item.mode !== 'arena' ? { releaseId: query.releaseId } : {}),
                            })}
                            aria-describedby={'info-' + item.id}
                            className="min-w-0 underline underline-offset-4 decoration-muted-foreground/40 hover:decoration-current after:absolute after:inset-0 after:z-[1] focus:outline-none focus:after:outline-2 focus:after:outline-ring"
                          >
                            <span className="sr-only">{item.title} · </span>
                            {item.version}
                          </a>
                          <span id={'info-' + item.id} className={help}>
                            {m.benchmark_tasks()} {item.taskCount} ·{' '}
                            <time dateTime={item.createdAt}>
                              {new Date(item.createdAt).toLocaleDateString(locale, { dateStyle: 'medium' })}
                            </time>
                            {item.visibility === 'private' && ' · ' + m.library_visibility_private()}
                          </span>
                        </div>
                        {item.mode !== 'reported' && (
                          <Button
                            size="sm"
                            className="ui-control-sm"
                            variant={included ? 'default' : 'outline'}
                            aria-pressed={included}
                            disabled={!included && comparison.length >= 5}
                            aria-describedby={'version-' + item.id}
                            onClick={(event) => {
                              showResults.current = !included && comparison.length > 0 ? event.currentTarget : null;
                              update(
                                included
                                  ? comparison.filter((s) => s.id !== item.id)
                                  : [...comparison, { id: item.id, weight: '1' }],
                              );
                            }}
                          >
                            {included ? m.condition_remove() : m.correction_add()}
                          </Button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </li>
            );
          })}
        </ul>
      </section>
      {!initialComparison && comparisonView}
      <NativeDisclosure label={m.nav_search() + ' · ' + m.benchmark_subject() + ' / ' + m.conversation_release()}>
        <div className={columns}>
          <SubjectField
            label={m.benchmark_subject()}
            type="rezics:Benchmark"
            onSelect={(subjectId) => void router.navigate({ href: href({ subjectId }) })}
          />
          <SubjectField
            label={m.conversation_release()}
            type="rezics:AIModelRelease"
            onSelect={(releaseId) => void router.navigate({ href: href({ releaseId }) })}
          />
        </div>
        <div className={row}>
          <a className={link} href={searchPageHref(locale, new URLSearchParams({ type: 'rezics:Benchmark' }))}>
            {m.benchmark_browse()}
          </a>
          <a
            className={link}
            href={canPublish ? create : websiteSignInHref(create)}
            aria-description={canPublish ? undefined : m.account_sign_in()}
          >
            {m.catalogue_create_title()}
          </a>
        </div>
      </NativeDisclosure>
      {!selected && !initialComparison && (
        <NativeDisclosure label={m.benchmark_judgment_question()}>
          <p className="font-medium">{m.benchmark_judgment()}</p>
          <p className={help}>{m.benchmark_judgment_intro()}</p>
        </NativeDisclosure>
      )}
    </div>
  );
}
