-- migrate:up

CREATE OR REPLACE FUNCTION semantic.public_filter_mixed_coverage(physical_target text, incarnation text, child_definition uuid, parent_bootstrap uuid, encoded_consumer text, prefer_book_view boolean) RETURNS TABLE(job uuid, bootstrap uuid, registration text, definition uuid, consumer text, generation bigint, covered_generation bigint, coverage_root text, coverage_keys text[])
    LANGUAGE plpgsql STABLE ROWS 1
    AS $_$
#variable_conflict use_column
DECLARE
  physical_state text;
  physical_incarnation uuid;
  named_only boolean;
BEGIN
  SELECT g.state,g.incarnation INTO physical_state,physical_incarnation
    FROM search.discovery_generation g
    WHERE (g.partition_no,g.prefix,g.generation)=(0,
      regexp_replace($1,'discovery-g[1-9][0-9]*$',''),substring($1 FROM 'discovery-g([1-9][0-9]{0,17})$')::bigint)
      AND g.index_uuid=$2 AND g.state IN ('active','ready','retiring');
  named_only := physical_state IN ('ready','retiring');
  -- Ready and retiring copies require their published Book view. A serving
  -- Book attachment on an active copy can use the same keyed proof when the
  -- view still identifies the current release and physical allocation.
  IF named_only OR ($6 AND physical_state='active') THEN
    RETURN QUERY WITH child AS MATERIALIZED (
      SELECT d.*,semantic.discovery_read_domain(d.capture) AS domain
      FROM semantic.public_filter_read_definition d
      WHERE (d.partition_no,d.read_definition)=(0,$3) AND '["domain","accounts"]'=ANY(d.coverage_keys)
        AND semantic.discovery_book_view_capture(d.capture)
    ), parent AS MATERIALIZED (
      SELECT v.bootstrap,v.definition,r.id,r.consumer
      FROM child c
      JOIN search.discovery_book_view v ON v.partition_no=0
        AND v.prefix=regexp_replace($1,'discovery-g[1-9][0-9]*$','')
        AND v.prefix||'discovery-g'||v.generation::text=$1 AND v.index_uuid=$2
        AND v.release_digest=c.release_digest AND ($4 IS NULL OR v.bootstrap=$4)
        AND (named_only OR (v.incarnation=physical_incarnation AND (v.release_head,v.release_digest)=(
          SELECT head,digest FROM semantic.definition_activation WHERE route=0 ORDER BY head DESC LIMIT 1)))
      JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(0,v.registration)
        AND r.physical_target=$1 AND r.consumer=CASE WHEN v.definition=$3 THEN $5
          ELSE semantic.public_filter_mixed_consumer_for_definition($5,$3,v.definition) END
      JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(0,v.definition)
        AND (d.source_id,d.configuration,d.release_digest)=(c.source_id,c.configuration,c.release_digest)
      WHERE semantic.discovery_read_domain(d.capture)=c.domain AND d.coverage_keys @> c.coverage_keys
        AND d.dependency_keys @> c.dependency_keys
        AND NOT EXISTS (SELECT FROM jsonb_array_elements(c.dependency_keys) k WHERE NOT EXISTS (
          SELECT FROM jsonb_array_elements(d.dependency_keys) enrolled WHERE enrolled=k))
    )
    SELECT proof.* FROM parent p CROSS JOIN LATERAL
      semantic.public_filter_exact_scope_coverage($1,$2,p.definition,p.bootstrap,p.consumer) proof
    WHERE (proof.registration,proof.definition,proof.bootstrap)=(p.id,p.definition,p.bootstrap)
      AND NOT EXISTS (SELECT FROM semantic.public_filter_effective_homes(proof.registration,proof.bootstrap,NULL,1))
      AND NOT EXISTS (SELECT FROM semantic.public_filter_privacy_pending WHERE live AND input_key=ANY(proof.coverage_keys))
      AND NOT EXISTS (SELECT FROM search.public_filter_first_change_v1(proof.registration,proof.generation))
    LIMIT 1;
    IF FOUND OR named_only THEN RETURN; END IF;
  END IF;
  -- A pinned same-definition call already names the original. This also terminates
  -- the recursive lookups made by older native coverage implementations.
  IF $4 IS NOT NULL AND EXISTS (
    SELECT FROM semantic.public_filter_bootstrap WHERE (partition_no,bootstrap,read_definition)=(0,$4,$3)
  ) THEN
    RETURN QUERY SELECT c.* FROM semantic.public_filter_exact_scope_coverage($1,$2,$3,$4,$5) c;
    RETURN;
  END IF;
  RETURN QUERY WITH child AS MATERIALIZED (
    SELECT d.*,semantic.discovery_read_domain(d.capture) AS domain
    FROM semantic.public_filter_read_definition d
    WHERE (d.partition_no,d.read_definition)=(0,$3) AND '["domain","accounts"]'=ANY(d.coverage_keys)
  ), parents AS MATERIALIZED (
    SELECT b.bootstrap,d.read_definition,r.consumer
    FROM child c JOIN search.public_filter_registration r ON r.partition_no=0 AND r.physical_target=$1 AND r.state='active'
    JOIN search.public_filter_coverage_home h ON (h.partition_no,h.registration,h.source_home)=(0,r.id,0)
      AND h.acknowledged_baseline=h.baseline_bootstrap AND NOT h.behind
    JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=(0,h.baseline_bootstrap)
      AND ($4 IS NULL OR b.bootstrap=$4) AND b.state='adopted' AND b.coverage_sealed
      AND b.coverage_publication IS NULL AND b.publication_job IS NULL
    JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(0,b.read_definition)
      AND (d.source_id,d.configuration,d.release_digest)=(c.source_id,c.configuration,c.release_digest)
    CROSS JOIN LATERAL (SELECT semantic.discovery_read_domain(d.capture) AS domain OFFSET 0) shape
    WHERE shape.domain->'kinds'=c.domain->'kinds'
      AND (shape.domain->'complete'='true'::jsonb OR c.domain->'complete'='false'::jsonb)
      AND d.coverage_keys @> c.coverage_keys AND d.dependency_keys @> c.dependency_keys
      AND NOT EXISTS (SELECT FROM jsonb_array_elements(c.dependency_keys) k WHERE NOT EXISTS (
        SELECT FROM jsonb_array_elements(d.dependency_keys) enrolled WHERE enrolled=k))
      AND r.consumer=CASE WHEN d.read_definition=$3 THEN $5
        ELSE semantic.public_filter_mixed_consumer_for_definition($5,$3,d.read_definition) END
    ORDER BY (d.read_definition=$3) DESC,b.bootstrap
  )
  SELECT proof.* FROM parents p CROSS JOIN LATERAL
    semantic.public_filter_exact_scope_coverage($1,$2,p.read_definition,p.bootstrap,p.consumer) proof
  WHERE NOT EXISTS (SELECT FROM semantic.public_filter_effective_homes(proof.registration,proof.bootstrap,NULL,1))
    AND NOT EXISTS (SELECT FROM semantic.public_filter_privacy_pending WHERE live AND input_key=ANY(proof.coverage_keys))
    AND NOT EXISTS (SELECT FROM search.public_filter_first_change_v1(proof.registration,proof.generation))
  LIMIT 1;
  IF FOUND THEN RETURN; END IF;
  RETURN QUERY SELECT c.* FROM semantic.public_filter_exact_scope_coverage($1,$2,$3,$4,$5) c;
