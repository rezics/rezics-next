import type { Pool, PoolClient } from 'pg';
import { DBOS } from '@dbos-inc/dbos-sdk';
import { Value } from 'typebox/value';
import { noEffect, runCommand } from '../command/command.ts';
import { recordLateErasureItem, resolveLateErasureItem, readErasureStatus } from './access-port.ts';
import { withConnection } from '../database/pool.ts';
import type { Effect } from '../events/effects.ts';
import { readPartition } from '../partition/partition.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { CONTENT_EVENTS } from './events.ts';
import { lockErasureFence } from './erasure-fence.ts';
import { eraseAccountModerationItem, type PartyKind } from './account-erasure-moderation.ts';
import { markAccountErasureFound } from './account-erasure-progress.ts';

export function partyRoute(id: string): number {
  const route = routeOf(id);
  if (route === null) throw new TypeError('Invalid party locator identity');
  return route;
}

/** A bounded internal storage command. The partition lock excludes movement/fencing;
 * the caller releases this transaction before accessing another partition.
 */
export async function partyPartition<T>(
  pool: Pool,
  route: number,
  command: (client: PoolClient) => Promise<T>,
): Promise<T> {
  return withConnection(pool, async (client) => {
    await client.query('BEGIN');
    try {
      await client.query('SELECT partition_no FROM core.partition WHERE partition_no=$1 FOR SHARE', [
        partitionOf(route),
      ]);
      const anchor = await readPartition(client, partitionOf(route));
      if (!anchor || anchor.writeState !== 'active') throw new Error('Content party partition is unavailable');
      const value = await command(client);
      await client.query('COMMIT');
      return value;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  });
}

const manuscriptDecisionType = 'com.rezics.content.manuscript.restricted.v1';
const decisionType = 'com.rezics.content.moderation.takedown.v1';
const revisionDecisionType = 'com.rezics.content.moderation.revision-restricted.v1';
const appealCreated = 'com.rezics.content.moderation.appeal-created.v1';
const appealResolved = 'com.rezics.content.moderation.appeal-resolved.v1';
const operationType = 'com.rezics.content.author-erasure.requested.v1';

/** Commit-event projection, like author_item: read the source, release it, then
 * write one exact locator in each distinct party's account partition. Redelivery
 * rereads the minimized source and cannot recreate an erased party link.
 */
export function createPartyLocatorEffect(pool: Pool): Effect {
  return {
    name: 'content_party_locator',
    types: [decisionType, revisionDecisionType, manuscriptDecisionType, operationType, appealCreated, appealResolved],
    async run(event) {
      if (
        (event.type !== decisionType &&
          event.type !== revisionDecisionType &&
          event.type !== manuscriptDecisionType &&
          event.type !== operationType &&
          event.type !== appealCreated &&
          event.type !== appealResolved) ||
        !Value.Check(CONTENT_EVENTS()[event.type], event.data)
      )
        throw new TypeError('Invalid party locator event');
      const data = event.data as Record<string, string>;
      const kind: PartyKind =
        event.type === appealCreated
          ? 'appellant'
          : event.type === appealResolved
            ? 'resolver'
            : event.type === operationType
              ? 'operation'
              : 'decision';
      const appeal = kind === 'appellant' || kind === 'resolver';
      const ownerRoute = partyRoute(
        (appeal ? data.appealId : kind === 'operation' ? data.operationId : data.targetId)!,
      );
      if (appeal && data.appealId !== event.subject) throw new TypeError('Invalid appeal locator subject');
      const source = /^urn:rezics:log:(\d+)\.([1-9][0-9]*)$/.exec(event.source);
      if (
        !source ||
        Number(source[1]) !== partitionOf(ownerRoute) ||
        !/^\d{19}$/.test(event.sequence) ||
        BigInt(event.sequence) < 1n
      )
        throw new TypeError('Invalid party locator source');
      const record = await partyPartition(pool, ownerRoute, async (client) => {
        const anchor = await readPartition(client, partitionOf(ownerRoute));
        if (
          Number(source[2]) > anchor!.epoch ||
          (Number(source[2]) === anchor!.epoch && BigInt(event.sequence) > anchor!.position)
        )
          throw new Error('Party locator source is unavailable');
        if (appeal) {
          const {
            rows: [row],
          } = await client.query<{ id: string; due: string; parties: (string | null)[] }>(
            kind === 'appellant'
              ? `SELECT appeal_id AS id, created_at::text AS due, ARRAY[appellant_account_id] AS parties
                   FROM content.moderation_appeal WHERE route=$1 AND appeal_id=$2`
              : `SELECT appeal_id AS id, resolved_at::text AS due, ARRAY[resolver_account_id] AS parties
                   FROM content.moderation_appeal WHERE route=$1 AND appeal_id=$2 AND outcome IS NOT NULL`,
            [ownerRoute, data.appealId],
          );
          if (!row) throw new Error('Appeal locator source is missing');
          return row;
        }
        if (kind === 'decision') {
          const {
            rows: [row],
          } = await client.query<{ id: string; due: string; parties: (string | null)[] }>(
            `SELECT decision_id AS id,(decided_at+interval '183 days')::text AS due, ARRAY[decider_account_id] AS parties
             FROM content.moderation_decision WHERE route=$1 AND target_kind=$2 AND target_id=$3 AND security_revision=$4`,
            [ownerRoute, data.targetKind, data.targetId, data.securityRevision],
          );
          if (!row) throw new Error('Party locator decision source is missing');
          return row;
        }
        const {
          rows: [row],
        } = await client.query<{ id: string; due: string; parties: (string | null)[] }>(
          `SELECT operation_id AS id,requested_at::text AS due,
           ARRAY[initiator_account_id,author_account_id,actor_account_id,original_operator_account_id,
             split_part(actor_requested_by,':',4)::uuid] AS parties
           FROM content.operation WHERE route=$1 AND operation_id=$2`,
          [ownerRoute, data.operationId],
        );
        if (!row) throw new Error('Party locator operation source is missing');
        return row;
      });
      const locator = `${kind}:${ownerRoute}:${record.id}`;
      const parties = new Set(record.parties.filter((id): id is string => id !== null));
      if (appeal) {
        const home = (event.data as { partyRoute: number }).partyRoute;
        if (!parties.size) {
          // A crash may follow the source commit but precede board cleanup or late
          // acknowledgement. Only an open obligation can resume that exact party.
          const pending = await partyPartition(pool, home, (client) =>
            client.query<{ account_id: string }>(
              `SELECT account_id FROM access.erasure_late_item WHERE route=$1 AND participant='content'
               AND locator=$2 AND resolved_at IS NULL LIMIT 2`,
              [home, locator],
            ),
          );
          if (pending.rows.length > 1) throw new Error('Ambiguous late appeal party');
          if (pending.rows[0]) parties.add(pending.rows[0].account_id);
        }
        for (const id of parties) if (partyRoute(id) !== home) throw new TypeError('Mismatched appeal party route');
      }
      for (const accountId of parties) {
        const accountRoute = partyRoute(accountId);
        const result = await runCommand(
          pool,
          { maintenance: true, partition: partitionOf(accountRoute) },
          async (tx) => {
            if (await lockErasureFence(tx, accountId)) {
              await recordLateErasureItem(tx, { accountId, participant: 'content', locator });
              await markAccountErasureFound(tx, accountId, 'content');
              return {
                value: true,
                events: [
                  {
                    type: 'com.rezics.access.account-updated.v1',
                    subject: accountId,
                    data: { accountId },
                  },
                ],
              };
            }
            await tx.query(
              `INSERT INTO content.party_locator(route,account_id,kind,due_at,owner_route,owner_id)
             VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING owner_id`,
              [accountRoute, accountId, kind, record.due, ownerRoute, record.id],
            );
            return noEffect(false);
          },
        );
        if (result.value) {
          const status = await readErasureStatus(pool, accountId);
          if (!status) throw new Error('Content late locator has no committed account erasure');
          for (;;) {
            const disposition = await eraseAccountModerationItem(
              { pool },
              accountId,
              {
                kind,
                dueAt: record.due,
                ownerRoute,
                ownerId: record.id,
              },
              new Date(status.at),
            );
            if (!disposition.pending) break;
            await DBOS.sleep(600_000);
          }
          await resolveLateErasureItem({ pool }, { accountId, participant: 'content', locator });
        }
      }
    },
  };
}
