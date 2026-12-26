-- Bounded to one page of full account keys. A missing or inactive target has no authority.
SELECT a.account_id::text AS id, a.kind, a.operator_relation_version::text AS version,
       a.operator_account_id IS NOT NULL AS automated
FROM unnest(:routes::integer[], :ids::uuid[]) wanted(route, id)
JOIN LATERAL (
  SELECT account_id, kind, operator_relation_version, operator_account_id
  FROM access.account
  WHERE route = wanted.route AND account_id = wanted.id AND state = 'active' AND NOT authn_fenced
  LIMIT 1
) a ON true;
