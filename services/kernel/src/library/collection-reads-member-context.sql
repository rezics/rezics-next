WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :collection_id::uuid AS collection_id,
         :member_id::uuid AS member_id, :side_limit::integer AS side_limit
), anchor AS MATERIALIZED (
  SELECT m.member_id, m.target_family, m.target_id, m.subject_id, m.destination, m.note, m.ordinal_key, m.added_at
  FROM library.collection_member m CROSS JOIN input
  WHERE m.route = input.route AND m.collection_id = input.collection_id
    AND m.member_id = input.member_id AND m.deletion_id IS NULL
), previous_members AS (
  SELECT neighbors.*
  FROM input CROSS JOIN anchor CROSS JOIN LATERAL (
    SELECT m.member_id, m.target_family, m.target_id, m.subject_id, m.destination, m.note, m.ordinal_key, m.added_at
    FROM library.collection_member m
    WHERE m.route = input.route AND m.collection_id = input.collection_id AND m.deletion_id IS NULL
      AND (m.ordinal_key, m.member_id) < (anchor.ordinal_key, anchor.member_id)
    ORDER BY m.ordinal_key DESC, m.member_id DESC
    LIMIT input.side_limit
  ) neighbors
), next_members AS (
  SELECT neighbors.*
  FROM input CROSS JOIN anchor CROSS JOIN LATERAL (
    SELECT m.member_id, m.target_family, m.target_id, m.subject_id, m.destination, m.note, m.ordinal_key, m.added_at
    FROM library.collection_member m
    WHERE m.route = input.route AND m.collection_id = input.collection_id AND m.deletion_id IS NULL
      AND (m.ordinal_key, m.member_id) > (anchor.ordinal_key, anchor.member_id)
    ORDER BY m.ordinal_key, m.member_id
    LIMIT input.side_limit
  ) neighbors
), window_rows AS (
  SELECT * FROM previous_members
  UNION ALL SELECT * FROM anchor
  UNION ALL SELECT * FROM next_members
)
SELECT member_id AS id, target_family AS "targetFamily", target_id AS "targetId", destination, subject_id AS "subjectId", note, ordinal_key AS "ordinalKey", added_at::text AS "addedAt"
FROM window_rows
ORDER BY ordinal_key, member_id;
