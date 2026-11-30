-- migrate:up
CREATE OR REPLACE FUNCTION semantic.public_filter_mixed_coverage(physical_target text, incarnation text, child_definition uuid, parent_bootstrap uuid, encoded_consumer text) RETURNS TABLE(job uuid, bootstrap uuid, registration text, definition uuid, consumer text, generation bigint, covered_generation bigint, coverage_root text, coverage_keys text[])
    LANGUAGE plpgsql STABLE ROWS 1
    SET plan_cache_mode TO 'force_generic_plan'
    SET join_collapse_limit TO '1'
    SET enable_seqscan TO 'off'
    AS $_$
#variable_conflict use_column
DECLARE candidate record; prior uuid; first_prior uuid;
BEGIN
  IF $4 IS NOT NULL THEN
    SELECT d.read_definition,CASE WHEN d.read_definition=$3 THEN $5
      ELSE semantic.public_filter_mixed_consumer_for_definition($5,$3,d.read_definition) END AS consumer INTO candidate
    FROM (SELECT d.*,CASE WHEN d.mixed_repair_domain IS NULL THEN semantic.public_filter_mixed_page_scope(d.capture) END AS scope FROM semantic.public_filter_read_definition d WHERE (d.partition_no,d.read_definition)=(0,$3) AND '["domain","accounts"]'=ANY(d.coverage_keys)) child
    JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=(0,$4)
    JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(b.partition_no,b.read_definition)
    WHERE (d.partition_no,d.source_id,d.configuration,d.release_digest)=(child.partition_no,child.source_id,child.configuration,child.release_digest)
      AND '["domain","accounts"]'=ANY(d.coverage_keys) AND (d.read_definition=child.read_definition OR ((child.mixed_repair_domain IS NOT NULL AND d.mixed_repair_domain IS NOT NULL
      AND md5((d.mixed_repair_domain->'kinds')::text)=md5((child.mixed_repair_domain->'kinds')::text)
      AND d.mixed_repair_domain->'kinds'=child.mixed_repair_domain->'kinds'
      AND (d.mixed_repair_domain->'complete'='true'::jsonb OR child.mixed_repair_domain->'complete'='false'::jsonb)
      AND d.coverage_keys @> child.coverage_keys AND d.dependency_keys @> child.dependency_keys
      AND NOT EXISTS (SELECT FROM jsonb_array_elements(child.dependency_keys) required
        WHERE NOT EXISTS (SELECT FROM jsonb_array_elements(d.dependency_keys) enrolled WHERE enrolled=required)))
        OR (child.mixed_repair_domain IS NULL AND d.coverage_keys=child.coverage_keys AND d.dependency_keys=child.dependency_keys
      AND md5(semantic.public_filter_mixed_page_scope(d.capture)::text)=md5(child.scope::text)
      AND semantic.public_filter_mixed_page_scope(d.capture)=child.scope)));
    IF FOUND THEN
      RETURN QUERY SELECT proof.* FROM semantic.public_filter_mixed_certified_cut($1,$2,candidate.read_definition,$4,candidate.consumer) proof;
    END IF;
    RETURN;
  END IF;

  -- An earlier serving cut locates a donor only. Re-run the same pinned certificate and current
  -- child compatibility before using it, and rediscover a donor if it has lost its native evidence.
  SELECT b.coverage_publication INTO prior FROM semantic.public_filter_bootstrap b
  WHERE (b.partition_no,b.read_definition)=(0,$3) AND b.snapshot_kind='pit' AND b.coverage_publication IS NOT NULL ORDER BY b.coverage_publication LIMIT 1;
  first_prior := prior;
  FOR attempt IN 1..4 LOOP
    EXIT WHEN prior IS NULL;
    RETURN QUERY SELECT p.* FROM semantic.public_filter_mixed_coverage($1,$2,$3,prior,$5) p
      WHERE NOT EXISTS (SELECT FROM semantic.public_filter_effective_homes(p.registration,p.bootstrap,NULL,1))
        AND NOT EXISTS (SELECT FROM semantic.public_filter_privacy_pending pending WHERE pending.live AND pending.input_key=ANY(p.coverage_keys));
    IF FOUND THEN RETURN; END IF;
    -- Each seek skips all serving children that adopted the same historical parent.
    SELECT b.coverage_publication INTO prior FROM semantic.public_filter_bootstrap b
    WHERE (b.partition_no,b.read_definition)=(0,$3) AND b.snapshot_kind='pit'
      AND b.coverage_publication>prior ORDER BY b.coverage_publication LIMIT 1;
  END LOOP;

  RETURN QUERY WITH child AS MATERIALIZED (SELECT d.*,CASE WHEN d.mixed_repair_domain IS NULL THEN semantic.public_filter_mixed_page_scope(d.capture) END AS scope FROM semantic.public_filter_read_definition d WHERE (d.partition_no,d.read_definition)=(0,$3) AND '["domain","accounts"]'=ANY(d.coverage_keys)), possible AS (
    SELECT $3 AS definition,$5 AS consumer,0 AS priority,child.coverage_keys FROM child
    UNION ALL
    SELECT d.read_definition,semantic.public_filter_mixed_consumer_for_definition($5,$3,d.read_definition),1,d.coverage_keys
    FROM child JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.source_id,d.configuration,d.release_digest)=(child.partition_no,child.source_id,child.configuration,child.release_digest)
      AND '["domain","accounts"]'=ANY(d.coverage_keys)
    WHERE d.read_definition<>child.read_definition AND ((child.mixed_repair_domain IS NOT NULL AND d.mixed_repair_domain IS NOT NULL
      AND md5((d.mixed_repair_domain->'kinds')::text)=md5((child.mixed_repair_domain->'kinds')::text)
      AND d.mixed_repair_domain->'kinds'=child.mixed_repair_domain->'kinds'
      AND (d.mixed_repair_domain->'complete'='true'::jsonb OR child.mixed_repair_domain->'complete'='false'::jsonb)
      AND d.coverage_keys @> child.coverage_keys AND d.dependency_keys @> child.dependency_keys
      AND NOT EXISTS (SELECT FROM jsonb_array_elements(child.dependency_keys) required
        WHERE NOT EXISTS (SELECT FROM jsonb_array_elements(d.dependency_keys) enrolled WHERE enrolled=required)))
        OR (child.mixed_repair_domain IS NULL AND d.coverage_keys=child.coverage_keys AND d.dependency_keys=child.dependency_keys
      AND md5(semantic.public_filter_mixed_page_scope(d.capture)::text)=md5(child.scope::text)
      AND semantic.public_filter_mixed_page_scope(d.capture)=child.scope))
  ), settled AS MATERIALIZED (
    SELECT candidate.definition,r.consumer,h.baseline_bootstrap,candidate.priority FROM possible candidate
    JOIN search.public_filter_registration r ON (r.partition_no,r.physical_target)=(0,$1) AND r.state='active'
      AND md5(r.consumer)=md5(candidate.consumer) AND r.consumer=candidate.consumer
    JOIN search.public_filter_coverage_home h ON (h.partition_no,h.registration,h.source_home)=(0,r.id,0)
      AND h.acknowledged_baseline=h.baseline_bootstrap AND NOT h.behind
    JOIN semantic.public_filter_repair_step seal
      ON (seal.partition_no,seal.bootstrap,seal.execution)=(0,h.baseline_bootstrap,h.acknowledged_execution)
      AND seal.verified_root IS NOT NULL AND seal.verified_next IS NULL AND seal.complete AND seal.ack_after=4096
    -- A settled root can lag another home long after home zero was acknowledged.
    -- Rank current eligible roots before lagging history. Certification remains the final native join.
    ORDER BY (EXISTS (SELECT FROM semantic.public_filter_effective_homes(r.id,h.baseline_bootstrap,NULL,1))
        OR EXISTS (SELECT FROM semantic.public_filter_privacy_pending pending
          WHERE pending.live AND pending.input_key=ANY(candidate.coverage_keys))),
      candidate.priority,candidate.definition,h.baseline_bootstrap
  )
  SELECT proof.* FROM settled c CROSS JOIN LATERAL
    semantic.public_filter_mixed_certified_cut($1,$2,c.definition,c.baseline_bootstrap,c.consumer) proof LIMIT 1;
  -- A pinned original can remain usable as repair evidence after a newer baseline
  -- replaces its home-zero locator. Its caller still checks currentness separately.
  IF NOT FOUND AND first_prior IS NOT NULL THEN
    RETURN QUERY SELECT p.* FROM semantic.public_filter_mixed_coverage($1,$2,$3,first_prior,$5) p;
  END IF;
