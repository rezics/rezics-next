-- migrate:up

ALTER TABLE semantic.public_filter_bootstrap
  ADD COLUMN book_request_capture text,
  ADD CONSTRAINT public_filter_book_request_capture_check CHECK (book_request_capture IS NULL OR (
    partition_no=0 AND snapshot_kind='pit' AND coverage_publication IS NOT NULL
    AND publication_job IS NULL AND book_withdrawals IS NULL AND octet_length(book_request_capture)<=1048576
  ));

CREATE OR REPLACE FUNCTION semantic.retain_public_filter_publication_coverage() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.coverage_publication IS DISTINCT FROM OLD.coverage_publication
    OR NEW.book_withdrawals IS DISTINCT FROM OLD.book_withdrawals
    OR NEW.book_request_capture IS DISTINCT FROM OLD.book_request_capture THEN
    RAISE EXCEPTION 'Original publication coverage binding is immutable' USING ERRCODE='23514';
  END IF;
  -- A closed attempt keeps its terminal marker without retaining visitor literals.
  IF NEW.state='aborted' THEN NEW.book_request_capture := NULL; END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION semantic.discovery_book_request_parent_current(target text,index_uuid text,registration text,definition uuid,parent uuid)
RETURNS boolean LANGUAGE sql STABLE STRICT AS $$
SELECT EXISTS (
  SELECT FROM search.discovery_book_view v
  JOIN search.discovery_generation g ON (g.partition_no,g.prefix,g.generation,g.index_uuid,g.incarnation)
    =(v.partition_no,v.prefix,v.generation,v.index_uuid,v.incarnation)
    AND g.state IN ('active','ready','retiring')
  JOIN LATERAL (SELECT head,digest FROM semantic.definition_activation WHERE route=0 ORDER BY head DESC LIMIT 1) active
    ON (active.head,active.digest)=(v.release_head,v.release_digest)
  WHERE (v.partition_no,v.prefix,v.index_uuid,v.registration,v.definition,v.bootstrap)
    =(0,regexp_replace($1,'discovery-g[1-9][0-9]*$',''),$2,$3,$4,$5)
    AND v.prefix||'discovery-g'||v.generation::text=$1
)
$$;


CREATE FUNCTION semantic.discovery_book_request_parent(
  requested_prefix text, requested_generation bigint, requested_uuid text, requested_incarnation uuid,
  requested_route_digest text, requested_release text, requested_capture text, requested_dependencies jsonb, requested_coverage text[]
) RETURNS TABLE(
  job uuid, bootstrap uuid, registration text, definition uuid, consumer text, generation bigint,
  covered_generation bigint, coverage_root text, coverage_keys text[], rank_predicate jsonb
)
LANGUAGE sql STABLE ROWS 1
SET plan_cache_mode TO 'force_generic_plan'
SET join_collapse_limit TO '1'
SET from_collapse_limit TO '1'
AS $$
WITH requested AS MATERIALIZED (
  SELECT shape.domain,shape.rank_predicate AS predicate FROM semantic.discovery_book_view_shape($7,true) shape
  WHERE octet_length($7)<=1048576 AND jsonb_typeof($8)='array'
    AND '["domain","accounts"]'=ANY($9)
)
SELECT proof.*, request.predicate
FROM requested request
JOIN search.discovery_book_view v ON (v.partition_no,v.prefix,v.generation,v.index_uuid,v.incarnation,v.release_digest)
  =(0,$1,$2,$3,$4,$6)
JOIN search.discovery_generation g ON (g.partition_no,g.prefix,g.generation,g.index_uuid,g.incarnation)
  =(v.partition_no,v.prefix,v.generation,v.index_uuid,v.incarnation)
  AND g.state IN ('active','ready','retiring')
  AND (g.capability->>'physicalTarget',g.capability->>'uuid',g.capability->>'incarnation')
    =($1||'discovery-g'||$2::text,$3,$4::text)
JOIN LATERAL (SELECT head,digest FROM semantic.definition_activation WHERE route=0 ORDER BY head DESC LIMIT 1) active
  ON (active.head,active.digest)=(v.release_head,v.release_digest)
JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition,d.release_digest)
  =(0,v.definition,v.release_digest)
  AND coalesce(d.discovery_book_domain,semantic.discovery_read_domain(d.capture))=request.domain
  AND d.dependency_keys @> $8 AND d.coverage_keys @> $9
JOIN semantic.public_filter_source s ON (s.partition_no,s.source_id,s.configuration,s.route_digest)
  =(0,d.source_id,d.configuration,$5)
  AND s.family='global-subject-v1'
JOIN search.public_filter_registration r ON (r.partition_no,r.id,r.physical_target)
  =(0,v.registration,$1||'discovery-g'||$2::text) AND r.state='active'
CROSS JOIN LATERAL semantic.public_filter_exact_scope_coverage(r.physical_target,$3,d.read_definition,v.bootstrap,r.consumer) proof
WHERE request.predicate IS NOT NULL
  AND NOT EXISTS (SELECT FROM jsonb_array_elements($8) required WHERE NOT EXISTS (
    SELECT FROM jsonb_array_elements(d.dependency_keys) enrolled WHERE enrolled=required))
  AND (proof.registration,proof.definition,proof.bootstrap)=(v.registration,v.definition,v.bootstrap)
  AND NOT EXISTS (SELECT FROM semantic.public_filter_effective_homes(proof.registration,proof.bootstrap,NULL,1))
  AND NOT EXISTS (SELECT FROM semantic.public_filter_privacy_pending WHERE live AND input_key=ANY(proof.coverage_keys))
  AND NOT EXISTS (SELECT FROM search.public_filter_first_change_v1(proof.registration,proof.generation))
  AND NOT semantic.public_filter_population_is_fenced()
LIMIT 1
$$;


CREATE FUNCTION semantic.attach_discovery_book_request(
  prefix text, physical_generation bigint, index_uuid text, allocation uuid, route_digest text,
  meaning_digest text, request_capture text, dependencies jsonb, requested_coverage text[], attempt uuid, deadline bigint
) RETURNS TABLE(
  bootstrap text, read_definition text, consumer text, snapshot_kind text, owner_epoch integer, state text,
  queried text, coverage_publication text, coverage_generation text, withdrawal_digest text, book_request_capture text,
  registration text, registered_definition text, source_id text, configuration text, release_digest text,
  capture text, dependency_keys jsonb
)
LANGUAGE sql
SET plan_cache_mode TO 'force_generic_plan'
SET join_collapse_limit TO '1'
SET from_collapse_limit TO '1'
AS $$
WITH parent AS MATERIALIZED (
  SELECT proof.*,b.consumer AS source_consumer,r.definition AS registered_definition,d.source_id,d.configuration,
    d.release_digest,d.capture,d.dependency_keys,p.epoch,p.position
  FROM semantic.discovery_book_request_parent($1,$2,$3,$4,$5,$6,$7,$8,$9) proof
  JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=(0,proof.bootstrap)
  JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(0,proof.definition)
  JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(0,proof.registration)
  JOIN core.partition p ON (p.partition_no,p.epoch,p.write_state)=(0,b.owner_epoch,'active')
), attached AS (
  INSERT INTO semantic.public_filter_bootstrap(
    partition_no,bootstrap,read_definition,request_key,consumer,snapshot_kind,native_snapshot,
    owner_epoch,source_position,state,coverage_generation,coverage_publication,book_request_capture
  )
  SELECT 0,$10,p.definition,'book-request:'||$10::text,p.source_consumer,'pit',pg_current_snapshot(),
    p.epoch,p.position,'begun',p.generation,p.bootstrap,$7 FROM parent p
  WHERE $11>floor(extract(epoch FROM clock_timestamp())*1000)::bigint
  RETURNING public_filter_bootstrap.*
), claimed AS (
  INSERT INTO search.public_filter_pit_claim(partition_no,registration,bootstrap,deadline,target_prefix,retry_after)
  SELECT 0,p.registration,a.bootstrap,$11,$1,$11 FROM parent p,attached a
  RETURNING public_filter_pit_claim.bootstrap
)
SELECT a.bootstrap::text,a.read_definition::text,a.consumer,a.snapshot_kind,a.owner_epoch,a.state,a.queried,
  a.coverage_publication::text,a.coverage_generation::text,NULL::text,a.book_request_capture,
  p.registration,p.registered_definition,p.source_id::text,p.configuration::text,p.release_digest,p.capture,p.dependency_keys