END
$_$;

CREATE OR REPLACE FUNCTION semantic.public_filter_mixed_coverage(physical_target text, incarnation text, child_definition uuid, parent_bootstrap uuid, encoded_consumer text) RETURNS TABLE(job uuid, bootstrap uuid, registration text, definition uuid, consumer text, generation bigint, covered_generation bigint, coverage_root text, coverage_keys text[])
    LANGUAGE sql STABLE ROWS 1
    AS $$
  SELECT * FROM semantic.public_filter_mixed_coverage($1,$2,$3,$4,$5,false)
$$;

CREATE OR REPLACE FUNCTION semantic.attach_discovery_book_pit(text, text, uuid, text[], uuid, text, text, text, integer, text, bigint, text, text, text[] DEFAULT NULL::text[], bigint DEFAULT NULL::bigint) RETURNS TABLE(bootstrap uuid, read_definition text, consumer text, snapshot_kind text, owner_epoch integer, state text, queried text, coverage_publication text, coverage_generation text, withdrawal_digest text, ready_placement boolean, registration_bound boolean, rank_status text, rank_consumer text, rank_cut jsonb)
    LANGUAGE plpgsql
    AS $_$
#variable_conflict use_column
DECLARE
  attachment record;
  ranked record;
  admission text;
BEGIN
  WITH guest AS MATERIALIZED (
    SELECT 1 WHERE semantic.discovery_book_capture_registration_bound($10,$1,$2,$12,$13)
  ), parent AS MATERIALIZED (
    SELECT * FROM semantic.public_filter_mixed_coverage($1,$2,$3,NULL,$12,true)
    WHERE EXISTS (SELECT FROM guest)
  ), attached AS (
    INSERT INTO semantic.public_filter_bootstrap
      (partition_no,bootstrap,read_definition,request_key,consumer,snapshot_kind,native_snapshot,
       owner_epoch,source_position,state,coverage_generation,coverage_publication,book_withdrawals)
    SELECT 0,$5,$3,$6::text||':'||parent.job::text,$7,$8,pg_current_snapshot(),
           p.epoch,p.position,'begun',parent.generation,parent.job,NULL::jsonb
    FROM parent JOIN core.partition p ON p.partition_no=0 AND p.write_state='active' AND p.epoch=$9
    WHERE NOT EXISTS (
      SELECT FROM semantic.public_filter_effective_homes(parent.registration,parent.bootstrap,NULL,1)
    ) AND NOT EXISTS (
      SELECT FROM semantic.public_filter_privacy_pending k WHERE k.live AND k.input_key=ANY(parent.coverage_keys || $4::text[])
    ) AND NOT EXISTS (
      SELECT FROM semantic.public_filter_privacy_head h WHERE h.population_fenced
    )
    ON CONFLICT(partition_no,request_key) WHERE state='begun' AND coverage_publication IS NOT NULL
    DO UPDATE SET request_key=EXCLUDED.request_key
    RETURNING bootstrap,read_definition::text,consumer,snapshot_kind,owner_epoch,state,queried,
      coverage_publication::text,coverage_generation::text,
      encode(sha256(convert_to(book_withdrawals::text,'UTF8')),'hex') AS withdrawal_digest
  ), claimed AS (
    INSERT INTO search.public_filter_pit_claim(partition_no,registration,bootstrap,deadline,target_prefix,retry_after)
    SELECT 0,$10,bootstrap,$11,regexp_replace($1,'(subjects|discovery)-g[1-9][0-9]*$',''),$11 FROM attached
    RETURNING bootstrap
  )
  SELECT b.*,NULL::boolean AS ready_placement,true AS registration_bound INTO attachment FROM attached b JOIN claimed USING(bootstrap)
  UNION ALL SELECT NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,
    (SELECT ready FROM core.partition_coverage WHERE singleton), EXISTS (SELECT FROM guest)
  WHERE NOT EXISTS (SELECT FROM claimed);

  -- Finish attachment (including the registration FK) before taking the grant's
  -- fresh read-committed snapshot. Engine dispatch follows the outer commit.
  IF $14 IS NOT NULL AND attachment.bootstrap=$5
    AND current_setting('transaction_isolation')='read committed' THEN
    SELECT r.consumer,r.cut INTO ranked FROM search.open_ranked_book_pit_claim(
      $10,$5,$7,$15,$12,$2,$14[1]||attachment.coverage_publication||$14[2],true
    ) r;
    admission := CASE WHEN NOT FOUND THEN 'refused'
      WHEN ranked.consumer IS NULL THEN 'pending' ELSE 'granted' END;
    rank_consumer := ranked.consumer;
    rank_cut := ranked.cut;
  END IF;
  RETURN QUERY SELECT attachment.bootstrap,attachment.read_definition,attachment.consumer,attachment.snapshot_kind,
    attachment.owner_epoch,attachment.state,attachment.queried,attachment.coverage_publication,
    attachment.coverage_generation,attachment.withdrawal_digest,attachment.ready_placement,attachment.registration_bound,
    admission,rank_consumer,rank_cut;
