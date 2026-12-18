WITH candidate AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :resource_id::uuid AS resource_id,
         :subject_kind::text AS subject_kind, :subject_id::uuid AS subject_id, :subject_role::text AS subject_role,
         :grant_role::text AS grant_role, :valid::text::tstzrange AS valid, :operation::text AS operation,
         :previous_role::text AS previous_role, :previous_valid::text::tstzrange AS previous_valid
), input AS MATERIALIZED (
  SELECT candidate.*,
    CASE WHEN subject_kind='active_accounts' AND 'semantic.subject.classification_ballot_standing' IN (grant_role,previous_role)
      THEN access.lock_initial_subject_ballot_role(resource_id) END AS initial_ballot_lock
  FROM candidate
), removed_initial AS (
  UPDATE access.resource_initialization b SET ballot_role_revoked=true FROM input i
  WHERE i.operation <> 'create' AND b.route=i.route AND b.resource_id=i.resource_id
    AND i.subject_kind='active_accounts' AND i.previous_role='semantic.subject.classification_ballot_standing'
    AND b.ballot_role_key IS NOT NULL AND NOT b.ballot_role_revoked
    AND tstzrange(b.ballot_role_at,NULL,'[)')=i.previous_valid
  RETURNING i.previous_role AS grant_role
), removed_explicit AS (
  DELETE FROM access.resource_role_grant g USING input i
  WHERE i.operation <> 'create' AND g.route = i.route AND g.resource_id = i.resource_id
    AND g.subject_kind = i.subject_kind AND g.subject_id = i.subject_id AND g.subject_role = i.subject_role
    AND g.grant_role = i.previous_role AND g.valid = i.previous_valid
  RETURNING g.grant_role
), removed AS (
  SELECT grant_role FROM removed_initial
  UNION ALL SELECT grant_role FROM removed_explicit
), inserted AS (
  INSERT INTO access.resource_role_grant
    (route, resource_id, subject_kind, subject_id, subject_role, grant_role, valid, transaction_id)
  SELECT route, resource_id, subject_kind, subject_id, subject_role, grant_role, valid, :transaction_id
  FROM input i WHERE i.operation <> 'revoke' AND (i.operation = 'create' OR (SELECT count(*) FROM removed) = 1)
  RETURNING grant_role
)
SELECT grant_role FROM inserted
UNION ALL SELECT grant_role FROM removed WHERE (SELECT operation FROM input) = 'revoke';
