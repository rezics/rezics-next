-- The caller holds the exact Source summary and terminal Access fence from the
-- prepared ticket. Leave its admitted forward dependency and native hold intact.
WITH input AS MATERIALIZED (
  SELECT $1::integer AS home,$2::text AS source_key,$3::uuid AS registration,$4::uuid AS capture,
         $5::uuid AS job,$6::bigint AS job_epoch,$7::integer AS route,$8::uuid AS collection,$9::text AS plan,
         $10::uuid AS original,$11::integer AS directory_home,$12::uuid AS directory_generation,
         $13::uuid AS transaction_id,$14::bigint AS sequence,$15::uuid AS early_tx,$16::uuid AS copy_tx,
         $17::text AS proof_digest
), withdrawn AS (
  UPDATE semantic.identity_scope_attempt a SET state='cancelled',revision=s.revision+1,transaction_id=i.transaction_id
  FROM input i
  JOIN semantic.identity_scope_summary s
    ON (s.partition_no,s.source_key,s.scope_id,s.registration,s.capture_id)
      =(i.home,i.source_key,'collection-source',i.registration,i.capture)
    AND s.active>0 AND s.state IN ('ready','repair','retiring')
  JOIN semantic.identity_scope_forward f
    ON (f.partition_no,f.source_key,f.scope_id,f.registration,f.dependency)
      =(s.partition_no,s.source_key,s.scope_id,s.registration,i.original::text)
    AND (f.original,f.directory_home,f.directory_generation)=(i.original,i.directory_home,i.directory_generation)
    AND NOT f.directory_reroute
  WHERE (a.partition_no,a.source_key,a.scope_id,a.registration,a.job_id,a.job_epoch)
    =(s.partition_no,s.source_key,s.scope_id,s.registration,i.job,i.job_epoch)
    AND a.state='active' AND a.revision<=s.revision
    AND NOT EXISTS (
      SELECT 1 FROM semantic.identity_scope_completion c
      WHERE (c.partition_no,c.source_key,c.scope_id,c.registration,c.job_id,c.job_epoch)
        =(a.partition_no,a.source_key,a.scope_id,a.registration,a.job_id,a.job_epoch)
    )
    AND NOT EXISTS (
      SELECT 1 FROM library.identity_scope_plan p
      WHERE (p.route,p.collection_id,p.plan_key)=(i.route,i.collection,i.plan)
    )
    AND NOT EXISTS (
      SELECT 1 FROM library.identity_scope_seal seal
      WHERE (seal.route,seal.collection_id,seal.plan_key)=(i.route,i.collection,i.plan)
    )
  RETURNING a.partition_no,a.source_key,a.scope_id,a.registration,a.revision
), retiring AS (
  UPDATE semantic.identity_scope_summary s SET state='retiring',active=s.active-1,revision=w.revision
  FROM withdrawn w
  WHERE (s.partition_no,s.source_key,s.scope_id,s.registration)=(w.partition_no,w.source_key,w.scope_id,w.registration)
  RETURNING s.partition_no
)
INSERT INTO library.identity_epoch_early_tombstone_withdrawal
  (partition_no,job_id,job_epoch,generation,sequence,early_transaction_id,copy_transaction_id,proof_digest,transaction_id)
SELECT i.home,i.job,i.job_epoch,i.directory_generation,i.sequence,i.early_tx,i.copy_tx,i.proof_digest,i.transaction_id
FROM input i JOIN retiring s ON s.partition_no=i.home
RETURNING transaction_id;
