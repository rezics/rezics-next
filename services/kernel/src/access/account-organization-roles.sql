-- One exact, current membership per requested organization. The caller checks Account state on this snapshot.
SELECT membership.id, membership.role
FROM unnest(:routes::integer[], :ids::uuid[]) wanted(route, id)
JOIN LATERAL (
  SELECT m.organization_id::text AS id, m.role
  FROM access.organization_member m
  WHERE m.route=wanted.route AND m.organization_id=wanted.id
    AND m.member_account_id=:member_account_id AND m.valid @> :at::timestamptz
  LIMIT 1
) membership ON true;
