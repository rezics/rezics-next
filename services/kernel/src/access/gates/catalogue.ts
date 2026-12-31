import { PLATFORM_PRODUCT_GATES } from '../action-declarations.ts';
import { HOSTED_MEDIA_EXPOSURE_GROUPS } from '../contract/index.ts';
export { DEVICE_AUTHORIZATION_GATE, DEVICE_AUTHORIZATION_GATE_ACTION } from '../action-declarations.ts';
import { accessNativeWork, accessCheckout, accessTransaction, type AccessWorkAccounting } from '../work.ts';
import { AccessUnavailableError, CommandUnavailableError, throwAccessUnavailable } from '../unavailable.ts';
import canonicalize from 'canonicalize';
import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import {
  principalCommandIdentity,
  runCommand,
  authoritativeTimeValue,
  withNativeReadTime,
  type CommandAuthorization,
  type AuthoritativeTime,
  type CommandOutcome,
} from '../../command/command.ts';
import { readPartition } from '../../partition/partition.ts';
import { nativeSourceQuery } from '../../database/native-source-query.ts';
import { appendSql, correlateSql } from '../../database/pg-parameters.ts';
import { hasQueryAccounting, withBoundedReadConnection } from '../../database/pool.ts';
import { memoizedValue } from '../../memoized.ts';
import { PlatformClosedError } from '../contract/errors.ts';
import { remaining } from '../deadline.ts';
import type { AccessClient, AccountActor, AccessContext, Resource } from '../../request/access.ts';
import { partitionOf, routeOf } from '../../route/route.ts';
import { exposureAuthorityActions, isExposureGroup } from '@rezics/access';
import { withManagementReadConnection, withManagementReadSnapshot } from '../management-read-connection.ts';
import openGroupsAtPartition from './open-groups-at-partition.sql';
import openingAdmission from './opening-admission.sql';
import openingClose from './opening-close.sql';
import openingOpen from './opening-open.sql';
import openingRead from './opening-read.sql';
import openingPartitionRead from './opening-partition-read.sql';
import openingMovedTargetRead from './opening-moved-target-read.sql';
import explicitAccountGrant from './explicit-account-grant.sql';

export const GLOBAL_CONTEXT: Resource = Object.freeze({
  route: 0,
  id: '00000000-0000-8000-8000-000000000000',
});

export { isExposureGroup };

export const CHECKIN_GLOBAL_XP_GATE = 'checkin_global_xp';
export const CHECKIN_REALM_XP_GATE = 'checkin_realm_xp';
export const KNOWLEDGE_COLLABORATION_GATE = 'knowledge_collaboration';
export const KNOWLEDGE_PORTABILITY_GATE = 'knowledge_portability';
export const PAYMENT_METHODS_GATE = 'payment_methods';
export const LAUNCHER_RELEASE_HANDOFF_GATE = 'launcher_release_handoff';
export const PLATFORM_AGENT_GATE = 'platform_agent';
export const GEO_READ_GATE = 'geo_read';
export const GEO_IMPORT_GATE = 'geo_import';
export const GEO_MANAGE_GATE = 'geo_manage';

/** Studio admissions borrow the ordinary action scope and require the exact Global account grant. */
export const studioFeatureGates = new Map([
  ['studio_device_drafts', 'post:revise'],
  ['studio_book_import', 'thread:create'],
]);

function hostedMediaScopes() {
  return memoizedValue(
    hostedMediaScopes,
    () =>
      new Map<string, string>(
        Object.entries(HOSTED_MEDIA_EXPOSURE_GROUPS).map(([action, group]) => [group, action] as const),
      ),
  );
}

/** A hosted media gate cannot borrow a different mounted operation's scope. */
export function hostedMediaExposureScope(group: string): string | undefined {
  return hostedMediaScopes().get(group);
}

/** Every represented account needs its own direct Global grant, including a delegating principal. */
export function requiresIndividualExposureGrants(group: string): boolean {
  return (
    group === PLATFORM_AGENT_GATE ||
    group === GEO_READ_GATE ||
    group === GEO_IMPORT_GATE ||
    group === GEO_MANAGE_GATE ||
    hostedMediaScopes().has(group)
  );
}

