-- unbound: one prepared Content viewer, up to 16 actions on 21 exact ids plus their fixed Global keys.
-- Return ordinary operands only. No account ownership, assignment, classification standing or benefit.
WITH bounds AS MATERIALIZED (SELECT :deadline::timestamptz AS expires),
viewer AS MATERIALIZED (
  SELECT :actor::uuid AS actor_id, :at::timestamptz AS at, expires, clock_timestamp() < expires AS live FROM bounds
), actions AS MATERIALIZED (
  SELECT a.* FROM jsonb_to_recordset(CAST(:actions::text AS jsonb)) a(action text, grant_roles text[], reach boolean)
), targets AS MATERIALIZED (
  SELECT ('x'||substr(t.id::text,25,4))::bit(16)::integer AS route, t.id, a.action, a.grant_roles
  FROM actions a CROSS JOIN unnest(:ids::uuid[]) t(id)
  UNION ALL
  SELECT 0, :platform::uuid, a.action, a.grant_roles FROM actions a WHERE a.reach
), input AS MATERIALIZED (
  SELECT * FROM targets CROSS JOIN viewer
), keys AS MATERIALIZED (
  SELECT 'identity'::text AS kind, actor_id AS id FROM viewer
  UNION ALL
  SELECT 'active_accounts', '00000000-0000-0000-0000-000000000000'::uuid
), assignments AS (
  SELECT route, principal_id, request_id, assigned_actor_id, valid FROM access.principal_assignment WHERE publishing_place_id IS NULL
), initialization AS (
  SELECT route, resource_id, ballot_role_at, ballot_role_revoked FROM access.resource_initialization
), facts AS MATERIALIZED (
  SELECT i.action, i.id, i.live, i.expires,
  -- A scalar correlated lookup cannot turn into a hashed scan of unrelated denials.
  COALESCE((
    SELECT true FROM access.resource_denial d
    WHERE d.route=i.route AND d.resource_id=i.id AND d.subject_id=i.actor_id
      AND d.subject_role='' AND d.action=i.action AND d.valid @> i.at
    LIMIT 1
  ), false) AS denied,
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
SELECT action, id::text AS id, denied, direct_grant AS "directGrant", role_grant AS "roleGrant",
       true AS "assignmentValid", live AS "deadlineLive", clock_timestamp() < expires AS live
FROM facts;
