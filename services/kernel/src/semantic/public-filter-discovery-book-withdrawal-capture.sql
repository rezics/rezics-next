WITH input AS (
  SELECT $1::text AS target,$2::text AS incarnation,$3::uuid AS read_definition,$4::text AS search_consumer,
    $5::uuid AS bootstrap,$6::text AS source_consumer,$7::integer AS owner_epoch,$8::text AS registration,
    $9::bigint AS deadline
), proof AS MATERIALIZED (
  SELECT scope.* FROM input i CROSS JOIN LATERAL (
    /* discovery-book-withdrawal-scope */
  ) scope
), attached AS (
  INSERT INTO semantic.public_filter_bootstrap
    (partition_no,bootstrap,read_definition,request_key,consumer,snapshot_kind,native_snapshot,
     owner_epoch,source_position,state,coverage_generation,coverage_publication,book_withdrawals)
  SELECT 0,i.bootstrap,i.read_definition,'pit:'||i.bootstrap::text||':'||proof.job::text,i.source_consumer,'pit',
    pg_current_snapshot(),owner.epoch,owner.position,'begun',proof.generation,proof.job,proof.withdrawals
  FROM proof CROSS JOIN input i
  JOIN core.partition owner ON owner.partition_no=0 AND owner.write_state='active' AND owner.epoch=i.owner_epoch
  JOIN search.public_filter_registration guest ON (guest.partition_no,guest.id)=(0,i.registration)
    AND (guest.physical_target,guest.consumer)=(i.target,i.search_consumer) AND guest.state='active'
  WHERE proof.status='settled'
    AND semantic.public_filter_native_json(i.source_consumer::jsonb)=
        semantic.public_filter_native_json(i.search_consumer::jsonb)
  RETURNING bootstrap,read_definition::text,consumer,snapshot_kind,owner_epoch,state,queried,
    coverage_publication::text,coverage_generation::text,
    encode(sha256(convert_to(book_withdrawals::text,'UTF8')),'hex') AS withdrawal_digest
), claimed AS (
  INSERT INTO search.public_filter_pit_claim(partition_no,registration,bootstrap,deadline,target_prefix,retry_after)
  SELECT 0,i.registration,a.bootstrap,i.deadline,regexp_replace(i.target,'discovery-g[1-9][0-9]*$',''),i.deadline
  FROM attached a CROSS JOIN input i
  RETURNING bootstrap
)
SELECT proof.status,a.*,ARRAY(SELECT w->>'id' FROM jsonb_array_elements(proof.withdrawals) w) AS withdrawn_ids
FROM proof LEFT JOIN (attached a JOIN claimed c USING (bootstrap)) ON true;
