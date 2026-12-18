/* semantic.native-keyed:137:210:1 */
WITH decision AS MATERIALIZED (
  SELECT p.publication,p.generation,p.withdrawals,p.pending_key,p.witnessed,p.covered,p.fenced
  FROM semantic.public_filter_book_withdrawal_proof(
    :target::text,:incarnation::text,:definition::uuid,:text_keys::text[]) p
), members AS MATERIALIZED (
  SELECT * FROM jsonb_to_recordset(:members::jsonb) m(bootstrap uuid,definition uuid,request_key text,consumer text)
), captured AS (
  INSERT INTO semantic.public_filter_bootstrap
    (partition_no,bootstrap,read_definition,request_key,consumer,snapshot_kind,native_snapshot,
     owner_epoch,source_position,state,coverage_generation,coverage_publication,book_withdrawals)
  SELECT 0,m.bootstrap,m.definition,m.request_key||':'||d.publication::text||':'||d.generation::text,
    m.consumer,'pit',pg_current_snapshot(),owner.epoch,owner.position,'begun',d.generation,d.publication,d.withdrawals
  FROM decision d CROSS JOIN members m JOIN core.partition owner ON owner.partition_no=0
    AND owner.write_state='active' AND owner.epoch=:owner_epoch::integer
  WHERE d.covered AND d.pending_key IS NULL AND NOT d.fenced
  ORDER BY m.definition
  ON CONFLICT(partition_no,request_key) WHERE state='begun' AND coverage_publication IS NOT NULL
  DO UPDATE SET request_key=EXCLUDED.request_key
  RETURNING bootstrap::text,read_definition::text,consumer,snapshot_kind,owner_epoch,source_position::text,
    state,account_after,queried,publication_job::text,publication_observation,publication_execution,
    coverage_generation::text,coverage_after,coverage_root,coverage_sealed,coverage_publication::text,
    encode(sha256(convert_to(book_withdrawals::text,'UTF8')),'hex') AS withdrawal_digest
)
SELECT m.definition::text,c.bootstrap,to_jsonb(c) AS retained,
  coalesce(d.pending_key='["scope","subject"]',false) OR d.witnessed AS awaiting,
  CASE WHEN c.bootstrap IS NOT NULL THEN NULL
    WHEN d.pending_key='["scope","subject"]' THEN 'subject_privacy_pending'
    WHEN NOT d.witnessed THEN NULL
    WHEN d.pending_key IS NOT NULL THEN 'coverage_privacy_pending'
    WHEN NOT d.covered THEN 'writer_visibility_incomplete'
    WHEN d.fenced THEN 'population_fenced'
    ELSE 'capture_owner_unavailable'
  END AS withdrawal_gate
FROM members m CROSS JOIN decision d LEFT JOIN captured c ON c.read_definition=m.definition::text;
