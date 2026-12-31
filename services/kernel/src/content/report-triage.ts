import { Value } from 'typebox/value';
import { authoritativeTimeValue, principalCommandIdentity, runCommand } from '../command/command.ts';
import { requestDigest } from '../command/request.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { readAccount } from './access-port.ts';
import { moderationReadSnapshot } from './moderation-read-connection.ts';
import type { RequestContext } from './model.ts';
import { reportModeratorAuthorization, ReportResolvedError } from './report-outcomes.ts';
import { readModerationReportReference, ReportUnavailableError, type ReportDependencies } from './reports.ts';
import { TriageCommandSchema, type TriageCommand } from './report-triage-schemas.ts';
import { declareReportTransitionHistory } from './erasure-history.ts';
import { reportStaffDeleted } from './account-erasure-report-staff.ts';
import lock from './lock-pending-report.sql';
import head from './report-triage-head.sql';
import append from './append-report-triage.sql';

const kind = 'content.report.triage';

export async function triageReport(
  deps: ReportDependencies,
  actor: Actor,
  id: string,
  input: TriageCommand,
  context: RequestContext,
) {
  const route = routeOf(id);
  if (route === null || actor.kind !== 'account') throw new ReportUnavailableError();
  if (
    !Value.Check(TriageCommandSchema, input) ||
    (input.action === 'note' && (!input.text.trim() || input.text.includes('\0')))
  )
    throw new ProblemError('invalid_request');
  const { value: report } = await readModerationReportReference(deps, id, { actor, deadline: context.deadline });
  if (!report) throw new ReportUnavailableError();
  const authority = await reportModeratorAuthorization(
    deps,
    actor,
    { target_kind: report.target.kind, target_id: report.target.id },
    route,
    context,
  );
  // A handoff is an invitation, never an Access grant. Only the recipient can
  // accept, after the same exact inspection and command checks as the sender.
  if (input.action === 'offer') {
    const recipientRoute = routeOf(input.accountId);
    if (recipientRoute === null || input.accountId === actor.accountId) throw new ProblemError('invalid_request');
    const recipient = await moderationReadSnapshot(deps.pool, recipientRoute, context.deadline, async (client) => {
      const account = await readAccount(client, recipientRoute, input.accountId);
      return (
        account?.kind === 'actor' &&
        account.state === 'active' &&
        !account.fenced &&
        (report.target.kind !== 'account' || account.operatorAccountId === null)
      );
    });
    if (!recipient.value) throw new ReportUnavailableError();
  }

  const key = { route, report_id: id };
  return runCommand(
    deps.pool,
    {
      ...principalCommandIdentity(actor),
      partition: partitionOf(route),
      deadline: context.deadline,
      clock: deps.clock,
      authorization: authority,
      receipt: { kind, key: context.idempotencyKey, digest: requestDigest(kind, actor, { reportId: id, input }) },
    },
    async (tx, command) => {
      if (!(await lock.run(tx, key))) throw new ReportResolvedError();
      const current = await head.run(tx, key);
      if ((current?.revision ?? 0) !== input.revision) throw new ReportResolvedError();
      let assignee = current?.assignee_id ?? null;
      let offeredTo = current?.offered_to ?? null;
      let urgent = current?.urgent ?? false;
      let note: string | null = null;
      switch (input.action) {
        case 'claim':
          if (assignee && offeredTo !== actor.accountId) throw new ReportResolvedError();
          assignee = actor.accountId;
          offeredTo = null;
          break;
        case 'offer':
          if (assignee !== actor.accountId) throw new ReportResolvedError();
          offeredTo = input.accountId;
          break;
        case 'release':
        case 'cancel':
          if (assignee !== actor.accountId || (input.action === 'cancel' && !offeredTo))
            throw new ReportResolvedError();
          if (input.action === 'release') assignee = null;
          offeredTo = null;
          break;
        case 'priority':
          urgent = input.urgent;
          break;
        case 'note':
          note = input.text.trim();
          break;
      }
      const owners = [current?.assignee_id ?? null, assignee];
      const invites = [current?.offered_to ?? null, offeredTo];
      // A concurrent deletion invalidates a handoff, including an offer read
      // before the recipient's account was closed. Lock all participants in order.
      for (const participant of [...new Set([actor.accountId, ...owners, ...invites])].sort()) {
        if (participant && await reportStaffDeleted(tx, participant)) throw new ReportResolvedError();
      }
      await declareReportTransitionHistory(tx, kind, actor.accountId, { owners, invites });
      const revision = input.revision + 1;
      const added = await append.run(tx, {
        ...key,
        revision,
        actor_id: actor.accountId,
        changed_at: authoritativeTimeValue(command.time),
        assignee_id: assignee,
        offered_to: offeredTo,
        urgent,
        note,
      });
      if (!added) throw new ReportResolvedError();
      const receipt = { reportId: id, revision };
      return {
        value: receipt,
        events: [{ type: 'com.rezics.content.report.triaged.v1', subject: id, data: receipt }],
      };
    },
  );
}