END
$_$;

-- migrate:down
CREATE OR REPLACE FUNCTION semantic.public_filter_mixed_coverage(physical_target text, incarnation text, child_definition uuid, parent_bootstrap uuid, encoded_consumer text) RETURNS TABLE(job uuid, bootstrap uuid, registration text, definition uuid, consumer text, generation bigint, covered_generation bigint, coverage_root text, coverage_keys text[])
    LANGUAGE plpgsql STABLE ROWS 1
    SET plan_cache_mode TO 'force_generic_plan'
    SET join_collapse_limit TO '1'
    SET enable_seqscan TO 'off'
    AS $_$
#variable_conflict use_column
DECLARE candidate record; prior uuid;
BEGIN
  IF $4 IS NOT NULL THEN
    SELECT d.read_definition,CASE WHEN d.read_definition=$3 THEN $5
      ELSE semantic.public_filter_mixed_consumer_for_definition($5,$3,d.read_definition) END AS consumer INTO candidate
    FROM (SELECT d.*,CASE WHEN d.mixed_repair_domain IS NULL THEN semantic.public_filter_mixed_page_scope(d.capture) END AS scope FROM semantic.public_filter_read_definition d WHERE (d.partition_no,d.read_definition)=(0,$3) AND '["domain","accounts"]'=ANY(d.coverage_keys)) child
    JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=(0,$4)
    JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(b.partition_no,b.read_definition)
    WHERE (d.partition_no,d.source_id,d.configuration,d.release_digest)=(child.partition_no,child.source_id,child.configuration,child.release_digest)
      AND '["domain","accounts"]'=ANY(d.coverage_keys) AND (d.read_definition=child.read_definition OR ((child.mixed_repair_domain IS NOT NULL AND d.mixed_repair_domain IS NOT NULL
      AND md5((d.mixed_repair_domain->'kinds')::text)=md5((child.mixed_repair_domain->'kinds')::text)
      AND d.mixed_repair_domain->'kinds'=child.mixed_repair_domain->'kinds'
      AND (d.mixed_repair_domain->'complete'='true'::jsonb OR child.mixed_repair_domain->'complete'='false'::jsonb)
      AND d.coverage_keys @> child.coverage_keys AND d.dependency_keys @> child.dependency_keys
      AND NOT EXISTS (SELECT FROM jsonb_array_elements(child.dependency_keys) required
        WHERE NOT EXISTS (SELECT FROM jsonb_array_elements(d.dependency_keys) enrolled WHERE enrolled=required)))
        OR (child.mixed_repair_domain IS NULL AND d.coverage_keys=child.coverage_keys AND d.dependency_keys=child.dependency_keys
      AND md5(semantic.public_filter_mixed_page_scope(d.capture)::text)=md5(child.scope::text)
      AND semantic.public_filter_mixed_page_scope(d.capture)=child.scope)));
    IF FOUND THEN
      RETURN QUERY SELECT proof.* FROM semantic.public_filter_mixed_certified_cut($1,$2,candidate.read_definition,$4,candidate.consumer) proof;
    END IF;
    RETURN;
  END IF;

  -- An earlier serving cut locates a donor only. Re-run the same pinned certificate and current
  -- child compatibility before using it, and rediscover a donor if it has lost its native evidence.
  SELECT b.coverage_publication INTO prior FROM semantic.public_filter_bootstrap b
  WHERE (b.partition_no,b.read_definition)=(0,$3) AND b.snapshot_kind='pit' AND b.coverage_publication IS NOT NULL LIMIT 1;
  IF FOUND THEN
    RETURN QUERY SELECT p.* FROM semantic.public_filter_mixed_coverage($1,$2,$3,prior,$5) p;
    IF FOUND THEN RETURN; END IF;
  END IF;

  RETURN QUERY WITH child AS MATERIALIZED (SELECT d.*,CASE WHEN d.mixed_repair_domain IS NULL THEN semantic.public_filter_mixed_page_scope(d.capture) END AS scope FROM semantic.public_filter_read_definition d WHERE (d.partition_no,d.read_definition)=(0,$3) AND '["domain","accounts"]'=ANY(d.coverage_keys)), possible AS (
    SELECT $3 AS definition,$5 AS consumer,0 AS priority
    UNION ALL
    SELECT d.read_definition,semantic.public_filter_mixed_consumer_for_definition($5,$3,d.read_definition),1
    FROM child JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.source_id,d.configuration,d.release_digest)=(child.partition_no,child.source_id,child.configuration,child.release_digest)
      AND '["domain","accounts"]'=ANY(d.coverage_keys)
    WHERE d.read_definition<>child.read_definition AND ((child.mixed_repair_domain IS NOT NULL AND d.mixed_repair_domain IS NOT NULL
      AND md5((d.mixed_repair_domain->'kinds')::text)=md5((child.mixed_repair_domain->'kinds')::text)
      AND d.mixed_repair_domain->'kinds'=child.mixed_repair_domain->'kinds'
      AND (d.mixed_repair_domain->'complete'='true'::jsonb OR child.mixed_repair_domain->'complete'='false'::jsonb)
      AND d.coverage_keys @> child.coverage_keys AND d.dependency_keys @> child.dependency_keys
      AND NOT EXISTS (SELECT FROM jsonb_array_elements(child.dependency_keys) required
        WHERE NOT EXISTS (SELECT FROM jsonb_array_elements(d.dependency_keys) enrolled WHERE enrolled=required)))
        OR (child.mixed_repair_domain IS NULL AND d.coverage_keys=child.coverage_keys AND d.dependency_keys=child.dependency_keys
      AND md5(semantic.public_filter_mixed_page_scope(d.capture)::text)=md5(child.scope::text)
      AND semantic.public_filter_mixed_page_scope(d.capture)=child.scope))
  ), settled AS MATERIALIZED (
    SELECT candidate.definition,r.consumer,h.baseline_bootstrap,candidate.priority FROM possible candidate
    JOIN search.public_filter_registration r ON (r.partition_no,r.physical_target)=(0,$1) AND r.state='active'
      AND md5(r.consumer)=md5(candidate.consumer) AND r.consumer=candidate.consumer
    JOIN search.public_filter_coverage_home h ON (h.partition_no,h.registration,h.source_home)=(0,r.id,0)
      AND h.acknowledged_baseline=h.baseline_bootstrap AND NOT h.behind
    JOIN semantic.public_filter_repair_step seal
      ON (seal.partition_no,seal.bootstrap,seal.execution)=(0,h.baseline_bootstrap,h.acknowledged_execution)
      AND seal.verified_root IS NOT NULL AND seal.verified_next IS NULL AND seal.complete AND seal.ack_after=4096
    ORDER BY candidate.priority,candidate.definition,h.baseline_bootstrap LIMIT 5
  )
  SELECT proof.* FROM settled c CROSS JOIN LATERAL
    semantic.public_filter_mixed_certified_cut($1,$2,c.definition,c.baseline_bootstrap,c.consumer) proof LIMIT 1;
END
$_$;
