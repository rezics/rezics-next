-- Only the live Realm head can select a published rules revision.
SELECT h.head_revision_id
FROM community.realm h
JOIN community.realm_revision r
  ON r.route = h.route AND r.realm_id = h.realm_id AND r.revision_id = h.head_revision_id
WHERE h.route = :route::integer AND h.realm_id = :realm_id::uuid AND h.state = 'active'
  AND r.presentation -> 'rules' ->> 'postId' = :post_id::text
  AND r.presentation -> 'rules' ->> 'revisionId' = :revision_id::text
LIMIT 1;
