import type { Pool } from 'pg';
import { Value } from 'typebox/value';
import type { Effect } from '../events/effects.ts';
import { noEffect, runCommand } from '../command/command.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { admitWorkEventEnvelope } from './core/index.ts';
import { REPORT_EVENTS } from './report-events.ts';
import { moderationReadSnapshot } from './moderation-read-connection.ts';
import recipients from './report-triage-recipients.sql';
import outcome from './read-report-outcome.sql';
import { reportStaffDeleted } from './account-erasure-report-staff.ts';
import { erasureEvent } from './account-erasure-event.ts';
import project from './project-report-assignment.sql';

const changed = 'com.rezics.content.report.triaged.v1';
const resolved = 'com.rezics.content.report.resolved.v1';
const withdrawn = 'com.rezics.content.report.withdrawn.v1';

/** Process each transition independently. The previous snapshot names the
 * accounts to retire even when replays arrive after a later handoff. */
export function createReportAssignmentEffect(pool: Pool): Effect {
  return {
    name: 'content_report_assignment',
    types: [changed, resolved, withdrawn],
    async run(event) {
      const source = admitWorkEventEnvelope(event);
      const type = event.type;
      if (
        !source ||
        (type !== changed && type !== resolved && type !== withdrawn) ||
        !Value.Check(REPORT_EVENTS[type], event.data)
      )
        throw new TypeError('Invalid assignment event');
      const { reportId, revision } = event.data as { reportId: string; revision?: number };
      const route = routeOf(reportId);
      if (route === null || event.subject !== reportId || source.partition !== partitionOf(route))
        throw new TypeError('Invalid assignment identity');
      const deadline = Date.now() + 30_000;
      const { value } = await moderationReadSnapshot(pool, route, deadline, async (client, partition) => {
        if (
          source.epoch > partition.epoch ||
          (source.epoch === partition.epoch && source.position > partition.position)
        )
          throw new Error('Assignment source unavailable');
        const key = { route, report_id: reportId };
        if (revision === undefined && !(await outcome.run(client, key))?.outcome)
          throw new Error('Missing report outcome');
        return recipients.run(client, { ...key, revision: revision ?? 2147483647 });
      });
      const [current] = value;
      if (revision !== undefined && current?.revision !== revision) throw new Error('Missing triage transition');
      if (!current) return;
      const accounts = new Set(value.flatMap((row) => [row.assignee_id, row.offered_to]));
      for (const accountId of accounts) {
        if (!accountId) continue;
        const accountRoute = routeOf(accountId)!;
        const active =
          revision !== undefined && (current.assignee_id === accountId || current.offered_to === accountId);
        await runCommand(pool, { maintenance: true, partition: partitionOf(accountRoute), deadline }, async (tx) => {
          // A delayed transition may have selected the assignee before deletion.
          if (await reportStaffDeleted(tx, accountId)) return noEffect(null);
          const updated = await project.run(tx, {
            route: accountRoute,
            account_id: accountId,
            report_id: reportId,
            revision: BigInt(revision ?? current.revision + 1),
            active,
          });
          if (!updated) return noEffect(null);
          return { value: null, events: [erasureEvent()] };
        });
      }
    },
  };
}
