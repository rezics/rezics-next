-- Bind the report read to the Realm's current identity and exact native head.
SELECT r.realm_id, r.context_id, r.visibility, r.head_revision_id, r.lifecycle_version::text
FROM community.realm r
JOIN community.realm_revision h
  ON h.route=r.route AND h.realm_id=r.realm_id AND h.revision_id=r.head_revision_id
WHERE r.route=:route::integer AND r.realm_id=:id::uuid AND r.state='active';
