import type { Pool } from 'pg';
import type { AdmissionYield } from '../http/request.ts';
import type { BookRankCopyCuts } from '../semantic/source-binding-port.ts';

function control(columns: Record<string, string>, sql: string) {
  const names = Object.keys(columns);
  const types = Object.values(columns);
  return (members: number) => {
    const tuples = Array.from(
      { length: members },
      (_, i) => '(' + types.map((type, j) => `$${i * types.length + j + 1}::${type}`).join(',') + ')',
    );
    return `WITH input(${names.join(',')}) AS (VALUES ${tuples.join(',')}) ${sql}`;
  };
}

// Every transition returns its own page ID. A missing locked row can only
// withhold that page. The native guards apply to each row of the statement.
const saveObservation = control(
  { home: 'integer', observation: 'text', work: 'text', previous: 'text', bootstrap: 'text' },
  `UPDATE search.public_filter_observation o SET consumer_work=i.work,consumer_bootstrap=i.bootstrap FROM input i
   WHERE (o.partition_no,o.observation)=(i.home,i.observation) AND o.consumer_work IS NOT DISTINCT FROM i.previous
     AND o.state='open' RETURNING o.observation AS id`,
);
const saveRegistration = control(
  { home: 'integer', registration: 'text', work: 'text', previous: 'text', bootstrap: 'text' },
  `UPDATE search.public_filter_registration r SET consumer_work=i.work,consumer_bootstrap=i.bootstrap FROM input i
   WHERE (r.partition_no,r.id)=(i.home,i.registration) AND r.consumer_work IS NOT DISTINCT FROM i.previous
     AND (r.consumer_bootstrap IS NULL OR r.consumer_bootstrap=i.bootstrap) AND r.state='active' RETURNING r.id`,
);
const completeColumns = {
  home: 'integer',
  page: 'uuid',
  execution: 'text',
  payload: 'text',
  raw_window: 'text',
  unused: 'integer',
  work: 'text',
  raw: 'integer',
};
const completeExecution = (source: 'input' | 'owned' = 'input') => `, locked AS MATERIALIZED (
      SELECT i.*,p.observation FROM ${source} i JOIN search.public_filter_coverage_page p
        ON (p.partition_no,p.id)=(i.home,i.page)
      WHERE p.state='open' AND p.pending=i.execution${source === 'owned' ? ' AND p.observation=i.target_observation' : ''}
      FOR UPDATE OF p), completed AS (
      UPDATE search.public_filter_execution e SET execution=i.payload,consumer_window=i.raw_window,page_status='complete',page_raw=i.raw
      FROM locked i WHERE (e.partition_no,e.observation,e.id)=(i.home,i.observation,i.execution)
        AND e.page_id=i.page AND e.page_status='dispatched' AND e.consumer_window IS NULL
      RETURNING e.partition_no,e.page_id,e.id,i.unused,i.work`;
const advanceTail = `UPDATE search.public_filter_coverage_page p SET tail=c.id,tail_consumed=NULL,pending=NULL,charged=p.charged-c.unused,
      revision=p.revision+1,work=c.work FROM completed c
    WHERE (p.partition_no,p.id)=(c.partition_no,c.page_id)`;
const completeFirstColumns = {
  ...completeColumns,
  registration: 'text',
  bootstrap: 'text',
  previous: 'text',
  next_work: 'text',
  now: 'bigint',
};
const lockFirstWindowClaim = `, owned AS MATERIALIZED (
      SELECT f.id,c.partition_no,c.bootstrap,c.registration,c.deadline FROM finished f JOIN completed e
        ON (e.partition_no,e.page_id)=(f.partition_no,f.id) AND e.ready JOIN input i
        ON (i.home,i.page,i.bootstrap)=(f.partition_no,f.id,f.observation)
      CROSS JOIN LATERAL (
        SELECT c.partition_no,c.registration,c.bootstrap,c.state,c.deadline FROM search.public_filter_pit_claim c
        WHERE (c.partition_no,c.bootstrap)=(f.partition_no,substring(f.observation from 3)::uuid)
        LIMIT 1 FOR UPDATE
      ) c WHERE c.registration=i.registration AND c.state='handed' AND c.deadline>i.now
    )`;
const saveFirstWindow = `${lockFirstWindowClaim}, saved AS (
      UPDATE search.public_filter_observation o SET consumer_work=i.next_work
      FROM owned c JOIN input i ON (i.home,i.page)=(c.partition_no,c.id)
      WHERE (o.partition_no,o.registration,o.observation)=(c.partition_no,c.registration,i.bootstrap)
        AND o.consumer_work=i.previous AND o.consumer_bootstrap=i.bootstrap AND o.state='open'
        AND c.deadline>floor(extract(epoch FROM clock_timestamp())*1000)::bigint
      RETURNING c.partition_no,c.bootstrap,c.id
    ), consumed AS (
      DELETE FROM search.public_filter_pit_claim c USING saved s
      WHERE (c.partition_no,c.bootstrap)=(s.partition_no,s.bootstrap) AND c.member_until IS NULL
      RETURNING s.id
    ), scheduled AS (
      UPDATE search.public_filter_pit_claim c SET deadline=c.member_until,retry_after=c.member_until
      FROM saved s WHERE (c.partition_no,c.bootstrap)=(s.partition_no,s.bootstrap)
        AND c.member_until IS NOT NULL AND c.home_published_at IS NULL
      RETURNING s.id
    ), released AS (
      SELECT id FROM consumed UNION ALL SELECT id FROM scheduled
    )`;
