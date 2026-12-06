-- migrate:up
CREATE FUNCTION semantic.discovery_book_withdrawal_is_current(
  receipt jsonb, registration text, parent_bootstrap uuid, prefix text, generation bigint, coverage_keys text[]
) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
SELECT EXISTS (
-- Recheck the exact one-position withdrawal at a later owner observation.
SELECT 1
FROM jsonb_to_record(($1)::jsonb) witness(home integer,epoch integer,"position" bigint,
  route integer,id uuid,visibility text,revision bigint,command bigint)
JOIN search.public_filter_coverage_baseline base
  ON (base.partition_no,base.registration,base.bootstrap,base.source_home,base.source_epoch)=(0,$2::text,$3::uuid,witness.home,witness.epoch)
  AND base.source_position+1=witness.position
JOIN core.partition source ON source.partition_no=witness.home AND source.epoch=witness.epoch AND source.write_state='active'
JOIN semantic.public_filter_privacy_head h ON (h.partition_no,h.owner_epoch,h.position)=(witness.home,witness.epoch,witness.position)
  AND NOT h.population_fenced
JOIN search.discovery_copy copy ON (copy.route,copy.source_id,copy.prefix,copy.generation,copy.kind)=
  (witness.route,witness.id,$4::text,$5::bigint,'schema:Book')
  AND (copy.book_withdrawal_epoch,copy.book_withdrawal_position,copy.book_withdrawal_revision,copy.book_withdrawal_command)=
      (witness.epoch,witness.position,witness.revision,witness.command)
  AND copy.deleted AND copy.settled
JOIN semantic.subject own ON (own.route,own.subject_id,own.security_revision,own.visibility)=(witness.route,witness.id,witness.revision,witness.visibility)
  AND own.type='schema:Book'
WHERE (
    SELECT count(*)=1 AND bool_and(changed.source_home=witness.home AND changed.acknowledged_position=base.source_position
      AND semantic.public_filter_book_withdrawal_covers(changed,$3::uuid,jsonb_build_array(($1)::jsonb)))
    FROM semantic.public_filter_effective_homes($2::text,$3::uuid,NULL,2) changed
  )
  AND NOT EXISTS (SELECT FROM semantic.public_filter_privacy_pending WHERE live AND input_key=ANY($6::text[]))
  AND NOT semantic.public_filter_population_is_fenced()
)
$$;

-- Keep the parent and live proof on the caller's observation. The keyed joins
-- follow receipt, view, registration and bootstrap order to bound first-use planning.
CREATE FUNCTION semantic.discovery_book_current_withdrawal_coverage(
  target text, incarnation text, child_definition uuid, parent_bootstrap uuid,
  encoded_consumer text, receipt jsonb, child_generation bigint, active_owner_epoch integer
) RETURNS TABLE(job uuid, bootstrap uuid, registration text, definition uuid, consumer text,
  generation bigint, covered_generation bigint, coverage_root text, coverage_keys text[],
  tag_change_keys integer, legacy_population_clock boolean)
    LANGUAGE sql STABLE STRICT ROWS 1
    SET plan_cache_mode TO 'force_generic_plan'
    SET join_collapse_limit TO '1'
    SET from_collapse_limit TO '1'
    AS $$
-- The child proof was sealed with the claim. Recheck its exact parent, live
-- controls and paid copy, without decoding the old release or privacy ledger.
WITH point(target,incarnation,definition,bootstrap,consumer,receipt,generation,active_owner_epoch) AS (
  VALUES ($1::text,$2::text,$3::uuid,$4::uuid,$5::text,$6::jsonb,$7::bigint,$8::integer)
), held AS MATERIALIZED (
  SELECT point.*,w.*
  FROM point
  CROSS JOIN LATERAL jsonb_to_record(point.receipt->0)
    w(family text,"releaseHead" integer,tags jsonb,"tagCut" jsonb)
  WHERE jsonb_array_length(point.receipt)=1 AND w.family='discovery-book'
    AND CASE WHEN jsonb_typeof(w.tags)='array' THEN jsonb_array_length(w.tags) BETWEEN 1 AND 64 ELSE false END
)
SELECT b.bootstrap AS job,b.bootstrap,r.id AS registration,d.read_definition AS definition,r.consumer,
  r.coverage_generation AS generation,b.coverage_generation AS covered_generation,b.coverage_root,d.coverage_keys,
  tag_control.tag_change_keys,c.legacy_population_clock
FROM held i
JOIN search.discovery_book_view v ON v.partition_no=0
  AND (v.prefix,v.bootstrap,v.index_uuid,v.release_head)=
      (regexp_replace(i.target,'discovery-g[1-9][0-9]*$',''),i.bootstrap,i.incarnation,i."releaseHead")
  AND v.prefix||'discovery-g'||v.generation::text=i.target
JOIN search.discovery_generation g ON (g.partition_no,g.prefix,g.generation,g.index_uuid,g.incarnation)=
  (v.partition_no,v.prefix,v.generation,v.index_uuid,v.incarnation)
  AND g.state IN ('ready','active','retiring')
JOIN LATERAL (
  SELECT head,digest FROM semantic.definition_activation WHERE route=0 ORDER BY head DESC LIMIT 1
) release ON (release.head,release.digest)=(v.release_head,v.release_digest)
JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(0,v.registration)
  AND r.state='active' AND r.physical_target=i.target AND r.coverage_generation=i.generation
  AND r.consumer=CASE WHEN v.definition=i.definition THEN i.consumer
    ELSE semantic.public_filter_mixed_consumer_for_definition(i.consumer,i.definition,v.definition) END
JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition,d.release_digest)=(0,v.definition,v.release_digest)
JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap,b.read_definition)=(0,v.bootstrap,v.definition)
  AND b.state='adopted' AND b.coverage_publication IS NULL AND b.publication_job IS NULL
  AND b.coverage_sealed AND b.coverage_after=4096 AND b.account_after=4096
  AND b.owner_epoch=i.active_owner_epoch
JOIN search.public_filter_coverage_preparation c ON (c.partition_no,c.registration,c.bootstrap)=(0,r.id,b.bootstrap)
  AND c.ack_protocol=0 AND c.population_protocol=1 AND c.after_home=4096 AND NOT c.ack_retired
  AND (c.definition,c.consumer,c.generation,c.root)=(d.read_definition,r.consumer,b.coverage_generation,b.coverage_root)
JOIN LATERAL (
  SELECT semantic.discovery_book_tag_cut_changes(i."tagCut",i.tags) AS tag_change_keys OFFSET 0
) tag_control ON tag_control.tag_change_keys IS NOT NULL
WHERE semantic.discovery_book_withdrawal_is_current(
  i.receipt->0,r.id,b.bootstrap,v.prefix,v.generation,d.coverage_keys)
$$;

-- migrate:down
DROP FUNCTION semantic.discovery_book_current_withdrawal_coverage(text,text,uuid,uuid,text,jsonb,bigint,integer);
DROP FUNCTION semantic.discovery_book_withdrawal_is_current(jsonb,text,uuid,text,bigint,text[]);
