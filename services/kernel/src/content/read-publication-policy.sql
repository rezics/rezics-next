-- Keep both Realm and Global lookups on the full (route, realm_id, purpose) key.
WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route,
         :realm_id::nullable(uuid) AS realm_id,
         :purpose::text AS purpose
), selected AS (
  SELECT policy.board_id, policy.classification_revision, policy.classification_fields
  FROM content.publication_policy policy
  CROSS JOIN input
  WHERE input.realm_id IS NOT NULL
    AND policy.route = input.route
    AND policy.realm_id = input.realm_id
    AND policy.purpose = input.purpose
    AND policy.visibility = 'published'

  UNION ALL

  SELECT policy.board_id, policy.classification_revision, policy.classification_fields
  FROM content.publication_policy policy
  CROSS JOIN input
  WHERE input.realm_id IS NULL
    AND policy.route = input.route
    AND policy.realm_id IS NULL
    AND policy.purpose = input.purpose
    AND policy.visibility = 'published'
)
SELECT board_id, classification_revision, classification_fields FROM selected LIMIT 1;