/** Grant-only groups require the account's exact platform grant. */
export function requiresExplicitExposureGrant(group: string): boolean {
  return (
    Object.hasOwn(PLATFORM_PRODUCT_GATES, group) ||
    studioFeatureGates.has(group) ||
    group === PAYMENT_METHODS_GATE ||
    group === 'application_data' ||
    group === 'openings' ||
    group === 'achievements' ||
    group === 'messaging' ||
    group === 'contribution_progress' ||
    group === 'profile_search' ||
    group === 'content_favorites' ||
    group === KNOWLEDGE_COLLABORATION_GATE ||
    group === 'community_poll_directory' ||
    group === LAUNCHER_RELEASE_HANDOFF_GATE ||
    group === 'private_files' ||
    group === CHECKIN_GLOBAL_XP_GATE ||
    group === CHECKIN_REALM_XP_GATE ||
    group === KNOWLEDGE_PORTABILITY_GATE ||
    requiresIndividualExposureGrants(group)
  );
}

export function gateAuthorityActions(group: string): readonly string[] {
  const actions = exposureAuthorityActions(group);
  return requiresExplicitExposureGrant(group) ? [actions[0]] : actions;
}

export async function readExplicitExposureGrant(
  client: AccessClient,
  group: string,
  accountId: string,
  at?: string,
): Promise<boolean> {
  if (!requiresExplicitExposureGrant(group) || routeOf(accountId) === null) return false;
  const row = await explicitAccountGrant.run(client, {
    resource_id: GLOBAL_CONTEXT.id,
    account_id: accountId,
    action: `gate:${group}`,
    at: at ?? '',
  });
  return row?.transactionId != null;
}

export type ExposureState = { open: boolean; at: string };

/** Opening admission for an anonymous request requiring all of these groups. */
export async function areExposureGroupsOpen(pool: Pool, groups: readonly string[], at: Date, deadline: number) {
  if (groups.length === 0 || groups.length > 100 || groups.some((group) => !isExposureGroup(group)))
    throw new TypeError('Invalid exposure admission groups');
  const instant = at.toISOString();
  const opening = await withManagementReadConnection(pool, deadline, (client) =>
    nativeSourceQuery(
      client,
      openingAdmission,
      { groups: [...groups], at: instant },
      { name: 'access_opening_admission_v1' },
    ),
  );
  if (typeof opening?.open !== 'boolean') throw new Error('Exposure catalogue read failed');
  return opening.open && !groups.some(requiresExplicitExposureGrant);
}

type GuestSearchGroups = readonly ['search_advanced'] | readonly ['search', 'search_advanced'];
type GlobalContextPoint<Row> = {
  readonly sql: string;
  readonly params: readonly string[];
  readonly '~reylo': { input: { route: number; context_id: string }; element: Row };
};

/** The Global reader owns its query, parameters and verdict. A public
 * projection may append its own static SELECT on the same closing cut.
 * No decision returned by that projection can supply an Access fact. */
type PublicBookStatement = { text: string; values: readonly unknown[]; name?: string };
export type BookGlobalCompanion = (
  client: AccessClient,
  dispatch: <Row extends Record<string, unknown>>(statement: PublicBookStatement) => Promise<Row>,
) => Promise<void>;

/** Bind Semantic's two fixed Global points once. The opening observes the gates,
 * Context and database clock together. Disclosure uses the caller's existing
 * client and can include one projection on that same statement snapshot. */
