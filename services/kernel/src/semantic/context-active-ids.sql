SELECT c.context_id::text AS id, c.security_revision::text AS revision, home.epoch
FROM unnest(:routes::integer[], :ids::uuid[]) wanted(route, id)
JOIN core.partition home ON home.partition_no = wanted.route / 16 AND home.write_state = 'active'
CROSS JOIN LATERAL (
  SELECT context_id, security_revision FROM semantic.context
  WHERE route = wanted.route AND context_id = wanted.id AND state = 'active'
  LIMIT 1
) c;
