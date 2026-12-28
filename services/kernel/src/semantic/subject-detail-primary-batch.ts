import { memoizedValue } from '../memoized.ts';
import { correlateSql } from '../database/pg-parameters.ts';
import type { Pool, PoolClient } from 'pg';
import { takeBookDetailCheck } from '../access/subject-detail-permission-clock.ts';
import { hasQueryAccounting } from '../database/pool.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { authorizeObservedSubjectIdentity, type SubjectDetailIdentity } from './eligibility.ts';
import readIdentity from './read-subject-identity.sql';
import { publicBookHolders } from './current-relations.ts';
import { currentReadSnapshot, withBookDetailObservation, withReadTransaction } from './read.ts';
import { batchGlobalPropertySlotViews, type GlobalPropertySlotReader } from './slots.ts';
import type { SubjectReadRow } from './subject-reading-application.ts';

const requests = `jsonb_to_recordset($1::jsonb) AS request(
  ordinal integer, route integer, subject_id uuid, partition_no integer, link_consumer text,
  observe_global_heads boolean, probe_global_properties boolean, public_detail boolean, include_term_sources boolean)`;

function identities() {
  return memoizedValue(identities, () => {
    const identityForRequest = correlateSql(readIdentity, {
      route: 'request.route',
      subject_id: 'request.subject_id',
      partition_no: 'request.partition_no',
      link_consumer: 'request.link_consumer',
      observe_global_heads: 'request.observe_global_heads',
    });
    return `SELECT request.ordinal,identity.*
FROM ${requests} CROSS JOIN LATERAL (${identityForRequest}) identity`;
  });
}

export const subjectDetailHolderBatchSql = publicBookHolders.sql;
export const subjectDetailSingleHolderSql = publicBookHolders.singleSql;

type Read<T> = (
  client: PoolClient,
  identity: SubjectDetailIdentity,
  rows: SubjectReadRow[],
  readScalars?: GlobalPropertySlotReader,
) => Promise<T>;

type Member = {
  subject: string;
  linkConsumer: string;
  deadline: number;
  authorize(client: PoolClient): Promise<boolean>;
  finish: Read<() => void>;
  missing(): void;
  fallback(): void;
};
type Prepared = { identity: SubjectDetailIdentity; ordinal: number; member: Member } | { deliver(): void };

const waiting = new WeakMap<Pool, Member[]>();
const width = 4;

async function completeAll<T>(operations: Promise<T>[]) {
  const outcomes = await Promise.allSettled(operations);
  return outcomes.map((outcome) => {
    if (outcome.status === 'rejected') throw outcome.reason;
    return outcome.value;
  });
}

/** One live observation for already prepared Books. Each original must still consume
 * its own permission check. Any further read reopens the ordinary snapshot. */
async function observeBooks(pool: Pool, ready: Member[], deadline: number) {
  const checks = ready.map((m) => takeBookDetailCheck(m.authorize, pool, m.subject));
  if (checks.some((check) => !check)) return;
  return withBookDetailObservation(
    pool,
    async (client) => {
      const packets = await publicBookHolders.observe(client, ready);
      if (!packets?.size) return;
      // A checkout admits one live Access origin at a time. Close it before
      // binding the next request. No member can issue a second SQL statement.
      const deliveries: (() => void)[] = [];
      for (const [ordinal, member] of ready.entries()) {
        const packet = packets.get(ordinal);
        if (!packet) {
          deliveries.push(member.fallback);
          continue;
        }
        const { identity, checkedAt, terms } = packet;
        const allowed = await authorizeObservedSubjectIdentity(pool, client, member.subject, identity, () =>
          checks[ordinal]!(client, checkedAt),
        );
        deliveries.push(allowed ? await member.finish(client, identity, terms) : member.missing);
      }
      return deliveries;
    },
    deadline,
    async () => undefined,
  );
}

async function dispatch(pool: Pool, members: Member[]) {
  if (waiting.get(pool) !== members) return;
  waiting.delete(pool);
  const ready = members.filter((member) => member.deadline > Date.now());
  for (const member of members) if (!ready.includes(member)) member.fallback();
  if (ready.length < 2) {
    ready[0]?.fallback();
    return;
  }
  try {
    const deadline = Math.min(...ready.map(({ deadline }) => deadline));
    const deliver =
      (await observeBooks(pool, ready, deadline)) ??
      (await withReadTransaction(
        pool,
        async (client) => {
          const keys = ready.map(({ subject, linkConsumer }, ordinal) => {
            const route = routeOf(subject)!;
            return {
              ordinal,
              route,
              subject_id: subject,
              partition_no: partitionOf(route),
              link_consumer: linkConsumer,
              observe_global_heads: true,
              probe_global_properties: true,
              public_detail: true,
              include_term_sources: true,
            };
          });
          const observed = await client.query<SubjectDetailIdentity & { ordinal: number }>({
            name: 'semantic_detail_primary_identities_v1',
            text: identities(),
            values: [JSON.stringify(keys)],
          });
          const byOrdinal = new Map(observed.rows.map(({ ordinal, ...value }) => [ordinal, value]));
          const authorized = await completeAll(
            ready.map(async (member, ordinal): Promise<Prepared> => {
              const identity = byOrdinal.get(ordinal);
              if (!identity || identity.visibility !== 'visible') return { deliver: member.missing };
              if (!identity.anchorLinksCovered || identity.redirect) return { deliver: member.fallback };
              const allowed = await authorizeObservedSubjectIdentity(
                pool,
                client,
                member.subject,
                identity,
                member.authorize,
              );
              return allowed ? { identity, ordinal, member } : { deliver: member.missing };
            }),
          );
          const selected = authorized.flatMap((entry) => ('identity' in entry ? [entry] : []));
          const terms = await publicBookHolders.load(
            client,
            selected.map(({ ordinal }) => keys[ordinal]!),
          );
          const readScalars = batchGlobalPropertySlotViews(client, selected.length);
          return completeAll(
            authorized.map((entry) =>
              'identity' in entry
                ? entry.member.finish(client, entry.identity, terms.get(entry.ordinal) ?? [], readScalars)
                : Promise.resolve(entry.deliver),
            ),
          );
        },
        deadline,
        { batchTransactionSetup: true },
      ));
    for (const settle of deliver) settle();
  } catch {
    // The shared work is read-only. The ordinary path keeps each original's failure and deadline.
    for (const member of ready) member.fallback();
  }
}

/** Enroll ready originals for one event-loop turn before opening a fresh holder snapshot. */
export function readCoveredSubjectPrimary<T>(
  pool: Pool,
  subject: string,
  linkConsumer: string,
  deadline: number,
  authorize: (client: PoolClient) => Promise<boolean>,
  read: Read<T>,
): Promise<T | null | undefined> | undefined {
  if (currentReadSnapshot(pool) || hasQueryAccounting(pool)) return;
  const result = Promise.withResolvers<T | null | undefined>();
  const member: Member = {
    subject,
    linkConsumer,
    deadline,
    authorize,
    async finish(client, identity, rows, readScalars) {
      const value = await read(client, identity, rows, readScalars);
      return () => result.resolve(value);
    },
    missing: () => result.resolve(null),
    fallback: () => result.resolve(undefined),
  };
  let group = waiting.get(pool);
  if (!group) {
    group = [];
    waiting.set(pool, group);
    setImmediate(dispatch, pool, group);
  }
  group.push(member);
  if (group.length === width) void dispatch(pool, group);
  return result.promise;
}