export function createGuestSearchReader(
  contextPublicEvidence: GlobalContextPoint<{ kind: string }>,
  contextPublicExists: GlobalContextPoint<{ present: number | null }>,
) {
  function bookSearchOpeningSql() {
    return memoizedValue(
      bookSearchOpeningSql,
      () => `SELECT admission.open, context.kind, clock_timestamp()::text AS "databaseAt"
  FROM (${openingAdmission.sql.trim().replace(/;$/, '')}) admission
  LEFT JOIN LATERAL (
    ${correlateSql(contextPublicEvidence, { route: '0', context_id: '$3' })}
  ) context ON admission.open`,
    );
  }

  function bookGlobalReadSql() {
    return memoizedValue(
      bookGlobalReadSql,
      () => `SELECT EXISTS (${contextPublicExists.sql.trim().replace(/;$/, '')}) AS active,
  clock_timestamp() < $3::timestamptz AS live`,
    );
  }

  function publicAdmissionSql() {
    return memoizedValue(publicAdmissionSql, () => correlateSql(openingAdmission, { groups: '$4', at: '$5' }));
  }

  function open(pool: Pool, deadline: number, groups: GuestSearchGroups, instant: string) {
    return withManagementReadConnection(pool, deadline, async (client) => {
      const observedAt = Date.now();
      const { rows } = await client.query<{ open: boolean; kind: string | null; databaseAt: string }>({
        name: 'semantic_book_search_opening_v1',
        text: bookSearchOpeningSql(),
        values: [groups, instant, GLOBAL_CONTEXT.id],
      });
      return { row: rows[0], observedAt };
    });
  }

  async function closePublicBook(
    client: AccessClient,
    deadline: string,
    groups: GuestSearchGroups,
    clock: () => Date,
    close: BookGlobalCompanion,
  ) {
    let decision: { active: boolean; live: boolean; atMs: number } | undefined;
    let used = false;
    await close(client, async <Row extends Record<string, unknown>>(projection: PublicBookStatement) => {
      if (used) throw new Error('Book disclosure observation already used');
      used = true;
      const values: unknown[] = [0, GLOBAL_CONTEXT.id, deadline, groups, clock().toISOString()];
      const text = appendSql(values, projection.text, projection.values);
      const {
        rows: [row],
      } = await client.query<{ active: boolean; live: boolean; open: boolean; atMs: number; projection: Row }>({
        ...(projection.name && { name: projection.name }),
        text: `SELECT access.*, floor(extract(epoch FROM clock_timestamp()) * 1000)::float8 AS "atMs",
                    admission.open AND EXISTS (
                    SELECT FROM core.partition WHERE partition_no=0 AND write_state='active' AND moved_to IS NULL
                  ) AS open, (SELECT row_to_json(checked) FROM (${text}) checked) AS projection
                  FROM (${bookGlobalReadSql()}) access CROSS JOIN (${publicAdmissionSql()}) admission`,
        values,
      });
      if (
        !row ||
        typeof row.active !== 'boolean' ||
        !Number.isSafeInteger(row.atMs) ||
        typeof row.live !== 'boolean' ||
        typeof row.open !== 'boolean' ||
        !row.projection
      )
        throw new Error('Book disclosure observation is invalid');
      if (!row.open) throw new PlatformClosedError();
      decision = { active: row.active, live: row.live, atMs: row.atMs };
      return row.projection;
    });
    if (!decision) throw new Error('Missing Book disclosure observation');
    return decision;
  }

  async function readBookGlobalContextDeadline(client: AccessClient, databaseDeadline: string) {
    const {
      rows: [observed],
    } = await client.query<{ active: boolean; live: boolean }>({
      name: 'semantic_book_global_access_v1',
      text: bookGlobalReadSql(),
      values: [0, GLOBAL_CONTEXT.id, databaseDeadline],
    });
    if (typeof observed?.active !== 'boolean' || typeof observed.live !== 'boolean')
      throw new Error('Book Global Context observation is invalid');
    return observed;
  }

  return { open, check: readBookGlobalContextDeadline, close: closePublicBook };
}

export async function requireExposurePartition(client: AccessClient, home: number) {
  const partition = await readPartition(client, home);
  if (!partition) throw new CommandUnavailableError('overloaded', home);
  if (partition.writeState === 'moved') throw new CommandUnavailableError('moved', home, partition.movedTo);
}

/**
 * Read a bounded page of temporal openings with its Global partition witness.
 * The caller owns the native time through the end of the snapshot.
 */
export async function readExposureGroups(
  pool: Pool,
  groups: readonly string[],
  time: AuthoritativeTime,
  deadline: number,
) {
  if (groups.length > 100 || groups.some((group) => !isExposureGroup(group)))
    throw new TypeError('Invalid exposure group page');
  authoritativeTimeValue(time);
  remaining(deadline);
  if (!groups.length) return [];
  const result = await withManagementReadSnapshot(pool, deadline, (client) =>
    readExposureGroupsAt(client, groups, time),
  );
  authoritativeTimeValue(time);
  return result;
}

/** Observe group openings on the caller's existing snapshot with its native time. */
export async function readExposureGroupsAt(client: AccessClient, groups: readonly string[], time: AuthoritativeTime) {
  if (groups.length > 100 || groups.some((group) => !isExposureGroup(group)))
    throw new TypeError('Invalid exposure group page');
  const at = authoritativeTimeValue(time);
  if (!groups.length) return [];
  const row = await nativeSourceQuery(
    client,
    openGroupsAtPartition,
    { partition_no: partitionOf(GLOBAL_CONTEXT.route), groups: [...groups], at },
    { name: 'access_open_groups_at_partition_v2' },
  );
  const result = exposureGroupsFromRow(row, groups, at);
  authoritativeTimeValue(time);
  return result;
}

