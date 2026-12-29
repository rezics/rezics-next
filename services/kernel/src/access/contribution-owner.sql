-- The original creator marker and standing grants stay intact. Only the exact,
-- still unmodified owner interval installed at creation can be transferred.
WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :resource_id::uuid AS resource_id,
         :resource_type::text AS resource_type, :grant_role::text AS grant_role,
         :publisher::uuid AS publisher, :claimant::uuid AS claimant,
         :original_transaction_id::uuid AS original, :transaction_id::uuid AS transaction_id,
         :at::timestamptz AS at
), revoked AS (
  DELETE FROM access.resource_role_grant g
  USING input i, access.resource_initialization c
  WHERE c.route = i.route AND c.resource_id = i.resource_id AND c.resource_type = i.resource_type
    AND c.creator_id = i.publisher AND c.initialized_at <= i.at
    AND g.route = i.route AND g.resource_id = i.resource_id AND g.grant_role = i.grant_role
    AND g.subject_kind = 'identity' AND g.subject_id = i.publisher AND g.subject_role = ''
    AND g.valid = tstzrange(c.initialized_at, NULL, '[)') AND g.transaction_id = i.original
  RETURNING g.resource_id
)
INSERT INTO access.resource_role_grant
  (route, resource_id, subject_kind, subject_id, subject_role, grant_role, valid, transaction_id)
SELECT i.route, i.resource_id, 'identity', i.claimant, '', i.grant_role, tstzrange(i.at, NULL, '[)'), i.transaction_id
FROM input i JOIN revoked r ON r.resource_id = i.resource_id
RETURNING resource_id::text AS id;
