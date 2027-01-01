import type { BenchmarkReportPage, BenchmarkReportQuery } from '@rezics/document/benchmark-reports';
import { jsonParameter } from '../../database/json.ts';
import { ProblemError } from '../../http/problem-error.ts';
import { routeOf } from '../../route/route.ts';
import type { Actor } from '../../request/access.ts';
import { withReadTransaction } from '../../semantic/read.ts';
import { benchmarkWindow, type BenchmarkReader } from '../benchmark-shared/cursor.ts';
import { visibleSet } from '../benchmark-shared/disclosure.ts';
import { digest, invalid, missing, query } from '../benchmark-shared/model.ts';
import { discloseReports, reportSubjects, type StoredReport } from './disclosure.ts';
import receipts from './receipts.sql';
import reports from './reports.sql';

export async function readBenchmarkReports(
  deps: BenchmarkReader,
  actor: Actor,
  filter: BenchmarkReportQuery,
  deadline: number,
): Promise<BenchmarkReportPage> {
  const { id, against, subjectId, releaseId, cursor, mine } = filter;
  if (mine) {
    if (id || against || subjectId || releaseId) invalid();
    const window = await benchmarkWindow(deps, actor, 'receipts', filter, deadline);
    if (!window?.viewer) throw new ProblemError('forbidden');
    const owner = window.viewer;
    const { candidates, next } = await withReadTransaction(
      deps.pool,
      async (client) => {
        const { rows } = await query<Pick<StoredReport, 'id' | 'created_at' | 'subject_id' | 'evidence'>>(client)(
          receipts,
          { owner, route: routeOf(owner)!, before: window.before },
        );
        return window.select(client, rows);
      },
      deadline,
    );
    const visible = await visibleSet(deps, candidates.flatMap(reportSubjects), deadline);
    return {
      reports: [],
      receipts: candidates.map((row) => ({
        id: row.id,
        createdAt: row.created_at.toISOString(),
        available: reportSubjects(row).every((ref) => visible.has(ref)),
      })),
      nextCursor: await next(),
    };
  }
  if (against && (!id || against === id)) invalid();
  if (id && (cursor !== undefined || subjectId || releaseId)) invalid();
  const window = await benchmarkWindow(deps, actor, 'reports', filter, deadline);
  if (!window) return { reports: [], nextCursor: null };
  const { viewer } = window;
  const { candidates, next } = await withReadTransaction(
    deps.pool,
    async (client) => {
      const { rows } = await query<StoredReport>(client)(reports, {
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
  const disclosed = await visibleSet(deps, candidates.flatMap(reportSubjects), deadline);
  const page = discloseReports(candidates, viewer, disclosed, filter, (account) => digest(account).slice(0, 16));
  if (!page) missing();
  return { ...page, nextCursor: await next() };
}
