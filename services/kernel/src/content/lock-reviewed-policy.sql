-- The selected discussion policy belongs to the authorized place, including route zero in Global.
SELECT security_revision::text AS security_revision
FROM content.publication_policy
WHERE route = :route::integer AND board_id = :board_id::uuid
  AND realm_id IS NOT DISTINCT FROM :realm_id::nullable(uuid)
  AND purpose = 'discussion' AND visibility = 'published'
LIMIT 1 FOR SHARE;
