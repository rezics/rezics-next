import { catalogueWebUrl } from '@rezics/definitions/contract';
import {
  conflictingFields,
  type BenchmarkObservation,
  type BenchmarkReport,
  type BenchmarkReportComparison,
  type BenchmarkReportQuery,
} from '@rezics/document/benchmark-reports';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useCallback, type MouseEventHandler, type RefObject } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { PageHeading } from '../shell/page-heading';
import { SubjectLink, useSubjectLabels, type Labels } from '../subject/public-labels';
import { readBenchmarks } from './api';
import { DirectoryControls, DirectoryLookups } from './directory-controls';
import { originName, Remove, CopyBenchmarkLink, SourceLink } from './evidence-controls';
import { openBenchmark, restoreBenchmarkLink, returnedChoices } from './navigation';
import { columns, date, heading, help, href, link, number, row, type Send } from './shared';

function direction(report: BenchmarkReport) {
  return report.lowerIsBetter === undefined
    ? m.benchmark_unspecified()
    : report.lowerIsBetter
      ? m.benchmark_lower()
      : m.benchmark_higher();
}

function precision(score: number) {
  return score.toLocaleString(getLocale(), { maximumSignificantDigits: 17 });
}

function Score({ result, unit }: { result: BenchmarkObservation | undefined; unit: string }) {
  return result ? (
    <span className="grid min-w-0 gap-0.5 tabular-nums">
      <strong className="text-lg font-semibold">
        {precision(result.score)} <bdi>{unit}</bdi>
      </strong>
      <span className={help}>
        {m.benchmark_samples()}{' '}
        {result.samples === undefined ? (
          <>
            <span aria-hidden>—</span>
            <span className="sr-only">{m.benchmark_not_reported()}</span>
          </>
        ) : (
          number(result.samples)
        )}
      </span>
    </span>
  ) : (
    <span className={'block ' + help}>{m.benchmark_not_reported()}</span>
  );
}

function Attribution({ report }: { report: BenchmarkReport }) {
  const citation = catalogueWebUrl(report.citation?.trim());
  const linkedCitation = citation?.protocol === 'https:';
  return (
    <div className="grid min-w-0 gap-1">
      <p className={help}>
        {originName(report.origin)} · <bdi>{report.publisher}</bdi> ·{' '}
        <time dateTime={report.createdAt}>{date(report.createdAt)}</time>
        {report.visibility === 'private' && ' · ' + m.library_visibility_private()}
      </p>
      {report.citation && !linkedCitation && (
        <p className="text-sm">
          <bdi>{report.citation}</bdi>
        </p>
      )}
      {linkedCitation && citation.href !== catalogueWebUrl(report.source)?.href && <SourceLink url={citation.href} />}
      <SourceLink url={report.source} />
    </div>
  );
}

function useReportLabels(reports: BenchmarkReport[], selected?: string) {
  return useSubjectLabels([
    ...new Set([
      ...(selected ? [selected] : []),
      ...reports.flatMap((r) => [r.subjectId, ...r.results.map((o) => o.releaseId)]),
    ]),
  ]);
}

type DirectoryProps = {
  query: BenchmarkReportQuery;
  reports: BenchmarkReport[];
  refresh: () => void;
  refreshing: boolean;
  pageStart: RefObject<HTMLElement | null>;
  returned: ReturnType<typeof returnedChoices>;
  history: string[];
  accountId: string | null;
  canPublish: boolean;
  first: string | undefined;
  setFirst: (id: string | undefined) => void;
};