END
$_$;

-- migrate:down

CREATE OR REPLACE FUNCTION semantic.attach_discovery_book_pit(text, text, uuid, text[], uuid, text, text, text, integer, text, bigint, text, text, text[] DEFAULT NULL::text[], bigint DEFAULT NULL::bigint) RETURNS TABLE(bootstrap uuid, read_definition text, consumer text, snapshot_kind text, owner_epoch integer, state text, queried text, coverage_publication text, coverage_generation text, withdrawal_digest text, ready_placement boolean, registration_bound boolean, rank_status text, rank_consumer text, rank_cut jsonb)
    LANGUAGE plpgsql
    AS $_$
#variable_conflict use_column
DECLARE
  attachment record;
  ranked record;
  admission text;
BEGIN
  WITH guest AS MATERIALIZED (
    SELECT 1 WHERE semantic.discovery_book_capture_registration_bound($10,$1,$2,$12,$13)
  ), parent AS MATERIALIZED (
    SELECT * FROM semantic.public_filter_mixed_coverage($1,$2,$3,NULL,$12)
    WHERE EXISTS (SELECT FROM guest)
  ), attached AS (
    INSERT INTO semantic.public_filter_bootstrap
      (partition_no,bootstrap,read_definition,request_key,consumer,snapshot_kind,native_snapshot,
       owner_epoch,source_position,state,coverage_generation,coverage_publication,book_withdrawals)
    SELECT 0,$5,$3,$6::text||':'||parent.job::text,$7,$8,pg_current_snapshot(),
           p.epoch,p.position,'begun',parent.generation,parent.job,NULL::jsonb
    FROM parent JOIN core.partition p ON p.partition_no=0 AND p.write_state='active' AND p.epoch=$9
    WHERE NOT EXISTS (
      SELECT FROM semantic.public_filter_effective_homes(parent.registration,parent.bootstrap,NULL,1)
    ) AND NOT EXISTS (
      SELECT FROM semantic.public_filter_privacy_pending k WHERE k.live AND k.input_key=ANY(parent.coverage_keys || $4::text[])
    ) AND NOT EXISTS (
      SELECT FROM semantic.public_filter_privacy_head h WHERE h.population_fenced
    )
    ON CONFLICT(partition_no,request_key) WHERE state='begun' AND coverage_publication IS NOT NULL
    DO UPDATE SET request_key=EXCLUDED.request_key
    RETURNING bootstrap,read_definition::text,consumer,snapshot_kind,owner_epoch,state,queried,
      coverage_publication::text,coverage_generation::text,
      encode(sha256(convert_to(book_withdrawals::text,'UTF8')),'hex') AS withdrawal_digest
  ), claimed AS (
    INSERT INTO search.public_filter_pit_claim(partition_no,registration,bootstrap,deadline,target_prefix,retry_after)
    SELECT 0,$10,bootstrap,$11,regexp_replace($1,'(subjects|discovery)-g[1-9][0-9]*$',''),$11 FROM attached
    RETURNING bootstrap
  )
  SELECT b.*,NULL::boolean AS ready_placement,true AS registration_bound INTO attachment FROM attached b JOIN claimed USING(bootstrap)
  UNION ALL SELECT NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,
    (SELECT ready FROM core.partition_coverage WHERE singleton), EXISTS (SELECT FROM guest)
  WHERE NOT EXISTS (SELECT FROM claimed);

  -- Finish attachment (including the registration FK) before taking the grant's
  -- fresh read-committed snapshot. Engine dispatch follows the outer commit.
  IF $14 IS NOT NULL AND attachment.bootstrap=$5
    AND current_setting('transaction_isolation')='read committed' THEN
    SELECT r.consumer,r.cut INTO ranked FROM search.open_ranked_book_pit_claim(
      $10,$5,$7,$15,$12,$2,$14[1]||attachment.coverage_publication||$14[2],true
    ) r;
    admission := CASE WHEN NOT FOUND THEN 'refused'
      WHEN ranked.consumer IS NULL THEN 'pending' ELSE 'granted' END;
    rank_consumer := ranked.consumer;
    rank_cut := ranked.cut;
  END IF;
  RETURN QUERY SELECT attachment.bootstrap,attachment.read_definition,attachment.consumer,attachment.snapshot_kind,
    attachment.owner_epoch,attachment.state,attachment.queried,attachment.coverage_publication,
    attachment.coverage_generation,attachment.withdrawal_digest,attachment.ready_placement,attachment.registration_bound,
    admission,rank_consumer,rank_cut;
