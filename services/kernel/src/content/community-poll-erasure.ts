import { nativeQueryValues } from '../database/native-source-query.ts';
import coverage from './account-erasure-coverage.sql';
import readLocators from './account-erasure-poll-page.sql';
import removeLocators from './account-erasure-poll-remove.sql';
import recoverPoll from './account-erasure-poll-recover.sql';
import { erasureEvent } from './account-erasure-event.ts';
import type { Pool } from 'pg';
import { Value } from 'typebox/value';
import { noEffect, runCommand, type CommandTransaction } from '../command/command.ts';
import { withConnection } from '../database/pool.ts';
import type { Effect } from '../events/effects.ts';
import { declareCommandHistory } from '../history/application/index.ts';
import { ACCOUNT_ROLE_BITS } from '../history/contract/index.ts';
import { readPartition } from '../partition/partition.ts';
import { PARTITIONS, ROUTES, partitionOf, routeOf } from '../route/route.ts';
import { recordLateErasureItem, resolveLateErasureItem } from './access-port.ts';
import { markAccountErasureFound } from './account-erasure-progress.ts';
import { eraseCommunityPollBallot } from './community-poll-store.ts';
import { lockErasureFence } from './erasure-fence.ts';
import { COMMUNITY_POLL_BALLOT_CHANGED, CONTENT_EVENTS, type ContentEventData } from './events.ts';

const pageSize = 50;
export const COMMUNITY_POLL_BALLOT_COMMAND = 'content.thread.community_poll.ballot';

function pollRoute(id: string): number {
  const route = routeOf(id);
  if (route === null) throw new TypeError('Invalid community poll ballot locator identity');
  return route;
}

/** Enroll exact private copies using the live attempt's Access identity binding. */
export async function declareCommunityPollBallotHistory(
  tx: CommandTransaction,
  accountId: string,
  changed: boolean,
): Promise<void> {
  const accounts = [{ accountId, accountRoute: pollRoute(accountId), roles: ACCOUNT_ROLE_BITS.voter }];
  await declareCommandHistory(tx, COMMUNITY_POLL_BALLOT_COMMAND, {
    response: { artifactType: 'command-receipt/v1', accounts },
    events: changed ? [{ artifactType: 'outbox-event/v1', accounts }] : [],
  });
}

/** Establish account-home custody before an authorized attempt can write in the poll home.
 * The poll command uses the same deadline, including after a serialization retry.
 */
export async function prepareCommunityPollBallotErasure(
  pool: Pool,
  accountId: string,
  threadId: string,
  deadline: number,
): Promise<boolean> {
  const route = pollRoute(accountId);
  pollRoute(threadId);
  const writeUntil = new Date(deadline).toISOString();
  const { value } = await runCommand(
    pool,
    { maintenance: true, partition: partitionOf(route), deadline },
    async (tx) => {
      if (await lockErasureFence(tx, accountId)) return noEffect(false);
      const { rows } = await tx.query<{ started: boolean }>(
        'SELECT EXISTS(SELECT 1 FROM access.erasure WHERE route=$1 AND account_id=$2) AS started',
        [route, accountId],
      );
      if (rows[0]?.started !== false) return noEffect(false);
      await tx.query(
        `INSERT INTO content.community_poll_ballot_locator(route,account_id,thread_id,write_until)
       VALUES ($1,$2,$3,$4)
       ON CONFLICT (route,account_id,thread_id) DO UPDATE SET write_until=EXCLUDED.write_until
       WHERE content.community_poll_ballot_locator.write_until IS NULL
         OR content.community_poll_ballot_locator.write_until < EXCLUDED.write_until`,
        [route, accountId, threadId, writeUntil],
      );
      return noEffect(true);
    },
  );
  return value;
}

async function erasePollCopy(pool: Pool, accountId: string, threadId: string): Promise<void> {
  const route = pollRoute(threadId);
  await runCommand(pool, { maintenance: true, partition: partitionOf(route) }, async (tx) => {
    await eraseCommunityPollBallot(tx, route, threadId, accountId);
    return noEffect(null);
  });
}

/** Delete each processed locator only after its native ballot and tally disposition commit. Once the
 * fence closes no new locator can enter the index, so a prefix seek resumes without a saved cursor.
 */
