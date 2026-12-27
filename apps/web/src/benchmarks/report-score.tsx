import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import type { BenchmarkObservation, BenchmarkReport } from '@rezics/document/benchmark-reports';
import type { MouseEventHandler, RefCallback } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { ResourceIdentifier } from '../resource-identifier';
import { SubjectLink, type Labels } from '../subject/public-labels';
import { help, href, number } from './shared';

export function reportIdentity(ids: string[], labels: Labels) {
  const peers = identityPeers(
    ids,
    (id) => id,
    (id) => [labels.get(id)],
  );
  function name(id: string) {
    const text = labels.get(id)?.trim();
    const label = text === id ? undefined : text;
    const sameName = peers.get(id);
    return label && !sameName ? label : [label, shortenIdentifier(id, sameName)].filter(Boolean).join(' · ');
  }
  function subject(id: string, selected = false) {
    const label = labels.get(id)?.trim();
    const ties = peers.get(id);
    return (
      <>
        <SubjectLink id={id} labels={labels} fallback={m.subject_value_unlabelled()} />
        {(!label || label === id || selected || ties) && (
          <ResourceIdentifier value={id} label={label || m.subject_value_unlabelled()} peers={ties} className="ms-2" />
        )}
      </>
    );
  }
  return { name, subject };
}

export function reportAddress(id: string, scoreFor?: string) {
  return href({ view: 'reports', id, ...(scoreFor ? { scoreFor } : {}) });
}

export function Score({
  result,
  report,
  identity,
  compact = false,
  selected = false,
  onClick,
  restore,
  side,
}: {
  result: BenchmarkObservation | undefined;
  report: BenchmarkReport;
  identity: ReturnType<typeof reportIdentity>;
  compact?: boolean;
  selected?: boolean;
  onClick?: MouseEventHandler<HTMLAnchorElement>;
  restore?: RefCallback<HTMLAnchorElement>;
  side?: string;
}) {
  if (!result) return <span className={'block ' + help}>{m.benchmark_not_reported()}</span>;
  const value = (
    <strong className={compact ? 'font-semibold' : 'text-lg font-semibold'}>
      {result.score.toLocaleString(getLocale(), { maximumSignificantDigits: 17 })} <bdi>{report.unit}</bdi>
    </strong>
  );
  const samples = (!compact || result.samples !== undefined) && (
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
  );
  const grid = 'grid min-w-0 gap-0.5 tabular-nums';
  if (selected)
    return (
      <span className={grid}>
        {value}
        {samples}
      </span>
    );
  return (
    <a
      className={
        grid +
        ' ui-touch-target scroll-mt-56 [&>strong]:underline [&>strong]:decoration-muted-foreground/50 [&>strong]:underline-offset-4 hover:[&>strong]:decoration-current'
      }
      href={reportAddress(report.id, result.releaseId)}
      data-history-return-key={'score-' + report.id + '-' + result.releaseId}
      onClick={onClick}
      ref={restore}
    >
      <span className="sr-only">
        {[side, report.publisher, identity.name(result.releaseId)].filter(Boolean).join(' · ')} ·{' '}
      </span>
      {value}
      {samples}
    </a>
  );
}
