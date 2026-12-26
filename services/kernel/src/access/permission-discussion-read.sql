-- One ordinary non-delegated Post, Thread or containing Realm check with complete empty group evidence.
-- Keep assignment and role initialization dependencies even with no corresponding operand.
WITH input AS MATERIALIZED (
  SELECT :route::integer AS route, target.ids[1] AS id, :action::text AS action,
         :actor_id::uuid AS actor_id, :at::timestamptz AS at, :grant_roles::text[] AS grant_roles,
         :floor::boolean AS floor, :policy_core::boolean AS policy_core,
         :authenticated_benefit_kind::nullable(text) AS benefit,
         NULLIF(:authenticated_resource_id::nullable(text), '')::uuid AS benefit_id,
         :authenticated_buyer_ids::uuid[] AS buyers,
         clock_timestamp() < :deadline::timestamptz AS live
  FROM (SELECT :resource_ids::uuid[] AS ids) target
  WHERE cardinality(target.ids) = 1
), keys AS MATERIALIZED (
  SELECT 'identity'::text AS kind, actor_id AS id FROM input
  UNION ALL
  SELECT 'active_accounts', '00000000-0000-0000-0000-000000000000'::uuid
), assignments AS (
  SELECT route, principal_id, request_id, assigned_actor_id, valid FROM access.principal_assignment WHERE publishing_place_id IS NULL
), initialization AS (
  SELECT route, resource_id, ballot_role_at, ballot_role_revoked FROM access.resource_initialization
), facts AS MATERIALIZED (
  SELECT i.*,
  -- A scalar correlated lookup cannot turn into a hashed scan of unrelated denials.
  COALESCE((
    SELECT true FROM access.resource_denial d
    WHERE d.route=i.route AND d.resource_id=i.id AND d.subject_id=i.actor_id
      AND d.subject_role='' AND d.action=i.action AND d.valid @> i.at
    LIMIT 1
  ), false) AS denied,
  COALESCE(i.action='post:read' AND i.benefit='content-post' AND i.benefit_id=i.id
           AND i.actor_id=ANY(i.buyers), false) AS buyer,
  EXISTS (
    SELECT FROM keys k CROSS JOIN LATERAL (
      SELECT g.valid FROM access.resource_grant g
      WHERE ROW(g.route, g.resource_id, g.subject_kind, g.subject_id, g.subject_role, g.action, g.valid)
              >= ROW(i.route, i.id, k.kind, k.id, '', i.action, 'empty'::tstzrange)
        AND ROW(g.route, g.resource_id, g.subject_kind, g.subject_id, g.subject_role, g.action, g.valid)
              <= ROW(i.route, i.id, k.kind, k.id, '', i.action, tstzrange(i.at, NULL, '[)'))
      ORDER BY g.route DESC, g.resource_id DESC, g.subject_kind DESC, g.subject_id DESC, g.subject_role DESC,
               g.action DESC, g.valid DESC LIMIT 1
    ) candidate WHERE candidate.valid @> i.at
  ) AS direct_grant,
  EXISTS (
    SELECT FROM keys k CROSS JOIN LATERAL unnest(i.grant_roles) r(grant_role) CROSS JOIN LATERAL (
      SELECT g.valid FROM access.resource_role_grant g
      WHERE ROW(g.route, g.resource_id, g.subject_kind, g.subject_id, g.subject_role, g.grant_role,
                COALESCE(lower(g.valid), '-infinity'::timestamptz))
              >= ROW(i.route, i.id, k.kind, k.id, '', r.grant_role, '-infinity'::timestamptz)
        AND ROW(g.route, g.resource_id, g.subject_kind, g.subject_id, g.subject_role, g.grant_role,
                COALESCE(lower(g.valid), '-infinity'::timestamptz))
              <= ROW(i.route, i.id, k.kind, k.id, '', r.grant_role, i.at)
        AND g.valid <> '(,-infinity)'::tstzrange
      ORDER BY g.route DESC, g.resource_id DESC, g.subject_kind DESC, g.subject_id DESC, g.subject_role DESC,
               g.grant_role DESC, COALESCE(lower(g.valid), '-infinity'::timestamptz) DESC LIMIT 1
    ) candidate WHERE candidate.valid @> i.at
  ) AS role_grant
  FROM input i
  WHERE NOT EXISTS (SELECT FROM assignments WHERE false) AND NOT EXISTS (SELECT FROM initialization WHERE false)
)
SELECT i.id::text AS "resourceId",
       CASE WHEN NOT i.policy_core THEN
         i.live AND NOT i.denied AND (i.floor OR i.direct_grant OR i.role_grant OR i.buyer)
       END AS allowed,
       false AS "governanceReach",
       CASE WHEN NOT i.policy_core THEN false END AS explicit,
       CASE WHEN NOT i.policy_core THEN false END AS "publicAllowed",
       true AS "assignmentValid", i.live AS "deadlineLive",
       i.denied AS "localDenied",
       i.direct_grant AS "actorActionGrant",
       i.role_grant AS "actorResourceRoleGrant",
       false AS "actorOwnAccountGrant",
       i.buyer AS "actorAuthenticatedBenefitGrant",
       false AS "principalActionGrant",
       false AS "principalResourceRoleGrant",
       false AS "principalOwnAccountGrant",
       false AS "principalAuthenticatedBenefitGrant",
       NULL::boolean AS "globalDenied",
       NULL::boolean AS "globalActorActionGrant",
       NULL::boolean AS "globalActorResourceRoleGrant",
       NULL::boolean AS "globalActorOwnAccountGrant",
       NULL::boolean AS "globalActorAuthenticatedBenefitGrant",
       NULL::boolean AS "globalPrincipalActionGrant",
       NULL::boolean AS "globalPrincipalResourceRoleGrant",
       NULL::boolean AS "globalPrincipalOwnAccountGrant",
       NULL::boolean AS "globalPrincipalAuthenticatedBenefitGrant",
       NULL::boolean AS "explicitLocalDenied",
       NULL::boolean AS "explicitActorActionGrant",
       NULL::boolean AS "explicitActorResourceRoleGrant",
       NULL::boolean AS "explicitActorOwnAccountGrant",
       NULL::boolean AS "explicitActorAuthenticatedBenefitGrant",
       NULL::boolean AS "explicitPrincipalActionGrant",
       NULL::boolean AS "explicitPrincipalResourceRoleGrant",
       NULL::boolean AS "explicitPrincipalOwnAccountGrant",
       NULL::boolean AS "explicitPrincipalAuthenticatedBenefitGrant",
       NULL::boolean AS "explicitGlobalDenied",
       NULL::boolean AS "explicitGlobalActorActionGrant",
       NULL::boolean AS "explicitGlobalActorResourceRoleGrant",
       NULL::boolean AS "explicitGlobalActorOwnAccountGrant",
       NULL::boolean AS "explicitGlobalActorAuthenticatedBenefitGrant",
       NULL::boolean AS "explicitGlobalPrincipalActionGrant",
       NULL::boolean AS "explicitGlobalPrincipalResourceRoleGrant",
       NULL::boolean AS "explicitGlobalPrincipalOwnAccountGrant",
       NULL::boolean AS "explicitGlobalPrincipalAuthenticatedBenefitGrant",
       i.at::text AS at, i.live AS live
FROM facts i;
