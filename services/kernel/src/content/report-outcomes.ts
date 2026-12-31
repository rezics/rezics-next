import { jsonParameter } from '../database/json.ts';
import type { Pool } from 'pg';
import { Value } from 'typebox/value';
import { deadlineClient, notificationAllowed, resourceAuthorization } from './access-port.ts';
import {
  authoritativeTimeValue,
  CommandUnavailableError,
  noEffect,
  principalCommandIdentity,
  runCommand,
} from '../command/command.ts';
import {
  beginTransaction,
  discardConnection,
  withBoundedReadOnlyTransaction,
  withConnection,
} from '../database/pool.ts';
import type { Effect } from '../events/effects.ts';
import type { CloudEvent } from '../events/log.ts';
import { requestDigest } from '../command/request.ts';
import { readPartition } from '../partition/partition.ts';
import type { AccessClient, Actor } from '../request/access.ts';
import { derivedId, newId, partitionOf, routeOf } from '../route/route.ts';
import { globalContextAnchor } from '../semantic/context.ts';
import { admitWorkEventEnvelope } from './core/index.ts';
import { CONTENT_EVENTS } from './events.ts';
import { lockReportNoticeRecipient, withWritableNoticeRoute, writeNotices } from './notices.ts';
import {
  accountReportHumanReviewer,
  prepareReportRealmRead,
  reporterAccountIsCurrent,
  ReportUnavailableError,
  type ReportDependencies,
  type ReportTarget,
} from './reports.ts';
import type { RequestContext } from './model.ts';
import { declareDecisionHistory, declareReportTransitionHistory } from './erasure-history.ts';
import { reportStaffDeleted } from './account-erasure-report-staff.ts';
import claimNotice from './claim-report-outcome-notice.sql';
import read from './read-report-outcome.sql';
import lockOwnedReport from './lock-owned-report.sql';
import resolve from './resolve-report-outcome.sql';
import postDecision from './post-report-decision.sql';
import manuscriptDecision from './manuscript-protection-report-decision.sql';
import decision from './decision-report-outcome.sql';
import progress from './read-report-outcome-progress.sql';
import checkpoint from './checkpoint-report-outcome.sql';
import page from './page-target-reports.sql';
import sourceEvent from './read-outbox-event-index.sql';
import { EVENT_TYPES } from '../events/catalogue.ts';
import subjectActionRead from './report-subject-action-read.sql';
import subjectActionUpsert from './report-subject-action-upsert.sql';

const revisionRestricted = 'com.rezics.content.moderation.revision-restricted.v1';
const manuscriptRestricted = 'com.rezics.content.manuscript.restricted.v1';
const takedown = 'com.rezics.content.moderation.takedown.v1';
const resolved = 'com.rezics.content.report.resolved.v1';
const withdrawn = 'com.rezics.content.report.withdrawn.v1';
const projected = 'com.rezics.content.report-target.projected.v1';
export const REPORT_OUTCOME_PAGE_SIZE = 100;
export class ReportResolvedError extends Error {}
type Decision = {
  decision_id: string | null;
  decider_account_id: string | null;
  decided_at: string | null;
  work_id?: string;
  revision_id?: string | null;
};
const subjectVisibility = 'com.rezics.subject.visibility_changed.v1';

