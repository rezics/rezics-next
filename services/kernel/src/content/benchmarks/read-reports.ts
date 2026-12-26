import {
  compareBenchmarkReports,
  type BenchmarkCommand,
  type BenchmarkPage,
  type BenchmarkQuery,
  type BenchmarkReport,
} from '@rezics/document/benchmarks';
import { jsonParameter } from '../../database/json.ts';
import { withReadTransaction } from '../../semantic/read.ts';
import { KnowledgeNotFoundError } from '../knowledge-model.ts';
import type { BenchmarkWindow } from './cursor.ts';
import { visibleSet, type Sources } from './disclosure.ts';
import { digest, query } from './model.ts';
import reports from './reports.sql';

type ReportRow = {
  id: string;
  owner_id: string;
  subject_id: string;
  public: boolean;
  evidence: Omit<Extract<BenchmarkCommand, { kind: 'report' }>, 'kind' | 'subjectId' | 'visibility'>;
  handle: string | null;
  created_at: Date;
};

export async function readReports(
  deps: Sources,
  viewer: string | null,
  filter: BenchmarkQuery,
  window: BenchmarkWindow,
  deadline: number,
): Promise<BenchmarkPage> {
  const { id, against, subjectId, releaseId } = filter;
  const page: BenchmarkPage = { items: [], providers: [], reports: [], nextCursor: null };
  const { candidates, next } = await withReadTransaction(
    deps.pool,
    async (client) => {
      const { rows } = await query<ReportRow>(client)(reports, {
        viewer,
        id: id ?? null,
        against: against ?? null,
        before: window.before,
        subject: subjectId ?? null,
        release: releaseId ? jsonParameter([{ releaseId }]) : null,
      });
      return window.select(client, rows);
    },
    deadline,
  );
  const refs = (r: ReportRow) => [r.subject_id, ...r.evidence.results.map((v) => v.releaseId)];
  const disclosed = await visibleSet(deps, candidates.flatMap(refs), deadline);
  // Conditions and citations may identify any release. Disclose a report as a whole or withhold it.
  const available = new Map<string, BenchmarkReport>();
  for (const r of candidates) {
    if (!refs(r).every((ref) => disclosed.has(ref))) continue;
    available.set(r.id, {
      ...r.evidence,
      id: r.id,
      subjectId: r.subject_id,
      visibility: r.public ? 'public' : 'private',
      publisher: r.handle ?? digest(r.owner_id).slice(0, 16),
      owned: r.owner_id === viewer,
      createdAt: r.created_at.toISOString(),
      origin: r.evidence.source || r.evidence.citation ? 'external' : 'declared',
    });
  }
  if (id) {
    const first = available.get(id);
    const second = against && available.get(against);
    if (!first || (against && !second)) throw new KnowledgeNotFoundError();
    if (second) return { ...page, reports: [first, second], comparison: compareBenchmarkReports(first, second) };
    return { ...page, reports: [first] };
  }
  return { ...page, reports: [...available.values()], nextCursor: await next() };
}