FROM attached a JOIN claimed c USING(bootstrap) CROSS JOIN parent p
$$;


CREATE OR REPLACE FUNCTION search.open_ranked_book_pit_claim(text, uuid, text, bigint, text, text, text, boolean) RETURNS TABLE(consumer text, cut jsonb)
    LANGUAGE sql
    AS $_$
WITH eligible AS MATERIALIZED (
  SELECT c.bootstrap,c.deadline,r.consumer,t.physical_target,t.incarnation,b.book_request_capture
  FROM search.public_filter_pit_claim c
  JOIN semantic.public_filter_bootstrap b USING(partition_no,bootstrap)
  JOIN core.partition p USING(partition_no)
  JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(c.partition_no,c.registration)
  JOIN search.public_filter_target t ON (t.partition_no,t.physical_target)=(r.partition_no,r.physical_target)
  WHERE (c.partition_no,c.registration,c.bootstrap)=(0,$1,$2)
    AND b.state='begun' AND b.queried IS NULL AND b.coverage_publication IS NOT NULL
    AND b.snapshot_kind='pit' AND b.consumer=$3 AND p.epoch=b.owner_epoch AND p.write_state='active'
    AND c.state='new' AND c.deadline>$4
    AND (($7::text IS NOT NULL AND c.consumer_work IS NULL) OR ($7::text IS NULL AND c.consumer_work IS NOT NULL))
    AND r.state='active' AND r.consumer=$5 AND t.incarnation=$6
    AND (b.book_request_capture IS NULL OR semantic.discovery_book_request_parent_current(
      r.physical_target,t.incarnation,r.id,b.read_definition,b.coverage_publication))
  FOR UPDATE OF c
), qualified AS MATERIALIZED (
  SELECT *,CASE WHEN $8 THEN search.discovery_book_rank_registered_cut(physical_target,incarnation,consumer,book_request_capture)
      ELSE search.discovery_book_rank_copy_cut(physical_target,incarnation) END AS cut FROM eligible
  WHERE deadline>floor(extract(epoch FROM clock_timestamp())*1000)::bigint
), opened AS (
  UPDATE search.public_filter_pit_claim c SET state='opening',consumer_work=coalesce($7::text,c.consumer_work)
  FROM qualified q
  WHERE (c.partition_no,c.registration,c.bootstrap)=(0,$1,q.bootstrap) AND c.state='new' AND q.cut IS NOT NULL
  RETURNING q.consumer,q.cut
)
SELECT consumer,cut FROM opened
UNION ALL SELECT NULL,NULL FROM qualified WHERE cut IS NULL
$_$;

CREATE OR REPLACE FUNCTION search.retain_serving_filter_pits(text, text, jsonb) RETURNS TABLE(id text, reference_token uuid, rank_scoped boolean, rank_history_used boolean)
    LANGUAGE plpgsql
    AS $_$
