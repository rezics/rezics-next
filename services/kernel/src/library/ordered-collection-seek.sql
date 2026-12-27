-- One primary-key lookup recovers the private boundary. A missing anchor or seal
-- returns no rows. A valid empty page retains the single outer row.
WITH boundary AS MATERIALIZED (
  SELECT h.route, h.owner_account_id, h.collection_id, h.episode_id,
         coalesce(a.order_key, ''::bytea) AS lower_key, coalesce(a.subject_id, h.episode_id) AS lower_id
  FROM library.members_preparation AS h
  LEFT JOIN library.members_preparation_result AS a
    ON a.route = h.route AND a.owner_account_id = h.owner_account_id
    AND a.collection_id = h.collection_id AND a.episode_id = h.episode_id
    AND a.subject_id = :after::nullable(uuid) AND a.order_key IS NOT NULL
  WHERE h.route = :route::integer AND h.owner_account_id = :owner_account_id::uuid
    AND h.collection_id = :collection_id::uuid AND h.episode_id = :episode_id::uuid
    AND h.mode = 'ordered' AND h.state = 'live' AND h.complete AND h.source_exhausted
    AND h.progress_version = :version::bigint AND h.result_count = :count::integer
    AND h.last_read_at > :at::timestamptz - interval '24 hours'
    AND (:after::nullable(uuid) IS NULL OR a.subject_id IS NOT NULL)
)
SELECT page.subject_id AS terminal, page.original_id AS original,
       page.occurrence_id AS occurrence, page.order_key AS key
FROM boundary AS b
LEFT JOIN LATERAL (
  SELECT r.order_key, r.subject_id, r.original_id, r.occurrence_id
  FROM library.members_preparation_result AS r
  WHERE r.route = b.route AND r.owner_account_id = b.owner_account_id
    AND r.collection_id = b.collection_id AND r.episode_id = b.episode_id
    AND r.order_key IS NOT NULL AND (r.order_key, r.subject_id) > (b.lower_key, b.lower_id)
  ORDER BY r.order_key, r.subject_id
  LIMIT :limit::integer
) AS page ON true
ORDER BY page.order_key, page.subject_id;
