import type { Pool, PoolClient } from 'pg';
import { hasQueryAccounting } from '../database/pool.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { authorizeObservedSubjectIdentity, type SubjectDetailIdentity } from './eligibility.ts';
import readIdentity from './read-subject-identity.sql';
import readHolder from './read-subject.sql';
import { currentReadSnapshot, withReadTransaction } from './read.ts';
import type { SubjectReadRow } from './subject-reading-application.ts';

const requests = `jsonb_to_recordset($1::jsonb) AS request(
  ordinal integer, route integer, subject_id uuid, partition_no integer, link_consumer text,
  observe_global_heads boolean, probe_global_properties boolean, public_detail boolean, include_term_sources boolean)`;

function perRequest(query: { sql: string; params: readonly string[] }) {
  return query.sql
    .trim()
    .replace(/;$/, '')
    .replace(/\$(\d+)\b/g, (_, index: string) => `request.${query.params[Number(index) - 1]}`);
}

const identities = `SELECT request.ordinal,identity.*
FROM ${requests} CROSS JOIN LATERAL (${perRequest(readIdentity)}) identity`;
export const subjectDetailHolderBatchSql = `SELECT request.ordinal,holder.*
FROM ${requests} CROSS JOIN LATERAL (${perRequest(readHolder)}) holder
ORDER BY request.ordinal,holder.slot_id,holder.log_seq`;

type Member = {
  subject: string;
  linkConsumer: string;
  deadline: number;
  authorize(client: PoolClient): Promise<boolean>;
  finish(client: PoolClient, identity: SubjectDetailIdentity, rows: SubjectReadRow[]): Promise<() => void>;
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

async function dispatch(pool: Pool, members: Member[]) {
  if (waiting.get(pool) !== members) return;
  waiting.delete(pool);
  const ready = members.filter((member) => member.deadline > Date.now());
  for (const member of members) if (!ready.includes(member)) member.fallback();
  // The first member funds the shared snapshot until it settles.
  if (ready.length < 2 || ready[0] !== members[0]) {
    for (const member of ready) member.fallback();
    return;
  }
  try {
    const deliver = await withReadTransaction(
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
          text: identities,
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
        const read = selected.length
          ? await client.query<SubjectReadRow & { ordinal: number }>({
              name: 'semantic_detail_primary_holders_v1',
              text: subjectDetailHolderBatchSql,
              values: [JSON.stringify(selected.map(({ ordinal }) => keys[ordinal]))],
            })
          : undefined;
        const terms = new Map<number, SubjectReadRow[]>();
        for (const { ordinal, ...row } of read?.rows ?? []) {
          const memberRows = terms.get(ordinal) ?? [];
          memberRows.push(row);
          terms.set(ordinal, memberRows);
        }
        return completeAll(
          authorized.map((entry) =>
            'identity' in entry
              ? entry.member.finish(client, entry.identity, terms.get(entry.ordinal) ?? [])
              : Promise.resolve(entry.deliver),
          ),
        );
      },
      Math.min(...ready.map(({ deadline }) => deadline)),
      { batchTransactionSetup: true },
    );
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
  read: (client: PoolClient, identity: SubjectDetailIdentity, rows: SubjectReadRow[]) => Promise<T>,
  waitForPrimary?: <Value>(wait: () => Promise<Value>) => Promise<Value>,
): Promise<T | null | undefined> | undefined {
  if (currentReadSnapshot(pool) || hasQueryAccounting(pool)) return;
  const result = Promise.withResolvers<T | null | undefined>();
  const member: Member = {
    subject,
    linkConsumer,
    deadline,
    authorize,
    async finish(client, identity, rows) {
      const value = await read(client, identity, rows);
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
  const members = group;
  const join = () => {
    if (waiting.get(pool) !== members) return Promise.resolve(undefined);
    members.push(member);
    if (members.length === width) void dispatch(pool, members);
    return result.promise;
  };
  return waitForPrimary && members.length ? waitForPrimary(join) : join();
}