const holdExhaustedFirstWindow = `${lockFirstWindowClaim}, held AS MATERIALIZED (
      SELECT c.id,c.deadline,original.observation_xmin FROM owned c JOIN input i ON (i.home,i.page)=(c.partition_no,c.id)
      CROSS JOIN LATERAL (
        SELECT o.xmin::text AS observation_xmin FROM search.public_filter_observation o
        WHERE (o.partition_no,o.registration,o.observation)=(c.partition_no,c.registration,i.bootstrap)
          AND o.consumer_work=i.previous AND o.consumer_bootstrap=i.bootstrap
          AND o.state='open' AND o.queried=i.queried
        LIMIT 1 FOR NO KEY UPDATE
      ) original
    ), live_held AS (
      SELECT id,observation_xmin FROM held WHERE deadline>floor(extract(epoch FROM clock_timestamp())*1000)::bigint
    )`;
const sealColumns = {
  home: 'integer',
  page: 'uuid',
  tail: 'text',
  deadline: 'bigint',
  work: 'text',
  consumed: 'integer',
};
const bookSealColumns = {
  ...sealColumns,
  prefix: 'text',
  generation: 'bigint',
  index_uuid: 'text',
  allocation: 'uuid',
  digest: 'text',
};
const sealPage = (inputs: 'input' | 'qualified' | 'ranked') => `UPDATE search.public_filter_coverage_page p
    SET state='sealed',tail_consumed=coalesce(i.consumed,p.tail_consumed),revision=p.revision+1,work=i.work FROM ${inputs} i
    WHERE (p.partition_no,p.id)=(i.home,i.page) AND p.state='open' AND p.pending IS NULL AND p.tail=i.tail
      AND p.deadline=i.deadline AND CASE WHEN i.consumed IS NULL THEN p.tail_consumed IS NOT NULL
        ELSE p.tail_consumed IS NULL AND EXISTS (
          SELECT FROM search.public_filter_execution e WHERE (e.partition_no,e.observation,e.id)=(p.partition_no,p.observation,p.tail)
            AND e.page_id=p.id AND e.page_status='complete' AND i.consumed BETWEEN 0 AND e.page_raw) END${inputs === 'input' ? '' : '\n      AND i.book_bound'}${inputs === 'ranked' ? ' AND i.rank_matches' : ''}
    RETURNING p.id${inputs === 'input' ? '' : ',i.book_release_head'}${inputs === 'ranked' ? ',p.tail,i.rank_cut' : ''}`;

const publishedBookView = `FROM search.discovery_book_view b
    JOIN search.discovery_generation g ON (g.partition_no,g.prefix,g.generation,g.index_uuid,g.incarnation)=
      (b.partition_no,b.prefix,b.generation,b.index_uuid,b.incarnation) AND g.state IN ('ready','active','retiring')
    JOIN LATERAL (SELECT head,digest FROM semantic.definition_activation WHERE route=0 ORDER BY head DESC LIMIT 1) release
      ON (release.head,release.digest)=(b.release_head,b.release_digest)`;

export function bookTargetBinding(operands: string): string {
  return `${publishedBookView}
    WHERE (b.prefix,b.generation,b.index_uuid,b.incarnation,b.release_digest)=${operands}`;
}

export function appendBookStatement(values: unknown[], text: string, bindings: readonly unknown[]) {
  const offset = values.length;
  values.push(...bindings);
  return text.replace(/\$(\d+)/g, (_placeholder, index: string) => `$${offset + Number(index)}`);
}

export const bookReservedWindowDispatch = {
  name: 'search_book_reserved_window_dispatch_v2',
  text: `WITH live AS MATERIALIZED (SELECT floor(extract(epoch FROM clock_timestamp())*1000)::bigint AS now)
  SELECT g.kinds,EXISTS (
    SELECT FROM search.public_filter_coverage_page p
    JOIN search.public_filter_observation o ON (o.partition_no,o.observation,o.registration)=(p.partition_no,p.observation,p.registration)
    JOIN search.public_filter_reference f ON (f.partition_no,f.observation,f.token)=(p.partition_no,p.observation,p.reference_token)
    JOIN search.public_filter_execution e ON (e.partition_no,e.observation,e.id,e.page_id)=(p.partition_no,p.observation,p.pending,p.id)
    LEFT JOIN semantic.public_filter_bootstrap request ON (request.partition_no,request.bootstrap)=
      (o.partition_no,CASE WHEN o.consumer_bootstrap ~ '^0:[0-9a-f-]{36}$' THEN substr(o.consumer_bootstrap,3)::uuid END)
    CROSS JOIN live
    WHERE (request.book_request_capture IS NULL OR (o.observation='0:'||request.bootstrap::text
      AND (o.registration,request.read_definition,request.coverage_publication)=(b.registration,b.definition,b.bootstrap)))
      AND (p.partition_no,p.id,p.observation,p.reference_token,p.pending)=(0,$6::uuid,$7::text,$8::uuid,$9::text)
      AND p.state='open' AND p.rounds=1 AND p.deadline>live.now
      AND o.state='open' AND o.expires_at>live.now AND o.queried=$10::text
      AND f.expires_at>live.now AND e.page_status='dispatched' AND e.page_engine_started
  ) AS reserved ${bookTargetBinding('($1,$2,$3,$4::uuid,$5)')}`,
};

