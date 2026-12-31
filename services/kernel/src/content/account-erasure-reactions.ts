import { eraseReportStaffPage } from './account-erasure-report-staff.ts';
import recover from './account-erasure-report-recover.sql';
import type { Pool } from 'pg';
import { authoritativeTimeValue, noEffect, runCommand } from '../command/command.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { erasureEvent } from './account-erasure-event.ts';
import authority from './account-erasure-uploads-authority.sql';
import readTargets from './account-erasure-reaction-targets.sql';
import eraseTarget from './account-erasure-reaction-target.sql';
import reactions from './account-erasure-reactions-page.sql';
import reports from './report-locator-page.sql';
import eraseReport from './account-erasure-reactions-report.sql';
import verifyReport from './account-erasure-report-verify.sql';
import removeLocators from './report-locator-delete.sql';
import clear from './reaction-slot.sql';
import deleteLikedVersion from './account-erasure-reactions-version-delete.sql';
import { noteAccountErasureFound } from './account-erasure-progress.ts';

export type ReactionErasureCursor = Readonly<{ phase: 'reactions' | 'reports'; after: string | null }>;
const first = '00000000-0000-0000-0000-000000000000';
const pageSize = 50;

async function eraseReportCopy(pool: Pool, accountId: string, reportRoute: number, reportId: string): Promise<void> {
  await runCommand(pool, { maintenance: true, partition: partitionOf(reportRoute) }, async (tx) => {
    const changed = await eraseReport.run(tx, { route: reportRoute, report_id: reportId, actor_id: accountId });
    if (!changed) {
      const cleared = await verifyReport.run(tx, { route: reportRoute, report_id: reportId });
      if (!cleared) throw new Error('Missing report erasure evidence');
      return noEffect(null);
    }
    return {
      value: null,
      events: [erasureEvent()],
    };
  });
}

/** Applies the report disposition for a locator effect that reaches a closed fence. */
export async function eraseAccountReportItem(
  deps: { pool: Pool },
  accountId: string,
  reportRoute: number,
  reportId: string,
): Promise<void> {
  await eraseReportCopy(deps.pool, accountId, reportRoute, reportId);
  const home = route(accountId);
  await runCommand(deps.pool, { maintenance: true, partition: partitionOf(home) }, async (tx) => {
    const removed = await removeLocators.run(tx, { route: home, actor_id: accountId, report_ids: [reportId] });
    if (!removed.length) return noEffect(null);
    return {
      value: null,
      events: [erasureEvent()],
    };
  });
}

function route(id: string): number {
  const value = routeOf(id);
  if (value === null) throw new TypeError('Invalid account reaction erasure identity');
  return value;
}

/** Platform work under a committed erasure obligation. Each command owns just one
 * partition; no source checkout survives a report-partition command. Locators
 * committed after this phase's last page belong to the shared in-flight protocol. */
