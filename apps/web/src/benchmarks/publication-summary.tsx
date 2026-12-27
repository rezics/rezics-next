import type { BenchmarkReport } from '@rezics/document/benchmark-reports';
import type { BenchmarkDetail } from '@rezics/document/benchmark-tasks';
import type { BenchmarkCommand } from '@rezics/document/benchmarks';
import { reportIdentity } from './report-score';
import { m } from '../paraglide/messages.js';
import type { Labels } from '../subject/public-labels';
import { date, modes, number } from './shared';

type Publication = Extract<BenchmarkCommand, { kind: 'report' | 'publish' }>;

export function retryPublicationLabel(command: Publication) {
  if (command.kind === 'report')
    return command.visibility === 'public' ? m.benchmark_retry_public_report() : m.benchmark_retry_private_report();
  return command.visibility === 'public' ? m.benchmark_retry_public_version() : m.benchmark_retry_private_version();
}

/** Use the submitted fields or the admitted record. Never include task bodies or answer keys in a receipt. */
export function PublicationSummary({
  item,
  labels,
}: {
  item: Publication | BenchmarkReport | BenchmarkDetail;
  labels?: Labels | undefined;
}) {
  const { name } = reportIdentity(
    'method' in item ? [item.subjectId, ...item.results.map((result) => result.releaseId)] : [item.subjectId],
    labels ?? new Map(),
  );
  return (
    <span className="grid min-w-0 gap-1 text-sm text-foreground wrap-anywhere">
      {'method' in item ? (
        <>
          <strong>
            <bdi>{name(item.subjectId)}</bdi> · <bdi>{item.method}</bdi>
          </strong>
          <span>
            <bdi>{item.metric}</bdi> (<bdi>{item.unit}</bdi>)
          </span>
          <span>{item.results.map(({ releaseId }) => name(releaseId)).join(' · ')}</span>
          {'publisher' in item && (item.citation || item.source) && <bdi>{item.citation || item.source}</bdi>}
        </>
      ) : (
        <>
          <strong>
            <bdi>{item.title}</bdi> · <bdi>{item.version}</bdi>
          </strong>
          <span>
            {modes()[item.mode]} · {m.benchmark_tasks()} {number(item.tasks.length)}
          </span>
        </>
      )}
      <span className="text-muted-foreground">
        {item.visibility === 'private' ? m.library_visibility_private() : m.library_visibility_public()}
        {'publisher' in item && (
          <>
            {' '}
            · <bdi>{item.publisher}</bdi> · <time dateTime={item.createdAt}>{date(item.createdAt)}</time>
          </>
        )}
      </span>
    </span>
  );
}
