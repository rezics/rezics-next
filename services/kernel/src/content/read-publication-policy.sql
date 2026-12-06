SELECT board_id
FROM content.publication_policy
WHERE route = :route::integer
  AND realm_id IS NOT DISTINCT FROM :realm_id::nullable(uuid)
  AND purpose = :purpose::text
  AND visibility = 'published'
LIMIT 1;
