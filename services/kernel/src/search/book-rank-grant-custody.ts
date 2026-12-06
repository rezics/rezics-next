import { createHash, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { withBoundedCommandConnection, withBoundedReadConnection } from '../database/pool.ts';
import type { BookRankGrant, BookRankReceiver, BookRankReceiverContext } from './book-rank-receiver.ts';
import type { DiscoveryTarget } from './account-discovery.ts';
import type { DiscoveryCandidateRegistration } from './discovery-candidate-coverage.ts';
import type { BookRankPublicationProof, ReserveBookRank } from './discovery-replacement.ts';
import { discoveryIndexName } from './indices.ts';
import { isAdmittedSearchPrefix } from './consumer-name.ts';
import { SECOND_SCOPE_PUBLIC_METADATA_KINDS } from './discovery-readiness.ts';
import { SearchUnavailableError } from './opensearch.ts';
import { insertWriterPublicationWitness } from './publication-admission.ts';

const grantColumns = `g.id,g.epoch::float8,g.physical_target AS index,g.index_uuid,g.allocation,
  g.boot,g.reader,g.cut,g.slots,g.active_limit AS active,g.expires::float8`;
type Scorer = NonNullable<Awaited<ReturnType<BookRankReceiver['capture']>>>;

// All fields used for issuing or rechecking the native grant come from this same row.
const rankPublication = `SELECT jsonb_build_object(
    'registration',v.registration,'definition',v.definition,'bootstrap',v.bootstrap,
    'release',v.release_digest,'head',v.release_head,'receipt',v.receiver_receipt,
    'writer',w.revision::text,'cut',r.cut
  ) AS binding, search.discovery_rank_rearm($1,$2,$3,$4) AS rearm
  FROM search.discovery_book_view v
  JOIN search.generation_publication_lock w ON w.physical_target=$1
  JOIN LATERAL (
    SELECT search.discovery_book_rank_copy_cut($1,$2) AS cut OFFSET 0
  ) r ON r.cut IS NOT NULL
  WHERE v.prefix||'discovery-g'||v.generation::text=$1 AND v.index_uuid=$2 AND v.incarnation=$3
    AND (r.cut->>'allocation')=v.incarnation::text`;

/** Use a ready receiver capture without waiting on receiver transport in the publication transaction. */
export function reserveBookRankGrant(
  scorer: Scorer,
  limit: Readonly<Pick<BookRankGrant, 'slots' | 'active' | 'expires'>>,
): ReserveBookRank<BookRankGrant> {
  return async (client, { target, named, published }) => {
    if (!target.uuid || !published.engine_checkpoint) return;
    const now = Date.now();
    if (!Number.isSafeInteger(limit.expires) || limit.expires <= now || limit.expires - now > 90_000) return;
    const index = discoveryIndexName(target.prefix, target.generation);
    if (scorer.index !== index || scorer.indexUuid !== target.uuid) return;
    // Rank qualification holds the exact physical publication lock. Ordinary
    // Discovery may never have needed a writer witness for this allocation.
    await client.query(insertWriterPublicationWitness, [index]);
    const {
      rows: [current],
    } = await client.query<{
      binding: {
        registration: string;
        definition: string;
        bootstrap: string;
        release: string;
        head: number;
        receipt: string;
      };
      rearm: object | null;
    }>(rankPublication, [index, target.uuid, target.incarnation, scorer.history]);
    const proof = current?.binding;
    if (
      !proof ||
      proof.registration !== named.registration ||
      proof.definition !== named.definition ||
      proof.bootstrap !== published.bootstrap ||
      proof.release !== published.release_digest ||
      proof.head !== published.release_head ||
      proof.receipt !== published.receiver_receipt
    )
      return;
    const checkpoint = published.engine_checkpoint;
    const wire = JSON.stringify({
      ...proof,
      checkpoint,
      scorerReceipt: scorer.receipt,
      scorerHistory: scorer.history,
      ...(scorer.lifetime && { scorerLifetime: scorer.lifetime }),
      rearm: current.rearm,
    });
    const cut = createHash('sha256').update(wire).digest('hex');
    try {
      const {
        rows: [grant],
      } = await client.query<BookRankGrant>(
        `INSERT INTO search.book_rank_grant AS g
          (id,physical_target,index_uuid,allocation,boot,reader,cut,publication,slots,active_limit,expires)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         ON CONFLICT DO NOTHING RETURNING ${grantColumns}`,
        [
          randomUUID(),
          index,
          target.uuid,
          target.incarnation,
          scorer.boot,
          scorer.reader,
          cut,
          wire,
          limit.slots,
          limit.active,
          limit.expires,
        ],
      );
      return grant;
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && (error.code === 'RX002' || error.code === '55P03'))
        throw new SearchUnavailableError('Book rank admission unavailable');
      throw error;
    }
  };
}

