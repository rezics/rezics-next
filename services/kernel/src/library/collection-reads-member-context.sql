WITH anchor AS MATERIALIZED (
  SELECT member_id, subject_id, note, ordinal_key, added_at
  FROM library.collection_member
  WHERE route = :route AND collection_id = :collection_id
    AND member_id = :member_id AND deletion_id IS NULL
), previous_members AS (
  SELECT previous.*
  FROM anchor CROSS JOIN LATERAL (
    SELECT m.member_id, m.subject_id, m.note, m.ordinal_key, m.added_at
    FROM library.collection_member m
    WHERE m.route = :route AND m.collection_id = :collection_id AND m.deletion_id IS NULL
      AND (m.ordinal_key, m.member_id) < (anchor.ordinal_key, anchor.member_id)
    ORDER BY m.ordinal_key DESC, m.member_id DESC
    LIMIT :side_limit
  ) previous
), next_members AS (
  SELECT following.*
  FROM anchor CROSS JOIN LATERAL (
    SELECT m.member_id, m.subject_id, m.note, m.ordinal_key, m.added_at
    FROM library.collection_member m
    WHERE m.route = :route AND m.collection_id = :collection_id AND m.deletion_id IS NULL
      AND (m.ordinal_key, m.member_id) > (anchor.ordinal_key, anchor.member_id)
    ORDER BY m.ordinal_key, m.member_id
    LIMIT :side_limit
  ) following
), window_rows AS (
  SELECT * FROM previous_members
  UNION ALL SELECT * FROM anchor
  UNION ALL SELECT * FROM next_members
)
SELECT member_id AS id, subject_id AS "subjectId", note, ordinal_key AS "ordinalKey", added_at::text AS "addedAt"
FROM window_rows
ORDER BY ordinal_key, member_id;
