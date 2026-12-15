WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :resource_id::uuid AS resource_id, :resource_type::text AS resource_type,
         :creator_id::uuid AS creator_id, :at::timestamptz AS at, :transaction_id::uuid AS transaction_id,
         :grants::jsonb AS grants
), initial_ballot AS MATERIALIZED (
  SELECT EXISTS (
    SELECT FROM jsonb_to_recordset(i.grants) AS g(subject_kind text,grant_role text)
    WHERE g.subject_kind='active_accounts' AND g.grant_role='semantic.subject.classification_ballot_standing'
  ) AS enabled FROM input i WHERE i.resource_type='semantic.subject'
), initialized AS (
  INSERT INTO access.resource_initialization
    (route, resource_id, resource_type, creator_id, initialized_at,
     ballot_role_at, ballot_role_key, ballot_role_transaction)
  SELECT i.route,i.resource_id,i.resource_type,i.creator_id,i.at,
    CASE WHEN b.enabled THEN i.at END,
    CASE WHEN b.enabled THEN nextval('access.resource_role_grant_erasure_key_seq') END,
    CASE WHEN b.enabled THEN i.transaction_id END
  FROM input i LEFT JOIN initial_ballot b ON true
  RETURNING route,resource_id,ballot_role_key
), context_creator AS (
  -- Original creation and the first holder are independent occurrences.
  -- The same deferred receiver binds each to the executor's actual basis.
  INSERT INTO access.resource_role_provenance
    (route,resource_id,resource_type,original_creator,account_id,grant_role,side,source_transaction)
  SELECT n.route,n.resource_id,i.resource_type,i.creator_id,i.creator_id,'','creator',i.transaction_id
  FROM initialized n JOIN input i ON (i.route,i.resource_id)=(n.route,n.resource_id)
  WHERE i.resource_type='semantic.context'
), explicit_grants AS (
  INSERT INTO access.resource_role_grant
    (route, resource_id, subject_kind, subject_id, subject_role, grant_role, valid, transaction_id)
  SELECT i.route, i.resource_id, r.subject_kind, r.subject_id, '', r.grant_role,
         tstzrange(i.at, NULL, '[)'), i.transaction_id
  FROM input i JOIN initialized n ON n.route = i.route AND n.resource_id = i.resource_id
  CROSS JOIN jsonb_to_recordset(i.grants) AS r(subject_kind text, subject_id uuid, grant_role text)
  WHERE n.ballot_role_key IS NULL
     OR (r.subject_kind,r.grant_role) IS DISTINCT FROM ('active_accounts','semantic.subject.classification_ballot_standing')
  RETURNING grant_role
)
SELECT grant_role FROM explicit_grants
UNION ALL
SELECT 'semantic.subject.classification_ballot_standing'
FROM initialized WHERE ballot_role_key IS NOT NULL;
