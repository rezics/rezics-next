-- unbound: One locked job slot, its account progress key and its home proof use distinct primary keys.
-- The immutable successor and this exact slot commit with the same selected scan.
WITH staged AS (
  INSERT INTO core.local_history_work AS slot(job_id,locator,receiver,selected_original_id,partition_epoch)
  SELECT :job_id::uuid,:locator::bytea,'library-resource',:original_id::uuid,:epoch::integer
  WHERE EXISTS (
    SELECT 1 FROM core.local_history_work WHERE job_id=:job_id::uuid AND locator=:locator::bytea
  ) OR NOT EXISTS (
    SELECT 1 FROM core.history_receiving_proof p
    JOIN core.history_locator l USING(partition_no,account_route,account_id,artifact_type,locator)
    WHERE p.partition_no=:partition_no::integer AND p.account_route=:account_route::integer
      AND p.account_id=:account_id::uuid AND p.artifact_type=:artifact_type::text AND p.locator=:locator::bytea
      AND p.partition_epoch=:epoch::integer AND p.barrier_version=:barrier_version::integer
      AND p.barrier_at=:barrier_at::text AND p.role_digest=:role_digest::bytea
      AND l.partition_no=:partition_no::integer AND l.state='minimized' AND l.proof_barrier=p.account_id
  )
  ON CONFLICT(job_id,locator) DO UPDATE
  SET selected_original_id=EXCLUDED.selected_original_id,partition_epoch=EXCLUDED.partition_epoch,next_attempt=now()
  WHERE slot.receiver=EXCLUDED.receiver
  RETURNING job_id
)
UPDATE core.history_progress SET state='pending',proof=NULL
WHERE account_route=:account_route::integer AND account_id=:account_id::uuid AND barrier_id=:account_id::uuid
  AND store_kind='kernel' AND partition_no=:partition_no::integer AND state='complete' AND EXISTS (SELECT 1 FROM staged);
