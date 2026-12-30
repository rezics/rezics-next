WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :subject_id::uuid AS subject_id, :candidate_id::uuid AS candidate_id,
         :at::timestamptz AS at, :revision::integer AS revision, :transaction_id::uuid AS transaction_id,
         :withdrawn_account_id::nullable(uuid) AS withdrawn_account_id
), changed AS (
  INSERT INTO semantic.record_lifecycle
    (route, subject_id, candidate_id, revision, state, deletion_generation, deletion_transaction_id, deleted_at, purge_after)
  SELECT route, subject_id, candidate_id, revision, 'deleted', gen_random_uuid(), transaction_id,
         at, at + interval '720 hours' FROM input
  ON CONFLICT (route, subject_id, candidate_id) DO UPDATE
  SET state='deleted', version=semantic.record_lifecycle.version+1,
      deletion_generation=excluded.deletion_generation, deletion_transaction_id=excluded.deletion_transaction_id,
      deleted_at=excluded.deleted_at, purge_after=excluded.purge_after
  WHERE semantic.record_lifecycle.state='active'
  RETURNING route, subject_id, candidate_id, state, deleted_at, purge_after, held, version
), enrolled AS (
  INSERT INTO semantic.withdrawn_proposal (account_id, purge_after, route, subject_id, candidate_id)
  SELECT input.withdrawn_account_id, changed.purge_after, changed.route, changed.subject_id, changed.candidate_id
  FROM changed CROSS JOIN input WHERE input.withdrawn_account_id IS NOT NULL
)
SELECT state, deleted_at, purge_after, held, version AS security_revision FROM changed;
