SELECT r.title AS "realmTitle"
FROM community.realm_revision r
WHERE r.route = :route::integer AND r.realm_id = :realm_id::uuid
  AND r.revision_id = :realm_head::uuid;
