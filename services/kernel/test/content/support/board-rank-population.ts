import { expect } from 'bun:test';
import { GLOBAL_CONTEXT } from '../../../src/semantic/definitions.ts';
import { newId, partitionOf } from '../../../src/route/route.ts';
import type { GrowthDatabase } from '../../support/growth.ts';
import { seedDiscussionPlaces } from './discussion-place-seed.ts';

export const sourceRoute = 0x1234;
export const boardRoute = 0x5678;
const staleAt = '2000-01-01T00:00:00.000Z';
const nativeChunk = 4096;

export async function seedRefreshPopulation(
  target: GrowthDatabase,
  baseAt: Date,
  count: number,
  due = 0,
  creator = newId(boardRoute),
) {
  const createdAt = new Date(baseAt.getTime() - 2 * 60 * 60_000).toISOString();
  const future = new Date(baseAt.getTime() + 60 * 60_000).toISOString();
  // Give each candidate a distinct Realm, policy and reaction total. Retain only one chunk at a time.
  for (let from = 0; from < count; from += nativeChunk) {
    const policies = Array.from({ length: Math.min(nativeChunk, count - from) }, () => newId(boardRoute));
    await seedDiscussionPlaces(target.admin, creator, policies);
    const inserted = await target.admin.query(
      `WITH candidates AS (
         INSERT INTO content.publication_policy_thread
           (route,board_id,thread_id,created_at,last_activity_at,score,active_rank,hot_rank,rank_refreshed_at,
            source_epoch,source_position)
         SELECT $1,board_id,thread_id,$2,$2,0,1,1,
                CASE WHEN $3::bigint + ordinal <= $4 THEN $5::timestamptz ELSE $6::timestamptz END,
                1,$3::bigint + ordinal
         FROM unnest($7::uuid[], $8::uuid[]) WITH ORDINALITY AS input(board_id,thread_id,ordinal)
         RETURNING thread_id,source_position
       )
       INSERT INTO content.reaction_total(route,target_id,kind,count,source_epoch,source_position)
       SELECT $9,thread_id,'upvote',2,1,source_position FROM candidates`,
      [
        boardRoute,
        createdAt,
        from,
        due,
        staleAt,
        future,
        policies,
        policies.map(() => newId(sourceRoute)),
        sourceRoute,
      ],
    );
    expect(inserted.rowCount).toBe(policies.length);
  }
}

/** Bulk initialization is confined to fresh distractors in this check's disposable database.
 * Every due candidate still goes through normal owner triggers on the ordinary connections. */
