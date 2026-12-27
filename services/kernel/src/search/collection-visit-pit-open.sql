-- The header's unexpired lease authorizes exactly one charged dispatch.
-- Keep a lost native response charged even after the header is reclaimed.
WITH permitted AS MATERIALIZED (
  SELECT h.episode FROM search.collection_visit h
  WHERE h.partition_no=0 AND h.episode=:episode::uuid AND h.binding=:binding::bytea
    AND h.version=:version::text::bigint AND h.lease=:lease::uuid
    AND NOT h.complete AND NOT h.retired AND h.reader IS NULL
    AND h.expires_at>clock_timestamp() AND h.lease_until>clock_timestamp()
    AND NOT EXISTS (SELECT FROM search.collection_visit_pit p WHERE p.partition_no=0 AND p.episode=h.episode)
  FOR UPDATE OF h
), debit AS (
  INSERT INTO search.collection_visit_pit_budget AS b (partition_no,used)
  SELECT 0,:shards::integer FROM permitted WHERE :shards BETWEEN 1 AND 256
  ON CONFLICT (partition_no) DO UPDATE SET used=b.used+EXCLUDED.used WHERE b.used+EXCLUDED.used<=256
  RETURNING partition_no
)
INSERT INTO search.collection_visit_pit (partition_no,episode,opener,prefix,cluster_id,target,index_uuid,shards)
SELECT partition_no,:episode,:lease,:prefix::text,:cluster::text,:target::text,:uuid::text,:shards FROM debit;
