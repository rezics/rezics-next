UPDATE content.publication_policy
SET classification_fields = :fields::jsonb,
    classification_revision = classification_revision + 1
WHERE route = :route::integer AND realm_id = :realm_id::uuid
  AND purpose = 'discussion' AND visibility = 'published'
  AND classification_revision = :expected::integer
RETURNING classification_revision;
