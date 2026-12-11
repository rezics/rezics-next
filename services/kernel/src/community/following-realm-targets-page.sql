WITH clock AS MATERIALIZED (SELECT :at::timestamptz AS at),
wanted AS MATERIALIZED (
  SELECT route, id FROM unnest(:routes::integer[], :ids::uuid[]) AS input(route, id)
)
SELECT h.realm_id, h.head_revision_id, h.lifecycle_version::text, r.address, r.title
FROM wanted
CROSS JOIN clock
CROSS JOIN LATERAL (
  SELECT h.route, h.realm_id, h.head_revision_id, h.lifecycle_version, h.visibility
  FROM community.realm h
  WHERE h.route = wanted.route AND h.realm_id = wanted.id AND h.state = 'active' AND h.created_at <= clock.at
  LIMIT 1
) h
CROSS JOIN LATERAL (
  SELECT r.address, r.title
  FROM community.realm_revision r
  WHERE r.route = h.route AND r.realm_id = h.realm_id AND r.revision_id = h.head_revision_id AND r.created_at <= clock.at
  LIMIT 1
) r
WHERE h.visibility = 'public'
   OR NOT EXISTS (
     SELECT 1
     FROM unnest(:accounts::uuid[]) AS reader(account_id)
     JOIN community.realm_ban ban ON ban.route = h.route AND ban.realm_id = h.realm_id
       AND ban.account_id = reader.account_id AND ban.valid @> clock.at
     LIMIT 1
   );
