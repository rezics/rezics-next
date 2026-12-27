import { catalogueWebUrl } from '@rezics/definitions/contract';
import type { BenchmarkReport, BenchmarkReportComparison } from '@rezics/document/benchmark-reports';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { originName, SourceLink } from './evidence-controls';
import type { reportIdentity } from './report-score';
import { date, help, row } from './shared';

export function direction(report: BenchmarkReport) {
  return report.lowerIsBetter === undefined
    ? m.benchmark_unspecified()
    : report.lowerIsBetter
      ? m.benchmark_lower()
      : m.benchmark_higher();
}

export function mismatchNames(mismatches: BenchmarkReportComparison['mismatches']) {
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

type SourceProps = { report: BenchmarkReport; publisherInHeading?: boolean };

export function ReportByline({ report, publisherInHeading }: SourceProps) {
  return (
    <p className={help}>
      {originName(report.origin)} ·{' '}
      {!publisherInHeading && (
        <>
          <bdi>{report.publisher}</bdi> ·{' '}
        </>
      )}
      <time dateTime={report.createdAt}>{date(report.createdAt)}</time>
      {report.visibility === 'private' && ' · ' + m.library_visibility_private()}
    </p>
  );
}

export function Attribution(props: SourceProps) {
  const { report } = props;
  const citation = catalogueWebUrl(report.citation?.trim());
  const linkedCitation = citation?.protocol === 'https:';
  return (
    <div className="grid min-w-0 gap-1">
      <ReportByline {...props} />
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

export function Method({ report, identity }: { report: BenchmarkReport; identity: ReturnType<typeof reportIdentity> }) {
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

export function difference(delta: number, unit: string) {
  return (
    <strong className="tabular-nums">
      {delta > 0 ? '+' : ''}
      {delta.toLocaleString(getLocale(), { maximumSignificantDigits: 10 })}{' '}
      <bdi>{unit.trim() === '%' ? m.benchmark_points() : unit}</bdi>
    </strong>
  );
}