// A missing current publication yields NULL. Only an admitted successor proves replacement.
const qualifyBookSeal = (source: 'input' | 'rank_owner' = 'input') => `, qualified AS MATERIALIZED (
      SELECT i.*,current_book.matches IS TRUE AS book_bound,current_book.matches IS FALSE AS book_replaced,
        current_book.registration AS book_registration,current_book.definition AS book_definition,
        current_book.bootstrap AS book_bootstrap,current_book.release_head AS book_release_head
      FROM ${source} i LEFT JOIN LATERAL (
        SELECT (b.generation,b.index_uuid,b.incarnation,b.release_digest)=
          (i.generation,i.index_uuid,i.allocation,i.digest) AS matches,b.registration,b.definition,b.bootstrap,b.release_head
        ${publishedBookView} WHERE b.prefix=i.prefix
      ) current_book ON true
    )`;

// A bound canonical target has already resolved the same current publication.
const qualifiedBookRequestParent = (registration: 'o.registration' | 'p.registration') =>
  `CASE WHEN i.physical_target COLLATE "C"=i.prefix||'discovery-g'||i.generation::text
         THEN (i.book_registration,i.book_definition,i.book_bootstrap)=
           (${registration},request.read_definition,request.coverage_publication)
         ELSE semantic.discovery_book_request_parent_current(
           i.physical_target,i.index_uuid,${registration},request.read_definition,request.coverage_publication)
       END`;

