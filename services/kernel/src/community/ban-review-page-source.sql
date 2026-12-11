-- Lifecycle observations. Moderation does not admit the Realm title.
SELECT r.head_revision_id::text AS "realmHead",
       r.lifecycle_version::text AS "realmVersion", r.discovery_epoch::text AS "sourceEpoch"
FROM community.realm r
WHERE r.route = :route::integer AND r.realm_id = :realm_id::uuid
  AND r.state = 'active' AND r.created_at <= :at::timestamptz;
