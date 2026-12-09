WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :revision_id::uuid AS revision_id, :subject_id::uuid AS subject_id,
         :creator_id::uuid AS creator_id, :at::timestamptz AS at, :transaction_id::uuid AS transaction_id,
         :revision_grants::jsonb AS revision_grants, :subject_grants::jsonb AS subject_grants
), revision_initialized AS (
  INSERT INTO access.resource_initialization (route, resource_id, resource_type, creator_id, initialized_at)
  SELECT route, revision_id, 'semantic.revision', creator_id, at FROM input
  RETURNING route, resource_id
), revision_grants AS (
  INSERT INTO access.resource_role_grant
    (route, resource_id, subject_kind, subject_id, subject_role, grant_role, valid, transaction_id)
  SELECT n.route, n.resource_id, g.subject_kind, g.subject_id, '', g.grant_role, tstzrange(i.at, NULL, '[)'),
         i.transaction_id
  FROM revision_initialized n CROSS JOIN input i
  CROSS JOIN jsonb_to_recordset(i.revision_grants) AS g(subject_kind text, subject_id uuid, grant_role text)
  RETURNING grant_role
), revision_roles AS MATERIALIZED (
  SELECT COALESCE(array_agg(grant_role), ARRAY[]::text[]) AS grant_roles FROM revision_grants
), initial_ballot AS MATERIALIZED (
  SELECT EXISTS (
    SELECT FROM jsonb_to_recordset(i.subject_grants) AS g(subject_kind text, grant_role text)
    WHERE g.subject_kind='active_accounts' AND g.grant_role='semantic.subject.classification_ballot_standing'
  ) AS enabled FROM input i
), subject_initialized AS (
  INSERT INTO access.resource_initialization
    (route, resource_id, resource_type, creator_id, initialized_at,
     ballot_role_at, ballot_role_key, ballot_role_transaction)
  SELECT i.route, i.subject_id, 'semantic.subject', i.creator_id, i.at,
         CASE WHEN b.enabled THEN i.at END,
         CASE WHEN b.enabled THEN nextval('access.resource_role_grant_erasure_key_seq') END,
         CASE WHEN b.enabled THEN i.transaction_id END
  FROM revision_initialized n CROSS JOIN input i CROSS JOIN initial_ballot b CROSS JOIN revision_roles r
  WHERE cardinality(r.grant_roles)=jsonb_array_length(i.revision_grants)
  RETURNING route, resource_id, ballot_role_key
), subject_grants AS (
  INSERT INTO access.resource_role_grant
    (route, resource_id, subject_kind, subject_id, subject_role, grant_role, valid, transaction_id)
  SELECT n.route, n.resource_id, g.subject_kind, g.subject_id, '', g.grant_role, tstzrange(i.at, NULL, '[)'),
         i.transaction_id
  FROM subject_initialized n CROSS JOIN input i
  CROSS JOIN jsonb_to_recordset(i.subject_grants) AS g(subject_kind text, subject_id uuid, grant_role text)
  WHERE n.ballot_role_key IS NULL
     OR (g.subject_kind,g.grant_role) IS DISTINCT FROM ('active_accounts','semantic.subject.classification_ballot_standing')
  RETURNING grant_role
)
SELECT n.resource_id, r.grant_roles FROM revision_initialized n CROSS JOIN revision_roles r
UNION ALL
SELECT n.resource_id, ARRAY(
  SELECT grant_role FROM subject_grants
  UNION ALL
  SELECT 'semantic.subject.classification_ballot_standing' WHERE n.ballot_role_key IS NOT NULL
) AS grant_roles FROM subject_initialized n;