export async function eraseCommunityPollBallotsPage(pool: Pool, accountId: string) {
  const route = pollRoute(accountId);
  const partition = partitionOf(route);
  const address = { route, account_id: accountId };
  type Page = { ids: string[]; locators: boolean; more: boolean; delayMs: number };
  const { value } = await runCommand<Page | null>(pool, { maintenance: true, partition }, async (tx) => {
    if (!(await lockErasureFence(tx, accountId)))
      throw new Error('Community poll ballot erasure requires a closed fence');
    const { rows } = await tx.query<{ id: string; wait_ms: number }>(
      readLocators.sql,
      nativeQueryValues(readLocators, { ...address, limit: pageSize }),
    );
    if (rows.length) {
      const ids = rows.filter(({ wait_ms }) => wait_ms === 0).map(({ id }) => id);
      if (ids.length) await markAccountErasureFound(tx, accountId, 'content');
      const delayMs = ids.length ? 0 : Math.min(...rows.map(({ wait_ms }) => wait_ms));
      // Even a short locator page can precede unprojected ballots.
      return noEffect({ ids, locators: true, more: true, delayMs });
    }

    // Take the ballot snapshot after the placement lock. The command commit
    // fence still requires the account partition itself to be active.
    const {
      rows: [placement],
    } = await tx.query<{ ready: boolean }>(coverage.sql);
    if (!placement) return noEffect(null);
    const width = ROUTES / PARTITIONS;
    const {
      rows: [physical],
    } = await tx.query<{ ids: string[] }>(
      recoverPoll.sql,
      nativeQueryValues(recoverPoll, {
        ...address,
        limit: pageSize,
        first_route: placement.ready ? 0 : partition * width,
        end_route: placement.ready ? ROUTES : (partition + 1) * width,
      }),
    );
    if (!physical) return noEffect(null);
    const { ids } = physical;
    if (ids.length) await markAccountErasureFound(tx, accountId, 'content');
    const full = ids.length === pageSize;
    return noEffect({
      ids,
      locators: false,
      more: full || !placement.ready,
      delayMs: full || placement.ready ? 0 : 60_000,
    });
  });
  if (!value) return { more: true, delayMs: 60_000 };
  const { ids, locators, more, delayMs } = value;
  for (const id of ids) await erasePollCopy(pool, accountId, id);
  if (locators && ids.length) {
    await runCommand(pool, { maintenance: true, partition }, async (tx) => {
      await removeLocators.run(tx, { ...address, ids });
      return noEffect(null);
    });
  }
  return { more, delayMs };
}

export function createCommunityPollBallotLocatorEffect(pool: Pool): Effect {
  return {
    name: 'content_community_poll_ballot_locator',
    types: [COMMUNITY_POLL_BALLOT_CHANGED],
    async run(event) {
      if (event.type !== COMMUNITY_POLL_BALLOT_CHANGED || !Value.Check(CONTENT_EVENTS()[event.type], event.data))
        throw new TypeError('Invalid community poll ballot locator event');
      const { accountId, threadId } = event.data as ContentEventData<typeof COMMUNITY_POLL_BALLOT_CHANGED>;
      const sourceRoute = pollRoute(threadId);
      const sourcePartition = partitionOf(sourceRoute);
      const source = /^urn:rezics:log:(\d+)\.([1-9][0-9]*)$/.exec(event.source);
      const epoch = Number(source?.[2]);
      const position = /^\d{19}$/.test(event.sequence) ? BigInt(event.sequence) : 0n;
      if (
        !source ||
        Number(source[1]) !== sourcePartition ||
        !Number.isSafeInteger(epoch) ||
        epoch > 2147483647 ||
        position <= 0n ||
        position > 9223372036854775807n ||
        event.subject !== threadId
      )
        throw new TypeError('Invalid community poll ballot locator envelope');
      const present = await withConnection(pool, async (client) => {
        const anchor = await readPartition(client, sourcePartition);
        if (
          !anchor ||
          anchor.writeState === 'moved' ||
          epoch > anchor.epoch ||
          (epoch === anchor.epoch && position > anchor.position)
        )
          throw new Error('Community poll ballot locator source partition is unavailable');
        const { rows } = await client.query<{ found: boolean }>(
          `SELECT EXISTS(SELECT 1 FROM content.community_poll_ballot
                         WHERE route=$1 AND thread_id=$2 AND account_id=$3) AS found`,
          [sourceRoute, threadId, accountId],
        );
        return rows[0]?.found === true;
      });
      const route = pollRoute(accountId);
      const late = { accountId, participant: 'content', locator: `poll-ballot:${threadId}` } as const;
      const result = await runCommand(pool, { maintenance: true, partition: partitionOf(route) }, async (tx) => {
        if (!present) {
          const open = await tx.query(
            `SELECT FROM access.erasure_late_item i
             JOIN access.erasure e USING(route,account_id)
             JOIN content.account_erasure_progress p USING(route,account_id)
             WHERE i.route=$1 AND i.account_id=$2 AND i.participant='content' AND i.locator=$3
               AND i.resolved_at IS NULL AND p.erased_at=e.at AND e.version=1`,
            [route, accountId, late.locator],
          );
          return noEffect(open.rowCount === 1);
        }
        if (await lockErasureFence(tx, accountId)) {
          const { rows } = await tx.query<{ covered: boolean }>(
            `SELECT EXISTS(SELECT 1 FROM content.community_poll_ballot_locator
                           WHERE route=$1 AND account_id=$2 AND thread_id=$3) AS covered`,
            [route, accountId, threadId],
          );
          if (rows[0]?.covered) return noEffect(false);
          await recordLateErasureItem(tx, late);
          await markAccountErasureFound(tx, accountId, 'content');
          return {
            value: true,
            events: [erasureEvent()],
          };
        }
        await tx.query(
          `INSERT INTO content.community_poll_ballot_locator(route,account_id,thread_id)
           VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`,
          [route, accountId, threadId],
        );
        return noEffect(false);
      });
      if (!result.value) return;
      await erasePollCopy(pool, accountId, threadId);
      await resolveLateErasureItem({ pool }, late);
    },
  };
}
