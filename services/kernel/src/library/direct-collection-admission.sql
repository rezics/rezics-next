-- This count admits a bounded seek. It cannot prove membership or a negative result.
SELECT c.member_count AS "memberCount",
       c.curator_account_id IS NOT NULL AND COALESCE(a.state = 'deleted', true) AS "lostCurator"
FROM library.collection c
LEFT JOIN access.account a
  ON (a.route,a.account_id) = (:curator_route::nullable(integer),c.curator_account_id)
WHERE c.route = :route AND c.collection_id = :collection_id AND c.state = 'active'
  AND c.source_generation = :source_generation::text::bigint AND c.revision = :revision
  AND c.curator_account_id IS NOT DISTINCT FROM :curator_id::nullable(uuid)
  AND c.collection_id::text || ':' || extract(epoch FROM c.created_at)::text = :incarnation
LIMIT 1;