export async function eraseAccountReactionsPage(
  deps: { pool: Pool },
  accountId: string,
  cursor: ReactionErasureCursor | null,
): Promise<{ next: ReactionErasureCursor | null; found: number }> {
  const home = route(accountId);
  if (cursor && cursor.phase !== 'reactions' && cursor.phase !== 'reports')
    throw new TypeError('Invalid account reaction erasure phase');
  if (cursor?.after !== null && cursor?.after !== undefined) route(cursor.after);
  const parameters = { route: home, actor_id: accountId, after: cursor?.after ?? first };
  if (!cursor || cursor.phase === 'reactions') {
    const result = await runCommand(
      deps.pool,
      { maintenance: true, partition: partitionOf(home) },
      async (tx, command) => {
        const witness = await tx.query(authority.sql, nativeQueryValues(authority, { route: home, account_id: accountId }));
        if (witness.rowCount !== 1) throw new Error('Reaction erasure requires the original account deletion');
        const page = await reactions.run(tx, parameters);
        const targets = await readTargets.run(tx, { actor_id: accountId });
        if (page.length || targets.length)
          await tx.query(
            'UPDATE content.account_erasure_progress SET content_found=true WHERE route=$1 AND account_id=$2',
            [home, accountId],
          );
        for (const reaction of page) {
          const [changed] = await clear.run(tx, {
            route: home,
            actor_id: accountId,
            target_kind: reaction.target_kind,
            is_vote: reaction.is_vote,
            audience: 'private',
            like_only: false,
            target_route: reaction.target_route,
            target_id: reaction.target_id,
            kind: null,
            at: authoritativeTimeValue(command.time),
          });
          if (!changed) throw new Error('Reaction erasure lost an actor slot');
        }
        let removedLikedVersion = false;
        if (page.length < pageSize) {
          const removed = await deleteLikedVersion.run(tx, { route: home, actor_id: accountId });
          removedLikedVersion = removed !== null;
          if (removedLikedVersion)
            await tx.query(
              'UPDATE content.account_erasure_progress SET content_found=true WHERE route=$1 AND account_id=$2',
              [home, accountId],
            );
        }
        const value = {
          next: page.length === pageSize || targets.length === pageSize
            ? { phase: 'reactions' as const, after: null }
            : { phase: 'reports' as const, after: null },
          found: Math.max(page.length, targets.length),
          targets,
        };
        return page.length || removedLikedVersion ? { value, events: [erasureEvent()] } : noEffect(value);
      },
    );
    const { targets, found, next } = result.value;
    for (const target of targets) {
      if (route(target.target_id) !== target.route) throw new Error('Invalid reaction contribution route');
      await runCommand(deps.pool, { maintenance: true, partition: partitionOf(target.route) }, async (tx) => {
        const witness = await tx.query(authority.sql, nativeQueryValues(authority, { route: home, account_id: accountId }));
        if (witness.rowCount !== 1) throw new Error('Missing reaction erasure authority');
        const { rows: [row] } = await tx.query<{ valid: boolean; changed: boolean }>(
          eraseTarget.sql, nativeQueryValues(eraseTarget, {
            route: target.route, target_id: target.target_id, account_id: accountId, source: partitionOf(home),
          }),
        );
        if (!row?.valid) throw new Error('Reaction count is missing its source contribution');
        return row.changed ? { value: null, events: [erasureEvent()] } : noEffect(null);
      });
    }
    return { found, next };
  }
  const { value: page } = await runCommand(deps.pool, { maintenance: true, partition: partitionOf(home) }, async (tx) => {
    const witness = await tx.query(authority.sql, nativeQueryValues(authority, { route: home, account_id: accountId }));
    if (witness.rowCount !== 1) throw new Error('Report erasure requires the original account deletion');
    const locators = await reports.run(tx, parameters);
    if (locators.length) return noEffect(locators);
    const roles = await tx.query<{report_route: number; report_id: string}>(
      recover.sql, nativeQueryValues(recover, { route: home, account_id: accountId }),
    );
    return noEffect(roles.rows);
  });
  if (page.length) await noteAccountErasureFound(deps, accountId, 'content');
  for (const report of page) {
    await eraseReportCopy(deps.pool, accountId, report.report_route, report.report_id);
  }
  if (page.length)
    await runCommand(deps.pool, { maintenance: true, partition: partitionOf(home) }, async (tx) => {
      const removed = await removeLocators.run(tx, {
        route: home,
        actor_id: accountId,
        report_ids: page.map((report) => report.report_id),
      });
      if (!removed.length) return noEffect(null);
      return {
        value: null,
        events: [erasureEvent()],
      };
    });
  const staff = page.length < pageSize
    ? await eraseReportStaffPage(deps.pool, accountId, pageSize - page.length) : 0;
  const found = page.length + staff;
  return {
    next: found === pageSize ? { phase: 'reports', after: null } : null,
    found,
  };
}