export const pageControls = {
  previousWindow: control(
    { home: 'integer', observation: 'text', execution: 'text' },
    `SELECT e.observation AS id,e.consumer_window FROM input i JOIN search.public_filter_execution e
       ON (e.partition_no,e.observation,e.id)=(i.home,i.observation,i.execution)`,
  ),
  claim: saveRegistration,
  savePit: saveRegistration,
  transfer: control(
    { home: 'integer', registration: 'text', work: 'text', bootstrap: 'text', observation: 'text', adopted: 'text' },
    `, claimed AS MATERIALIZED (
       SELECT i.* FROM input i JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(i.home,i.registration)
       WHERE r.consumer_work=i.work AND r.consumer_bootstrap=i.bootstrap ORDER BY r.id FOR UPDATE OF r),
     moved AS (UPDATE search.public_filter_observation o SET consumer_work=i.adopted,consumer_bootstrap=i.bootstrap
       FROM claimed i WHERE (o.partition_no,o.registration,o.observation)=(i.home,i.registration,i.observation)
         AND o.state='open' AND o.consumer_work IS NULL RETURNING o.partition_no,o.registration)
     UPDATE search.public_filter_registration r SET consumer_work=NULL,consumer_bootstrap=NULL FROM moved o
     WHERE (r.partition_no,r.id)=(o.partition_no,o.registration) RETURNING r.id`,
  ),

  load: control(
    { home: 'integer', observation: 'text' },
    `SELECT o.observation AS id,o.consumer_work FROM input i JOIN search.public_filter_observation o
     ON (o.partition_no,o.observation)=(i.home,i.observation) WHERE o.state='open'`,
  ),
  saveWindow: saveObservation,
  plan: control(
    {
      home: 'integer',
      observation: 'text',
      page: 'uuid',
      token: 'uuid',
      now: 'bigint',
      deadline: 'bigint',
      parent: 'text',
      consumed: 'integer',
      previous: 'text',
      ceiling: 'integer',
      work: 'text',
    },
    `, locked AS MATERIALIZED (
      SELECT o.registration,r.definition,r.consumer,i.*
      FROM input i JOIN search.public_filter_observation o ON (o.partition_no,o.observation)=(i.home,i.observation)
      JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(o.partition_no,o.registration)
      JOIN search.public_filter_reference f ON (f.partition_no,f.observation,f.token)=(o.partition_no,o.observation,i.token)
      LEFT JOIN search.public_filter_execution e ON (e.partition_no,e.observation,e.id)=(o.partition_no,o.observation,i.parent)
      WHERE o.state='open' AND o.expires_at>i.now AND f.expires_at>i.now AND r.state='active'
        AND (i.parent IS NULL OR (e.consumer_window=i.previous AND (e.page_id IS NULL OR e.page_status='complete')))
        AND NOT EXISTS (SELECT 1 FROM search.public_filter_coverage_page p
          WHERE (p.partition_no,p.observation)=(o.partition_no,o.observation)
            AND (p.state IN ('planned','open','sealed') OR p.pending IS NOT NULL))
      FOR UPDATE OF o FOR SHARE OF r,f)
    INSERT INTO search.public_filter_coverage_page
      (partition_no,id,observation,registration,definition,consumer,deadline,reference_token,boundary,boundary_consumed,boundary_window,ceiling,state,work)
    SELECT home,page,observation,registration,definition,consumer,deadline,token,parent,consumed,previous,ceiling,'planned',work
    FROM locked RETURNING id`,
  ),
  reserve: control(
    {
      home: 'integer',
      page: 'uuid',
      observation: 'text',
      token: 'uuid',
      now: 'bigint',
      execution: 'text',
      parent: 'text',
      consumed: 'integer',
      size: 'integer',
      payload: 'text',
      work: 'text',
      previous_work: 'text',
      next_work: 'text',
      bootstrap: 'text',
      next_rounds: 'integer',
      next_charged: 'integer',
      engine: 'boolean',
    },
    `, locked AS MATERIALIZED (
      SELECT i.* FROM input i JOIN search.public_filter_coverage_page p ON (p.partition_no,p.id)=(i.home,i.page)
      JOIN search.public_filter_observation o ON (o.partition_no,o.observation)=(p.partition_no,p.observation)
      JOIN search.public_filter_reference f ON (f.partition_no,f.observation,f.token)=(o.partition_no,o.observation,i.token)
      WHERE p.observation=i.observation AND p.reference_token=i.token AND p.state='open' AND p.pending IS NULL AND p.deadline>i.now
        AND p.rounds+1=i.next_rounds AND p.charged+i.size=i.next_charged
        AND o.state='open' AND f.expires_at>i.now AND p.rounds<3 AND p.charged+i.size<=p.ceiling
        AND coalesce(p.tail,p.boundary) IS NOT DISTINCT FROM i.parent
        AND ((p.tail IS NOT NULL AND p.tail_consumed=i.consumed) OR (p.tail IS NULL AND p.boundary_consumed=i.consumed))
      FOR UPDATE OF p,o FOR SHARE OF f), advanced AS (
      UPDATE search.public_filter_coverage_page p SET pending=i.execution,rounds=p.rounds+1,charged=p.charged+i.size,
        revision=p.revision+1,work=i.work FROM locked i
      WHERE (p.partition_no,p.id)=(i.home,i.page)
      RETURNING p.partition_no,p.id,p.observation,p.rounds,p.charged,i.execution,i.payload,i.parent,i.consumed,i.size), appended AS (
      INSERT INTO search.public_filter_execution
        (partition_no,observation,id,execution,page_id,page_ordinal,page_parent,page_consumed,page_size,page_status,page_engine_started)
      SELECT partition_no,observation,execution,payload,id,rounds,parent,consumed,size,'dispatched',false
      FROM advanced RETURNING partition_no,page_id), saved AS (
      UPDATE search.public_filter_observation o SET consumer_work=i.next_work,consumer_bootstrap=i.bootstrap
      FROM input i JOIN appended a ON (a.partition_no,a.page_id)=(i.home,i.page)
      WHERE (o.partition_no,o.observation)=(i.home,i.observation) AND o.state='open'
        AND o.consumer_work IS NOT DISTINCT FROM i.previous_work RETURNING o.partition_no,i.page)
    SELECT p.id,p.rounds,p.charged FROM advanced p JOIN saved s ON (s.partition_no,s.page)=(p.partition_no,p.id)
      JOIN input i ON (i.home,i.page)=(p.partition_no,p.id)
    WHERE CASE WHEN i.engine THEN search.fence_reserved_page(p.partition_no,p.observation,p.execution,p.id) ELSE true END`,
  ),
  complete: control(completeColumns, `${completeExecution()}) ${advanceTail} RETURNING p.id`),
  completeFirstWindow: control(
    completeFirstColumns,
    `${completeExecution()},e.consumer_window IS NOT NULL AND e.page_status='complete' AS ready), finished AS (
      ${advanceTail} RETURNING p.partition_no,p.id,p.observation
    )${saveFirstWindow} SELECT f.id,r.id IS NOT NULL AS saved FROM finished f LEFT JOIN released r USING(id)`,
  ),
  consume: control(
    { home: 'integer', page: 'uuid', execution: 'text', consumed: 'integer', work: 'text' },
    `, locked AS MATERIALIZED (
      SELECT i.* FROM input i JOIN search.public_filter_coverage_page p ON (p.partition_no,p.id)=(i.home,i.page)
      JOIN search.public_filter_execution e ON (e.partition_no,e.observation,e.id)=(p.partition_no,p.observation,p.tail)
      WHERE p.state='open' AND p.pending IS NULL AND p.tail=i.execution AND p.tail_consumed IS NULL
        AND e.page_id=p.id AND e.page_status='complete' AND i.consumed<=e.page_raw FOR UPDATE OF p)
    UPDATE search.public_filter_coverage_page p SET tail_consumed=i.consumed,revision=p.revision+1,work=i.work
    FROM locked i WHERE (p.partition_no,p.id)=(i.home,i.page) RETURNING p.id`,
  ),
  seal: control(sealColumns, sealPage('input')),
  sealBook: control(
    bookSealColumns,
    `${qualifyBookSeal()}, sealed AS (${sealPage('qualified')})
    SELECT id,true AS book_bound,false AS book_replaced,book_release_head FROM sealed
    UNION ALL
    SELECT page,false,book_replaced,NULL FROM qualified WHERE NOT book_bound`,
  ),
  sealStableBook: control(
    { ...bookSealColumns, observation: 'text', queried: 'text', physical_target: 'text', scoped: 'boolean' },
    `${qualifyBookSeal()}, cuts AS MATERIALIZED (
      SELECT i.*,rank_check.rank_cut,rank_check.current_cut
      FROM qualified i LEFT JOIN LATERAL (
        SELECT o.book_rank_copy_cut AS rank_cut,
        CASE WHEN i.scoped THEN search.discovery_book_rank_registered_cut(
          i.physical_target,i.index_uuid,(
            SELECT r.consumer FROM search.public_filter_registration r
            WHERE (r.partition_no,r.id)=(o.partition_no,o.registration)
              AND r.physical_target=i.physical_target AND r.state='active'
          ),request.book_request_capture,o.book_rank_copy_cut->'demand',request.bootstrap) ELSE search.discovery_book_rank_copy_cut(i.physical_target,i.index_uuid) END AS current_cut
        FROM search.public_filter_coverage_page p
        JOIN search.public_filter_observation o ON (o.partition_no,o.observation,o.registration)=(p.partition_no,p.observation,p.registration)
        LEFT JOIN semantic.public_filter_bootstrap request ON (request.partition_no,request.bootstrap)=
          (o.partition_no,CASE WHEN o.consumer_bootstrap ~ '^0:[0-9a-f-]{36}$' THEN substr(o.consumer_bootstrap,3)::uuid END)
        WHERE i.book_bound AND (request.book_request_capture IS NULL OR (o.observation='0:'||request.bootstrap::text
          AND ${qualifiedBookRequestParent('o.registration')}))
          AND (p.partition_no,p.id,p.observation,p.tail,p.deadline)=(i.home,i.page,i.observation,i.tail,i.deadline)
          AND p.state='open' AND p.pending IS NULL AND o.state='open' AND o.queried=i.queried
          AND o.book_rank_copy_cut IS NOT NULL
          AND i.scoped=((o.book_rank_copy_cut->'scope'='true'::jsonb) IS TRUE)
      ) rank_check ON true
    ), ranked AS MATERIALIZED (
      SELECT cuts.*,CASE WHEN rank_cut IS NOT NULL THEN (rank_cut=current_cut) IS TRUE END AS rank_matches,
        rank_cut IS NOT NULL AND NOT scoped AND current_cut IS NULL AS strict_unavailable
      FROM cuts
    ), sealed AS (${sealPage('ranked')})
    SELECT id,true AS book_bound,false AS book_replaced,false AS book_rank_moved,
      false AS book_rank_strict_unavailable,tail AS rank_seal_execution,
      pg_current_xact_id()::text AS rank_seal_transaction,rank_cut AS rank_seal_cut,book_release_head FROM sealed
    UNION ALL
    SELECT page,book_bound,book_replaced,rank_matches IS FALSE,strict_unavailable,NULL,NULL,NULL,NULL FROM ranked
      WHERE NOT book_bound OR rank_matches IS FALSE`,
  ),
};

