-- Seek the erased identity's grants before filtering. A long gap between two
-- owned Realms must not turn an erasure segment into a history scan.
WITH raw AS MATERIALIZED (
  SELECT route, erasure_key, resource_id, grant_role, subject_role, valid
  FROM access.resource_role_grant
  WHERE subject_kind = 'identity' AND subject_id = :account_id::uuid
    AND (route, erasure_key) > (:after_route::integer, :after_key::text::bigint)
  ORDER BY route, erasure_key
  LIMIT 51
)
SELECT g.route, g.erasure_key::text AS key,
  CASE WHEN g.grant_role = 'community.realm.owner' AND g.subject_role = '' AND g.valid @> e.at
    AND EXISTS (
      SELECT 1 FROM access.resource_initialization r
      WHERE r.route = g.route AND r.resource_id = g.resource_id AND r.resource_type = 'community.realm'
    ) THEN g.resource_id::text END AS "realmId"
FROM access.erasure e
JOIN core.partition_coverage c ON c.singleton AND c.ready
LEFT JOIN raw g ON true
WHERE e.route = :route::integer AND e.account_id = :account_id::uuid
ORDER BY g.route, g.erasure_key;