export function ReportDirectory({
  query,
  reports,
  refresh,
  refreshing,
  pageStart,
  returned,
  history,
  accountId,
  canPublish,
  first,
  setFirst,
}: DirectoryProps) {
  const router = useRouter();
  const directory = { ...query, view: 'reports' as const };
  const scope = query.subjectId ?? query.releaseId;
  const labels = useReportLabels(reports, scope);
  const selectedHere = reports.find((item) => item.id === first);
  // Only keep the ID across pages. An off-page contributor must still be visible to this reader.
  const pinned = useQuery({
    queryKey: ['benchmarks', 'report-choice', getLocale(), accountId, first],
    queryFn: ({ signal }) => readBenchmarks({ data: { accountId, query: { view: 'reports', id: first! } }, signal }),
    enabled: !!first && !selectedHere,
    gcTime: 0,
    retry: false,
  });
  const selectedReport = selectedHere ?? (pinned.data?.ok ? pinned.data.value.reports?.[0] : undefined);
  const unavailable = !!first && !selectedReport && !pinned.isPending;
  const open: MouseEventHandler<HTMLAnchorElement> = (event) =>
    openBenchmark(router, event, accountId, {
      history,
      selected: [],
      indexAnchor: undefined,
      query: '',
      firstReport: first,
    });
  const restore = useCallback(
    (link: HTMLAnchorElement | null) => {
      restoreBenchmarkLink(router, accountId, returned, link);
    },
    [router, accountId, returned],
  );
  return (
    <section
      ref={pageStart}
      tabIndex={-1}
      aria-label={m.benchmark_reports()}
      className="grid min-w-0 gap-3 scroll-mt-24"
    >
      {scope && (
        <div>
          <PageHeading>{query.subjectId ? m.benchmark_subject() : m.conversation_release()}</PageHeading>
          <SubjectLink labels={labels} id={scope} />
        </div>
      )}
      <DirectoryControls
        query={directory}
        canPublish={canPublish}
        refresh={() => {
          refresh();
          if (first && !selectedHere) void pinned.refetch();
        }}
        refreshing={refreshing || pinned.isFetching}
      />
      <DirectoryLookups query={directory} canPublish={canPublish} />
      {first ? (
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3">
          <a
            href={href({ view: 'reports', id: first })}
            onClick={open}
            ref={restore}
            data-history-return-key="selected-report"
            className={link + ' justify-self-start'}
          >
            <span>
              A ·{' '}
              {selectedReport ? (
                <>
                  <bdi>{selectedReport.publisher}</bdi> · <bdi>{selectedReport.metric}</bdi> (
                  <bdi>{selectedReport.unit}</bdi>)
                </>
              ) : (
                m.benchmark_report()
              )}
            </span>
          </a>
          <Button variant="ghost" size="sm" onClick={() => setFirst(undefined)}>
            {m.action_cancel()}
          </Button>
          <p role="status" className={help + ' col-span-full'}>
            {unavailable ? m.benchmark_report_missing() : m.benchmark_choose_report()}
          </p>
        </div>
      ) : (
        <p className={help}>{m.benchmark_reports_help()}</p>
      )}
      {!reports.length && <p className={help}>{m.benchmark_empty()}</p>}
      <ul className="divide-y border-y">
        {reports.map((report) => {
          const results = query.releaseId
            ? report.results.filter((r) => r.releaseId === query.releaseId)
            : report.results;
          const titleId = 'report-' + report.id;
          const selected = first === report.id;
          return (
            <li
              key={report.id}
              className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 py-4 @3xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto] @3xl:gap-6"
            >
              <div className="contents @3xl:grid min-w-0 content-start gap-1">
                <a
                  id={titleId}
                  className="ui-touch-target text-lg font-semibold underline decoration-muted-foreground/40 underline-offset-4 hover:decoration-current"
                  ref={restore}
                  data-history-return-key={report.id}
                  onClick={open}
                  href={href({ view: 'reports', id: report.id })}
                >
                  <bdi>{labels.get(report.subjectId) ?? shortenIdentifier(report.subjectId)}</bdi>
                  <span className="sr-only">
                    {' '}
                    · {report.metric} · {report.publisher} · {report.method}
                  </span>
                </a>
                <div className="col-span-full grid min-w-0 gap-0.5">
                  <p className="text-sm">
                    <bdi>{report.metric}</bdi> · <bdi>{report.method}</bdi> · {direction(report)}
                  </p>
                  <p className={help + ' line-clamp-2'}>
                    <bdi>{report.conditions ?? m.benchmark_unspecified()}</bdi>
                  </p>
                  <p className={help}>
                    {originName(report.origin)} · <bdi>{report.publisher}</bdi>
                    {report.visibility === 'private' && ' · ' + m.library_visibility_private()}
                  </p>
                  {(report.citation || report.source) && (
                    <p className={help + ' line-clamp-1'}>
                      <bdi>{report.citation ?? report.source}</bdi>
                    </p>
                  )}
                </div>
              </div>
              <ul className="col-span-full min-w-0 divide-y divide-border/60 @3xl:col-span-1">
                {results.map((result) => (
                  <li key={result.releaseId} className="flex min-w-0 items-baseline justify-between gap-3 py-1">
                    <div className="min-w-0">
                      <SubjectLink id={result.releaseId} labels={labels} />
                    </div>
                    <span className="max-w-[48%] shrink-0 text-right font-semibold tabular-nums">
                      {precision(result.score)} <bdi>{report.unit}</bdi>
                    </span>
                  </li>
                ))}
              </ul>
              {first && !unavailable && !selected ? (
                <a
                  className={buttonVariants({
                    className:
                      'row-start-1 col-start-2 @3xl:col-start-3 justify-self-end max-w-40 whitespace-normal text-center scroll-my-24',
                  })}
                  href={href({ view: 'reports', id: first, against: report.id })}
                  ref={restore}
                  data-history-return-key={'against-' + report.id}
                  onClick={open}
                  aria-describedby={titleId}
                >
                  {m.benchmark_compare_reports()}
                </a>
              ) : (
                <Button
                  className="row-start-1 col-start-2 @3xl:col-start-3 justify-self-end scroll-my-24"
                  variant={selected ? 'default' : 'outline'}
                  aria-pressed={selected}
                  aria-describedby={titleId}
                  onClick={() => setFirst(selected ? undefined : report.id)}
                >
                  {selected ? 'A · ' + m.condition_remove() : m.board_compare_action()}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Method({ report, labels }: { report: BenchmarkReport; labels: Labels }) {
  return (
    <div className="grid min-w-0 content-start gap-1">
      <div className={row + ' [&>a]:text-lg [&>a]:font-semibold'}>
        <SubjectLink id={report.subjectId} labels={labels} />
        <span>{report.method}</span>
      </div>
      <p>
        <bdi>{report.metric}</bdi> (<bdi>{report.unit}</bdi>) · {direction(report)}
      </p>
      <p className="whitespace-pre-wrap text-sm">
        {m.benchmark_conditions()} · <bdi>{report.conditions ?? m.benchmark_unspecified()}</bdi>
      </p>
    </div>
  );
}

function difference(delta: number, unit: string) {
  return (
    <strong className="tabular-nums">
      {delta > 0 ? '+' : ''}
      {delta.toLocaleString(getLocale(), { maximumSignificantDigits: 10 })}{' '}
      <bdi>{unit.trim() === '%' ? m.benchmark_points() : unit}</bdi>
    </strong>
  );
}

function Finding({
  item,
  first,
  second,
  unit,
}: {
  item: BenchmarkReportComparison['rows'][number];
  first: BenchmarkObservation;
  second: BenchmarkObservation;
  unit: string;
}) {
  if (item.repeated === 'duplicate') return m.benchmark_duplicate();
  if (item.repeated === 'conflict') {
    const fields = conflictingFields(first, second).map((field) =>
      field === 'score' ? m.benchmark_score() : m.benchmark_samples(),
    );
    return (
      <>
        <span className={help}>{fields.join(' · ')}</span>
        {m.benchmark_conflicting()}
      </>
    );
  }
  if (item.delta === undefined && (first.samples === undefined) !== (second.samples === undefined))
    return (
      <>
        <span className={help}>
          {first.samples === undefined ? 'A' : 'B'} · {m.benchmark_samples()}
        </span>
        {m.benchmark_not_reported()}
      </>
    );
  return (
    <>
      <span className={help}>B − A</span>
      {item.delta === undefined ? '—' : difference(item.delta, unit)}
    </>
  );
}

function ReportComparison({
  accountId,
  first,
  second,
  comparison,
  labels,
}: {
  accountId: string | null;
  first: BenchmarkReport;
  second: BenchmarkReport;
  comparison: BenchmarkReportComparison;
  labels: Labels;
}) {
  const router = useRouter();
  const returned = returnedChoices(router, accountId, 'benchmark-comparison');
  const open: MouseEventHandler<HTMLAnchorElement> = (event) => openBenchmark(router, event, accountId);
  const reportLink = (report: BenchmarkReport, placement: 'publisher' | 'citation') => ({
    href: href({ view: 'reports', id: report.id }),
    'data-history-return-key': placement + '-' + report.id,
    ref: (node: HTMLAnchorElement | null) => restoreBenchmarkLink(router, accountId, returned, node),
    onClick: open,
  });
  const compatible = !comparison.mismatches.length;
  const reports = [first, second];
  const side = (index: number) => (index === 0 ? 'A' : 'B');
  const fields = {
    subjectId: m.benchmark_subject(),
    method: m.benchmark_report_method(),
    metric: m.benchmark_report_metric(),
    unit: m.correction_unit(),
    direction: m.benchmark_direction(),
    conditions: m.benchmark_conditions(),
    origin: m.candidate_source(),
  };
  return (
    <>
      <div className={row + ' justify-between'}>
        <PageHeading>{m.benchmark_compare_reports()}</PageHeading>
        {first.visibility === 'public' && second.visibility === 'public' && (
          <CopyBenchmarkLink address={href({ view: 'reports', id: first.id, against: second.id })} />
        )}
      </div>
      {compatible && <Method report={first} labels={labels} />}
      <div className="grid grid-cols-2 gap-3">
        {reports.map((report, index) => (
          <div key={report.id} className="min-w-0">
            <a className={link + ' underline'} {...reportLink(report, 'publisher')}>
              {side(index)} · <bdi>{report.publisher}</bdi>
            </a>
            <p className={help}>
              {originName(report.origin)}
              {report.visibility === 'private' && ' · ' + m.library_visibility_private()}
            </p>
            {!compatible && <Method report={report} labels={labels} />}
          </div>
        ))}
      </div>
      {!compatible && (
        <div className="grid gap-1 text-sm">
          <p>{m.benchmark_incompatible()}</p>
          <p className="font-semibold">{comparison.mismatches.map((field) => fields[field]).join(' · ')}</p>
        </div>
      )}
      {comparison.sameSource && <p className={help}>{m.benchmark_same_source()}</p>}
      {comparison.betweenReleases !== undefined && (
        <p>
          {m.benchmark_between_releases()} · B − A {difference(comparison.betweenReleases, first.unit)}
        </p>
      )}
      <ul className="divide-y border-y">
        {comparison.rows.map((item) => {
          const a = first.results.find((r) => r.releaseId === item.releaseId);
          const b = second.results.find((r) => r.releaseId === item.releaseId);
          return (
            <li
              key={item.releaseId}
              className="grid min-w-0 grid-cols-2 items-baseline gap-x-3 gap-y-1 py-3 @2xl:grid-cols-[1.35fr_1fr_1fr_1fr]"
            >
              <div className="col-span-full @2xl:col-span-1 [&>a]:text-base [&>a]:font-semibold">
                <SubjectLink id={item.releaseId} labels={labels} />
              </div>
              <div>
                <span className={help}>A</span>
                <Score result={a} unit={first.unit} />
              </div>
              <div>
                <span className={help}>B</span>
                <Score result={b} unit={second.unit} />
              </div>
              {a && b && compatible && (
                <div className="col-span-full flex flex-wrap items-baseline gap-x-2 text-sm @2xl:col-span-1 @2xl:grid @2xl:gap-0.5">
                  <Finding item={item} first={a} second={b} unit={first.unit} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {(comparison.betweenReleases !== undefined || comparison.rows.some((item) => item.delta !== undefined)) && (
        <p className={help}>{m.benchmark_difference_help()}</p>
      )}
      <section className="grid min-w-0 gap-2">
        <h2 className={heading}>{m.subject_sources()}</h2>
        <div className={columns}>
          {reports.map((report, index) => (
            <div key={report.id} className="min-w-0">
              <a className={link + ' underline'} {...reportLink(report, 'citation')}>
                {side(index)} · {m.benchmark_report()}
              </a>
              <Attribution report={report} />
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

export function ReportDetail({
  accountId,
  reports,
  comparison,
  send,
  locked,
}: {
  accountId: string | null;
  reports: BenchmarkReport[];
  comparison: BenchmarkReportComparison | undefined;
  send: Send | null;
  locked: boolean;
}) {
  const labels = useReportLabels(reports);
  const first = reports[0]!;
  if (comparison)
    return (
      <ReportComparison
        accountId={accountId}
        first={first}
        second={reports[1]!}
        comparison={comparison}
        labels={labels}
      />
    );
  return (
    <>
      <div className={row + ' justify-between'}>
        <PageHeading>{m.benchmark_report()}</PageHeading>
        <div className={row}>
          {first.visibility === 'public' && <CopyBenchmarkLink address={href({ view: 'reports', id: first.id })} />}
          {first.owned && send && <Remove report id={first.id} locked={locked} send={send} />}
        </div>
      </div>
      <Method report={first} labels={labels} />
      <Attribution report={first} />
      <section className="grid min-w-0 gap-2">
        <h2 className={heading}>{m.benchmark_report_scores()}</h2>
        <ul className="divide-y border-y">
          {first.results.map((result) => (
            <li key={result.releaseId} className="flex min-w-0 items-center justify-between gap-3 py-2">
              <div className="min-w-0 [&>a]:text-base">
                <SubjectLink id={result.releaseId} labels={labels} />
              </div>
              <div className="max-w-[48%] shrink-0 text-right">
                <Score result={result} unit={first.unit} />
              </div>
            </li>
          ))}
        </ul>
      </section>
      <div className={row}>
        <a
          className={buttonVariants()}
          href={href({ view: 'reports', subjectId: first.subjectId, baseline: first.id })}
        >
          {m.benchmark_compare_reports()}
        </a>
        <a className={link} href={href({ subjectId: first.subjectId })}>
          {m.benchmark_versions()}
        </a>
      </div>
    </>
  );
}
