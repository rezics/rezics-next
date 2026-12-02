WITH guest AS MATERIALIZED (
  /* discovery-book-guest-registration */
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
SELECT b.*,NULL::boolean AS ready_placement,true AS registration_bound FROM attached b JOIN claimed USING(bootstrap)
UNION ALL SELECT NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,
  (SELECT ready FROM core.partition_coverage WHERE singleton), EXISTS (SELECT FROM guest)
WHERE NOT EXISTS (SELECT FROM claimed);
