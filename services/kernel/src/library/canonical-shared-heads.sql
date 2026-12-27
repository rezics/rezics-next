-- Advance by the raw header, even when the owner or partition cannot currently work.
WITH headers AS MATERIALIZED (
  SELECT updated_at, route, collection_id, curator_account_id, revision, visibility,
         created_at, source_generation
  FROM library.collection
  WHERE state = 'active' AND membership_kind = 'curated' AND builtin_kind IS NULL
    AND curator_account_id IS NOT NULL AND visibility IN ('public', 'unlisted')
    AND (updated_at, route, collection_id) > (:after_time::text::timestamptz, :after_route::integer, :after_id::uuid)
    AND updated_at <= :cutoff::text::timestamptz
  ORDER BY updated_at, route, collection_id LIMIT :batch::integer
)
SELECT h.updated_at::text AS "updatedAt", h.route, h.collection_id AS "collectionId",
       a.account_id AS owner, h.visibility, h.revision, h.source_generation::text AS generation,
       h.collection_id::text || ':' || extract(epoch FROM h.created_at)::text AS incarnation,
       p.epoch
FROM headers h
LEFT JOIN LATERAL (
  SELECT epoch FROM core.partition
  WHERE partition_no = (h.route >> 4) AND write_state = 'active' AND moved_to IS NULL LIMIT 1
) p ON true
LEFT JOIN LATERAL (
  SELECT account_id FROM access.account
  WHERE (route, account_id) = (h.route, h.curator_account_id) AND state = 'active' AND NOT authn_fenced LIMIT 1
) a ON true
ORDER BY h.updated_at, h.route, h.collection_id;
