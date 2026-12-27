-- Ordinary publication-place reads need only an identity and revision, never all the fields.
SELECT board_id, classification_revision, classification_fields, answer_mode, answer_revision
FROM content.publication_policy
WHERE route = :route::integer AND realm_id = :realm_id::uuid
  AND purpose = 'discussion' AND visibility = 'published'
LIMIT 1;
