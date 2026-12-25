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
import { useState, useMemo, useCallback, useRef, type MouseEventHandler, type Ref } from 'react';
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
import { columns, date, heading, help, href, link, modes, number, row, SubjectField, Text } from './shared';

type Comparison = { detail: BenchmarkDetail; weight: number };

type Open = MouseEventHandler<HTMLAnchorElement>;
type Scope = {
  releaseId: string | undefined;
  open: Open;
  restore: (link: HTMLAnchorElement | null) => void;
  opener: string | undefined;
};
function Index({ selection, releaseId, open, restore, opener }: Scope & { selection: Comparison[] }) {
  const rows = compareBenchmarks(selection).filter((model) => !releaseId || model.releaseId === releaseId);
  const [page, setPage] = useState(() =>
    Math.max(0, Math.floor(rows.findIndex((row) => opener?.endsWith('-' + cohortKey(row))) / 12)),
  );
  const byVersion = selection.map(({ detail }) => new Map(detail.rankings.map((item) => [cohortKey(item), item])));
  const start = Math.min(page, Math.max(0, Math.ceil(rows.length / 12) - 1)) * 12;
  const visible = rows.slice(start, start + 12);
  const labels = useSubjectLabels([...new Set(visible.map((model) => model.releaseId))]);
  if (!rows.length) return <p>{m.benchmark_empty()}</p>;
  return (
    <>
      <ul className="divide-y border-y tabular-nums" aria-label={m.benchmark_index()}>
        {visible.map((model) => {
          const key = cohortKey(model);
          return (
            <li key={key} className="grid min-w-0 content-start gap-3 py-4 @2xl:grid-cols-[1fr_1.6fr]">
              <div className="grid min-w-0 content-start gap-2">
                <Identity model={model} labels={labels} />
                <p>
                  {m.benchmark_index()} <strong className="text-lg">{number(model.score, 6)}</strong>
                </p>
                <p className={help}>
                  {m.benchmark_versions()} {model.versions} / {selection.length}
                </p>
              </div>
              <ol className="divide-y">
                {selection.map(({ detail }, i) => {
                  const item = byVersion[i]?.get(key);
                  const previous = byVersion[i - 1]?.get(key);
                  const prior = selection[i - 1]?.detail;
                  const delta =
                    prior &&
                    item?.score != null &&
                    previous?.score != null &&
                    item.tasks === detail.taskCount &&
                    previous.tasks === prior.taskCount &&
                    prior.subjectId === detail.subjectId &&
                    prior.publisher === detail.publisher &&
                    prior.mode === detail.mode
                      ? item.score - previous.score
                      : null;
                  return (
                    <li key={detail.id} className="py-1">
                      <a
                        href={href({
                          id: detail.id,
                          ...(detail.mode === 'arena' ? {} : { releaseId: model.releaseId }),
                        })}
                        ref={restore}
                        data-history-return-key={'index-' + detail.id + '-' + key}
                        data-cohort={item && detail.mode !== 'arena' ? key : undefined}
                        onClick={open}
                        className={link + ' w-full flex-wrap justify-between'}
                      >
                        <span>
                          {detail.title} · {detail.version} · {detail.publisher}
                          <span className="sr-only">
                            {' '}
                            · {labels.get(model.releaseId) ?? model.releaseId} · {model.provider} ·{' '}
                            {originName(model.origin)} · {conditions(model)} ·{' '}
                          </span>
                        </span>
                        <span>
                          {number(item?.score, 6)}{' '}
                          {delta != null && (
                            <span className={help}>
                              ({delta > 0 ? '+' : ''}
                              {number(delta, 6)})
                            </span>
                          )}
                        </span>
                      </a>
                      {item && <Summary item={item} total={detail.taskCount} />}
                    </li>
                  );
                })}
              </ol>
            </li>
          );
        })}
      </ul>
      <div className={row}>
        {start > 0 && (
          <Button variant="outline" onClick={() => setPage(start / 12 - 1)}>
            {m.geography_previous()}
          </Button>
        )}
        {start + 12 < rows.length && (
          <Button variant="outline" onClick={() => setPage(start / 12 + 1)}>
            {m.geography_next()}
          </Button>
        )}
      </div>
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
  shared,
}: Scope & {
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
  useLoadingFeedback(results.some((result) => result.isPending));
  const validWeight = (weight: string) =>
    Number.isInteger(Number(weight)) && Number(weight) > 0 && Number(weight) <= 100;
  const selection = results
    .flatMap((result, index) => {
      const detail = result.data?.ok && result.data.value.detail;
      const weight = Number(selected[index]!.weight);
      return detail && detail.mode !== 'reported' && validWeight(selected[index]!.weight) ? [{ detail, weight }] : [];
    })
    .toSorted((a, b) => a.detail.createdAt.localeCompare(b.detail.createdAt));
  const address = href({ compare: selection.map(({ detail, weight }) => detail.id + '~' + weight).join(',') });
  return (
    <section className="grid min-w-0 gap-3">
      {shared ? <PageHeading>{m.benchmark_index()}</PageHeading> : <h2 className={heading}>{m.benchmark_index()}</h2>}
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
      {selection.length > 1 && selection.length === selected.length && (
        <>
          {!releaseId && selection.every(({ detail }) => detail.visibility === 'public') && (
            <ShareIndex key={address} address={address} />
          )}
          <Index restore={restore} opener={opener} selection={selection} releaseId={releaseId} open={open} />
        </>
      )}
    </section>
  );
}

export function Directory({
  pageStart,
  returned,
  history,
  initialComparison,
  page,
  query,
  canPublish,
  accountId,
}: {
  pageStart: Ref<HTMLElement>;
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
  const preset = useMemo(
    () => ({
      list: {
        label: m.benchmark_find(),
        placeholder: m.favorites_filter_page(),
        scopeLabel: m.benchmark_versions(),
        query: term,
        maxLength: 160,
        onSubmit: setTerm,
      },
    }),
    [term],
  );
  const inHeader = useRegisterHeaderSearchPreset(preset);
  const open: Open = (event) => openVersion(router, event, accountId, { history, query: term, selected: comparison });
  const index = useRef<HTMLDivElement>(null);
  const restore = useCallback(
    (node: HTMLAnchorElement | null) => {
      if (!node || !returned || node.dataset.historyReturnKey !== returned.opener) return;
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
    [router, accountId, returned],
  );
  const comparisonView = comparison.length > 0 && (
    <div ref={index} tabIndex={-1} className="min-w-0 scroll-mt-20">
      <CompareVersions
        shared={!!initialComparison}
        restore={restore}
        opener={returned?.opener}
        selected={comparison}
        accountId={accountId}
        update={update}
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
          <SubjectLink labels={labels} id={selected} fallback={selected} />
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
          {canPublish && (
            <a
              className={buttonVariants({ className: 'ui-control' })}
              href={href({ publish: '1', ...(query.subjectId ? { subjectId: query.subjectId } : {}) })}
            >
              {m.benchmark_publish()}
            </a>
          )}
          {!!comparison.length && !initialComparison && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                index.current?.focus();
                index.current?.scrollIntoView({ block: 'start' });
              }}
            >
              {m.asset_versions_compare()} · {comparison.length}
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
          {items.map((item) => {
            const included = comparison.some((s) => s.id === item.id);
            return (
              <li key={item.id} className="grid min-w-0 grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 py-3">
                <a
                  ref={restore}
                  data-history-return-key={item.id}
                  onClick={open}
                  href={href({
                    id: item.id,
                    ...(query.releaseId && item.mode !== 'arena' ? { releaseId: query.releaseId } : {}),
                  })}
                  className="ui-touch-target inline-flex min-h-10 min-w-0 items-center text-lg font-semibold underline-offset-4 hover:underline"
                >
                  {item.title} · {item.version}
                </a>
                {item.mode !== 'reported' && (
                  <Button
                    size="sm"
                    className="ui-control-sm"
                    variant={included ? 'default' : 'outline'}
                    aria-pressed={included}
                    disabled={!included && comparison.length >= 5}
                    onClick={() =>
                      update(
                        included
                          ? comparison.filter((s) => s.id !== item.id)
                          : [...comparison, { id: item.id, weight: '1' }],
                      )
                    }
                  >
                    {included ? m.condition_remove() : m.board_compare_action()}
                  </Button>
                )}
                <p className={help + ' col-span-full'}>
                  {item.publisher} · {item.category} · {modes()[item.mode]} · {m.benchmark_tasks()} {item.taskCount}
                  {item.visibility === 'private' && ' · ' + m.library_visibility_private()}
                </p>
                <time className={help + ' col-span-full'}>{date(item.createdAt)}</time>
              </li>
            );
          })}
        </ul>
      </section>
      {!initialComparison && comparisonView}
      <NativeDisclosure label={m.benchmark_subject() + ' · ' + m.conversation_release()}>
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
          {canPublish && (
            <a className={link} href={'/' + locale + '/catalogue/new'}>
              {m.catalogue_create_title()}
            </a>
          )}
        </div>
      </NativeDisclosure>
      {!selected && !initialComparison && (
        <NativeDisclosure label={m.benchmark_judgment()}>
          <p className="font-medium">{m.benchmark_judgment_question()}</p>
          <p className={help}>{m.benchmark_judgment_intro()}</p>
        </NativeDisclosure>
      )}
    </div>
  );
}