export const completeBookContinuationWindow = {
  name: 'search_page_completeBookContinuation_1_v1',
  text: control(
    { ...completeColumns, target_observation: 'text', previous: 'text', next_work: 'text', bootstrap: 'text' },
    // Retirement locks the observation before its page and execution in the same order.
    `, owned AS MATERIALIZED (
      SELECT i.* FROM input i JOIN search.public_filter_observation o
        ON (o.partition_no,o.observation)=(i.home,i.target_observation) FOR NO KEY UPDATE OF o SKIP LOCKED
    )${completeExecution('owned')}), finished AS (
      ${advanceTail} RETURNING p.partition_no,p.id,p.observation
    ), saved AS (
      UPDATE search.public_filter_observation o SET consumer_work=i.next_work,consumer_bootstrap=i.bootstrap
      FROM finished f JOIN input i ON (i.home,i.page,i.target_observation)=(f.partition_no,f.id,f.observation)
      WHERE (o.partition_no,o.observation)=(f.partition_no,f.observation) AND o.state='open'
        AND o.consumer_work IS NOT DISTINCT FROM i.previous RETURNING f.id
    ) SELECT f.id,s.id IS NOT NULL AS saved,false AS owner_busy FROM finished f LEFT JOIN saved s USING(id)
    UNION ALL SELECT i.page,false,true FROM input i WHERE NOT EXISTS (SELECT FROM owned)
      AND EXISTS (SELECT FROM search.public_filter_coverage_page p
        WHERE (p.partition_no,p.id,p.observation,p.pending)=(i.home,i.page,i.target_observation,i.execution)
          AND p.state='open')`,
  )(1),
};

