import { documentText, parseStoredDocument } from '@rezics/document';
import { principalCommandIdentity, runCommand } from '../command/command.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { globalContextAnchor } from '../semantic/context.ts';
import { accessCheck, resourceAuthorization } from './access-port.ts';
import { moderationReadSnapshot } from './moderation-read-connection.ts';
import {
  accountReportHumanReviewer,
  readModerationReportReference,
  ReportUnavailableError,
  type ReportDependencies,
  type ReportReadContext,
  type ReportView,
} from './reports.ts';
import original from './report-restricted-original.sql';

const action = 'moderation:inspect_restricted';

export async function canInspectOriginal(deps: ReportDependencies, report: ReportView, ctx: ReportReadContext) {
  const { actor, deadline } = ctx;
  if (
    actor.kind !== 'account' ||
    actor.requestedBy !== null ||
    !actor.scopes.includes(action) ||
    !report.revisionId ||
    !['post', 'thread', 'manuscript'].includes(report.target.kind)
  )
    return false;
  const check = await accessCheck(deps.access, actor, action, globalContextAnchor.resource, {
    pool: deps.pool,
    deadline,
  });
  const result = await moderationReadSnapshot(
    deps.pool,
    globalContextAnchor.resource.route,
    deadline,
    async (db) => (await check(db)) && (await accountReportHumanReviewer(db, actor)),
  );
  return !!result.value;
}

/** One explicit disclosure for one retained case. Each attempt has its own
 * actor-attributed audit event. Neither a receipt nor an event holds the text.
 */
export async function inspectOriginal(deps: ReportDependencies, reportId: string, ctx: ReportReadContext) {
  const { actor, deadline } = ctx;
  const { value: report } = await readModerationReportReference(deps, reportId, ctx);
  if (actor.kind !== 'account' || !report?.revisionId || !(await canInspectOriginal(deps, report, ctx)))
    throw new ReportUnavailableError();
  const { target, revisionId } = report;
  const route = routeOf(target.id);
  if (route === null || routeOf(revisionId) !== route) throw new ReportUnavailableError();
  const partition = partitionOf(route);
  const authorization = resourceAuthorization({
    access: deps.access,
    actor,
    action,
    anchor: {
      ...globalContextAnchor,
      async validate(client, time) {
        return (await globalContextAnchor.validate(client, time)) && (await accountReportHumanReviewer(client, actor));
      },
    },
    context: { pool: deps.pool, partition, deadline },
  });
  const result = await runCommand(
    deps.pool,
    {
      ...principalCommandIdentity(actor),
      partition,
      deadline,
      clock: deps.clock,
      authorization,
    },
    async (tx) => {
      const row = await original.run(tx, { route, kind: target.kind, target_id: target.id, revision_id: revisionId });
      if (!row?.body) throw new ReportUnavailableError();
      const source = parseStoredDocument(Buffer.from(row.body).toString('utf8'));
      if (!source) throw new ReportUnavailableError();
      const text = documentText(source);
      return {
        value: { reportId, revisionId, text },
        events: [
          {
            type: 'com.rezics.content.report.restricted-inspected.v1',
            subject: reportId,
            data: { reportId, revisionId },
          },
        ],
      };
    },
  );
  const { value: current } = await readModerationReportReference(deps, reportId, ctx);
  if (
    !current ||
    current.transactionId !== report.transactionId ||
    current.revisionId !== revisionId ||
    current.target.id !== target.id ||
    current.target.kind !== target.kind
  )
    throw new ReportUnavailableError();
  return result;
}
