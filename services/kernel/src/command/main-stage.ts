import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { AccessUnavailableError, GrantDeniedError } from '../access/contract/errors.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import type { AccountActor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import {
  mainAction,
  mainAuthority,
  mainIdentity,
  mainTicket,
  requireMainVote,
  isMainTicket,
  type MainConnection,
  type MainDecision,
  type MainIdentity,
  type MainTicket,
} from './main-protocol.ts';
import database from './main-database.sql';
import disclosure from './main-disclosure.sql';
import exclusion from './main-exclusion.sql';
import insert from './main-delivery-insert.sql';

export async function verifyMainDatabase(pool: Pool, deadline: number) {
  const state = await withBoundedReadConnection(pool, deadline, (client) => database.run(client, {}));
  if (!state?.installed || !state.durable || state.issuer || state.standby || !state.slots || state.slots > 256)
    throw new Error('Main requires its own durable writable database and 1..256 prepared transaction slots');
}

export function preparedName(ticket: MainTicket): string {
  if (!isMainTicket(ticket)) throw new TypeError('Invalid prepared Main ticket');
  return ['rzmain1', ticket.partition, ticket.attemptId, ticket.binding, ticket.installation].join(':');
}

export function preparedTicket(gid: string): MainTicket {
  const [, partition, attemptId, binding, installation] = gid.split(':');
  const ticket = { partition: Number(partition), attemptId, binding, installation };
  if (!isMainTicket(ticket) || preparedName(ticket) !== gid) throw new TypeError('Malformed Main transaction name');
  return ticket;
}

/** SQL transaction controls only accept a literal. This canonical ASCII name
 * contains no caller text, account IDs, key material or application values. */
export async function finishMainStage(client: PoolClient, ticket: MainTicket, decision: MainDecision) {
  if (decision !== 'commit' && decision !== 'deny' && decision !== 'closed' && decision !== 'cancel')
    throw new Error('Missing Main decision');
  const verb = decision === 'commit' ? 'COMMIT' : 'ROLLBACK';
  const result = await client.query(verb + " PREPARED '" + preparedName(ticket) + "'");
  if (result.command !== verb) throw new Error('Missing Main settlement confirmation');
}

/** Probe before opening a snapshot. Every prepared writer retains the exclusive
 * transaction lock across disconnects. A hash collision can only refuse a read. */
export async function checkMainRead(pool: Pool, actor: AccountActor, deadline: number, progress: boolean) {
  const authority = mainAuthority(pool);
  if (!authority) return;
  const { identity, installation } = mainIdentity(authority, actor);
  await assertMainReadable(pool, actor.accountId, deadline);
  const current = await authority.current(identity, progress, deadline);
  if (current.installation !== installation) throw new AccessUnavailableError('overloaded');
  requireMainVote(current.vote);
}

export async function assertMainReadable(pool: Pool, accountId: string, deadline: number) {
  const row = await withBoundedReadConnection(pool, deadline, (client) =>
    disclosure.run(client, { account_id: accountId }),
  );
  if (!row?.clear) throw new AccessUnavailableError('contention');
}

type Stage = { authority: MainConnection; identity: MainIdentity; installation: string; operation: string };

export async function beginMainStage(
  authority: MainConnection,
  client: PoolClient,
  actor: AccountActor | undefined,
  partition: number,
  operation: string | undefined,
  action: string | undefined,
): Promise<Stage> {
  if (
    !actor ||
    !operation ||
    !action ||
    !actor.scopes.includes(action) ||
    mainAction(operation) !== action ||
    actor.requestedBy !== null ||
    partitionOf(routeOf(actor.accountId)!) !== partition
  )
    throw new GrantDeniedError();
  const { identity, installation } = mainIdentity(authority, actor);
  const lock = await exclusion.run(client, { account_id: actor.accountId });
  if (!lock?.held) throw new AccessUnavailableError('contention');
  return { authority, identity, installation, operation };
}

export async function prepareMainStage(client: PoolClient, stage: Stage, transactionId: string, effects: unknown) {
  const digest = createHash('sha256').update(JSON.stringify(effects)).digest('base64url');
  const ticket = mainTicket(transactionId, stage.identity, stage.operation, digest, stage.installation);
  const values = nativeQueryValues(insert, {
    partition_no: ticket.partition,
    attempt_id: ticket.attemptId,
    binding: ticket.binding,
    installation: ticket.installation,
    recovery_binding: stage.authority.recoveryBinding,
  });
  if ((await client.query(insert.sql, values)).rowCount !== 1) throw new AccessUnavailableError('overloaded');
  await client.query('SET LOCAL synchronous_commit = on');
  const result = await client.query("PREPARE TRANSACTION '" + preparedName(ticket) + "'");
  if (result.command !== 'PREPARE') throw new Error('Missing durable Main preparation');
  return { ticket, identity: stage.identity, operation: stage.operation, effects: digest };
}

export function requireApplied(decision: MainDecision) {
  if (decision === 'cancel') throw new AccessUnavailableError('overloaded');
  if (decision !== 'commit') requireMainVote(decision);
}
