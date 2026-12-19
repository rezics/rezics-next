import { ProblemError } from '../http/problem-error.ts';
import { routeOf } from '../route/route.ts';
import { GLOBAL_CONTEXT } from '../semantic/definitions.ts';
import { decodeCursor, encodeCursor } from '../tokens/cursor.ts';
import { reportBoardPlacement } from './board-report-candidates.ts';
import { moderationReadSnapshot as snapshot } from './moderation-read-connection.ts';
import { requireReportInspection } from './report-admission.ts';
import {
  readModerationReportReference,
  reporterAccountIsCurrent,
  reportTokens,
  ReportUnavailableError,
  type ReportDependencies,
  type ReportReadContext,
} from './reports.ts';
import type { TaskPage } from './report-triage-schemas.ts';
import taskPage from './report-assignment-page.sql';
import place from './report-task-place.sql';

type TaskQuery = { limit?: number; cursor?: string; reportId?: string };

export async function readModerationTasks(deps: ReportDependencies, context: ReportReadContext, query: TaskQuery) {
  const { actor, deadline } = context;
  if (actor.kind !== 'account' || !actor.scopes.includes('moderation:read_reports')) throw new ReportUnavailableError();
  const limit = query.limit ?? 20;
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 20 ||
    (query.reportId !== undefined && (query.cursor || routeOf(query.reportId) === null))
  )
    throw new ProblemError('invalid_request');
  const route = routeOf(actor.accountId)!;
  const binding = {
    operation: 'moderation.tasks',
    parameters: {
      account: actor.accountId,
      client: actor.clientId,
      epoch: actor.authnEpoch,
      requestedBy: actor.requestedBy,
      scopes: JSON.stringify([...actor.scopes].sort()),
      limit,
    },
  };
  const ring = reportTokens(deps);
  const cursor = query.cursor ? decodeCursor(ring, binding, query.cursor) : null;
  if (
    cursor &&
    (!cursor.ok ||
      cursor.after.length !== 1 ||
      typeof cursor.after[0] !== 'string' ||
      routeOf(cursor.after[0]) === null)
  )
    throw new ProblemError('invalid_cursor');
  const initial = await snapshot(deps.pool, route, deadline, async (client, partition) => {
    if (!(await reporterAccountIsCurrent(client, actor))) throw new ReportUnavailableError();
    if (cursor && cursor.epoch !== partition.epoch) throw new ProblemError('stale_cursor');
    if (query.reportId) return [{ report_id: query.reportId }];
    return taskPage.run(client, {
      route,
      account_id: actor.accountId,
      page_size: limit + 1,
      after_id: cursor ? String(cursor.after[0]) : '00000000-0000-0000-0000-000000000000',
    });
  });

  const entries: TaskPage['entries'] = [];
  // Never refill a sparse page. Each pointer gets the original authority checks
  // and only a fresh match can expose a task or its navigation coordinates.
  for (const { report_id: reportId } of initial.value.slice(0, limit)) {
    const { value: report } = await readModerationReportReference(deps, reportId, context);
    if (!report) continue;
    const triage = report.triage ?? { revision: 0, urgent: false, assigneeId: null, offeredTo: null };
    if (
      !query.reportId &&
      (report.outcome !== null || (triage.assigneeId !== actor.accountId && triage.offeredTo !== actor.accountId))
    )
      continue;
    const { target } = report;
    let placeId: string | null = null;
    let publicationKind: 'discussion' | 'review' | null = null;
    if (target.kind === 'thread' || target.kind === 'post' || target.kind === 'board') {
      const board = await snapshot(deps.pool, routeOf(target.id)!, deadline, (client) =>
        reportBoardPlacement(client, target),
      );
      const boardId = board.value;
      if (!boardId) continue;
      const boardRoute = routeOf(boardId)!;
      const { value: policy } = await snapshot(deps.pool, boardRoute, deadline, (client) =>
        place.run(client, { route: boardRoute, board_id: boardId }),
      );
      if (!policy) continue;
      placeId = policy.realm_id ?? GLOBAL_CONTEXT;
      publicationKind = policy.purpose === 'reviews' ? 'review' : 'discussion';
      try {
        await requireReportInspection(deps, placeId, context, placeId === GLOBAL_CONTEXT ? undefined : 'realm');
      } catch (error) {
        if (error instanceof ProblemError && error.code === 'not_found') continue;
        throw error;
      }
      const final = await readModerationReportReference(deps, reportId, context);
      if (
        !final.value ||
        final.value.triage?.revision !== report.triage?.revision ||
        final.value.outcome !== report.outcome
      )
        continue;
    }
    entries.push({
      reportId,
      targetKind: target.kind,
      targetId: target.id,
      placeId,
      publicationKind,
      pending: report.outcome === null,
      reason: report.reason,
      createdAt: report.createdAt,
      triage,
    });
  }
  const final = await snapshot(deps.pool, route, deadline, (client) => reporterAccountIsCurrent(client, actor));
  if (!final.value || initial.anchor.epoch !== final.anchor.epoch) throw new ReportUnavailableError();
  return {
    anchor: final.anchor,
    entries,
    next:
      initial.value.length > limit
        ? encodeCursor(ring, binding, { epoch: final.anchor.epoch, after: [initial.value[limit - 1]!.report_id] })
        : null,
  };
}