function exposureGroupsFromRow(
  row: Awaited<ReturnType<typeof openGroupsAtPartition.run>>,
  groups: readonly string[],
  at: string,
) {
  const home = partitionOf(GLOBAL_CONTEXT.route);
  if (!row?.writeState) throw new CommandUnavailableError('overloaded', home);
  if (row.writeState === 'moved') throw new CommandUnavailableError('moved', home, row.movedTo);
  if (!Array.isArray(row.opened) || row.opened.some((group) => typeof group !== 'string'))
    throw new Error('Open group read failed');
  const opened = new Set(row.opened);
  return groups.map((group) => ({ group, at, open: !requiresExplicitExposureGrant(group) && opened.has(group) }));
}

/** Observe the openings and lend their time to the caller's current Access check on the same snapshot. */
export function withCurrentExposureGroups<T>(
  client: AccessClient,
  groups: readonly string[],
  clock: (() => Date) | undefined,
  check: (groups: ReturnType<typeof exposureGroupsFromRow>, time: AuthoritativeTime) => Promise<T>,
): Promise<T> {
  if (!groups.length || groups.length > 100 || groups.some((group) => !isExposureGroup(group)))
    throw new TypeError('Invalid exposure group page');
  const requested = [...groups];
  return withNativeReadTime(
    client,
    openGroupsAtPartition,
    { partition_no: partitionOf(GLOBAL_CONTEXT.route), groups: requested },
    { clock, name: 'access_open_groups_at_partition_v2' },
    (row, time) => check(exposureGroupsFromRow(row, requested, authoritativeTimeValue(time)), time),
  );
}

