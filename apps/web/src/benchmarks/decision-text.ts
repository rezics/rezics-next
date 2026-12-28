import type { BenchmarkObservation, BenchmarkReport } from '@rezics/document/benchmark-reports';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import type { Labels } from '../subject/public-labels';
import type { Sheet } from './decision-store';
import { originName } from './evidence-controls';
import { direction, mismatchNames } from './report-facts';
import { requirementFacts, type Evidence } from './requirement';

// Keep report-supplied text on its own line. Link to the admitted scope, never embed external sources.
const line = (value: string) => value.replace(/[\p{Cc}\p{Zl}\p{Zp}\p{Bidi_Control}]/gu, ' ').trim();
const number = (value: number) => value.toLocaleString(getLocale(), { maximumSignificantDigits: 17 });

export function decisionText(
  sheet: Sheet,
  evidence: (Evidence | undefined)[],
  labels: Labels,
  origin: string,
  checked: Date,
) {
  const { pair } = sheet;
  const admitted = new Set(
    evidence.flatMap((scope) => scope?.reports.flatMap((r) => r.results.map((s) => s.releaseId)) ?? []),
  );
  if (!admitted.size) return;
  function name(id: string) {
    const label = labels.get(id);
    return label && label !== id ? line(label) + ' · ' + id : id;
  }
  const lines = [
    'REZICS · ' + m.benchmark_record_title(),
    m.research_report_checked({ date: checked.toISOString() }),
    m.benchmark_record_scope(),
    '',
    ...pair.map((id, i) => (i ? 'B' : 'A') + ' · ' + (admitted.has(id) ? name(id) : m.benchmark_not_reported())),
  ];
  for (const [index, item] of sheet.rows.entries()) {
    lines.push('', m.benchmark_sheet_row({ n: String(index + 1) }));
    const scope = evidence[index];
    if (!scope) {
      lines.push(m.benchmark_sheet_missing());
      continue;
    }
    const facts = requirementFacts(scope, item, pair);
    const { first, changed, mismatches, target, operator, shared, eligible } = facts;
    if (changed) lines.push(m.benchmark_record_changed());
    if (mismatches.length) lines.push(m.benchmark_report_mismatch() + ' · ' + mismatchNames(mismatches));
    else if (item.against) lines.push(m.benchmark_record_match());
    if (shared) {
      lines.push(m.benchmark_same_source());
      if (facts.conflict) lines.push(m.benchmark_conflicting());
      if (facts.unresolved) lines.push(m.benchmark_report_unresolved());
    }
    if (facts.reversed) lines.push(m.benchmark_release_reversed());
    if (facts.complete && facts.comparable && facts.split) lines.push(m.benchmark_release_split());
    if (!eligible) lines.push(m.benchmark_record_withheld());
    else if (target === null) lines.push(m.benchmark_record_no_target());
    else lines.push(m.benchmark_sheet_target() + ' ' + operator + ' ' + number(target) + ' ' + line(first.unit));

    function score(side: string, report: BenchmarkReport, value: BenchmarkObservation | undefined) {
      if (!value) return side + ' · ' + m.benchmark_not_reported();
      const samples = value.samples === undefined ? m.benchmark_not_reported() : number(value.samples);
      return [
        side,
        number(value.score) + ' ' + line(report.unit),
        m.benchmark_samples() + ' ' + samples,
        facts.judgment(value.score)?.label,
      ]
        .filter(Boolean)
        .join(' · ');
    }
    for (const { report, a, b } of facts.rows) {
      lines.push(
        '',
        [m.benchmark_report(), line(report.publisher), originName(report.origin), report.createdAt].join(' · '),
        report.id,
      );
      if (report === first || mismatches.length) {
        lines.push(
          m.benchmark_subject() + ' · ' + name(report.subjectId),
          m.benchmark_report_method() + ' · ' + line(report.method),
          [m.benchmark_report_metric(), line(report.metric), '(' + line(report.unit) + ')', direction(report)].join(
            ' · ',
          ),
          m.benchmark_conditions() + ' · ' + (report.conditions ? line(report.conditions) : m.benchmark_unspecified()),
        );
      }
      lines.push(score('A', report, a), score('B', report, b));
      if (a && b && (a.samples === undefined || b.samples === undefined || a.samples !== b.samples))
        lines.push(m.benchmark_release_samples());
    }
    lines.push(m.candidate_source() + ' · ' + new URL(facts.address, origin).href);
  }
  return lines.join('\n');
}