#variable_conflict use_column
BEGIN
  IF current_setting('transaction_isolation') NOT IN ('read committed','read uncommitted') THEN
    RAISE EXCEPTION USING ERRCODE='PFT01', MESSAGE='PIT retention requires a fresh publication snapshot';
  END IF;

  -- The write must take its own snapshot after publication releases this lock.
  PERFORM pg_advisory_xact_lock_shared(hashtextextended($1,741));
  RETURN QUERY
  WITH input(physical,incarnation,claims,now_ms) AS (
    VALUES ($1,$2,$3,floor(extract(epoch FROM clock_timestamp())*1000)::bigint)
  ),
  target AS MATERIALIZED (
    SELECT t.partition_no,t.physical_target FROM input,search.lock_retained_copy_target(0,input.physical) t
    WHERE t.incarnation=input.incarnation AND NOT EXISTS (
      SELECT 1 FROM search.identity_writer_gate g
      WHERE g.partition_no=0 AND g.physical_target=input.physical AND g.publication_fence IS NOT NULL
    )
  ), registered AS MATERIALIZED (
    SELECT t.partition_no,i.*,b.book_request_capture AS retained_capture FROM input CROSS JOIN target t
    JOIN search.public_filter_registration r USING(partition_no,physical_target)
    JOIN jsonb_to_recordset(input.claims) AS i(registration text,bootstrap uuid,observation text,
      consumer text,queried text,covered text,expires bigint,hash text,pit text,previous_work text,retained_work text,
      book_rank_copy_cut jsonb,require_book_rank boolean,allow_rank_history boolean,
      reference_token uuid,reference_deadline bigint,request_capture text)
      ON i.registration=r.id AND i.consumer=r.consumer
    JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=(t.partition_no,i.bootstrap)
    WHERE r.state='active' AND b.book_request_capture IS NOT DISTINCT FROM i.request_capture
      AND (b.book_request_capture IS NULL OR (i.require_book_rank AND i.observation='0:'||b.bootstrap::text
        AND semantic.discovery_book_request_parent_current(
          input.physical,input.incarnation,r.id,b.read_definition,b.coverage_publication)))
    ORDER BY r.id,i.bootstrap FOR SHARE OF r
  ), current_book_rank AS MATERIALIZED (
    SELECT search.discovery_book_rank_copy_cut(input.physical,input.incarnation) AS cut
    FROM input WHERE EXISTS (
      SELECT FROM registered WHERE book_rank_copy_cut IS NOT NULL
        AND (book_rank_copy_cut->'scope'='true'::jsonb) IS NOT TRUE
    )
  ), ranked AS MATERIALIZED (
    SELECT r.*,CASE
      WHEN r.book_rank_copy_cut->'scope'='true'::jsonb
        THEN search.discovery_book_rank_registered_cut(input.physical,input.incarnation,r.consumer,r.retained_capture)
      WHEN r.book_rank_copy_cut IS NOT NULL THEN (SELECT cut FROM current_book_rank)
    END AS current_rank
    FROM registered r CROSS JOIN input
  ), changed AS MATERIALIZED (
    SELECT r.*,CASE WHEN r.allow_rank_history AND r.book_rank_copy_cut IS NOT NULL
        AND r.book_rank_copy_cut IS DISTINCT FROM r.current_rank
      THEN CASE WHEN r.book_rank_copy_cut->'scope'='true'::jsonb THEN r.current_rank
        ELSE search.discovery_book_rank_registered_cut(input.physical,input.incarnation,r.consumer,r.retained_capture) END
    END AS terminal_rank
    FROM ranked r CROSS JOIN input
  ), qualified AS MATERIALIZED (
    SELECT r.*,CASE WHEN r.book_rank_copy_cut=r.current_rank THEN r.current_rank
      WHEN r.terminal_rank IS NOT NULL AND search.discovery_book_pit_open_excludes(
        input.physical,r.consumer,r.book_rank_copy_cut,r.terminal_rank,r.retained_capture
      ) THEN r.terminal_rank
    END AS retained_rank
    FROM changed r CROSS JOIN input
  ), claimed AS (
    UPDATE search.public_filter_pit_claim c SET state='retained',consumer_work=coalesce(i.retained_work,c.consumer_work)
    FROM input,qualified i,semantic.public_filter_bootstrap b
    WHERE (c.partition_no,c.registration,c.bootstrap)=(i.partition_no,i.registration,i.bootstrap)
      AND c.state='opening' AND c.consumer_work IS NOT NULL AND c.deadline>input.now_ms
      AND ((i.previous_work IS NULL AND i.retained_work IS NULL)
        OR (i.previous_work=c.consumer_work AND i.retained_work IS NOT NULL))
      AND (b.partition_no,b.bootstrap)=(c.partition_no,c.bootstrap) AND b.state='begun'
      AND b.snapshot_kind='pit' AND b.queried IS NULL AND b.coverage_publication IS NOT NULL
      AND b.publication_job IS NULL
      AND (i.reference_token IS NULL OR (i.require_book_rank AND i.expires>input.now_ms AND i.reference_deadline>input.now_ms))
      AND (i.require_book_rank IS NOT TRUE OR i.retained_rank IS NOT NULL)
    RETURNING c.partition_no,c.bootstrap
  ), retained AS (
    INSERT INTO search.public_filter_observation(
      partition_no,observation,registration,queried,covered,expires_at,state,book_rank_copy_cut)
    SELECT i.partition_no,i.observation,i.registration,i.queried,i.covered,i.expires,'open',
      i.retained_rank
      FROM claimed c JOIN qualified i USING(partition_no,bootstrap)
    RETURNING partition_no,observation,book_rank_copy_cut
  ), owned AS (
    INSERT INTO search.public_filter_pit(partition_no,observation,id,locator,state)
    SELECT o.partition_no,o.observation,i.hash,i.pit,'owned'
      FROM retained o JOIN registered i USING(partition_no,observation)
    RETURNING partition_no,observation
  ), referenced AS (
    INSERT INTO search.public_filter_reference(partition_no,observation,token,expires_at)
    SELECT o.partition_no,o.observation,i.reference_token,least(i.reference_deadline,input.now_ms+300000)
      FROM owned o JOIN retained r USING(partition_no,observation)
      JOIN registered i USING(partition_no,observation) CROSS JOIN input
    WHERE i.reference_token IS NOT NULL AND r.book_rank_copy_cut IS NOT NULL
    RETURNING partition_no,observation,token
  )
  SELECT o.observation AS id,f.token AS reference_token,
    r.book_rank_copy_cut->'scope'='true'::jsonb AS rank_scoped,
    (q.terminal_rank IS NOT NULL AND q.current_rank IS DISTINCT FROM q.book_rank_copy_cut) AS rank_history_used
  FROM owned o JOIN retained r USING(partition_no,observation) JOIN qualified q USING(partition_no,observation)
  LEFT JOIN referenced f USING(partition_no,observation);