type PublishedRankGrant = BookRankGrant &
  Readonly<{
    state: 'reserved' | 'active' | 'fencing';
    matches: boolean;
    lifetimeMatches: boolean;
  }>;

/** Read the current durable pointer even when this worker did not publish it. */
export async function readPublishedBookRankCustody(
  pool: Pool,
  prefix: string,
  lifetime: string,
  context: BookRankReceiverContext,
): Promise<
  | {
      target: DiscoveryTarget;
      named: DiscoveryCandidateRegistration;
      grant: PublishedRankGrant | null;
      priorGrant: string | null;
      canIssue: boolean;
    }
  | undefined
> {
  return withBoundedReadConnection(
    pool,
    context.deadline,
    async (client) =>
      (
        await client.query<{
          target: DiscoveryTarget;
          named: DiscoveryCandidateRegistration;
          grant: PublishedRankGrant | null;
          priorGrant: string | null;
          canIssue: boolean;
        }>(
          `SELECT jsonb_build_object('prefix',v.prefix,'generation',v.generation,
             'uuid',v.index_uuid,'incarnation',v.incarnation) AS target,
             jsonb_build_object('registration',v.registration,'definition',v.definition,'consumer',r.consumer) AS named,
             row_to_json(owned) AS grant,
             CASE WHEN owned.id IS NULL THEN
               (SELECT CASE WHEN latest.state='retired'
                   AND (latest.physical_target,latest.index_uuid,latest.allocation)=
                     (v.prefix||'discovery-g'||v.generation::text,v.index_uuid,v.incarnation)
                 THEN latest.id END
                FROM search.book_rank_grant latest ORDER BY epoch DESC LIMIT 1)
             END AS "priorGrant",
             (a.erasure_revision=0 OR a.birth_tracking AND EXISTS (
               SELECT FROM search.discovery_rank_birth b
               JOIN dbos.workflow_writer_fence_domain f ON f.singleton
                 AND b.lineage=core.subject_retention_store_v1()||'/'||f.restore_generation::text
               WHERE (b.prefix,b.generation,b.allocation,b.erasure_revision)=
                 (v.prefix,v.generation,v.incarnation,a.erasure_revision)
                 AND b.index_uuid=v.index_uuid AND b.ready_witness IS NOT NULL
             )) AS "canIssue"
           FROM search.discovery_book_view v
           JOIN search.discovery_generation d USING(partition_no,prefix,generation,index_uuid,incarnation)
           JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(v.partition_no,v.registration)
             AND r.state='active' AND r.physical_target=v.prefix||'discovery-g'||v.generation::text
           JOIN search.book_rank_admission a ON a.singleton
           JOIN LATERAL (SELECT head,digest FROM semantic.definition_activation WHERE route=0 ORDER BY head DESC LIMIT 1)
             terms ON (terms.head,terms.digest)=(v.release_head,v.release_digest)
           LEFT JOIN LATERAL (
             SELECT ${grantColumns},g.state,(
               (g.index_uuid,g.allocation)=(v.index_uuid,v.incarnation) AND g.erasure_revision=a.erasure_revision
               AND g.expires>$2 AND g.publication->>'registration'=v.registration
               AND g.publication->>'definition'=v.definition::text AND g.publication->>'bootstrap'=v.bootstrap::text
               AND g.publication->>'receipt'=v.receiver_receipt AND g.publication->>'release'=v.release_digest
               AND g.publication->>'head'=v.release_head::text AND g.publication->>'writer'=w.revision::text
             ) IS TRUE AS matches,(g.publication->>'scorerLifetime'=$3) IS TRUE AS "lifetimeMatches"
             FROM search.book_rank_grant g
             LEFT JOIN search.generation_publication_lock w ON w.physical_target=g.physical_target
             WHERE g.state<>'retired' AND g.physical_target ~ ('^'||$1::text||'discovery-g[1-9][0-9]*$')
             ORDER BY g.epoch LIMIT 1
           ) owned ON true
           WHERE (v.partition_no,v.prefix)=(0,$1) AND d.state IN ('ready','active','retiring')
             AND NOT EXISTS (SELECT FROM unnest($4::text[]) AS required(owner)
               WHERE NOT EXISTS (SELECT FROM search.discovery_population p
                 WHERE (p.partition_no,p.prefix,p.generation,p.owner)=
                   (v.partition_no,v.prefix,v.generation,required.owner)))`,
          [prefix, Date.now(), lifetime, SECOND_SCOPE_PUBLIC_METADATA_KINDS],
        )
      ).rows[0],
    { deadlineError: () => new SearchUnavailableError() },
  );
}

