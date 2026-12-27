WITH scope AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :subject_id::uuid AS subject_id, :slot_id::uuid AS slot_id,
    :property::text AS property, :after::uuid AS after_context, :page_size::integer AS page_size
), registered AS MATERIALIZED (
  SELECT context_id,
    CASE WHEN (get_byte(uuid_send(context_id),6) >> 4) IN (7,8) AND
      (get_byte(uuid_send(context_id),8) >> 6) = 2
      THEN get_byte(uuid_send(context_id),10) * 256 + get_byte(uuid_send(context_id),11)
    END AS context_route
  FROM semantic.relation_context_slot CROSS JOIN scope
  WHERE (relation_context_slot.route, relation_context_slot.subject_id, relation_context_slot.slot_id) =
        (scope.route, scope.subject_id, scope.slot_id)
    AND context_id > scope.after_context
    AND context_id <= COALESCE(:through::nullable(uuid), 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)
  ORDER BY context_id LIMIT (SELECT page_size FROM scope)
), resolved AS MATERIALIZED (
  SELECT registered.context_id,
    CASE WHEN registered.context_route IS NULL THEN 'gone'
         WHEN home.write_state IS DISTINCT FROM 'active' THEN 'unavailable'
         WHEN context.state = 'active' OR (context.state = 'deleted' AND context.purge_after > statement_timestamp())
           THEN 'retained' ELSE 'gone' END AS state,
    COALESCE(
      context.defaults ->> scope.property = 'suppress'
      AND (context.kind <> 'community' OR EXISTS (
        SELECT FROM access.resource_role_grant AS role
        JOIN access.account AS account
          ON account.route = get_byte(uuid_send(role.subject_id),10) * 256 + get_byte(uuid_send(role.subject_id),11)
         AND account.account_id = role.subject_id
        WHERE role.route = context.route AND role.resource_id = context.context_id
          AND role.subject_kind = 'identity' AND role.subject_role = ''
          AND role.grant_role = 'semantic.context.owner' AND role.valid @> statement_timestamp()
          AND account.state = 'active' AND NOT account.authn_fenced
      )), false
    ) AS default_suppressed
  FROM registered CROSS JOIN scope
  LEFT JOIN core.partition AS home ON home.partition_no = registered.context_route / 16
  LEFT JOIN semantic.context AS context
    ON (context.route, context.context_id) = (registered.context_route, registered.context_id)
)
SELECT resolved.context_id::text, resolved.state, resolved.default_suppressed, adoption.mode, adoption.selection,
  CASE WHEN resolved.state = 'retained'
    AND (adoption.mode = 'inherit' OR (adoption.mode IS NULL AND NOT resolved.default_suppressed))
    THEN ARRAY(
      SELECT acceptance.candidate_id::text FROM semantic.acceptance_current AS acceptance
      WHERE (acceptance.route, acceptance.subject_id, acceptance.context_id) =
        (scope.route, scope.subject_id, resolved.context_id)
        AND acceptance.candidate_id = ANY(:candidates::uuid[]) AND acceptance.verdict = 'reject'
    )
    ELSE ARRAY[]::text[]
  END AS rejected
FROM resolved CROSS JOIN scope
LEFT JOIN LATERAL (
  SELECT adoption.mode, adoption.selection FROM semantic.adoption
  WHERE resolved.state = 'retained' AND (adoption.route, adoption.subject_id, adoption.slot_id, adoption.context_id) =
    (scope.route, scope.subject_id, scope.slot_id, resolved.context_id)
  ORDER BY adoption.head DESC LIMIT 1
) AS adoption ON true
ORDER BY resolved.context_id;
