import type { Pool, PoolClient } from 'pg';
import { withBoundedCommandConnection, withBoundedReadConnection } from '../database/pool.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import {
  isMainIdentity,
  isMainProposal,
  isMainTicket,
  type MainAuthority,
  type MainDecision,
  type MainIdentity,
  type MainTicket,
  type MainVote,
} from '../command/main-protocol.ts';
import { parseDelegationReference } from './delegation-read.ts';
import { AccessUnavailableError } from './unavailable.ts';
import home from './main-authority-home.sql';
import issuer from './main-authority-installation.sql';
import actor from './main-authority-actor.sql';
import assignment from './main-authority-delegation.sql';
import exposure from './main-authority-exposure.sql';
import insert from './main-decision-insert.sql';
import read from './main-decision-read.sql';
import acknowledge from './main-decision-delivered.sql';
import pending from './main-decision-pending.sql';

export async function verifyPlatformDecisions(pool: Pool, deadline: number) {
  const state = await withBoundedReadConnection(pool, deadline, (client) => pending.run(client, {}));
  if (!state?.issuer) throw new Error('Expected a durable writable Platform database');
  return state;
}

function unavailable(): never {
  throw new AccessUnavailableError('overloaded');
}

async function installationOf(client: PoolClient) {
  const row = await issuer.run(client, {});
  if (!row?.installation) unavailable();
  return row.installation;
}

function address(ticket: MainTicket) {
  if (!isMainTicket(ticket)) throw new TypeError('Invalid Main ticket');
  return { partition_no: ticket.partition, attempt_id: ticket.attemptId };
}

async function hold(client: PoolClient, partition: number) {
  const row = await home.run(client, { partition_no: partition });
  if (row?.writeState !== 'active') unavailable();
}

async function vote(client: PoolClient, identity: MainIdentity, progress: boolean): Promise<MainVote> {
  if (!isMainIdentity(identity)) return 'deny';
  const { accountId, requestedBy, authnEpoch, floor, expiresAt } = identity;
  const route = routeOf(accountId)!;
  const reference = requestedBy === null ? null : parseDelegationReference(requestedBy);
  if (requestedBy !== null && (!reference || progress)) return 'deny';
  const homes = new Set([partitionOf(route)]);
  if (progress) homes.add(0);
  if (reference) homes.add(partitionOf(routeOf(reference.principalId)!));
  for (const partition of [...homes].sort((a, b) => a - b)) await hold(client, partition);
  const row = await actor.run(client, { route, account_id: accountId });
  if (
    row?.kind !== 'actor' ||
    row.state !== 'active' ||
    row.fenced !== false ||
    row.operatorId !== null ||
    row.floor !== floor ||
    BigInt(authnEpoch) < BigInt(floor)
  )
    return 'deny';
  if (reference) {
    const grant = await assignment.run(client, {
      route: routeOf(reference.principalId)!,
      principal_id: reference.principalId,
      request_id: reference.requestId,
      actor_id: accountId,
    });
    if (grant?.kind !== 'actor' || grant.state !== 'active' || grant.fenced !== false) return 'deny';
  }
  if (progress && !(await exposure.run(client, { account_id: accountId }))?.allowed) return 'closed';
  return Date.now() < expiresAt ? 'allow' : 'deny';
}

async function prior(client: PoolClient, ticket: MainTicket): Promise<MainDecision | undefined> {
  const row = await read.run(client, address(ticket));
  if (!row) return;
  if (row.binding !== ticket.binding) unavailable();
  switch (row.outcome) {
    case 'commit':
    case 'cancel':
    case 'deny':
    case 'closed':
      return row.outcome;
    default:
      return unavailable();
  }
}

/** One Platform-only transaction. No Main checkout or RPC while holding any lock.
 * A recovery that finds no decision races a delayed original by inserting cancel
 * under the same unique key. A READ COMMITTED successor sees the actual winner. */
export function platformMainAuthority(pool: Pool): MainAuthority & { probe(deadline: number): Promise<string> } {
  function transact<T>(deadline: number, work: (client: PoolClient) => Promise<T>) {
    return withBoundedCommandConnection(pool, deadline, async (client) => {
      await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
      await client.query("SET LOCAL lock_timeout = '200ms'");
      await client.query("SET LOCAL statement_timeout = '2s'");
      await client.query('SET LOCAL synchronous_commit = on');
      const value = await work(client);
      const result = await client.query('COMMIT');
      if (result.command !== 'COMMIT') unavailable();
      return value;
    });
  }

  function decide(ticket: MainTicket, identity: MainIdentity | undefined, deadline: number) {
    return transact(deadline, async (client) => {
      // A missing decision is meaningful only inside the original issuer.
      // Check on the same connection before resolving an interrupted proposal.
      if ((await installationOf(client)) !== ticket.installation) unavailable();
      const existing = await prior(client, ticket);
      if (existing) return existing;
      const current = identity ? await vote(client, identity, true) : 'cancel';
      if (!identity) await hold(client, ticket.partition);
      await insert.run(client, {
        ...address(ticket),
        binding: ticket.binding,
        outcome: current === 'allow' ? 'commit' : current,
        pending_actor: current === 'allow' ? identity!.accountId : null,
      });
      return (await prior(client, ticket)) ?? unavailable();
    });
  }

  return {
    probe: (deadline) => withBoundedReadConnection(pool, deadline, installationOf),
    current: (identity, progress, deadline) =>
      transact(deadline, async (client) => ({
        installation: await installationOf(client),
        vote: await vote(client, identity, progress),
      })),
    decide(proposal, deadline) {
      if (!isMainProposal(proposal)) throw new TypeError('Invalid Main proposal');
      return decide(proposal.ticket, proposal.identity, deadline);
    },
    resolve: (ticket, deadline) => decide(ticket, undefined, deadline),
    delivered(ticket, deadline) {
      return transact(deadline, async (client) => {
        if ((await installationOf(client)) !== ticket.installation) unavailable();
        if ((await prior(client, ticket)) !== 'commit') unavailable();
        await hold(client, ticket.partition);
        await acknowledge.run(client, { ...address(ticket), binding: ticket.binding });
      });
    },
  };
}
