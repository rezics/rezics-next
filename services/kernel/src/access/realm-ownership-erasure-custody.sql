-- A native erasure page can arrive before Community even starts discovery.
-- Preserve the grant proving ownership at this root until its Realm settles.
SELECT EXISTS (
  SELECT 1
  FROM unnest(:routes::integer[], :keys::text[]) AS page(route, key)
  JOIN access.resource_role_grant g ON g.route = page.route AND g.erasure_key = page.key::bigint
  JOIN access.resource_initialization r ON r.route = g.route AND r.resource_id = g.resource_id
  JOIN access.erasure e ON e.route = :route::integer AND e.account_id = :account_id::uuid
  WHERE g.subject_kind = 'identity' AND g.subject_id = e.account_id AND g.subject_role = ''
    AND g.grant_role = 'community.realm.owner' AND g.valid @> e.at AND r.resource_type = 'community.realm'
    AND NOT EXISTS (
      SELECT 1 FROM access.realm_erasure_succession s
      WHERE s.route = g.route AND s.resource_id = g.resource_id AND s.account_id = e.account_id
        AND s.source_route = e.route AND s.source_version = e.version AND s.source_at = e.at
        AND s.decision_state IS NOT NULL
    )
) AS pending;
