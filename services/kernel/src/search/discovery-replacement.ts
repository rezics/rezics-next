import type { PoolClient } from 'pg';
import { type DiscoveryHomeRegistration, readDiscoveryCandidateCoverage } from './discovery-candidate-coverage.ts';
import type { DiscoveryGeneration } from './generations.ts';
import { discoveryAlias } from './indices.ts';
import { SearchUnavailableError } from './opensearch.ts';

type ReplacementCopy = Pick<DiscoveryGeneration, 'prefix' | 'generation' | 'uuid' | 'incarnation'>;
type ReplacementAttempt = {
  attempt: string;
  generation: number;
  index_uuid: string;
  incarnation: string;
  previous_generation: number;
  previous_uuid: string;
  previous_incarnation: string;
  has_coverage: boolean;
};

/** The older bounded publication owner uses the same Discovery alias lock. */
export async function lockDiscoveryReplacement(client: PoolClient, prefix: string) {
  const lock = await client.query<{ locked: boolean }>(
    'SELECT pg_try_advisory_xact_lock(hashtextextended($1,2)) AS locked',
    [discoveryAlias(prefix)],
  );
  if (!lock.rows[0]?.locked) throw new SearchUnavailableError('Discovery replacement owner is busy');
}

export async function readDiscoveryReplacement(client: PoolClient, prefix: string) {
  const { rows } = await client.query<ReplacementAttempt>(
    `SELECT attempt,generation::float8,index_uuid,incarnation,previous_generation::float8,previous_uuid,previous_incarnation,registration IS NOT NULL AS has_coverage
     FROM search.discovery_replacement WHERE prefix=$1`,
    [prefix],
  );
  return rows[0];
}

export function requireDiscoveryReplacement(
  attempt: ReplacementAttempt,
  target: ReplacementCopy,
  previous: ReplacementCopy | undefined,
) {
  if (
    !previous ||
    attempt.generation !== target.generation ||
    attempt.index_uuid !== target.uuid ||
    attempt.incarnation !== target.incarnation ||
    attempt.previous_generation !== previous.generation ||
    attempt.previous_uuid !== previous.uuid ||
    attempt.previous_incarnation !== previous.incarnation
  )
    throw new SearchUnavailableError('Discovery replacement copy changed under its retained attempt');
}

export async function requireUnclaimedDiscoveryPublication(client: PoolClient, prefix: string) {
  // The alternate native publication route may already have issued its own alias operation.
  if (
    (
      await client.query(
        `SELECT 1 FROM search.generation_publication
         WHERE partition_no=0 AND family='discovery' AND prefix=$1 AND phase='intent' LIMIT 1`,
        [prefix],
      )
    ).rowCount
  )
    throw new SearchUnavailableError('Discovery alias is held by a native publication');
}

/** The caller owns the alias transaction lock. Read and retain Source evidence in this exact reservation. */
export async function reserveDiscoveryReplacement(
  client: PoolClient,
  target: ReplacementCopy,
  previous: ReplacementCopy,
  previousAliasMatches: boolean,
  registration: DiscoveryHomeRegistration | undefined,
) {
  const retained = await readDiscoveryReplacement(client, target.prefix);
  if (retained) {
    requireDiscoveryReplacement(retained, target, previous);
    return { hasCoverage: retained.has_coverage };
  }
  await requireUnclaimedDiscoveryPublication(client, target.prefix);
  if (!previousAliasMatches || !target.uuid || !previous.uuid || target.generation <= previous.generation) return;
  const pair = await client.query(
    `SELECT generation FROM search.discovery_generation
     WHERE partition_no=0 AND prefix=$1 AND (
       (generation,index_uuid,incarnation,state)=($2,$3,$4::uuid,'ready') OR
       (generation,index_uuid,incarnation,state)=($5,$6,$7::uuid,'active')
     ) ORDER BY generation FOR UPDATE`,
    [
      target.prefix,
      target.generation,
      target.uuid,
      target.incarnation,
      previous.generation,
      previous.uuid,
      previous.incarnation,
    ],
  );
  if (pair.rowCount !== 2) throw new SearchUnavailableError('Discovery replacement pair changed');
  const proof = registration ? await readDiscoveryCandidateCoverage(client, target, registration) : undefined;
  await client.query(
    `INSERT INTO search.discovery_replacement
       (prefix,generation,index_uuid,incarnation,previous_generation,previous_uuid,previous_incarnation,
        registration,consumer,bootstrap,definition,release_digest,release_head,enrollment_root,receiver_generation)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
    [
      target.prefix,
      target.generation,
      target.uuid,
      target.incarnation,
      previous.generation,
      previous.uuid,
      previous.incarnation,
      proof?.registration ?? null,
      proof ? registration?.consumer : null,
      proof?.bootstrap ?? null,
      proof?.definition ?? null,
      proof?.release_digest ?? null,
      proof?.release_head ?? null,
      proof?.enrollment_root ?? null,
      proof?.receiver_generation ?? null,
    ],
  );
  return { hasCoverage: proof !== undefined };
}

export async function completeDiscoveryReplacement(client: PoolClient, prefix: string, attempt: string) {
  const deleted = await client.query('DELETE FROM search.discovery_replacement WHERE prefix=$1 AND attempt=$2', [
    prefix,
    attempt,
  ]);
  if (deleted.rowCount !== 1) throw new SearchUnavailableError('Discovery replacement ownership changed');
}
