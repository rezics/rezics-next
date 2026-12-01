-- unbound: one account-owned award and up to 200 immutable proof references.
WITH awarded AS (
  INSERT INTO achievement.award (account_id, key, version, trigger_source, trigger_id, earned_at, profile_safe)
  VALUES (:account_id::uuid, :key, :version::integer, :source, :source_id::uuid,
    statement_timestamp(), :profile_safe)
  ON CONFLICT (account_id, key) DO NOTHING
  RETURNING account_id, key
)
INSERT INTO achievement.proof (account_id, key, source, source_id)
SELECT awarded.account_id, awarded.key, proof.source, proof.source_id
FROM awarded
CROSS JOIN UNNEST(:proof_sources::text[], :proof_ids::uuid[]) AS proof(source, source_id);
