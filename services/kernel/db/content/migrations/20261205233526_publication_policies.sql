-- migrate:up

ALTER TABLE content.board DROP CONSTRAINT board_realm_default_scope;
DROP INDEX content.board_realm_default_discussion_idx;
DROP INDEX content.board_one_realm_reviews_idx;

CREATE UNIQUE INDEX board_realm_publication_policy_idx ON content.board (route, realm_id, purpose)
  WHERE subject_id IS NULL AND realm_id IS NOT NULL;
CREATE UNIQUE INDEX board_global_publication_policy_idx ON content.board (purpose)
  WHERE subject_id IS NULL AND realm_id IS NULL;
CREATE UNIQUE INDEX board_one_realm_reviews_idx ON content.board (route, realm_id)
  WHERE realm_id IS NOT NULL AND purpose = 'reviews' AND subject_id IS NOT NULL;

-- Existing audience identities and their grants are unchanged. Provision only the missing place policies.
WITH places AS (
  SELECT r.route, r.realm_id, COALESCE(rev.title, 'Realm') AS title
  FROM community.realm r
  LEFT JOIN community.realm_revision rev ON rev.route = r.route AND rev.revision_id = r.head_revision_id
  UNION ALL
  SELECT 0, NULL::uuid, 'Global'
), missing_policies AS (
  SELECT p.*, k.purpose, gen_random_uuid()::text AS seed_id
  FROM places p
  CROSS JOIN (VALUES ('discussion'), ('reviews')) k(purpose)
  WHERE NOT EXISTS (
    SELECT 1 FROM content.board b
    WHERE b.route = p.route AND b.realm_id IS NOT DISTINCT FROM p.realm_id
      AND b.purpose = k.purpose AND b.subject_id IS NULL
  )
)
INSERT INTO content.board (route, board_id, realm_id, subject_id, title, visibility,
  security_revision, purpose, recorded_transaction_id)
SELECT route,
  overlay(overlay(seed_id placing '8' from 15 for 1) placing lpad(to_hex(route), 4, '0') from 25 for 4)::uuid,
  realm_id, NULL, title, 'published', 1, purpose, gen_random_uuid()
FROM missing_policies;

-- migrate:down
-- Live publication policies cannot be collapsed into the old discussion-only invariant.