/** Each checkout belongs to one independently anchored partition. */
async function atPartition<T>(
  pool: Pool,
  route: number,
  write: boolean,
  work: (client: AccessClient) => Promise<T>,
  deadline?: number,
): Promise<T> {
  const partitionNo = partitionOf(route);
  const run = async (client: AccessClient) => {
    const partition = await readPartition(client, partitionNo);
    if (!partition) throw new CommandUnavailableError('deadline', partitionNo);
    if (partition.writeState === 'moved' || (write && partition.writeState !== 'active'))
      throw new CommandUnavailableError(
        partition.writeState === 'moved' ? 'moved' : 'fenced',
        partitionNo,
        partition.movedTo,
      );
    return work(client);
  };
  if (!write)
    return withBoundedReadOnlyTransaction(pool, deadline ?? Date.now() + 30_000, run, {
      deadlineError: () => new CommandUnavailableError('deadline', partitionNo),
    });

  return withConnection(pool, async (connection) => {
    const client = deadlineClient(connection, Date.now() + 30_000);
    await beginTransaction(connection, client, 'BEGIN');
    try {
      const result = await run(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try {
        await connection.query('ROLLBACK');
      } catch (rollbackError) {
        discardConnection(connection, rollbackError as Error);
      }
      throw error;
    }
  });
}

async function report(pool: Pool, id: string, deadline?: number) {
  const route = routeOf(id);
  if (route === null) throw new ReportUnavailableError();
  return atPartition(pool, route, false, (client) => read.run(client, { route, report_id: id }), deadline);
}

/** Triage and dismissal share the exact target, human reviewer gate and command scope. */
export async function reportModeratorAuthorization(
  deps: ReportDependencies,
  actor: Actor,
  reference: { target_id: string; target_kind: string },
  route: number,
  context: RequestContext,
) {
  const targetRoute = routeOf(reference.target_id)!;
  const realmRead =
    reference.target_kind === 'realm'
      ? await prepareReportRealmRead(
          deps,
          { kind: reference.target_kind, id: reference.target_id },
          { actor, deadline: context.deadline },
        )
      : null;
  return resourceAuthorization({
    access: deps.access,
    actor,
    action: 'moderation:takedown',
    anchor:
      reference.target_kind === 'account'
        ? {
            ...globalContextAnchor,
            async validate(client, time) {
              return (
                (await globalContextAnchor.validate(client, time)) && (await accountReportHumanReviewer(client, actor))
              );
            },
          }
        : reference.target_kind === 'subject' || reference.target_kind === 'manuscript'
          ? globalContextAnchor
          : {
              resource: { route: targetRoute, id: reference.target_id },
              async validate(client) {
                const partition = await readPartition(client, partitionOf(targetRoute));
                return !!partition && partition.writeState !== 'moved' && (!realmRead || (await realmRead(client)));
              },
            },
    context: { pool: deps.pool, partition: partitionOf(route), deadline: context.deadline },
  });
}

/** The immutable resolution and native event are committed together. A replay
 * after a recipient failure can safely retry the separate notice transaction. */
async function notify(pool: Pool, id: string) {
  const deadline = Date.now() + 30_000;
  const row = await report(pool, id, deadline);
  if (!row?.reporter_account_id || (row.outcome !== 'actioned' && row.outcome !== 'dismissed')) return;
  const recipient = row.reporter_account_id;
  const route = routeOf(recipient)!;
  await withWritableNoticeRoute(
    pool,
    route,
    async (client) => {
      await lockReportNoticeRecipient(client, recipient);
      if (!(await notificationAllowed(client, { recipient, kind: 'moderation_decision' }))) return;
      if (await claimNotice.run(client, { route, recipient_id: recipient, report_id: id }))
        await writeNotices(client, [
          {
            recipientId: recipient,
            noticeId: newId(route),
            kind: 'moderation_decision',
            actorId: null,
            threadId: null,
            postId: null,
            reportId: id,
            decisionId: row.decision_id,
            sourceId: id,
            createdAt: new Date(row.resolved_at!),
          },
        ]);
    },
    deadline,
  );
}

export async function dismissReport(deps: ReportDependencies, actor: Actor, id: string, context: RequestContext) {
  if (actor.kind !== 'account') throw new ReportUnavailableError();
  const reference = await report(deps.pool, id, context.deadline);
  if (!reference) throw new ReportUnavailableError();
  const route = routeOf(id)!;
  const authorization = await reportModeratorAuthorization(deps, actor, reference, route, context);
  const result = await runCommand(
    deps.pool,
    {
      ...principalCommandIdentity(actor),
      partition: partitionOf(route),
      deadline: context.deadline,
      clock: deps.clock,
      authorization,
      receipt: {
        kind: 'content.report.dismiss',
        key: context.idempotencyKey,
        digest: requestDigest('content.report.dismiss', actor, { reportId: id }),
      },
    },
    async (tx, command) => {
      if (await reportStaffDeleted(tx, actor.accountId)) throw new ReportUnavailableError();
      await declareReportTransitionHistory(tx, 'content.report.dismiss', actor.accountId);
      const changed = await resolve.run(tx, {
        route,
        report_id: id,
        outcome: 'dismissed',
        resolved_at: authoritativeTimeValue(command.time),
        resolved_by: actor.accountId,
        decision_id: null,
      });
      if (!changed) throw new ReportResolvedError();
      return {
        value: { reportId: id, outcome: 'dismissed' as const },
        events: [{ type: resolved, subject: id, data: { reportId: id } }],
      };
    },
  );
  await notify(deps.pool, id);
  return result;
}

export async function withdrawReport(deps: ReportDependencies, actor: Actor, id: string, context: RequestContext) {
  const route = routeOf(id);
  if (actor.kind !== 'account' || route === null) throw new ReportUnavailableError();
  const accountRoute = routeOf(actor.accountId)!;
  const partition = partitionOf(route);
  const authority = resourceAuthorization({
    access: deps.access,
    actor,
    action: 'account:update',
    anchor: {
      resource: { route: accountRoute, id: actor.accountId },
      validate: (client) => reporterAccountIsCurrent(client, actor),
    },
    context: { pool: deps.pool, partition, deadline: context.deadline },
  });
  const kind = 'content.report.withdraw';
  return runCommand(
    deps.pool,
    {
      ...principalCommandIdentity(actor),
      partition,
      deadline: context.deadline,
      clock: deps.clock,
      authorization: {
        ...authority,
        async authorize(tx, attempt, proof) {
          const mode = await authority.authorize(tx, attempt, proof);
          // Validate ownership before receipt replay and hold the same row as moderation and erasure.
          if (!(await lockOwnedReport.run(tx, { route, report_id: id, reporter: actor.accountId })))
            throw new ReportUnavailableError();
          return mode;
        },
      },
      receipt: { kind, key: context.idempotencyKey, digest: requestDigest(kind, actor, { reportId: id }) },
    },
    async (tx, command) => {
      await declareReportTransitionHistory(tx, kind, actor.accountId);
      const changed = await resolve.run(tx, {
        route,
        report_id: id,
        outcome: 'withdrawn',
        resolved_at: authoritativeTimeValue(command.time),
        resolved_by: null,
        decision_id: null,
      });
      if (!changed) throw new ReportResolvedError();
      return {
        value: { reportId: id, outcome: 'withdrawn' as const },
        events: [{ type: withdrawn, subject: id, data: { reportId: id } }],
      };
    },
  );
}

async function actionReport(pool: Pool, id: string, target: ReportTarget, chosen: Decision) {
  const route = routeOf(id)!;
  await runCommand(
    pool,
    { maintenance: true, partition: partitionOf(route), deadline: Date.now() + 30_000 },
    async (tx) => {
      const row = await read.run(tx, { route, report_id: id });
      if (
        !row ||
        row.target_kind !== target.kind ||
        row.target_id !== target.id ||
        (chosen.revision_id != null && chosen.revision_id !== row.revision_id) ||
        row.outcome ||
        row.created_at! > chosen.decided_at!
      )
        return noEffect(null);
      const reviewer = chosen.decider_account_id && !(await reportStaffDeleted(tx, chosen.decider_account_id))
        ? chosen.decider_account_id : null;
      const changed = await resolve.run(tx, {
        route,
        report_id: id,
        outcome: 'actioned',
        resolved_at: chosen.decided_at!,
        resolved_by: reviewer,
        decision_id: chosen.decision_id,
      });
      if (!changed) return noEffect(null);
      if (reviewer) await declareDecisionHistory(tx, reviewer);
      return { value: null, events: [{ type: resolved, subject: id, data: { reportId: id } }] };
    },
  );
  await notify(pool, id);
}

/** The range is bounded even when every report in the page was already resolved. */
export async function reportOutcomePage(
  pool: Pool,
  target: ReportTarget,
  after?: { createdAt: string; reportId: string },
  limit = REPORT_OUTCOME_PAGE_SIZE,
) {
  if (!Number.isInteger(limit) || limit < 1 || limit > REPORT_OUTCOME_PAGE_SIZE)
    throw new RangeError('Invalid report outcome page size');
  return atPartition(pool, routeOf(target.id)!, false, (client) =>
    page.run(client, {
      route: routeOf(target.id)!,
      target_kind: target.kind,
      target_id: target.id,
      created_at: after?.createdAt ?? 'infinity',
      report_id: after?.reportId ?? '00000000-0000-0000-0000-000000000000',
      oldest: false,
      limit,
    }),
  );
}

async function verifiedSource(pool: Pool, event: CloudEvent, id: string) {
  const route = routeOf(id);
  const source = admitWorkEventEnvelope(event);
  if (route === null || !source || source.partition !== partitionOf(route))
    throw new TypeError('Invalid report outcome source');
  const { partition, epoch, position } = source;
  return atPartition(pool, route, false, async (client) => {
    const rows = await sourceEvent.run(client, {
      partition_no: partition,
      epoch,
      position,
      id: event.id,
      type: event.type,
      subject: event.subject ?? null,
      data: jsonParameter(event.data),
    });
    if (rows.length !== 1) throw new TypeError('Report outcome source missing');
    if (event.type === subjectVisibility) {
      const time = await client.query<{ recorded_at: string }>(
        `SELECT to_char(recorded_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS recorded_at
         FROM core.outbox WHERE partition_no=$1 AND epoch=$2 AND position=$3 AND event_seq=$4`,
        [partition, epoch, position, rows[0]!.event_seq],
      );
      if (!time.rows[0]) throw new TypeError('Report outcome source time missing');
      return time.rows[0].recorded_at;
    }
    return undefined;
  });
}

export function createReportOutcomeEffect(pool: Pool): Effect {
  return {
    name: 'content_report_outcome',
    types: [takedown, revisionRestricted, manuscriptRestricted, resolved, projected, subjectVisibility],
    async run(event) {
      if (event.type === subjectVisibility) {
        if (!Value.Check(EVENT_TYPES()[subjectVisibility], event.data))
          throw new TypeError('Invalid Subject visibility event');
        const data = event.data as { id: string; visibility: string; security_revision: number };
        if (event.subject !== data.id || !Number.isFinite(Date.parse(event.time)))
          throw new TypeError('Invalid Subject visibility identity');
        const decidedAt = (await verifiedSource(pool, event, data.id))!;
        if (data.visibility === 'visible') return;
        const route = routeOf(data.id)!;
        const actionId = derivedId(data.id, `subject-report:${data.security_revision}`, route);
        await atPartition(pool, route, true, (client) =>
          subjectActionUpsert.run(client, {
            route,
            subject_id: data.id,
            security_revision: data.security_revision,
            action_id: actionId,
            decided_at: decidedAt,
          }),
        );
        return actionTargetReports(
          pool,
          { kind: 'subject', id: data.id },
          {
            decision_id: null,
            work_id: actionId,
            decider_account_id: null,
            decided_at: decidedAt,
          },
        );
      }
      if (
        ![takedown, revisionRestricted, manuscriptRestricted, resolved, projected].includes(event.type) ||
        !Value.Check(CONTENT_EVENTS()[event.type as keyof ReturnType<typeof CONTENT_EVENTS>], event.data)
      )
        throw new TypeError('Invalid report outcome event');
      const data = event.data as {
        reportId: string;
        targetKind: ReportTarget['kind'];
        targetId: string;
        securityRevision?: string;
      };
      if (event.type === projected && event.subject !== data.targetId) {
        // A thread or post also produces a board queue projection on the board's partition.
        if (event.subject === undefined || (data.targetKind !== 'thread' && data.targetKind !== 'post'))
          throw new TypeError('Invalid report outcome source');
        await verifiedSource(pool, event, event.subject);
        return;
      }
      await verifiedSource(pool, event, event.type === resolved ? data.reportId : data.targetId);
      if (event.type === resolved) return notify(pool, data.reportId);
      const target: ReportTarget = { kind: data.targetKind, id: data.targetId };
      const route = routeOf(target.id)!;
      if (target.kind === 'subject') {
        const reduction = await atPartition(pool, route, false, (client) =>
          subjectActionRead.run(client, { route, subject_id: target.id }),
        );
        if (reduction)
          await actionReport(pool, data.reportId, target, {
            decision_id: null,
            work_id: reduction.action_id,
            decider_account_id: null,
            decided_at: reduction.decided_at,
          });
        return;
      }
      if (target.kind === 'realm' || target.kind === 'account') return;
      if (event.type === projected && (target.kind === 'post' || target.kind === 'manuscript')) {
        const record = await report(pool, data.reportId);
        if (!record || record.target_kind !== target.kind || record.target_id !== target.id)
          throw new Error('Missing revision report source');
        const revisionId = record.revision_id;
        const applicable = await atPartition(pool, route, false, (client) => {
          if (target.kind === 'post')
            return postDecision.run(client, { route, target_id: target.id, revision_id: revisionId });
          if (!revisionId) throw new Error('Missing manuscript revision');
          return manuscriptDecision.run(client, { route, target_id: target.id, revision_id: revisionId });
        });
        if (applicable) await actionReport(pool, data.reportId, target, applicable);
        return;
      }
      const chosen = await atPartition(pool, route, false, (client) =>
        decision.run(client, {
          route,
          target_kind: target.kind,
          target_id: target.id,
          security_revision: data.securityRevision ?? null,
        }),
      );
      if (!chosen) {
        if (event.type !== projected) throw new Error('Report outcome decision missing');
        return;
      }
      // A late reverse projection must not fall behind a completed takedown cursor.
      if (event.type === projected) return actionReport(pool, data.reportId, target, chosen);
      return actionTargetReports(pool, target, chosen);
    },
  };
}

async function actionTargetReports(pool: Pool, target: ReportTarget, chosen: Decision) {
  const route = routeOf(target.id)!;
  const saved = await atPartition(pool, route, false, (client) =>
    progress.run(client, { route, decision_id: (chosen.work_id ?? chosen.decision_id)! }),
  );
  if (saved?.done) return;
  let after = saved ? { createdAt: saved.after_at!, reportId: saved.after_id } : undefined;
  for (;;) {
    const rows = await reportOutcomePage(pool, target, after);
    for (const row of rows) await actionReport(pool, row.report_id, target, chosen);
    const last = rows.at(-1);
    if (last) after = { createdAt: last.created_at!, reportId: last.report_id };
    const done = rows.length < REPORT_OUTCOME_PAGE_SIZE;
    await atPartition(pool, route, true, (client) =>
      checkpoint.run(client, {
        route,
        decision_id: (chosen.work_id ?? chosen.decision_id)!,
        after_at: after?.createdAt ?? 'infinity',
        after_id: after?.reportId ?? '00000000-0000-0000-0000-000000000000',
        done,
      }),
    );
    if (done) return;
  }
}
