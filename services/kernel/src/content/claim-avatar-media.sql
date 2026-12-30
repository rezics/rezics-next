-- A selected avatar remains an account-owned asset after the profile changes.
-- The native row lock serializes this claim with collection and erasure.
WITH eligible AS MATERIALIZED (
  SELECT route,media_id,claimed_at FROM content.media
  WHERE route=:route::integer AND media_id=:media_id::uuid AND container_id=:account_id::uuid
    AND purpose='avatar' AND state='available' AND NOT erased AND NOT collection_pending AND NOT taken_down
  FOR UPDATE
), claimed AS (
  UPDATE content.media m SET claimed_at=statement_timestamp()
  FROM eligible e WHERE m.route=:route::integer AND m.route=e.route AND m.media_id=e.media_id
    AND e.claimed_at IS NULL
  RETURNING m.media_id
)
SELECT media_id FROM eligible;
