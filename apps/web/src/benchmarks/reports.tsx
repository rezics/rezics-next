import { catalogueWebUrl } from '@rezics/definitions/contract';
import {
  benchmarkReportMismatches,
  conflictingFields,
  type BenchmarkObservation,
  type BenchmarkReport,
  type BenchmarkReportComparison,
  type BenchmarkReportQuery,
} from '@rezics/document/benchmark-reports';
import { NativeDisclosure, NativeTextDisclosure } from '@rezics/ui/native-disclosure';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useCallback, type MouseEventHandler, type RefObject } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { PageHeading } from '../shell/page-heading';
import { useSubjectLabels } from '../subject/public-labels';
import { Score, reportAddress, reportIdentity } from './report-score';
import { readBenchmarks } from './api';
import { DirectoryControls, DirectoryLookups } from './directory-controls';
import { originName, Remove, CopyBenchmarkLink, SourceLink } from './evidence-controls';
import { openBenchmark, origin, restoreBenchmarkLink, returnedChoices } from './navigation';
import { columns, date, heading, help, href, link, number, row, type Send } from './shared';

function direction(report: BenchmarkReport) {
  return report.lowerIsBetter === undefined
    ? m.benchmark_unspecified()
    : report.lowerIsBetter
      ? m.benchmark_lower()
      : m.benchmark_higher();
}

function mismatchNames(mismatches: BenchmarkReportComparison['mismatches']) {
  const fields = {
    subjectId: m.benchmark_subject(),
    method: m.benchmark_report_method(),
    metric: m.benchmark_report_metric(),
    unit: m.correction_unit(),
    direction: m.benchmark_direction(),
    conditions: m.benchmark_conditions(),
    origin: m.benchmark_external() + ' / ' + m.benchmark_declared(),
  };
  return mismatches.map((field) => fields[field]).join(' · ');
}

function comparisonPreview(first: BenchmarkReport, candidate: BenchmarkReport) {
  const mismatches = benchmarkReportMismatches(first, candidate);
  if (mismatches.length) return m.benchmark_report_mismatch() + ' · ' + mismatchNames(mismatches);
  const releases = new Set(first.results.map((r) => r.releaseId));
  const shared = candidate.results.filter((r) => releases.has(r.releaseId));
  if (shared.length) return m.benchmark_report_shared_releases({ n: number(shared.length) });
  return releases.size === 1 && candidate.results.length === 1
    ? m.benchmark_between_releases()
    : m.benchmark_report_no_overlap();
}

function ReportByline({ report }: { report: BenchmarkReport }) {
  return (
    <p className={help}>
      {originName(report.origin)} · <bdi>{report.publisher}</bdi> ·{' '}
      <time dateTime={report.createdAt}>{date(report.createdAt)}</time>
      {report.visibility === 'private' && ' · ' + m.library_visibility_private()}
    </p>
  );
}

