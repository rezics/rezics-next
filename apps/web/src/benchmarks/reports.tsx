import type {
  BenchmarkPage,
  BenchmarkQuery,
  BenchmarkReport,
  BenchmarkReportComparison,
} from '@rezics/document/benchmarks';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useCallback, useState, type MouseEventHandler, type RefObject } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { PageHeading } from '../shell/page-heading';
import { SubjectLink, useSubjectLabels, type Labels } from '../subject/public-labels';
import { readBenchmarks } from './api';
import { DirectoryControls, DirectoryLookups } from './directory-controls';
import { ShareComparison } from './directory';
import { originName, Remove, SourceLink } from './evidence';
import { openBenchmark, restoreDirectoryLink, returnedChoices } from './navigation';
import { columns, date, heading, help, href, link, number, row, type Send } from './shared';

type Observation = BenchmarkReport['results'][number];

function direction(report: BenchmarkReport) {
  return report.lowerIsBetter === undefined
    ? m.benchmark_unspecified()
    : report.lowerIsBetter
      ? m.benchmark_lower()
      : m.benchmark_higher();
}

function precision(score: number) {
  return score.toLocaleString(getLocale(), { maximumSignificantDigits: 15 });
}

function Score({ result, unit }: { result: Observation | undefined; unit: string }) {
  return result ? (
    <span className="grid min-w-0 gap-0.5 tabular-nums">
      <strong className="text-lg font-semibold">
        {precision(result.score)} <bdi>{unit}</bdi>
      </strong>
      <span className={help}>
        {m.benchmark_samples()} {number(result.samples)}
      </span>
    </span>
  ) : (
    <span className="block" aria-label={m.benchmark_not_reported()}>
      —
    </span>
  );
}

function Attribution({ report }: { report: BenchmarkReport }) {
  return (
    <div className="grid min-w-0 gap-1">
      <p className={help}>
        {originName(report.origin)} · <bdi>{report.publisher}</bdi> ·{' '}
        <time dateTime={report.createdAt}>{date(report.createdAt)}</time>
        {report.visibility === 'private' && ' · ' + m.library_visibility_private()}
      </p>
      {report.citation && (
        <p className="text-sm">
          <bdi>{report.citation}</bdi>
        </p>
      )}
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
  query: BenchmarkQuery;
  reports: BenchmarkReport[];
  refresh: () => void;
  refreshing: boolean;
  pageStart: RefObject<HTMLElement | null>;
  returned: ReturnType<typeof returnedChoices>;
  history: string[];
  accountId: string | null;
  canPublish: boolean;
  baseline: string | undefined;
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
  baseline,
}: DirectoryProps) {
  const router = useRouter();
  const scope = query.subjectId ?? query.releaseId;
  const labels = useReportLabels(reports, scope);
  const [first, setFirst] = useState(returned ? returned.firstReport : baseline);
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
      restoreDirectoryLink(router, accountId, returned, link);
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
        query={query}
        canPublish={canPublish}
        refresh={() => {
          refresh();
          if (first && !selectedHere) void pinned.refetch();
        }}
        refreshing={refreshing || pinned.isFetching}
      />
      <DirectoryLookups query={query} canPublish={canPublish} />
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
                    <SubjectLink id={result.releaseId} labels={labels} />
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

function ReportComparison({
  first,
  second,
  comparison,
  labels,
}: {
  first: BenchmarkReport;
  second: BenchmarkReport;
  comparison: BenchmarkReportComparison;
  labels: Labels;
}) {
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
          <ShareComparison address={href({ view: 'reports', id: first.id, against: second.id })} />
        )}
      </div>
      {compatible && <Method report={first} labels={labels} />}
      <div className="grid grid-cols-2 gap-3">
        {reports.map((report, index) => (
          <div key={report.id} className="min-w-0">
            <a className={link + ' underline'} href={href({ view: 'reports', id: report.id })}>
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
        {comparison.rows.map((item) => (
          <li
            key={item.releaseId}
            className="grid min-w-0 grid-cols-3 items-baseline gap-x-3 gap-y-1 py-3 @2xl:grid-cols-[1.35fr_1fr_1fr_1fr]"
          >
            <div className="col-span-full @2xl:col-span-1 [&>a]:text-base [&>a]:font-semibold">
              <SubjectLink id={item.releaseId} labels={labels} />
            </div>
            <div>
              <span className={help}>A</span>
              <Score result={first.results.find((r) => r.releaseId === item.releaseId)} unit={first.unit} />
            </div>
            <div>
              <span className={help}>B</span>
              <Score result={second.results.find((r) => r.releaseId === item.releaseId)} unit={second.unit} />
            </div>
            <div className="grid gap-0.5 text-sm">
              {item.repeated ? (
                item.repeated === 'duplicate' ? (
                  m.benchmark_duplicate()
                ) : (
                  m.benchmark_conflicting()
                )
              ) : (
                <>
                  <span className={help}>B − A</span>
                  {item.delta === undefined ? '—' : difference(item.delta, first.unit)}
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
      <p className={help}>{m.benchmark_difference_help()}</p>
      <section className="grid min-w-0 gap-2">
        <h2 className={heading}>{m.subject_sources()}</h2>
        <div className={columns}>
          {reports.map((report, index) => (
            <div key={report.id} className="min-w-0">
              <a className={link + ' underline'} href={href({ view: 'reports', id: report.id })}>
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
  reports,
  comparison,
  send,
  locked,
}: {
  reports: BenchmarkReport[];
  comparison: BenchmarkPage['comparison'];
  send: Send | null;
  locked: boolean;
}) {
  const labels = useReportLabels(reports);
  const first = reports[0]!;
  if (comparison)
    return <ReportComparison first={first} second={reports[1]!} comparison={comparison} labels={labels} />;
  return (
    <>
      <div className={row + ' justify-between'}>
        <PageHeading>{m.benchmark_report()}</PageHeading>
        {first.owned && send && <Remove report id={first.id} locked={locked} send={send} />}
      </div>
      <Method report={first} labels={labels} />
      <Attribution report={first} />
      <section className="grid min-w-0 gap-2">
        <h2 className={heading}>{m.benchmark_report_scores()}</h2>
        <ul className="divide-y border-y">
          {first.results.map((result) => (
            <li
              key={result.releaseId}
              className="flex items-center justify-between gap-3 py-2 text-right [&>a]:text-left [&>a]:text-base"
            >
              <SubjectLink id={result.releaseId} labels={labels} />
              <Score result={result} unit={first.unit} />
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
