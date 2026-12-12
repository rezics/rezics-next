-- A single repeatable-read point with no presentation consumer. The lifecycle
-- projection has the same null Subject as the standalone binding preparation.
WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :id::uuid AS id, :at::timestamptz AS at,
         :subject::nullable(uuid) AS subject
), identity AS MATERIALIZED (
  SELECT h.route, h.realm_id, h.context_id, h.lifecycle_version, h.visibility,
         h.head_revision_id, i.at, i.subject
  FROM input i JOIN community.realm h ON h.route = i.route AND h.realm_id = i.id
  WHERE h.state = 'active' AND h.created_at <= i.at
)
SELECT h.realm_id, h.context_id, h.lifecycle_version::text AS realm_version, h.visibility,
       (SELECT p.publication_id FROM community.publication_head p
        WHERE p.route = h.route AND p.realm_id = h.realm_id AND p.subject_id = h.subject
          AND h.context_id IS NOT NULL AND p.verdict = 'adopt') AS publication_id
FROM identity h
JOIN community.realm_revision r
  ON r.route = h.route AND r.realm_id = h.realm_id AND r.revision_id = h.head_revision_id
WHERE r.created_at <= h.at
LIMIT 1;