END
$_$;

-- migrate:down

CREATE OR REPLACE FUNCTION search.retain_serving_filter_pits(text, text, jsonb) RETURNS TABLE(id text, reference_token uuid, rank_scoped boolean, rank_history_used boolean)
    LANGUAGE plpgsql
    AS $_$
#variable_conflict use_column
BEGIN
  IF current_setting('transaction_isolation') NOT IN ('read committed','read uncommitted') THEN
    RAISE EXCEPTION USING ERRCODE='PFT01', MESSAGE='PIT retention requires a fresh publication snapshot';
  END IF;

  -- The write must take its own snapshot after publication releases this lock.
  PERFORM pg_advisory_xact_lock_shared(hashtextextended($1,741));
  RETURN QUERY
  WITH input(physical,incarnation,claims,now_ms) AS (
    VALUES ($1,$2,$3,floor(extract(epoch FROM clock_timestamp())*1000)::bigint)
  ),
  target AS MATERIALIZED (
    SELECT t.partition_no,t.physical_target FROM input,search.lock_retained_copy_target(0,input.physical) t
    WHERE t.incarnation=input.incarnation AND NOT EXISTS (
      SELECT 1 FROM search.identity_writer_gate g
      WHERE g.partition_no=0 AND g.physical_target=input.physical AND g.publication_fence IS NOT NULL
    )
  ), registered AS MATERIALIZED (
    SELECT t.partition_no,i.* FROM input CROSS JOIN target t
    JOIN search.public_filter_registration r USING(partition_no,physical_target)
    JOIN jsonb_to_recordset(input.claims) AS i(registration text,bootstrap uuid,observation text,
      consumer text,queried text,covered text,expires bigint,hash text,pit text,previous_work text,retained_work text,
      book_rank_copy_cut jsonb,require_book_rank boolean,allow_rank_history boolean,
      reference_token uuid,reference_deadline bigint)
      ON i.registration=r.id AND i.consumer=r.consumer
    WHERE r.state='active'
    ORDER BY r.id,i.bootstrap FOR SHARE OF r
  ), current_book_rank AS MATERIALIZED (
    SELECT search.discovery_book_rank_copy_cut(input.physical,input.incarnation) AS cut
    FROM input WHERE EXISTS (
      SELECT FROM registered WHERE book_rank_copy_cut IS NOT NULL
        AND (book_rank_copy_cut->'scope'='true'::jsonb) IS NOT TRUE
    )
  ), ranked AS MATERIALIZED (
    SELECT r.*,CASE
      WHEN r.book_rank_copy_cut->'scope'='true'::jsonb
        THEN search.discovery_book_rank_registered_cut(input.physical,input.incarnation,r.consumer)
      WHEN r.book_rank_copy_cut IS NOT NULL THEN (SELECT cut FROM current_book_rank)
    END AS current_rank
    FROM registered r CROSS JOIN input
  ), changed AS MATERIALIZED (
    SELECT r.*,CASE WHEN r.allow_rank_history AND r.book_rank_copy_cut IS NOT NULL
        AND r.book_rank_copy_cut IS DISTINCT FROM r.current_rank
      THEN CASE WHEN r.book_rank_copy_cut->'scope'='true'::jsonb THEN r.current_rank
        ELSE search.discovery_book_rank_registered_cut(input.physical,input.incarnation,r.consumer) END
    END AS terminal_rank
    FROM ranked r CROSS JOIN input
  ), qualified AS MATERIALIZED (
    SELECT r.*,CASE WHEN r.book_rank_copy_cut=r.current_rank THEN r.current_rank
      WHEN r.terminal_rank IS NOT NULL AND search.discovery_book_pit_open_excludes(
        input.physical,r.consumer,r.book_rank_copy_cut,r.terminal_rank
      ) THEN r.terminal_rank
    END AS retained_rank
    FROM changed r CROSS JOIN input
  ), claimed AS (
    UPDATE search.public_filter_pit_claim c SET state='retained',consumer_work=coalesce(i.retained_work,c.consumer_work)
    FROM input,qualified i,semantic.public_filter_bootstrap b
    WHERE (c.partition_no,c.registration,c.bootstrap)=(i.partition_no,i.registration,i.bootstrap)
      AND c.state='opening' AND c.consumer_work IS NOT NULL AND c.deadline>input.now_ms
      AND ((i.previous_work IS NULL AND i.retained_work IS NULL)
        OR (i.previous_work=c.consumer_work AND i.retained_work IS NOT NULL))
      AND (b.partition_no,b.bootstrap)=(c.partition_no,c.bootstrap) AND b.state='begun'
      AND b.snapshot_kind='pit' AND b.queried IS NULL AND b.coverage_publication IS NOT NULL
      AND b.publication_job IS NULL
      AND (i.reference_token IS NULL OR (i.require_book_rank AND i.expires>input.now_ms AND i.reference_deadline>input.now_ms))
      AND (i.require_book_rank IS NOT TRUE OR i.retained_rank IS NOT NULL)
    RETURNING c.partition_no,c.bootstrap
  ), retained AS (
    INSERT INTO search.public_filter_observation(
      partition_no,observation,registration,queried,covered,expires_at,state,book_rank_copy_cut)
    SELECT i.partition_no,i.observation,i.registration,i.queried,i.covered,i.expires,'open',
      i.retained_rank
      FROM claimed c JOIN qualified i USING(partition_no,bootstrap)
    RETURNING partition_no,observation,book_rank_copy_cut
  ), owned AS (
    INSERT INTO search.public_filter_pit(partition_no,observation,id,locator,state)
    SELECT o.partition_no,o.observation,i.hash,i.pit,'owned'
      FROM retained o JOIN registered i USING(partition_no,observation)
    RETURNING partition_no,observation
  ), referenced AS (
    INSERT INTO search.public_filter_reference(partition_no,observation,token,expires_at)
    SELECT o.partition_no,o.observation,i.reference_token,least(i.reference_deadline,input.now_ms+300000)
      FROM owned o JOIN retained r USING(partition_no,observation)
      JOIN registered i USING(partition_no,observation) CROSS JOIN input
    WHERE i.reference_token IS NOT NULL AND r.book_rank_copy_cut IS NOT NULL
    RETURNING partition_no,observation,token
  )
  SELECT o.observation AS id,f.token AS reference_token,
    r.book_rank_copy_cut->'scope'='true'::jsonb AS rank_scoped,
    (q.terminal_rank IS NOT NULL AND q.current_rank IS DISTINCT FROM q.book_rank_copy_cut) AS rank_history_used
  FROM owned o JOIN retained r USING(partition_no,observation) JOIN qualified q USING(partition_no,observation)
  LEFT JOIN referenced f USING(partition_no,observation);
