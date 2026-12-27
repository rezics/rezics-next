UPDATE content.publication_policy
SET answer_mode = :mode::text, answer_revision = answer_revision + 1
WHERE route = :route::integer AND board_id = :board_id::uuid
  AND realm_id IS NOT DISTINCT FROM :realm_id::nullable(uuid)
  AND purpose = 'discussion' AND visibility = 'published'
  AND answer_revision = :expected::integer;
