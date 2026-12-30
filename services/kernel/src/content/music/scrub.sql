WITH selected AS MATERIALIZED (
  SELECT id FROM content.music_submission
  WHERE id=ANY(:ids::uuid[]) AND (contributor_principal=:account::uuid OR reviewed_by=:account OR reviewer_principal=:account)
  ORDER BY id FOR UPDATE
)
UPDATE content.music_submission s
SET contributor_principal=nullif(s.contributor_principal,:account),
    reviewed_by=nullif(s.reviewed_by,:account),reviewer_principal=nullif(s.reviewer_principal,:account)
FROM selected WHERE s.id=selected.id
RETURNING s.id;
