import { m } from '../paraglide/messages.js';
import { readBenchmarks } from './api';
import { evidenceStamp, type Requirement, type Sheet } from './decision-store';
import { releaseFindings } from './release-decision';
import { href } from './shared';

export async function checkRequirement(
  accountId: string | null,
  item: Requirement,
  pair: Sheet['pair'],
  signal: AbortSignal,
) {
  const { id, against } = item;
  const result = await readBenchmarks({
    data: { accountId, query: { view: 'reports', id, ...(against ? { against } : {}) } },
    signal,
  });
  if (!result.ok) throw new Error();
  const { reports, comparison } = result.value;
  if (!reports?.length || reports.some((report) => report.visibility !== 'public')) throw new Error();
  return { reports, comparison, stamp: await evidenceStamp(reports, comparison, pair) };
}
export type Evidence = Awaited<ReturnType<typeof checkRequirement>>;

// Both the editor and the portable record judge each observation on the same reviewed basis.
export function requirementFacts(evidence: Evidence, item: Requirement, pair: Sheet['pair']) {
  const { reports, comparison, stamp } = evidence;
  const findings = releaseFindings(reports, comparison, pair);
  const { rows, comparable, shared } = findings;
  const first = reports[0]!;
  const changed = stamp !== item.stamp;
  const unresolved = shared && shared.some((entry) => !entry.repeated);
  const eligible = !changed && comparable && !unresolved;
  const complete = rows.some((r) => r.a) && rows.some((r) => r.b);
  const operator = first.lowerIsBetter ? '≤' : '≥';
  const target = eligible ? item.target : null;
  const address = href({
    view: 'reports',
    id: item.id,
    ...(item.against ? { against: item.against } : {}),
    ...(complete ? { releaseA: pair[0], releaseB: pair[1] } : {}),
  });
  function judgment(score: number) {
    if (target === null) return;
    const meets = first.lowerIsBetter ? score <= target : score >= target;
    return { meets, label: meets ? m.benchmark_sheet_met() : m.benchmark_sheet_missed() };
  }
  return { ...findings, first, changed, unresolved, eligible, complete, operator, target, address, judgment };
}