/** The exposure read is a single temporal primary-key probe at the kernel's request T. */
export async function readExposure(
  pool: Pool,
  group: string,
  at: Date | AuthoritativeTime,
  deadline: number,
  work?: AccessWorkAccounting,
  time?: AuthoritativeTime,
): Promise<ExposureState> {
  if (!isExposureGroup(group) || (at instanceof Date && !Number.isFinite(at.getTime())))
    throw new TypeError('Invalid exposure lookup');
  const nativeTime = time ?? (at instanceof Date ? undefined : at);
  const instant = nativeTime ? authoritativeTimeValue(nativeTime) : (at as Date).toISOString();
  remaining(deadline);
  let phase: 'none' | 'beginning' | 'open' | 'committing' | 'committed' | 'rolling-back' | 'rolled-back' = 'none';
  let failure: { error: unknown } | undefined;
  return accessCheckout(work, () =>
    withBoundedReadConnection(
      pool,
      deadline,
      async (bounded) => {
        try {
          if (nativeTime || work) {
            // The partition witness and the opening must share one snapshot.
            phase = 'beginning';
            await accessTransaction(work, bounded, 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
            phase = 'open';
            const input = { partition_no: partitionOf(GLOBAL_CONTEXT.route) };
            if (work) {
              // Only closed native state and a length are projected initially. The
              // handoff locator is arbitrary text; reserve its observed byte bound
              // before fetching it in this same repeatable-read snapshot.
              const partition = await accessNativeWork(work, 'opening-partition', input, {}, () =>
                openingPartitionRead.run(bounded, input),
              );
              if (!partition) throw new CommandUnavailableError('overloaded', input.partition_no);
              if (partition.writeState === 'moved') {
                const movedToBytes = partition.movedToBytes;
                if (movedToBytes === null || !Number.isSafeInteger(movedToBytes) || movedToBytes < 0)
                  throw new Error('Invalid exposure partition handoff length');
                const targetInput = { ...input, bytes: movedToBytes };
                const target = await accessNativeWork(work, 'opening-moved-target', targetInput, { movedToBytes }, () =>
                  openingMovedTargetRead.run(bounded, targetInput),
                );
                if (!target || typeof target.movedTo !== 'string')
                  throw new Error('Exposure partition handoff read failed');
                throw new CommandUnavailableError('moved', input.partition_no, target.movedTo);
              }
            } else {
              await requireExposurePartition(bounded, input.partition_no);
            }
          }
          const input = { group, at: instant };
          const row =
            nativeTime || work || hasQueryAccounting(pool)
              ? await accessNativeWork(work, 'opening', input, {}, () => openingRead.run(bounded, input))
              : await nativeSourceQuery(bounded, openingRead, input, 'compiled', 'access_opening_read_v1');
          if (!row || typeof row.open !== 'boolean' || typeof row.at !== 'string')
            throw new Error('Exposure catalogue read failed');
          if (phase === 'open') {
            phase = 'committing';
            await accessTransaction(work, bounded, 'COMMIT');
            phase = 'committed';
          }
          const readAt = new Date(row.at);
          if (!Number.isFinite(readAt.getTime()) || (nativeTime && row.at !== instant))
            throw new Error('Exposure catalogue time was invalid');
          if (nativeTime) authoritativeTimeValue(nativeTime);
          return {
            open: !requiresExplicitExposureGrant(group) && row.open,
            at: nativeTime || work ? row.at : readAt.toISOString(),
          };
        } catch (error) {
          // A cleanup deadline must not replace the causal read failure.
          failure = { error };
          if (work) {
            work.fail(error);
            throw error;
          }
          if (phase === 'open' && Date.now() < deadline) {
            phase = 'rolling-back';
            try {
              await accessTransaction(work, bounded, 'ROLLBACK');
              phase = 'rolled-back';
            } catch {
              // The lifetime retires failed cleanup; preserve the read failure.
            }
          }
          throw error;
        }
      },
      {
        deadlineError: () => new AccessUnavailableError('deadline'),
        mapError(error) {
          if (failure) error = failure.error;
          throwAccessUnavailable(error);
          return error;
        },
        // The lifetime recognizes settled server errors; other query failures may leave IO active.
        isUncertainSettledQueryError: () => true,
        isUncertainWorkError: () =>
          work !== undefined || (phase !== 'none' && phase !== 'committed' && phase !== 'rolled-back'),
      },
    ),
  ).catch((error: unknown) => {
    work?.fail(error);
    throw error;
  });
}

export type ExposureMutationContext = AccessContext & { actor: AccountActor };
export type ExposureMutation = {
  group: string;
  key: string;
  authorization: CommandAuthorization;
};
export type ExposureValue = { group: string; open: boolean; changed: boolean };

/** Exposure openings share the Global Context partition and its native receipt fence. */
export function createExposureCommands(config: { pool: Pool; clock: () => Date }) {
  async function change(
    context: ExposureMutationContext,
    operation: 'open' | 'close',
    input: ExposureMutation,
  ): Promise<CommandOutcome<ExposureValue>> {
    const { group, key, authorization } = input;
    const { actor } = context;
    if (
      context.pool !== config.pool ||
      !isExposureGroup(group) ||
      (operation === 'open' && requiresExplicitExposureGrant(group)) ||
      typeof key !== 'string' ||
      key.length < 1 ||
      key.length > 255 ||
      authorization.action !== `exposure:${operation}` ||
      authorization.resource.route !== GLOBAL_CONTEXT.route ||
      authorization.resource.id !== GLOBAL_CONTEXT.id
    )
      throw new Error('Exposure command denied');

    const basis = { actorAccountId: actor.accountId, clientId: actor.clientId, requestedBy: actor.requestedBy };
    const digest = createHash('sha256')
      .update(canonicalize([operation, group, basis])!, 'utf8')
      .digest();
    return runCommand(
      config.pool,
      {
        partition: partitionOf(GLOBAL_CONTEXT.route),
        ...principalCommandIdentity(actor),
        deadline: context.deadline,
        clock: config.clock,
        authorization,
        receipt: {
          kind: `access.exposure.${operation}`,
          key: `${GLOBAL_CONTEXT.route}:${key}`,
          digest,
        },
      },
      async (tx, { time, transactionId }) => {
        const at = authoritativeTimeValue(time);
        const row =
          operation === 'open'
            ? await openingOpen.run(tx, { group, at, transaction_id: transactionId })
            : await openingClose.run(tx, { group, at, transaction_id: transactionId });
        const changed = row?.changed === true;
        const value = { group, open: operation === 'open', changed };
        return {
          value,
          events: [
            {
              type: `com.rezics.access.exposure.${operation === 'open' ? 'opened' : 'closed'}.v1`,
              subject: GLOBAL_CONTEXT.id,
              data: value,
            },
          ],
        };
      },
    );
  }

  return {
    open: (context: ExposureMutationContext, input: ExposureMutation) => change(context, 'open', input),
    close: (context: ExposureMutationContext, input: ExposureMutation) => change(context, 'close', input),
  };
}
