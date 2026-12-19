import {
  compareBenchmarks,
  cohortKey,
  type BenchmarkDetail,
  type BenchmarkPage,
  type BenchmarkQuery,
} from '@rezics/document/benchmarks';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@rezics/ui/shadcn/table';
import { useQueries } from '@tanstack/react-query';
import { useState } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { searchPageHref } from '../search/search-address';
import { PageHeading } from '../shell/page-heading';
import { SubjectLink, useSubjectLabels } from '../subject/public-labels';
import { readBenchmarks } from './api';
import { Identity } from './evidence';
import { readSelection, type Selection } from './selection';
import { columns, date, heading, help, href, link, modes, number, row, SubjectField, Text } from './shared';

type Comparison = { detail: BenchmarkDetail; weight: number };

function Index({ selection }: { selection: Comparison[] }) {
  const [page, setPage] = useState(0);
  const rows = compareBenchmarks(selection);
  const start = Math.min(page, Math.max(0, Math.ceil(rows.length / 12) - 1)) * 12;
  const visible = rows.slice(start, start + 12);
  const labels = useSubjectLabels([...new Set(visible.map((model) => model.releaseId))]);
  if (!rows.length) return <p>{m.benchmark_empty()}</p>;
  return (
    <>
      <Table className="tabular-nums" aria-label={m.benchmark_index()}>
        <TableHeader>
          <TableRow>
            <TableHead>{m.conversation_release()}</TableHead>
            <TableHead>{m.benchmark_index()}</TableHead>
            <TableHead>{m.benchmark_coverage()}</TableHead>
            {selection.map(({ detail }) => (
              <TableHead key={detail.id}>
                <a href={href({ id: detail.id })} className={link}>
                  {detail.title} · {detail.version}
                </a>
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {visible.map((model) => (
            <TableRow key={cohortKey(model)}>
              <TableCell className="min-w-56">
                <Identity model={model} labels={labels} />
              </TableCell>
              <TableCell className="font-semibold">{number(model.score)}</TableCell>
              <TableCell>
                {model.versions} / {selection.length}
              </TableCell>
              {model.scores.map((score, i) => {
                const detail = selection[i]!.detail;
                const delta =
                  i > 0 &&
                  score !== null &&
                  model.scores[i - 1] != null &&
                  selection[i - 1]!.detail.subjectId === detail.subjectId &&
                  selection[i - 1]!.detail.publisher === detail.publisher &&
                  selection[i - 1]!.detail.mode === detail.mode
                    ? score - model.scores[i - 1]!
                    : null;
                return (
                  <TableCell key={detail.id}>
                    {score == null ? (
                      '—'
                    ) : (
                      <a
                        className={link}
                        href={href({
                          id: detail.id,
                          ...(detail.mode === 'arena' ? {} : { releaseId: model.releaseId }),
                        })}
                      >
                        {number(score)}
                        {delta !== null && (
                          <span className={help}>
                            {' '}
                            ({delta > 0 ? '+' : ''}
                            {number(delta)})
                          </span>
                        )}
                      </a>
                    )}
                  </TableCell>
                );
              })}
            </TableRow>
          ))}
        </TableBody>
      </Table>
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
}: {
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
  const selection = results
    .flatMap((result, index) => {
      const detail = result.data?.ok && result.data.value.detail;
      const weight = Number(selected[index]!.weight);
      return detail && detail.mode !== 'reported' && Number.isInteger(weight) && weight > 0 && weight <= 100
        ? [{ detail, weight }]
        : [];
    })
    .toSorted((a, b) => a.detail.createdAt.localeCompare(b.detail.createdAt));
  const address = href({ compare: selection.map(({ detail, weight }) => detail.id + '~' + weight).join(',') });
  return (
    <section className="grid min-w-0 gap-3 border-t pt-5">
      <h2 className={heading}>{m.benchmark_index()}</h2>
      <p className={help}>{m.benchmark_index_help()}</p>
      {selected.map((item, i) => {
        const result = results[i]!;
        const detail = result.data?.ok && result.data.value.detail;
        return (
          <div key={item.id} className={row}>
            {detail && detail.mode !== 'reported' ? (
              <>
                <a className={link + ' grow'} href={href({ id: detail.id })}>
                  {detail.title} · {detail.version} · {detail.publisher}
                </a>
                <div className="w-32">
                  <Text
                    label={m.benchmark_weight()}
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
      {selection.length > 1 && selection.length === selected.length && (
        <>
          {selection.every(({ detail }) => detail.visibility === 'public') && (
            <ShareIndex key={address} address={address} />
          )}
          <Index selection={selection} />
        </>
      )}
    </section>
  );
}

export function Directory({
  initialComparison,
  page,
  query,
  canPublish,
  accountId,
}: {
  initialComparison: string | undefined;
  page: BenchmarkPage;
  query: BenchmarkQuery;
  canPublish: boolean;
  accountId: string | null;
}) {
  const locale = getLocale();
  const selected = query.subjectId ?? query.releaseId;
  const labels = useSubjectLabels(selected ? [selected] : []);
  const [comparison, update] = useState<Selection[]>(() => readSelection(initialComparison ?? ''));
  return (
    <>
      {!selected && !initialComparison && (
        <section className="grid gap-3 border-s-4 border-primary ps-5 py-2">
          <h2 className={heading}>{m.benchmark_judgment()}</h2>
          <p className="max-w-2xl text-base leading-relaxed">{m.benchmark_judgment_question()}</p>
          <p className={help}>{m.benchmark_judgment_intro()}</p>
        </section>
      )}
      {initialComparison && <PageHeading>{m.benchmark_title()}</PageHeading>}
      {selected && (
        <div>
          <PageHeading>{query.subjectId ? m.benchmark_versions() : m.search_results()}</PageHeading>
          <SubjectLink labels={labels} id={selected} fallback={selected} />
        </div>
      )}
      <div className={row + ' justify-between'}>
        <a className={link} href={searchPageHref(locale, new URLSearchParams({ type: 'rezics:Benchmark' }))}>
          {m.benchmark_browse()}
        </a>
        {canPublish && (
          <a className={link} href={'/' + locale + '/catalogue/new'}>
            {m.catalogue_create_title()}
          </a>
        )}
        {canPublish && (
          <a
            className={buttonVariants({ className: 'ui-control' })}
            href={href({ publish: '1', ...(query.subjectId ? { subjectId: query.subjectId } : {}) })}
          >
            {m.benchmark_publish()}
          </a>
        )}
      </div>
      <div className={columns}>
        <SubjectField
          label={m.benchmark_subject()}
          type="rezics:Benchmark"
          onSelect={(subjectId) => window.location.assign(href({ subjectId }))}
        />
        <SubjectField
          label={m.conversation_release()}
          type="rezics:AIModelRelease"
          onSelect={(releaseId) => window.location.assign(href({ releaseId }))}
        />
      </div>
      {comparison.length > 0 && <CompareVersions selected={comparison} accountId={accountId} update={update} />}
      <section>
        {!query.subjectId && <h2 className={heading}>{m.benchmark_versions()}</h2>}
        {!page.items.length && <p className={help}>{m.benchmark_no_versions()}</p>}
        <ul className="divide-y">
          {page.items.map((item) => {
            const included = comparison.some((s) => s.id === item.id);
            return (
              <li key={item.id} className={row + ' justify-between py-4'}>
                <div className="grid min-w-0 gap-1">
                  <a
                    className="font-semibold underline-offset-4 hover:underline"
                    href={href({
                      id: item.id,
                      ...(query.releaseId && item.mode !== 'arena' ? { releaseId: query.releaseId } : {}),
                    })}
                  >
                    {item.title} · {item.version}
                  </a>
                  <p className={help}>
                    {item.publisher} · {date(item.createdAt)} · {item.category} · {modes()[item.mode]} ·{' '}
                    {m.benchmark_tasks()} {item.taskCount}
                    {item.visibility === 'private' && ' · ' + m.library_visibility_private()}
                  </p>
                </div>
                {item.mode !== 'reported' && (
                  <Button
                    size="sm"
                    className="ui-control-sm"
                    variant="outline"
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
                    {included ? m.creator_review_remove() : m.board_compare_action()}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}