function Attribution({ report }: { report: BenchmarkReport }) {
  const citation = catalogueWebUrl(report.citation?.trim());
  const linkedCitation = citation?.protocol === 'https:';
  return (
    <div className="grid min-w-0 gap-1">
      <ReportByline report={report} />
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

function reportSubjects(report: BenchmarkReport) {
  return [report.subjectId, ...report.results.map((result) => result.releaseId)];
}

function ReportText({ value }: { value: string }) {
  const text = (
    <p className={help}>
      <bdi>{value}</bdi>
    </p>
  );
  return value.length > 160 ? (
    <NativeTextDisclosure
      moreLabel={m.disclosure_show_more()}
      lessLabel={m.disclosure_show_less()}
      preview={<div className="line-clamp-2">{text}</div>}
    >
      {text}
    </NativeTextDisclosure>
  ) : (
    text
  );
}

function ReportFacts({
  report,
  id,
  baseline,
}: {
  report: BenchmarkReport;
  id: string;
  baseline?: BenchmarkReport | undefined;
}) {
  return (
    <div id={id} className="col-span-full grid min-w-0 gap-0.5 @3xl:col-span-1">
      <p className="text-sm">
        <bdi>{report.method}</bdi> · <bdi>{report.metric}</bdi> (<bdi>{report.unit}</bdi>) · {direction(report)}
      </p>
      {baseline && <p className="text-sm font-medium text-primary">{comparisonPreview(baseline, report)}</p>}
      <ReportText value={report.conditions ?? m.benchmark_unspecified()} />
      <ReportByline report={report} />
      {report.citation && <ReportText value={report.citation} />}
      {report.source && report.source !== report.citation && <ReportText value={report.source} />}
    </div>
  );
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
  const selectedHere = reports.find((item) => item.id === first);
  // Only keep the ID across pages. An off-page contributor must still be visible to this reader.
  const pinned = useQuery({
    queryKey: ['benchmarks', 'report-choice', getLocale(), accountId, first],
    queryFn: ({ signal }) => readBenchmarks({ data: { accountId, query: { view: 'reports', id: first! } }, signal }),
    enabled: !!first && !selectedHere,
    gcTime: 0,
    retry: false,
  });
  const selectedReport =
    selectedHere ?? (pinned.isSuccess && pinned.data.ok ? pinned.data.value.reports?.[0] : undefined);
  const unavailable = !!first && !selectedReport && !pinned.isPending;
  const candidates = reports.filter((report) => report.id !== first);
  const visible = selectedReport && !selectedHere ? [selectedReport, ...reports] : reports;
  // A release filter shows just one model. Other rows must not introduce name collisions here.
  const subjects = query.releaseId ? visible.map((report) => report.subjectId) : visible.flatMap(reportSubjects);
  const ids = [...new Set(scope ? [scope, ...subjects] : subjects)];
  const identity = reportIdentity(ids, useSubjectLabels(ids));
  function scores(report: BenchmarkReport, compact = false) {
    const results = query.releaseId ? report.results.filter((r) => r.releaseId === query.releaseId) : report.results;
    const list = (
      <ul className="min-w-0 divide-y divide-border/60">
        {results.map((result) => (
          <li key={result.releaseId} className="flex min-w-0 items-baseline justify-between gap-3 py-1">
            <div className="min-w-0">{identity.subject(result.releaseId)}</div>
            <div className="max-w-[48%] shrink-0 text-right">
              <Score compact report={report} result={result} identity={identity} onClick={open} restore={restore} />
            </div>
          </li>
        ))}
      </ul>
    );
    return compact && results.length > 1 ? (
      <NativeDisclosure
        open={returned?.opener.startsWith('score-' + report.id + '-')}
        label={m.benchmark_report_scores() + ' · ' + number(results.length)}
      >
        {list}
      </NativeDisclosure>
    ) : (
      list
    );
  }
  function choose(id: string | undefined) {
    setFirst(id);
    // Moving A out of the list replaces its button. Follow it in either direction.
    requestAnimationFrame(() => {
      const root = pageStart.current;
      if (!root) return;
      const selector = id ? '[data-history-return-key="selected-report"]' : `[data-compare-report="${first}"]`;
      const target = root.querySelector<HTMLElement>(selector) ?? root;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'nearest' });
    });
  }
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
          {identity.subject(scope, !!query.releaseId)}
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
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1">
          <a
            href={reportAddress(first, query.releaseId)}
            onClick={open}
            ref={restore}
            data-history-return-key="selected-report"
            className="ui-touch-target min-w-0 scroll-my-24 justify-self-start text-base font-semibold underline underline-offset-4"
            aria-describedby={selectedReport ? 'selected-report-facts' : undefined}
          >
            <span>
              A · <bdi>{selectedReport ? identity.name(selectedReport.subjectId) : m.benchmark_report()}</bdi>
            </span>
          </a>
          <Button variant="ghost" size="sm" className="ui-control-sm" onClick={() => choose(undefined)}>
            {m.action_cancel()}
          </Button>
          {selectedReport && (
            <div
              className="col-span-full grid min-w-0 items-start gap-x-6 gap-y-1 @3xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]"
              key={selectedReport.id}
            >
              <ReportFacts report={selectedReport} id="selected-report-facts" />
              {scores(selectedReport, true)}
            </div>
          )}
          <p role="status" className={help + ' col-span-full'}>
            {selectedReport
              ? candidates.length
                ? m.benchmark_choose_report()
                : m.benchmark_no_other_reports()
              : unavailable
                ? m.benchmark_report_missing()
                : m.candidate_loading()}
          </p>
        </div>
      ) : (
        <p className={help}>{m.benchmark_reports_help()}</p>
      )}
      {!first && !reports.length && <p className={help}>{m.benchmark_empty()}</p>}
      <ul className="divide-y border-y empty:hidden">
        {candidates.map((report) => {
          const titleId = 'report-' + report.id;
          const description = [titleId, titleId + '-facts', titleId + '-scores'].join(' ');
          return (
            <li
              key={report.id}
              className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 py-4 @3xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto] @3xl:gap-6"
            >
              <div className="contents @3xl:grid min-w-0 content-start gap-1">
                <a
                  id={titleId}
                  aria-describedby={titleId + '-facts'}
                  className="ui-touch-target text-lg font-semibold underline decoration-muted-foreground/40 underline-offset-4 hover:decoration-current"
                  ref={restore}
                  data-history-return-key={report.id}
                  onClick={open}
                  href={reportAddress(report.id, query.releaseId)}
                >
                  <bdi>{identity.name(report.subjectId)}</bdi>
                </a>
                <ReportFacts report={report} id={titleId + '-facts'} baseline={selectedReport} />
              </div>
              <div className="col-span-full min-w-0 @3xl:col-span-1" id={titleId + '-scores'}>
                {scores(report)}
              </div>
              {selectedReport ? (
                <a
                  className={buttonVariants({
                    className:
                      'ui-control row-start-1 col-start-2 @3xl:col-start-3 justify-self-end max-w-40 text-center scroll-my-24',
                  })}
                  href={href({ view: 'reports', id: selectedReport.id, against: report.id })}
                  ref={restore}
                  data-history-return-key={'against-' + report.id}
                  onClick={open}
                  aria-describedby={description}
                >
                  {m.benchmark_compare_reports()}
                </a>
              ) : (
                <Button
                  className="ui-control row-start-1 col-start-2 @3xl:col-start-3 justify-self-end scroll-my-24"
                  variant="outline"
                  disabled={!!first && pinned.isPending}
                  data-compare-report={report.id}
                  aria-describedby={description}
                  onClick={() => choose(report.id)}
                >
                  {m.board_compare_action()}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Method({ report, identity }: { report: BenchmarkReport; identity: ReturnType<typeof reportIdentity> }) {
  return (
    <div className="grid min-w-0 content-start gap-1">
      <div className={row + ' [&>a]:text-lg [&>a]:font-semibold'}>
        {identity.subject(report.subjectId)}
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
  if (item.delta === undefined) return m.research_unclear();
  return (
    <>
      <span className={help}>B − A</span>
      {difference(item.delta, unit)}
    </>
  );
}

// Choose a short, visible distinction only when the publisher names collide.
function reportReferences(reports: BenchmarkReport[]) {
  const names = identityPeers(
    reports,
    (report) => report.id,
    (report) => [report.publisher],
  );
  if (!names.size) return [];
  const citations = reports.map((report) => report.citation?.trim().replace(/\s+/gu, ' '));
  if (citations.every((text) => text && text.length <= 64 && !catalogueWebUrl(text)) && citations[0] !== citations[1])
    return citations;
  const dates = reports.map((report) => date(report.createdAt));
  if (dates[0] !== dates[1]) return dates;
  return reports.map((report) => shortenIdentifier(report.id, names.get(report.id)));
}

function ReportComparison({
  accountId,
  first,
  second,
  comparison,
  identity,
}: {
  accountId: string | null;
  first: BenchmarkReport;
  second: BenchmarkReport;
  comparison: BenchmarkReportComparison;
  identity: ReturnType<typeof reportIdentity>;
}) {
  const router = useRouter();
  const returned = returnedChoices(router, accountId, 'benchmark-comparison');
  const open: MouseEventHandler<HTMLAnchorElement> = (event) => openBenchmark(router, event, accountId);
  const restore = (node: HTMLAnchorElement | null) => restoreBenchmarkLink(router, accountId, returned, node);
  const reportLink = (report: BenchmarkReport, placement: 'publisher' | 'citation') => ({
    href: href({ view: 'reports', id: report.id }),
    'data-history-return-key': placement + '-' + report.id,
    ref: restore,
    onClick: open,
  });
  const compatible = !comparison.mismatches.length;
  const reports = [first, second];
  const references = reportReferences(reports);
  const findings = compatible && comparison.rows.some((item) => item.first !== null && item.second !== null);
  const unresolved =
    findings &&
    comparison.rows.some(
      (item) => item.first !== null && item.second !== null && item.delta === undefined && !item.repeated,
    );
  const side = (index: number) => (index === 0 ? 'A' : 'B');
  const columnName = (report: BenchmarkReport, index: number) => (
    <>
      {side(index)} · <bdi>{references[index] ?? report.publisher}</bdi>
    </>
  );
  return (
    <>
      <div className={row + ' justify-between'}>
        <PageHeading>{m.benchmark_compare_reports()}</PageHeading>
        {first.visibility === 'public' && second.visibility === 'public' && (
          <CopyBenchmarkLink address={href({ view: 'reports', id: first.id, against: second.id })} />
        )}
      </div>
      {compatible && <Method report={first} identity={identity} />}
      {!compatible && (
        <div className="grid min-w-0 grid-cols-2 gap-3 @2xl:grid-cols-3">
          <div className="col-span-full grid content-start gap-1 text-sm @2xl:col-span-1">
            <p>{m.benchmark_incompatible()}</p>
            <p className="font-semibold">{mismatchNames(comparison.mismatches)}</p>
          </div>
          {reports.map((report, index) => (
            <div key={report.id} className="min-w-0">
              <p className={help}>
                {side(index)} · <bdi>{report.publisher}</bdi>
              </p>
              <Method report={report} identity={identity} />
            </div>
          ))}
        </div>
      )}
      {compatible && !findings && comparison.betweenReleases === undefined && (
        <p className={help}>{m.benchmark_report_no_overlap()}</p>
      )}
      {comparison.sameSource && (
        <p className={help}>
          {m.benchmark_same_source()} {unresolved && m.benchmark_report_unresolved()}
        </p>
      )}
      {comparison.betweenReleases !== undefined && (
        <p>
          {m.benchmark_between_releases()} · B − A {difference(comparison.betweenReleases, first.unit)}
        </p>
      )}
      <table
        aria-label={m.benchmark_report_scores()}
        className={
          'grid min-w-0 grid-cols-2 gap-x-3 border-b [&_th]:text-start ' +
          (findings ? '@2xl:grid-cols-[minmax(0,1.35fr)_repeat(3,minmax(0,1fr))]' : '@2xl:grid-cols-3')
        }
      >
        {/* Short windows use local column labels to leave room for the values. */}
        <thead className="col-span-full grid grid-cols-subgrid border-b bg-background py-2 [@media(min-height:32rem)]:sticky top-[var(--shell-header-height,4rem)] z-10">
          <tr className="col-span-full grid grid-cols-subgrid items-baseline text-sm [&>th]:font-normal">
            <th scope="col" className="sr-only text-muted-foreground @2xl:not-sr-only">
              {m.conversation_release()}
            </th>
            {reports.map((report, index) => (
              <th key={report.id} scope="col" className="min-w-0">
                <a className={link + ' max-w-full'} {...reportLink(report, 'publisher')}>
                  <span className="text-balance">
                    <span className="underline">{columnName(report, index)}</span>
                    {references[index] && <bdi className="block font-normal">{report.publisher}</bdi>}
                  </span>
                </a>
                <p className={help}>
                  {originName(report.origin)}
                  {report.visibility === 'private' && ' · ' + m.library_visibility_private()}
                </p>
              </th>
            ))}
            {findings && (
              <th scope="col" className="sr-only text-muted-foreground @2xl:not-sr-only">
                {m.rating_population_source_comparison()}
              </th>
            )}
          </tr>
        </thead>
        <tbody className="col-span-full grid grid-cols-subgrid divide-y">
          {comparison.rows.map((item) => {
            const a = first.results.find((r) => r.releaseId === item.releaseId);
            const b = second.results.find((r) => r.releaseId === item.releaseId);
            return (
              <tr
                key={item.releaseId}
                className="col-span-full grid grid-cols-subgrid items-baseline gap-y-1 py-3 @2xl:[@media(max-height:32rem)]:[&>*]:row-span-2"
              >
                <th
                  scope="row"
                  className="col-span-full min-w-0 @2xl:col-span-1 [&>a]:max-w-full [&>a]:scroll-mt-56 [&>a]:text-base [&>a]:font-semibold"
                >
                  {identity.subject(item.releaseId)}
                </th>
                {reports.map((report, index) => (
                  <td
                    key={report.id}
                    className="row-span-2 grid min-w-0 grid-rows-subgrid [@media(min-height:32rem)]:row-span-1 [@media(min-height:32rem)]:block"
                  >
                    <span aria-hidden className={help + ' [@media(min-height:32rem)]:hidden'}>
                      {columnName(report, index)}
                    </span>
                    <Score
                      result={index === 0 ? a : b}
                      report={report}
                      identity={identity}
                      onClick={open}
                      restore={restore}
                      side={side(index)}
                    />
                  </td>
                ))}
                {findings && (
                  <td className="col-span-full flex flex-wrap items-baseline gap-x-2 text-sm empty:hidden @2xl:col-span-1 @2xl:grid @2xl:gap-0.5">
                    {a && b && <Finding item={item} first={a} second={b} unit={first.unit} />}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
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
  scoreFor,
  send,
  locked,
}: {
  accountId: string | null;
  reports: BenchmarkReport[];
  comparison: BenchmarkReportComparison | undefined;
  scoreFor: string | undefined;
  send: Send | null;
  locked: boolean;
}) {
  const router = useRouter();
  const ids = [...new Set(reports.flatMap(reportSubjects))];
  const labels = useSubjectLabels(ids);
  const first = reports[0]!;
  const identity = reportIdentity(ids, labels);
  if (comparison)
    return (
      <ReportComparison
        accountId={accountId}
        first={first}
        second={reports[1]!}
        comparison={comparison}
        identity={identity}
      />
    );
  const selected = first.results.find((result) => result.releaseId === scoreFor);
  const others = first.results.filter((result) => result !== selected);
  function observation(result: BenchmarkObservation) {
    return (
      <div className="flex min-w-0 items-center justify-between gap-3 py-2">
        <div className="min-w-0 [&>a]:text-base">{identity.subject(result.releaseId, result === selected)}</div>
        <div className="max-w-[48%] shrink-0 text-right">
          <Score result={result} report={first} identity={identity} selected={result === selected} />
        </div>
      </div>
    );
  }
  return (
    <>
      <div className={row + ' justify-between'}>
        <PageHeading>{m.benchmark_report()}</PageHeading>
        <div className={row}>
          {first.visibility === 'public' && (
            <CopyBenchmarkLink
              address={reportAddress(first.id, selected?.releaseId)}
              label={selected ? m.benchmark_report_copy_score() : m.thread_content_copy_link()}
            />
          )}
          {first.owned && send && <Remove report={first} labels={labels} locked={locked} send={send} />}
        </div>
      </div>
      {scoreFor && !selected && <p role="status">{m.benchmark_report_missing_score()}</p>}
      {selected && (
        <section aria-label={m.conversation_release()} className="grid min-w-0 border-y">
          {observation(selected)}
          <a
            className={link + ' justify-self-start underline decoration-muted-foreground/50'}
            href={href({ view: 'reports', releaseId: selected.releaseId })}
          >
            {m.benchmark_report_release_reports()}
          </a>
        </section>
      )}
      <Method report={first} identity={identity} />
      <Attribution report={first} />
      {!!others.length && (
        <section className="grid min-w-0 gap-2">
          <h2 className={heading}>{selected ? m.benchmark_report_other_releases() : m.benchmark_report_scores()}</h2>
          <ul className="divide-y border-y">
            {others.map((result) => (
              <li key={result.releaseId}>{observation(result)}</li>
            ))}
          </ul>
        </section>
      )}
      <div className={row}>
        <a
          className={buttonVariants({
            variant: origin(router, accountId)?.scope === 'benchmark-comparison' ? 'outline' : 'default',
            className: 'ui-control',
          })}
          href={href({ view: 'reports', subjectId: first.subjectId, baseline: first.id })}
        >
          {m.benchmark_new_report_comparison()}
        </a>
        <a className={link} href={href({ subjectId: first.subjectId })}>
          {m.benchmark_versions()}
        </a>
      </div>
    </>
  );
}
