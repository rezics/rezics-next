-- Historical isolated experiment for the creating Serializable transaction.
-- The normal Book writer owns the receipt, outbox and the required one-row result.
CREATE FUNCTION semantic.settle_identity_birth_revision(p_shard integer) RETURNS boolean
LANGUAGE sql
SET enable_seqscan TO 'off'
AS $$
  WITH changed AS (
    UPDATE semantic.identity_basis_shard SET structural_revision=structural_revision-1
    WHERE shard=p_shard AND xmin::text=pg_current_xact_id()::text AND structural_revision>0
    RETURNING 1
  )
  SELECT EXISTS (SELECT FROM changed);
$$;