function durableWrite<T>(
  pool: Pool,
  context: BookRankReceiverContext,
  write: (client: PoolClient) => Promise<T>,
): Promise<T> {
  return withBoundedCommandConnection(
    pool,
    context.deadline,
    async (client) => {
      await client.query('BEGIN');
      try {
        const value = await write(client);
        if ((await client.query('COMMIT')).command !== 'COMMIT') throw new SearchUnavailableError();
        return value;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    },
    { deadlineError: () => new SearchUnavailableError() },
  );
}

const currentGrant = `FROM search.book_rank_grant g
  JOIN search.book_rank_admission a ON a.singleton AND a.erasure_revision=g.erasure_revision
  JOIN search.discovery_book_view v ON (v.index_uuid,v.incarnation)=(g.index_uuid,g.allocation)
    AND v.prefix=regexp_replace(g.physical_target,'discovery-g[1-9][0-9]*$','')
    AND v.prefix||'discovery-g'||v.generation::text=g.physical_target
  JOIN search.generation_publication_lock w ON w.physical_target=g.physical_target
  JOIN LATERAL (SELECT head,digest FROM semantic.definition_activation WHERE route=0 ORDER BY head DESC LIMIT 1) active
    ON (active.head,active.digest)=(v.release_head,v.release_digest)
  WHERE (g.publication-ARRAY['checkpoint','scorerReceipt','scorerHistory','scorerLifetime','rearm'])=jsonb_build_object(
    'registration',v.registration,'definition',v.definition,'bootstrap',v.bootstrap,
    'release',v.release_digest,'head',v.release_head,'receipt',v.receiver_receipt,
    'writer',w.revision::text,'cut',search.discovery_book_rank_copy_cut(g.physical_target,g.index_uuid)
  ) AND (g.erasure_revision=0 OR g.publication->'rearm'=search.discovery_rank_rearm(
    g.physical_target,g.index_uuid,g.allocation,g.publication->>'scorerHistory'))
  `;
const retainedGrant = `${currentGrant}
  AND g.expires>$2 AND (g.id=$1::uuid OR ($1 IS NULL AND g.state='reserved'))`;

/** Opens an active grant in the same read-only snapshot as the visitor's named Source parent. */
export async function readActiveBookRankGrant(client: PoolClient, target: DiscoveryTarget, lifetime: string) {
  const {
    rows: [grant],
  } = await client.query<
    BookRankGrant & {
      erasureRevision: string;
      registration: string;
      definition: string;
    }
  >(
    `SELECT ${grantColumns},a.erasure_revision::text AS "erasureRevision",v.registration,v.definition
     ${currentGrant} AND g.state='active' AND g.expires>$4
       AND (g.physical_target,g.index_uuid,g.allocation)=($1,$2,$3::uuid)
       AND g.publication->>'scorerLifetime'=$5
       AND jsonb_typeof(g.publication->'cut')='object'
     ORDER BY g.epoch DESC LIMIT 1`,
    [discoveryIndexName(target.prefix, target.generation), target.uuid, target.incarnation, Date.now(), lifetime],
  );
  return grant;
}

/** A completed signed attempt can close after an ordinary grant rotation. */
export async function bookRankGrantCurrentForDisclosure(
  client: PoolClient,
  grant: Pick<BookRankGrant, 'id'>,
  erasureRevision: string,
) {
  const found = await client.query(
    `SELECT 1 ${currentGrant} AND g.id=$1::uuid AND g.expires>$2
       AND g.activation_receipt IS NOT NULL AND g.erasure_revision=$3`,
    [grant.id, Date.now(), erasureRevision],
  );
  return found.rowCount === 1;
}

/** Reuse the exact original certification while the live pointer, rank cut and history still agree. */
export async function readRetiredBookRankProof(
  client: PoolClient,
  target: DiscoveryTarget,
  id: string,
  history: string,
) {
  const {
    rows: [proof],
  } = await client.query<BookRankPublicationProof>(
    `SELECT v.registration,v.definition,v.bootstrap,v.release_head,v.release_digest,v.receiver_receipt,
       g.publication->>'checkpoint' AS engine_checkpoint,
       false AS can_replay,true AS retention_current
     ${currentGrant} AND g.id=$1::uuid AND g.state='retired'
       AND g.activation_receipt IS NOT NULL
       AND g.publication->>'scorerHistory'=$2 AND g.publication->>'checkpoint' IS NOT NULL
       AND (g.physical_target,g.index_uuid,g.allocation)=($3,$4,$5::uuid)
       AND jsonb_typeof(g.publication->'cut')='object'`,
    [id, history, discoveryIndexName(target.prefix, target.generation), target.uuid, target.incarnation],
  );
  return proof;
}

/** Retry the original reservation after an uncertain activation or publication commit response. */
export async function activateBookRankGrant(
  pool: Pool,
  receiver: Pick<BookRankReceiver, 'activate'>,
  id: string | undefined,
  context: BookRankReceiverContext,
): Promise<boolean> {
  const pending = await withBoundedReadConnection(
    pool,
    context.deadline,
    async (client) =>
      (
        await client.query<BookRankGrant & { state: 'reserved' | 'active' }>(
          `SELECT ${grantColumns},g.state ${retainedGrant}
           AND g.state IN ('reserved','active') ORDER BY g.epoch LIMIT 1`,
          [id ?? null, Date.now()],
        )
      ).rows[0],
    { deadlineError: () => new SearchUnavailableError() },
  );
  if (!pending) return false;
  if (pending.state === 'active') return true;
  const reply = await receiver.activate(pending, context);
  if (reply?.mode !== 'active') return false;
  return durableWrite(pool, context, async (client) => {
    const found = await client.query(
      `UPDATE search.book_rank_grant SET state='active',activation_receipt=$3
       WHERE id=(SELECT g.id ${retainedGrant} AND g.state='reserved' FOR SHARE OF a) AND state='reserved'`,
      [pending.id, Date.now(), JSON.stringify(reply)],
    );
    return found.rowCount === 1;
  });
}

/** Keep the exact grant until its receiver drains or its process termination is proved. */
export async function retireBookRankGrant(
  pool: Pool,
  receiver: Pick<BookRankReceiver, 'fence' | 'fenceTerminated'> | undefined,
  context: BookRankReceiverContext,
  selection?: string | Readonly<{ erasurePrefix: string }>,
): Promise<'clear' | 'pending' | 'retired'> {
  const grantId = typeof selection === 'string' ? selection : null;
  const erasurePrefix = typeof selection === 'object' ? selection.erasurePrefix : null;
  if (erasurePrefix !== null && !isAdmittedSearchPrefix(erasurePrefix)) throw new TypeError('Invalid Search prefix');
  const outstanding = await durableWrite(pool, context, async (client) => {
    const {
      rows: [grant],
    } = await client.query<BookRankGrant & { fence: string | null; capture: unknown }>(
      `SELECT ${grantColumns},g.fence,g.publication->'scorerReceipt' AS capture FROM search.book_rank_grant g
       JOIN search.book_rank_admission a ON a.singleton
       WHERE g.state<>'retired' AND ($2::uuid IS NULL OR g.id=$2::uuid)
         AND ($3::text IS NULL OR g.physical_target ~ ('^'||$3||'discovery-g[1-9][0-9]*$'))
         AND ($2::uuid IS NOT NULL OR g.erasure_revision<a.erasure_revision
           OR ($3::text IS NULL AND (g.expires<=$1 OR g.fence IS NOT NULL)))
       ORDER BY g.epoch LIMIT 1 FOR UPDATE OF g`,
      [Date.now(), grantId, erasurePrefix],
    );
    if (!grant) return;
    if (grant.fence) return { ...grant, fence: grant.fence };
    const fence = randomUUID();
    await client.query("UPDATE search.book_rank_grant SET state='fencing',fence=$2 WHERE id=$1", [grant.id, fence]);
    return { ...grant, fence };
  });
  if (!outstanding) return 'clear';
  const reply =
    (await receiver?.fence(outstanding, outstanding.fence, context)) ??
    (await receiver?.fenceTerminated(outstanding, outstanding.fence, outstanding.capture, context));
  if (reply?.mode !== 'drained') return 'pending';
  return durableWrite(pool, context, async (client) => {
    const stored = await client.query(
      `UPDATE search.book_rank_grant SET state='retired',drain_receipt=$3
       WHERE (id,fence,state)=($1,$2,'fencing') RETURNING id`,
      [outstanding.id, outstanding.fence, JSON.stringify(reply)],
    );
    return stored.rowCount === 1 ? 'retired' : 'pending';
  });
}