function stableBookFirstWindow(exhausted: boolean, retainStockRank = false) {
  // Keep the original PIT, score order and execution. An exhausted page
  // needs the entire proof before the first mutation. Only a retained
  // window can complete its execution while leaving the rank unsealed.
  const canExclude = retainStockRank || exhausted;
  const rankMatches = canExclude
    ? `CASE WHEN i.rank_cut=i.current_cut THEN true
         WHEN i.allow_history AND i.scoped AND i.current_cut IS NOT NULL
           THEN search.discovery_book_pit_open_excludes(
             i.physical_target,i.rank_consumer,i.rank_cut,i.current_cut,i.rank_capture,i.rank_bootstrap)
         ELSE false END`
    : '(i.rank_cut=i.current_cut) IS TRUE';
  // Retirement takes the observation before its children. Only a matching, still-open
  // observation may enter the retained window's qualification and child locks.
  // A retained window can settle independently of the rank. Only a forward
  // advance in the same lineage eliminates the subsequent stable-seal attempt.
  const rankAdvanced = `CASE WHEN NOT f.rank_matches
      AND f.rank_cut->>'allocation'=f.current_cut->>'allocation'
      AND f.rank_cut->>'lineage'=f.current_cut->>'lineage'
    THEN (
      SELECT count(*)=4 AND bool_or(current_tip>original_tip)
      FROM generate_series(0,3) lane
      CROSS JOIN LATERAL (SELECT
        CASE WHEN pg_input_is_valid(f.rank_cut->'lanes'->>lane,'bigint')
          THEN (f.rank_cut->'lanes'->>lane)::bigint END AS original_tip,
        (f.current_cut->'lanes'->>lane)::bigint AS current_tip
      ) tips WHERE current_tip>=original_tip
    ) ELSE false END`;
  const rankOwner = retainStockRank
    ? `, rank_owner AS MATERIALIZED (
      SELECT i.* FROM input i JOIN search.public_filter_observation o
        ON (o.partition_no,o.observation)=(0,i.bootstrap)
      WHERE o.queried=i.queried AND o.state='open' AND o.stock_rank_execution IS NULL
      FOR NO KEY UPDATE OF o
    )`
    : '';
  return control(
    {
      ...completeFirstColumns,
      deadline: 'bigint',
      consumed: 'integer',
      prefix: 'text',
      generation: 'bigint',
      index_uuid: 'text',
      allocation: 'uuid',
      digest: 'text',
      queried: 'text',
      physical_target: 'text',
      scoped: 'boolean',
      ...(canExclude && { allow_history: 'boolean' }),
    },
    `${rankOwner}${qualifyBookSeal(retainStockRank ? 'rank_owner' : 'input')}, locked AS MATERIALIZED (
      SELECT i.*,p.observation,o.book_rank_copy_cut AS rank_cut,
        ${canExclude ? 'r.consumer AS rank_consumer,request.book_request_capture AS rank_capture,request.bootstrap AS rank_bootstrap,' : ''}
        CASE WHEN i.scoped THEN search.discovery_book_rank_registered_cut(
          i.physical_target,i.index_uuid,r.consumer,request.book_request_capture,o.book_rank_copy_cut->'demand',request.bootstrap)
          ELSE search.discovery_book_rank_copy_cut(i.physical_target,i.index_uuid) END AS current_cut
      FROM qualified i
      JOIN LATERAL (
        SELECT p.partition_no,p.registration,p.observation,p.reference_token FROM search.public_filter_coverage_page p
        WHERE (p.partition_no,p.id,p.registration,p.observation,p.pending,p.deadline)=
          (i.home,i.page,i.registration,i.bootstrap,i.execution,i.deadline)
          AND i.book_bound AND p.state='open' AND p.rounds=1 AND p.boundary IS NULL AND p.tail IS NULL
          AND p.deadline>i.now AND ${exhausted ? 'i.consumed=i.raw' : 'i.consumed BETWEEN 0 AND i.raw'} AND i.unused>=0
        LIMIT 1 FOR UPDATE OF p
      ) p ON true
      JOIN LATERAL (
        SELECT o.book_rank_copy_cut FROM search.public_filter_observation o
        WHERE (o.partition_no,o.observation,o.registration)=(p.partition_no,p.observation,p.registration)
          AND o.state='open' AND o.expires_at>i.now AND o.queried=i.queried
          AND o.consumer_work=i.previous AND o.consumer_bootstrap=p.observation
        LIMIT 1
      ) o ON true
      JOIN LATERAL (
        SELECT r.consumer FROM search.public_filter_registration r
        WHERE (r.partition_no,r.id,r.physical_target)=(p.partition_no,p.registration,i.physical_target) AND r.state='active'
        LIMIT 1
      ) r ON true
      JOIN LATERAL (
        SELECT c.partition_no,c.bootstrap FROM search.public_filter_pit_claim c
        WHERE (c.partition_no,c.registration,c.bootstrap)=(p.partition_no,p.registration,substr(p.observation,3)::uuid)
          AND c.state='handed' AND c.deadline>i.now
        LIMIT 1
      ) c ON true
      JOIN LATERAL (
        SELECT request.read_definition,request.coverage_publication,request.book_request_capture,request.bootstrap
        FROM semantic.public_filter_bootstrap request WHERE (request.partition_no,request.bootstrap)=(c.partition_no,c.bootstrap)
          AND request.book_request_capture IS NOT NULL
        LIMIT 1
      ) request ON true
      WHERE EXISTS (SELECT FROM search.public_filter_reference f WHERE (f.partition_no,f.observation,f.token)=
        (p.partition_no,p.observation,p.reference_token) AND f.expires_at>i.now)
        AND ${qualifiedBookRequestParent('p.registration')}
        AND o.book_rank_copy_cut IS NOT NULL
        AND i.scoped=((o.book_rank_copy_cut->'scope'='true'::jsonb) IS TRUE)
    ), completed AS (
      UPDATE search.public_filter_execution e SET execution=i.payload,consumer_window=i.raw_window,page_status='complete',page_raw=i.raw
      FROM locked i WHERE (e.partition_no,e.observation,e.id,e.page_id)=(i.home,i.observation,i.execution,i.page)
        AND e.page_status='dispatched' AND e.consumer_window IS NULL AND e.page_engine_started
        AND e.page_size=i.raw+i.unused
        ${retainStockRank ? '' : exhausted ? `AND (${rankMatches}) IS TRUE` : 'AND i.rank_cut=i.current_cut'}
      RETURNING e.partition_no,e.page_id,e.id,i.unused,i.work,i.consumed,i.rank_cut,i.book_release_head,true AS ready,
        i.current_cut,${exhausted ? 'true' : rankMatches} AS rank_matches
    ), finished AS (
      UPDATE search.public_filter_coverage_page p SET state=CASE WHEN c.rank_matches THEN 'sealed' ELSE 'open' END,
        tail=c.id,tail_consumed=CASE WHEN c.rank_matches THEN c.consumed END,pending=NULL,
        charged=p.charged-c.unused,revision=p.revision+1,work=c.work FROM completed c
      WHERE (p.partition_no,p.id)=(c.partition_no,c.page_id)
      RETURNING p.partition_no,p.id,p.observation,p.tail,c.rank_cut,c.current_cut,c.book_release_head,c.rank_matches
    )${exhausted ? holdExhaustedFirstWindow : saveFirstWindow}
    SELECT f.id,${exhausted ? 'r.observation_xmin' : 'r.id IS NOT NULL AS saved'},true AS book_bound,f.tail AS rank_seal_execution,
      pg_current_xact_id()::text AS rank_seal_transaction,f.rank_cut AS rank_seal_cut,f.book_release_head
      ${
        retainStockRank
          ? `,false AS stock_rank_lock_lost,NOT f.rank_matches AS book_window_unsealed,
      ${rankAdvanced} AS book_rank_moved`
          : ''
      }
    FROM finished f LEFT JOIN ${exhausted ? 'live_held' : 'released'} r USING(id)
    ${
      retainStockRank
        ? `UNION ALL
    SELECT i.page,false,false,NULL,NULL,NULL,NULL,true,false,false FROM input i
    WHERE NOT EXISTS (SELECT FROM rank_owner)`
        : ''
    }`,
  )(1);
}

