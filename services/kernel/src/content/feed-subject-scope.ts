import { isDeepStrictEqual } from 'node:util';
import { withFeedReadConnection, type FeedReadClient } from './feed-read-connection.ts';
import { CommandUnavailableError } from '../access/unavailable.ts';
import { ProblemError } from '../http/problem-error.ts';
import { readPartition } from '../partition/partition.ts';
import type { Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { openFollowingRealm } from './feed-realm.ts';

type Dependencies = Parameters<typeof openFollowingRealm>[0];
type Client = FeedReadClient;
export type RealmSubjectObservation = Readonly<{
  realmId: string;
  headRevisionId: string;
  partitionEpoch: number;
  discoveryEpoch: string;
  publicationGeneration: string;
}>;
export type RealmSubjectPrefix = Readonly<{
  subjects: readonly Readonly<{ subjectId: string; publicationId: string }>[];
  coveredThrough: string | null;
  exhausted: boolean;
  /** Includes the unconsumed lookahead; reserve limit+1 before dispatch. */
  examined: number;
  observation: RealmSubjectObservation;
}>;
export type RealmSubjectPopulation = Awaited<ReturnType<typeof openRealmSubjectPopulation>>;

/** Original native membership scope, independent of returned Search hits.
 * This complete structural population is an input to the public catalogue Source
 * and the owner's eligible-progress intersection. It supplies neither Subject
 * disclosure nor public-catalogue/owner readiness on its own.
 */
export async function openRealmSubjectPopulation(
  deps: Dependencies,
  actor: Actor,
  realmId: string,
  deadline: number,
  expected?: RealmSubjectObservation,
) {
  expected = expected === undefined ? undefined : structuredClone(expected);
  const selected = await openFollowingRealm(deps, actor, realmId, deadline);
  const route = routeOf(realmId)!;
  const partitionNo = partitionOf(route);
  async function snapshot<T>(read: (client: Client, observation: RealmSubjectObservation) => Promise<T>) {
    return withFeedReadConnection(deps.pool, deadline, async (client) => {
      const partition = await readPartition(client, partitionNo);
      if (!partition) throw new CommandUnavailableError('contention', partitionNo);
      if (partition.writeState === 'moved') throw new CommandUnavailableError('moved', partitionNo, partition.movedTo);
      if (partition.writeState !== 'active') throw new CommandUnavailableError('fenced', partitionNo);
      const realm = (
        await client.query<
          Pick<RealmSubjectObservation, 'headRevisionId' | 'discoveryEpoch' | 'publicationGeneration'>
        >(
          `SELECT head_revision_id AS "headRevisionId", discovery_epoch::text AS "discoveryEpoch",
             publication_generation::text AS "publicationGeneration"
           FROM community.realm WHERE route=$1 AND realm_id=$2 AND state='active'`,
          [route, realmId],
        )
      ).rows[0];
      if (!realm || realm.headRevisionId !== selected.headRevisionId) throw new ProblemError('stale_cursor');
      const observation = Object.freeze({ realmId, partitionEpoch: partition.epoch, ...realm });
      return read(client, observation);
    });
  }
  const observation = await snapshot(async (_client, current) => current);
  if (expected !== undefined && !isDeepStrictEqual(expected, observation)) throw new ProblemError('stale_cursor');
  const requireCurrent = (current: RealmSubjectObservation) => {
    if (!isDeepStrictEqual(current, observation)) throw new ProblemError('stale_cursor');
  };
  async function finish() {
    await snapshot(async (_client, current) => requireCurrent(current));
    await selected.finish();
  }
  await finish();
  return Object.freeze({
    observation,
    async prefix(limit: number, after: string | null = null): Promise<RealmSubjectPrefix> {
      if (!Number.isInteger(limit) || limit < 1 || limit > 160 || (after !== null && routeOf(after) === null))
        throw new RangeError('Invalid Realm Subject prefix');
      const result = await snapshot(async (client, current) => {
        requireCurrent(current);
        const { rows } = await client.query<{ subjectId: string; publicationId: string }>(
          `SELECT subject_id AS "subjectId",publication_id AS "publicationId"
           FROM community.publication_head
           WHERE route=$1 AND realm_id=$2 AND verdict='adopt'
             AND ($3::uuid IS NULL OR subject_id>$3)
           ORDER BY subject_id LIMIT $4`,
          [route, realmId, after, limit + 1],
        );
        const subjects = rows.slice(0, limit).map((row) => Object.freeze(row));
        return Object.freeze({
          subjects: Object.freeze(subjects),
          coveredThrough: subjects.at(-1)?.subjectId ?? after,
          exhausted: rows.length <= limit,
          examined: rows.length,
          observation,
        });
      });
      await finish();
      return result;
    },
    async contains(subjectIds: readonly string[]): Promise<readonly boolean[]> {
      if (
        !Array.isArray(subjectIds) ||
        subjectIds.length > 160 ||
        subjectIds.some((subjectId) => typeof subjectId !== 'string' || routeOf(subjectId) === null)
      )
        throw new RangeError('Invalid Realm Subject membership batch');
      const ids = [...new Set(subjectIds)];
      const result = await snapshot(async (client, current) => {
        requireCurrent(current);
        if (ids.length === 0) return new Set<string>();
        const rows = await client.query<{ subjectId: string }>(
          `SELECT subject_id AS "subjectId"
            FROM community.publication_head
            WHERE route=$1 AND realm_id=$2 AND verdict='adopt' AND subject_id=ANY($3::uuid[])`,
          [route, realmId, ids],
        );
        const found = new Set<string>();
        for (const row of rows.rows) {
          if (!ids.includes(row.subjectId) || found.has(row.subjectId)) throw new ProblemError('stale_cursor');
          found.add(row.subjectId);
        }
        return found;
      });
      await finish();
      return Object.freeze(subjectIds.map((subjectId) => result.has(subjectId)));
    },
    finish,
  });
}
