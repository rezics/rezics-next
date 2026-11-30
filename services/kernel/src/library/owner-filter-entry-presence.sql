WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :account_id::uuid AS account_id, :subject_id::uuid AS subject_id
)
SELECT i.subject_id AS "subjectId"
FROM input i
WHERE EXISTS (
  SELECT 1 FROM library.entry e
  WHERE (e.route, e.account_id, e.subject_id) = (i.route, i.account_id, i.subject_id)
    AND e.state IS NOT NULL
) OR EXISTS (
  SELECT 1 FROM library.entry_personal_fact p
  WHERE (p.route, p.account_id, p.subject_id) = (i.route, i.account_id, i.subject_id)
    AND (p.note IS NOT NULL OR p.priority IS NOT NULL OR EXISTS (
      SELECT 1 FROM library.entry_source_observation o
      WHERE (o.route, o.account_id, o.subject_id) = (i.route, i.account_id, i.subject_id)
    ))
);