export async function growFreshRanks(
  target: GrowthDatabase,
  clone: string,
  baseAt: Date,
  count: number,
  deadline: number,
) {
  function withinBudget() {
    if (performance.now() >= deadline) throw new Error('Board rank growth population exceeded its time limit');
  }
  withinBudget();
  const page = 32;
  const home = partitionOf(boardRoute);
  const creator = newId(boardRoute);
  const created = new Date(baseAt.getTime() - 2 * 60 * 60_000).toISOString();
  const future = new Date(baseAt.getTime() + 60 * 60_000).toISOString();
  if (
    !/^board_rank_growth_[a-f0-9]{32}$/.test(clone) ||
    !Number.isSafeInteger(count) ||
    count < page * 3 ||
    count % page
  )
    throw new Error('Invalid private board rank growth range');
  const fields = ['population', 'required', 'pending', 'cut', 'directory'] as const;
  type Counters = Record<(typeof fields)[number] | 'census' | 'authority' | 'witnessed', number> & {
    readiness: string | null;
    visibility: string;
  };
  const counters = async () => {
    const result = await target.admin.query<Counters>(
      `SELECT p.population::int,c.required::int,c.pending::int,c.cut::int,c.witnessed::int,
              a.epoch::int AS authority,m.generation::int AS directory,v.epoch AS visibility,
              COALESCE((SELECT revision FROM content.review_census_source_frontier WHERE route=$1*16),0)::int AS census,
              (SELECT transaction_id::text FROM community.realm_discovery_readiness_change
               WHERE partition_no=$1 AND authority=1) AS readiness
       FROM community.realm_discovery_population p
       JOIN community.realm_discovery_tuple_capability c USING(partition_no)
       JOIN core.publication_authority_epoch a ON a.home_no=p.partition_no
       CROSS JOIN content.moderation_directory_install m
       CROSS JOIN community.realm_visibility_epoch v
       WHERE p.partition_no=$1 AND m.singleton AND v.singleton AND current_database()=$2
         AND current_setting('session_replication_role')='origin'`,
      [home, clone],
    );
    if (result.rowCount !== 1) throw new Error('Missing private rank fixture counters');
    return result.rows[0]!;
  };
  // Keep an ordinary owner-written slice in every scale. Its effects count toward the same population.
  const before = await counters();
  await seedRefreshPopulation(target, baseAt, page, 0, creator);
  const reference = await counters();
  for (const name of fields) expect(reference[name] - before[name], name).toBe(page);
  expect(reference.authority - before.authority).toBe(1);
  const censusDelta = reference.census - before.census;
  expect([0, page]).toContain(censusDelta);
  const remaining = count - page;
  withinBudget();

  const id = (route: number) =>
    `overlay(uuidv7()::text placing '${route.toString(16).padStart(4, '0')}' from 25 for 4)::uuid`;
  // The page is connection-local. Every destination reads the exact same freshly generated identity tuple.
  // Each transaction writes 32 staging rows and 32 x 12 durable payload rows, below the 500-row bound.
  const bodies = [
    `INSERT INTO community.realm(route,realm_id,state,visibility,context_id,head_revision_id,created_at,creator,discovery_epoch_started_at)
     SELECT ${boardRoute},realm,'active','public','${GLOBAL_CONTEXT}',head,transaction_timestamp(),'${creator}',transaction_timestamp()
     FROM pg_temp.rank_ids`,
    `INSERT INTO community.realm_revision(route,realm_id,revision_id,title,summary,visibility,context_id,created_at,author)
     SELECT ${boardRoute},realm,head,'Discussion Realm','','public','${GLOBAL_CONTEXT}',transaction_timestamp(),'${creator}'
     FROM pg_temp.rank_ids`,
    `INSERT INTO content.publication_policy(route,board_id,realm_id,title,visibility,security_revision,recorded_transaction_id)
     SELECT ${boardRoute},board,realm,'Discussion','published',1,board FROM pg_temp.rank_ids`,
    `INSERT INTO content.publication_policy_thread
       (route,board_id,thread_id,created_at,last_activity_at,score,active_rank,hot_rank,rank_refreshed_at,source_epoch,source_position)
     SELECT ${boardRoute},board,thread,'${created}','${created}',0,1,1,'${future}',1,pos FROM pg_temp.rank_ids`,
    `INSERT INTO content.reaction_total(route,target_id,kind,count,source_epoch,source_position)
     SELECT ${sourceRoute},thread,'upvote',2,1,pos FROM pg_temp.rank_ids`,
    `INSERT INTO community.realm_member_count(route,realm_id,frontier,initialized,horizon)
     SELECT ${boardRoute},realm,0,true,transaction_timestamp() FROM pg_temp.rank_ids`,
    `INSERT INTO library.follow_count_total(route,target_type,target_id)
     SELECT ${boardRoute},'realm',realm FROM pg_temp.rank_ids`,
    `INSERT INTO community.realm_discovery_tuple_witness(route,realm_id,realm_revision,state)
     SELECT ${boardRoute},realm,head,'unavailable' FROM pg_temp.rank_ids`,
    `INSERT INTO content.moderation_directory_reference(route,board_id,realm_id)
     SELECT ${boardRoute},board,realm FROM pg_temp.rank_ids`,
    `INSERT INTO community.realm_discovery_dependency(dependency,route,realm_id)
     SELECT dependency,${boardRoute},realm FROM pg_temp.rank_ids CROSS JOIN (VALUES
       ('{"kind":"exposure","group":"search"}'::jsonb),
       ('{"kind":"exposure","group":"search_advanced"}'::jsonb),
       ('{"kind":"context","id":"${GLOBAL_CONTEXT}"}'::jsonb)
     ) d(dependency)`,
  ];
  const load = bodies.map((_, i) => `EXECUTE rank_insert_${i};`).join('\n');
  let failed = false;
  let total = page;
  async function loadPages(worker: number) {
    const client = await target.admin.connect();
    try {
      const admitted = await client.query(
        `SELECT 1 WHERE current_database()=$1 AND current_setting('session_replication_role')='origin'`,
        [clone],
      );
      if (admitted.rowCount !== 1) throw new Error('Unexpected rank fixture database');
      // The ten set inserts replace per-identity Realm, directory and census triggers on this
      // private connection. Keep CHECK constraints and indexes live, verify the resulting links and retire
      // the connection even on failure. No application or subsequent seed can borrow its settings.
      await client.query('SET session_replication_role=replica');
      await client.query(`CREATE TEMP TABLE rank_ids AS
          SELECT n,NULL::uuid AS realm,NULL::uuid AS head,NULL::uuid AS board,NULL::uuid AS thread,NULL::bigint AS pos
          FROM generate_series(1,${page}) n;
        PREPARE rank_page(integer) AS UPDATE pg_temp.rank_ids SET
          realm=${id(boardRoute)},head=${id(boardRoute)},board=${id(boardRoute)},thread=${id(sourceRoute)},pos=$1+n;
        ${bodies.map((sql, i) => `PREPARE rank_insert_${i} AS ${sql};`).join('\n')}`);
      let written = 0;
      for (let from = (worker + 1) * page; from < count && !failed; from += page * 2) {
        withinBudget();
        // Simple query keeps all command tags, so the harness sees every top-level write and the full row counts.
        const result = await client.query(`BEGIN;EXECUTE rank_page(${from});${load}COMMIT;`);
        if (!Array.isArray(result) || result.length !== bodies.length + 3 || result.at(-1)?.command !== 'COMMIT')
          throw new Error('Missing committed fixture commands');
        for (let n = 0; n <= bodies.length; n++) {
          const receipt = result[n + 1];
          if (
            receipt?.command !== (n === 0 ? 'UPDATE' : 'INSERT') ||
            receipt.rowCount !== (n === bodies.length ? page * 3 : page)
          )
            throw new Error(`Mismatched rank payload count at command ${n}`);
        }
        if (written === 0 || from + page * 2 >= count) {
          // Check all keys from the first and last page of each lane against persisted owner rows.
          if (!written) await client.query('ANALYZE pg_temp.rank_ids');
          const joined = await client.query(`SELECT count(*)::int AS matches
            FROM pg_temp.rank_ids i
            JOIN community.realm r ON r.route=${boardRoute} AND r.realm_id=i.realm AND r.head_revision_id=i.head
            JOIN community.realm_revision h ON h.route=r.route AND h.realm_id=i.realm AND h.revision_id=i.head
            JOIN content.publication_policy p ON p.route=r.route AND p.realm_id=i.realm AND p.board_id=i.board
            JOIN content.publication_policy_thread t ON t.route=r.route AND t.board_id=i.board AND t.thread_id=i.thread
            JOIN content.reaction_total a ON a.route=${sourceRoute} AND a.target_id=i.thread AND a.kind='upvote'
            JOIN community.realm_member_count m ON m.route=r.route AND m.realm_id=i.realm
            JOIN library.follow_count_total f ON f.route=r.route AND f.target_type='realm' AND f.target_id=i.realm
            JOIN community.realm_discovery_tuple_witness w ON w.route=r.route AND w.realm_id=i.realm AND w.realm_revision=i.head
            JOIN content.moderation_directory_reference d ON d.route=r.route AND d.board_id=i.board AND d.realm_id=i.realm
            WHERE r.discovery_epoch_started_at=r.created_at AND m.horizon=r.created_at AND m.initialized AND w.state='unavailable'
              AND t.rank_refreshed_at='${future}' AND t.source_position=i.pos AND a.source_position=i.pos AND a.count=2
              AND (SELECT count(*) FROM community.realm_discovery_dependency e
                   WHERE e.route=r.route AND e.realm_id=i.realm AND e.dependency IN (
                     '{"kind":"exposure","group":"search"}'::jsonb,
                     '{"kind":"exposure","group":"search_advanced"}'::jsonb,
                     jsonb_build_object('kind','context','id',r.context_id)))=3`);
          if (joined.rows[0]?.matches !== page) throw new Error('Broken rank fixture identity linkage');
        }
        written += page;
        total += page;
      }
    } finally {
      client.release(true);
    }
  }
  const results = await Promise.allSettled(
    [0, 1].map(async (worker) => {
      try {
        await loadPages(worker);
      } catch (error) {
        failed = true;
        throw error;
      }
    }),
  );
  for (const result of results) if (result.status === 'rejected') throw result.reason;
  expect(total).toBe(count);

  // Only the private clone is open. Rebuild the shared effects before the stock settle and normal warm-ups.
  // The original loader committed a single authority change for each 4096-ordinal transaction.
  withinBudget();
  const chunks = Math.ceil(count / nativeChunk);
  for (let chunk = 1; chunk < chunks; chunk++) {
    withinBudget();
    await target.admin.query('SELECT core.bump_publication_authority($1)', [home]);
  }
  const updates = [
    `UPDATE community.realm_discovery_population SET population=population+$2 WHERE partition_no=$1`,
    `UPDATE community.realm_discovery_tuple_capability
       SET required=required+$2,pending=pending+$2,cut=cut+$2 WHERE partition_no=$1`,
  ];
  if (censusDelta === page)
    updates.push('UPDATE content.review_census_source_frontier SET revision=revision+$2 WHERE route=$1*16');
  for (const sql of updates) expect((await target.admin.query(sql, [home, remaining])).rowCount).toBe(1);
  expect(
    (
      await target.admin.query(
        'UPDATE content.moderation_directory_install SET generation=generation+$1 WHERE singleton',
        [remaining],
      )
    ).rowCount,
  ).toBe(1);
  expect(
    (await target.admin.query('UPDATE community.realm_visibility_epoch SET epoch=gen_random_uuid() WHERE singleton'))
      .rowCount,
  ).toBe(1);
  const after = await counters();
  for (const name of fields) expect(after[name] - before[name], name).toBe(count);
  expect(after.census - before.census).toBe(censusDelta === page ? count : 0);
  expect(after.witnessed).toBe(before.witnessed);
  expect(after.authority - before.authority).toBe(chunks);
  expect(after.visibility).not.toBe(reference.visibility);
  expect(after.readiness).not.toBeNull();
  expect(after.readiness).not.toBe(reference.readiness);
  withinBudget();
}
