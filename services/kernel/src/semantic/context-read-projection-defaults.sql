SELECT registered.context_id::text AS id, current_context.defaults
FROM (
  SELECT context_id FROM semantic.relation_context_slot
  WHERE route = :route::integer AND subject_id = :subject_id::uuid AND slot_id = :slot_id::uuid
    AND context_id > :after::uuid
  ORDER BY context_id LIMIT 64
) AS registered
LEFT JOIN LATERAL (
  SELECT context.defaults FROM semantic.context AS context
  JOIN core.partition AS home ON home.partition_no = context.route / 16
  WHERE context.route = (get_byte(uuid_send(registered.context_id),10)*256)+get_byte(uuid_send(registered.context_id),11)
    AND context.context_id = registered.context_id AND context.state = 'active'
    AND (context.kind <> 'community' OR EXISTS (
      SELECT 1
      FROM access.resource_role_grant AS role
      JOIN access.account AS account
        ON account.route = (get_byte(uuid_send(role.subject_id),10)*256)+get_byte(uuid_send(role.subject_id),11)
       AND account.account_id = role.subject_id
      WHERE role.route = context.route AND role.resource_id = context.context_id
        AND role.subject_kind = 'identity' AND role.subject_role = ''
        AND role.grant_role = 'semantic.context.owner' AND role.valid @> statement_timestamp()
        AND account.state = 'active' AND NOT account.authn_fenced
    ))
) AS current_context ON true
ORDER BY registered.context_id;
