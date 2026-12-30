import type { StandardQueryV1 } from 'reylo';
import type { Pool } from 'pg';
import type { CommandTransaction } from '../../command/command.ts';
import { nativeQueryValues } from '../../database/native-source-query.ts';
import { withReadTransaction } from '../../access/read-snapshot.ts';
import { jsonArrayParameter } from '../../database/json.ts';
import { readPartition, readPartitions } from '../../partition/partition.ts';
import { ProblemError } from '../../http/problem-error.ts';
import { partitionOf } from '../../route/route.ts';
import { missing, route, type Policy, type Submission } from './model.ts';
import submission from './submission.sql';
import lock from './lock.sql';
import directory from './directory.sql';
import coverage from './coverage.sql';
import coLocated from './co-located.sql';

/** pg decodes time and JSON columns. Reylo owns the complete parameter codec. */
export function query<R extends Record<string, unknown>>(db: CommandTransaction) {
  return <I>(sql: StandardQueryV1<I, unknown, 'postgres'> & { sql: string }, input: NoInfer<I>) =>
    db.query<R>(sql.sql, nativeQueryValues(sql, input));
}

export function read<T>(pool: Pool, deadline: number, fn: (db: CommandTransaction) => Promise<T>) {
  return withReadTransaction(pool, fn, deadline);
}
function unavailable(): never {
  throw new ProblemError('partition_unavailable');
}

/** An absent custody row is conclusive only on a serving home. Resolve up to
 * twelve omitted packages together on the same snapshot as the candidates. */
export async function requireServingHomes(db: CommandTransaction, ids: readonly string[]) {
  if (ids.length > 12) throw new RangeError('Too many package lookups');
  if (!ids.length) return;
  const homes = new Set(ids.map((id) => partitionOf(route(id))));
  const found = await readPartitions(db, [...homes]);
  if (found.length !== homes.size || found.some((home) => home.writeState !== 'active' || home.movedTo !== null))
    unavailable();
}

export async function epoch(db: CommandTransaction, id: string) {
  const home = await readPartition(db, partitionOf(route(id)));
  if (!home || home.writeState !== 'active' || home.movedTo !== null) unavailable();
  return home.epoch;
}
export async function videoCoverage(db: CommandTransaction) {
  return (await query<{ generation: string }>(db)(coverage, {})).rows[0]?.generation ?? unavailable();
}

/** Foreign authority is read under a topology lock. The command still writes one home only. */
export async function requireVideoHomes(db: CommandTransaction, ownerId: string, subjectId: string) {
  const owner = partitionOf(route(ownerId));
  const subject = partitionOf(route(subjectId));
  if (owner !== subject && !(await query(db)(coLocated, { owner, subject })).rowCount) unavailable();
}

export type Custody = Omit<Submission, 'suspended'>;
type Directory = Policy & { id: string; changes: number; suspended: boolean; updated_at: Date | null };

export function directoryKeys(items: readonly Pick<Submission, 'subject_id' | 'id'>[]) {
  if (items.length > 12) throw new RangeError('Too many package lookups');
  return jsonArrayParameter(
    items.flatMap(({ id, subject_id }) =>
      subject_id ? [{ subject_id, id, home: partitionOf(route(subject_id)) }] : [],
    ),
  );
}

/** One read per row kind on its own routed keys. No custody row joins a foreign work. */
export async function readDirectory(db: CommandTransaction, items: readonly Pick<Submission, 'subject_id' | 'id'>[]) {
  const rows = (await query<Directory>(db)(directory, { targets: directoryKeys(items) })).rows;
  if (rows.length !== items.length) unavailable();
  return new Map(rows.map((row) => [row.id, row]));
}
export async function selectedSubmissions(
  db: CommandTransaction,
  rows: readonly Custody[],
): Promise<(Submission & Policy)[]> {
  const entries = rows.filter((s) => s.state === 'ready' && s.subject_id);
  const directory = entries.length ? await readDirectory(db, entries) : new Map<string, Directory>();
  return rows.map((s) => {
    const attached = directory.get(s.id);
    return {
      ...s,
      // Both counters only increase. A stale edit cannot silently cross a release decision.
      revision: s.revision + (attached?.changes ?? 0),
      updated_at: attached?.updated_at && attached.updated_at > s.updated_at ? attached.updated_at : s.updated_at,
      suspended: attached?.suspended ?? false,
      work_suspended: attached?.work_suspended ?? false,
      work_revision: attached?.work_revision ?? 0,
    };
  });
}

/** Background jobs and account erasure need custody alone, even during a move. */
export async function getCustody(db: CommandTransaction, id: string, forUpdate = false): Promise<Submission> {
  const statement = forUpdate ? lock : submission;
  const row = (await query<Custody>(db)(statement, { id, route: route(id) })).rows[0];
  if (!row) {
    if (!forUpdate) await epoch(db, id);
    missing();
  }
  return { ...row, suspended: false };
}

export async function getSubmission(db: CommandTransaction, id: string, forUpdate = false) {
  const s = await getCustody(db, id, forUpdate);
  if (s.deleted_at) missing();
  if (forUpdate && s.state === 'ready' && s.subject_id) await requireVideoHomes(db, id, s.subject_id);
  return (await selectedSubmissions(db, [s]))[0]!;
}