export const completeStableBookFirstWindow = {
  name: 'search_page_completeStableBookFirstWindow_1_v4',
  text: stableBookFirstWindow(false),
};

export const completeStableRetainedBookFirstWindow = {
  name: 'search_page_completeStableRetainedBookFirstWindow_v3',
  text: stableBookFirstWindow(false, true),
};

export const sealExhaustedBookFirstWindow = {
  name: 'search_page_seal_exhausted_book_first_window_v5',
  text: stableBookFirstWindow(true),
};

// Source observes the sealed child while the original observation and reference
// remain open. The same transaction then advances work and fences it once.
export const closeExhaustedBookFirstWindow = {
  name: 'search_page_close_exhausted_book_first_window_v1',
  text: control(
    {
      home: 'integer',
      page: 'uuid',
      execution: 'text',
      observation: 'text',
      registration: 'text',
      queried: 'text',
      reference: 'uuid',
      transaction: 'text',
      observation_xmin: 'text',
      next_work: 'text',
    },
    `, owned AS MATERIALIZED (
      SELECT i.*,c.bootstrap FROM input i
      JOIN search.public_filter_coverage_page p
        ON (p.partition_no,p.id,p.observation,p.registration,p.tail,p.reference_token)=
          (i.home,i.page,i.observation,i.registration,i.execution,i.reference)
        AND p.state='finished' AND p.pending IS NULL AND p.rounds=1 AND p.boundary IS NULL
      JOIN search.public_filter_pit_claim c
        ON (c.partition_no,c.bootstrap,c.registration)=(i.home,substr(i.observation,3)::uuid,i.registration)
        AND c.state='handed' AND c.member_until IS NULL
      WHERE current_setting('transaction_isolation')='repeatable read'
        AND pg_current_xact_id_if_assigned()::text=i.transaction
    ), fenced AS (
      UPDATE search.public_filter_observation o SET consumer_work=i.next_work,state='closing'
      FROM owned i WHERE (o.partition_no,o.observation,o.registration)=(i.home,i.observation,i.registration)
        AND o.state='open' AND o.queried=i.queried AND o.consumer_bootstrap=i.observation
        AND o.xmin::text=i.observation_xmin
      RETURNING o.partition_no,o.observation,i.bootstrap,i.reference,i.page
    ), released AS (
      DELETE FROM search.public_filter_pit_claim c USING fenced f
      WHERE (c.partition_no,c.bootstrap)=(f.partition_no,f.bootstrap) RETURNING c.bootstrap
    ), unreferenced AS (
      DELETE FROM search.public_filter_reference u USING fenced f
      WHERE (u.partition_no,u.observation,u.token)=(f.partition_no,f.observation,f.reference) RETURNING u.token
    )
    SELECT f.page AS id FROM fenced f
    JOIN released r ON r.bootstrap=f.bootstrap JOIN unreferenced u ON u.token=f.reference`,
  )(1),
};