END
$_$;

CREATE OR REPLACE FUNCTION semantic.public_filter_mixed_coverage(physical_target text, incarnation text, child_definition uuid, parent_bootstrap uuid, encoded_consumer text) RETURNS TABLE(job uuid, bootstrap uuid, registration text, definition uuid, consumer text, generation bigint, covered_generation bigint, coverage_root text, coverage_keys text[])
    LANGUAGE plpgsql STABLE ROWS 1
    AS $_$
#variable_conflict use_column
BEGIN
  -- A copy outside global serving can satisfy only this compound Book capture.
  -- The child may vary title, keyword and range operands. Reopen the exact
  -- installed parent rather than scanning other preparations on this copy.
  IF EXISTS (
    SELECT FROM search.discovery_generation g
    WHERE (g.partition_no,g.prefix,g.generation)=(0,
      regexp_replace($1,'discovery-g[1-9][0-9]*$',''),substring($1 FROM 'discovery-g([1-9][0-9]{0,17})$')::bigint)
      AND g.index_uuid=$2
      AND g.state IN ('ready','retiring')
  ) THEN
    RETURN QUERY WITH child AS MATERIALIZED (
      SELECT d.*,semantic.discovery_read_domain(d.capture) AS domain
      FROM semantic.public_filter_read_definition d
      WHERE (d.partition_no,d.read_definition)=(0,$3) AND '["domain","accounts"]'=ANY(d.coverage_keys)
        AND semantic.discovery_book_view_capture(d.capture)
    ), parent AS MATERIALIZED (
      SELECT v.bootstrap,v.definition,r.id,r.consumer
      FROM child c
      JOIN search.discovery_book_view v ON v.partition_no=0
        AND v.prefix=regexp_replace($1,'discovery-g[1-9][0-9]*$','')
        AND v.prefix||'discovery-g'||v.generation::text=$1 AND v.index_uuid=$2
        AND v.release_digest=c.release_digest AND ($4 IS NULL OR v.bootstrap=$4)
      JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(0,v.registration)
        AND r.physical_target=$1 AND r.consumer=CASE WHEN v.definition=$3 THEN $5
          ELSE semantic.public_filter_mixed_consumer_for_definition($5,$3,v.definition) END
      JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(0,v.definition)
        AND (d.source_id,d.configuration,d.release_digest)=(c.source_id,c.configuration,c.release_digest)
      WHERE semantic.discovery_read_domain(d.capture)=c.domain AND d.coverage_keys @> c.coverage_keys
        AND d.dependency_keys @> c.dependency_keys
        AND NOT EXISTS (SELECT FROM jsonb_array_elements(c.dependency_keys) k WHERE NOT EXISTS (
          SELECT FROM jsonb_array_elements(d.dependency_keys) enrolled WHERE enrolled=k))
    )
    SELECT proof.* FROM parent p CROSS JOIN LATERAL
      semantic.public_filter_exact_scope_coverage($1,$2,p.definition,p.bootstrap,p.consumer) proof
    WHERE (proof.registration,proof.definition,proof.bootstrap)=(p.id,p.definition,p.bootstrap)
      AND NOT EXISTS (SELECT FROM semantic.public_filter_effective_homes(proof.registration,proof.bootstrap,NULL,1))
      AND NOT EXISTS (SELECT FROM semantic.public_filter_privacy_pending WHERE live AND input_key=ANY(proof.coverage_keys))
      AND NOT EXISTS (SELECT FROM search.public_filter_first_change_v1(proof.registration,proof.generation))
    LIMIT 1;
    RETURN;
  END IF;
  -- A pinned same-definition call already names the original. This also terminates
  -- the recursive lookups made by older native coverage implementations.
  IF $4 IS NOT NULL AND EXISTS (
    SELECT FROM semantic.public_filter_bootstrap WHERE (partition_no,bootstrap,read_definition)=(0,$4,$3)
  ) THEN
    RETURN QUERY SELECT c.* FROM semantic.public_filter_exact_scope_coverage($1,$2,$3,$4,$5) c;
    RETURN;
  END IF;
  RETURN QUERY WITH child AS MATERIALIZED (
    SELECT d.*,semantic.discovery_read_domain(d.capture) AS domain
    FROM semantic.public_filter_read_definition d
    WHERE (d.partition_no,d.read_definition)=(0,$3) AND '["domain","accounts"]'=ANY(d.coverage_keys)
  ), parents AS MATERIALIZED (
    SELECT b.bootstrap,d.read_definition,r.consumer
    FROM child c JOIN search.public_filter_registration r ON r.partition_no=0 AND r.physical_target=$1 AND r.state='active'
    JOIN search.public_filter_coverage_home h ON (h.partition_no,h.registration,h.source_home)=(0,r.id,0)
      AND h.acknowledged_baseline=h.baseline_bootstrap AND NOT h.behind
    JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=(0,h.baseline_bootstrap)
      AND ($4 IS NULL OR b.bootstrap=$4) AND b.state='adopted' AND b.coverage_sealed
      AND b.coverage_publication IS NULL AND b.publication_job IS NULL
    JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(0,b.read_definition)
      AND (d.source_id,d.configuration,d.release_digest)=(c.source_id,c.configuration,c.release_digest)
    CROSS JOIN LATERAL (SELECT semantic.discovery_read_domain(d.capture) AS domain OFFSET 0) shape
    WHERE shape.domain->'kinds'=c.domain->'kinds'
      AND (shape.domain->'complete'='true'::jsonb OR c.domain->'complete'='false'::jsonb)
      AND d.coverage_keys @> c.coverage_keys AND d.dependency_keys @> c.dependency_keys
      AND NOT EXISTS (SELECT FROM jsonb_array_elements(c.dependency_keys) k WHERE NOT EXISTS (
        SELECT FROM jsonb_array_elements(d.dependency_keys) enrolled WHERE enrolled=k))
      AND r.consumer=CASE WHEN d.read_definition=$3 THEN $5
        ELSE semantic.public_filter_mixed_consumer_for_definition($5,$3,d.read_definition) END
    ORDER BY (d.read_definition=$3) DESC,b.bootstrap
  )
  SELECT proof.* FROM parents p CROSS JOIN LATERAL
    semantic.public_filter_exact_scope_coverage($1,$2,p.read_definition,p.bootstrap,p.consumer) proof
  WHERE NOT EXISTS (SELECT FROM semantic.public_filter_effective_homes(proof.registration,proof.bootstrap,NULL,1))
    AND NOT EXISTS (SELECT FROM semantic.public_filter_privacy_pending WHERE live AND input_key=ANY(proof.coverage_keys))
    AND NOT EXISTS (SELECT FROM search.public_filter_first_change_v1(proof.registration,proof.generation))
  LIMIT 1;
  IF FOUND THEN RETURN; END IF;
  RETURN QUERY SELECT c.* FROM semantic.public_filter_exact_scope_coverage($1,$2,$3,$4,$5) c;
END
$_$;

DROP FUNCTION semantic.public_filter_mixed_coverage(text,text,uuid,uuid,text,boolean);
