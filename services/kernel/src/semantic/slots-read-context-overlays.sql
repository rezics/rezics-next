WITH scope AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :subject_id::uuid AS subject_id, :slot_id::uuid AS slot_id
), registered AS MATERIALIZED (
  SELECT context_id
  FROM semantic.relation_context_slot CROSS JOIN scope
  WHERE (relation_context_slot.route, relation_context_slot.subject_id, relation_context_slot.slot_id) =
        (scope.route, scope.subject_id, scope.slot_id)
    AND context_id > :after::uuid
  ORDER BY context_id LIMIT 64
)
SELECT registered.context_id::text AS context_id, adoption.mode, adoption.selection,
  COALESCE(current_context.default_suppressed, false) AS default_suppressed,
  CASE WHEN adoption.mode = 'inherit' OR (adoption.mode IS NULL AND NOT COALESCE(current_context.default_suppressed, false))
    THEN ARRAY(
      SELECT acceptance.candidate_id::text
      FROM semantic.acceptance_current AS acceptance
      WHERE acceptance.route = scope.route AND acceptance.subject_id = scope.subject_id
        AND acceptance.context_id = registered.context_id AND acceptance.verdict = 'reject'
        AND acceptance.candidate_id = ANY(:global_candidates::uuid[])
    )
    ELSE ARRAY[]::text[]
  END AS rejected
FROM scope CROSS JOIN registered
LEFT JOIN LATERAL (
  SELECT mode, selection FROM semantic.adoption
  WHERE semantic.adoption.route = scope.route AND semantic.adoption.subject_id = scope.subject_id
    AND slot_id = scope.slot_id AND context_id = registered.context_id
  ORDER BY head DESC LIMIT 1
) AS adoption ON true
LEFT JOIN LATERAL (
  SELECT context.defaults ->> :property::text = 'suppress' AS default_suppressed
  FROM semantic.context AS context
  JOIN core.partition AS home ON home.partition_no = context.route / 16
  WHERE adoption.mode IS NULL
    AND context.route = get_byte(uuid_send(registered.context_id),10) * 256 + get_byte(uuid_send(registered.context_id),11)
    AND context.context_id = registered.context_id AND context.state = 'active'
    -- Retained registrations without a routable UUID have no current Context defaults.
    AND (get_byte(uuid_send(registered.context_id),6) >> 4) IN (7,8)
    AND (get_byte(uuid_send(registered.context_id),8) >> 6) = 2
    AND (context.kind <> 'community' OR EXISTS (
      SELECT FROM access.resource_role_grant AS role
      JOIN access.account AS account
        ON account.route = get_byte(uuid_send(role.subject_id),10) * 256 + get_byte(uuid_send(role.subject_id),11)
       AND account.account_id = role.subject_id
      WHERE role.route = context.route AND role.resource_id = context.context_id
        AND role.subject_kind = 'identity' AND role.subject_role = ''
        AND role.grant_role = 'semantic.context.owner' AND role.valid @> :at::timestamptz
        AND account.state = 'active' AND NOT account.authn_fenced
    ))
  LIMIT 1
) AS current_context ON true
ORDER BY registered.context_id;