export type ControlPhase = keyof typeof pageControls;
// The single-page transitions have a fixed parameter layout on every request and physical connection.
export const singlePageControls = Object.fromEntries(
  Object.entries(pageControls).map(([phase, statement]) => [
    phase,
    {
      name: `search_page_${phase}_1_${phase === 'sealStableBook' ? 'v9' : phase === 'sealBook' ? 'v4' : phase === 'seal' || phase === 'reserve' ? 'v2' : 'v1'}`,
      text: statement(1),
    },
  ]),
) as Record<ControlPhase, Readonly<{ name: string; text: string }>>;

export type ControlRow = {
  id: string;
  book_bound?: boolean;
  book_replaced?: boolean;
  book_release_head?: number | null;
  book_rank_moved?: boolean;
  book_rank_strict_unavailable?: boolean;
  book_window_unsealed?: boolean;
  rank_seal_execution?: string | null;
  rank_seal_transaction?: string | null;
  rank_seal_cut?: BookRankCopyCuts['original'] | null;
  stock_rank_lock_lost?: boolean;
  observation_xmin?: string | null;
  saved?: boolean;
  rounds?: number;
  charged?: number;
  consumer_window?: string | null;
  consumer_work?: string | null;
};
export type PageControl = {
  phase: ControlPhase;
  pool: Pool;
  observation: string;
  id: string;
  page: string | null;
  deadline: number;
  fund: (sql: string) => unknown[];
  receive: (rows: ControlRow[]) => void;
  submit: (text: string, values: unknown[], receive: (rows: ControlRow[]) => void) => Promise<void>;
};
export type WaitingControl = PageControl & {
  admit: AdmissionYield;
  answer: PromiseWithResolvers<ControlRow | undefined>;
};

export async function readPageControls(waiting: WaitingControl[], check: () => void) {
  const resume = new Map<WaitingControl, () => void>();
  for (const peers of Map.groupBy(waiting, (control) => control.pool).values()) {
    // Two requests on the same observation must see one another's commits.
    const groups: WaitingControl[][] = [];
    for (const peer of peers) {
      const group = groups.find((g) => g.every((v) => v.observation !== peer.observation && v.id !== peer.id));
      if (group) group.push(peer);
      else groups.push([peer]);
    }
    for (const group of groups) {
      // Its metered checkout enforces the earliest participating deadline and
      // observes the physical reply even if a caller has already timed out.
      try {
        check();
        const statement = pageControls[group[0]!.phase];
        const reservation = statement(group.length);
        const participants: WaitingControl[] = [];
        const values: unknown[] = [];
        for (const member of group) {
          try {
            values.push(...member.fund(reservation));
            participants.push(member);
          } catch (error) {
            resume.set(member, () => member.answer.reject(error));
          }
        }
        if (!participants.length) continue;
        const first = participants.reduce((a, b) => (a.deadline <= b.deadline ? a : b));
        const text = participants.length === group.length ? reservation : statement(participants.length);
        const settled = new Map<WaitingControl, () => void>();
        await first.admit(async () => {
          await first.submit(text, values, (rows) => {
            const answers = new Map(rows.map((row) => [row.id, row]));
            for (const member of participants) {
              const row = answers.get(member.id);
              try {
                member.receive(row ? [row] : []);
                settled.set(member, () => member.answer.resolve(row));
              } catch (error) {
                settled.set(member, () => member.answer.reject(error));
              }
            }
          });
        });
        for (const [member, reply] of settled) resume.set(member, reply);
      } catch (error) {
        for (const member of group) if (!resume.has(member)) resume.set(member, () => member.answer.reject(error));
      }
    }
  }
  return resume;
}