END
$_$;

CREATE OR REPLACE FUNCTION search.open_ranked_book_pit_claim(text, uuid, text, bigint, text, text, text, boolean) RETURNS TABLE(consumer text, cut jsonb)
    LANGUAGE sql
    AS $_$
WITH eligible AS MATERIALIZED (
  SELECT c.bootstrap,c.deadline,r.consumer,t.physical_target,t.incarnation
  FROM search.public_filter_pit_claim c
  JOIN semantic.public_filter_bootstrap b USING(partition_no,bootstrap)
  JOIN core.partition p USING(partition_no)
  JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(c.partition_no,c.registration)
  JOIN search.public_filter_target t ON (t.partition_no,t.physical_target)=(r.partition_no,r.physical_target)
  WHERE (c.partition_no,c.registration,c.bootstrap)=(0,$1,$2)
    AND b.state='begun' AND b.queried IS NULL AND b.coverage_publication IS NOT NULL
    AND b.snapshot_kind='pit' AND b.consumer=$3 AND p.epoch=b.owner_epoch AND p.write_state='active'
    AND c.state='new' AND c.deadline>$4
    AND (($7::text IS NOT NULL AND c.consumer_work IS NULL) OR ($7::text IS NULL AND c.consumer_work IS NOT NULL))
    AND r.state='active' AND r.consumer=$5 AND t.incarnation=$6
  FOR UPDATE OF c
), qualified AS MATERIALIZED (
  SELECT *,CASE WHEN $8 THEN search.discovery_book_rank_registered_cut(physical_target,incarnation,consumer)
      ELSE search.discovery_book_rank_copy_cut(physical_target,incarnation) END AS cut FROM eligible
  WHERE deadline>floor(extract(epoch FROM clock_timestamp())*1000)::bigint
), opened AS (
  UPDATE search.public_filter_pit_claim c SET state='opening',consumer_work=coalesce($7::text,c.consumer_work)
  FROM qualified q
  WHERE (c.partition_no,c.registration,c.bootstrap)=(0,$1,q.bootstrap) AND c.state='new' AND q.cut IS NOT NULL
  RETURNING q.consumer,q.cut
)
SELECT consumer,cut FROM opened
UNION ALL SELECT NULL,NULL FROM qualified WHERE cut IS NULL
$_$;


DROP FUNCTION semantic.attach_discovery_book_request(text,bigint,text,uuid,text,text,text,jsonb,text[],uuid,bigint);
DROP FUNCTION semantic.discovery_book_request_parent(text,bigint,text,uuid,text,text,text,jsonb,text[]);
DROP FUNCTION semantic.discovery_book_request_parent_current(text,text,text,uuid,uuid);


CREATE OR REPLACE FUNCTION semantic.retain_public_filter_publication_coverage() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.coverage_publication IS DISTINCT FROM OLD.coverage_publication
    OR NEW.book_withdrawals IS DISTINCT FROM OLD.book_withdrawals THEN
    RAISE EXCEPTION 'Original publication coverage binding is immutable' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;

ALTER TABLE semantic.public_filter_bootstrap DROP COLUMN book_request_capture;
