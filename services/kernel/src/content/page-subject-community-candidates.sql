WITH input AS NOT MATERIALIZED (
  SELECT :subject_route::integer AS subject_route, :subject_id::uuid AS subject_id,
         :after_at::timestamptz AS after_at, :after_id::uuid AS after_id, :inclusive::boolean AS inclusive,
         :limit::integer AS page_limit
), sources AS NOT MATERIALIZED (
  SELECT * FROM jsonb_to_recordset(:sources::text::jsonb)
    AS source(realm_id uuid, realm_route integer, kind text, question boolean)
), candidates AS (
  SELECT item.thread_id, item.place_id, item.published_at
  FROM input CROSS JOIN sources AS source
  CROSS JOIN LATERAL (
    SELECT direct.thread_id, direct.place_id, direct.published_at
    FROM content.subject_thread AS direct
    WHERE source.realm_id IS NULL AND direct.route = input.subject_route AND direct.subject_id = input.subject_id
      AND direct.kind = source.kind AND direct.question = source.question AND direct.published_at IS NOT NULL
      AND (direct.published_at, direct.thread_id) <= (input.after_at, input.after_id)
      AND (input.inclusive OR (direct.published_at, direct.thread_id) <> (input.after_at, input.after_id))
    ORDER BY direct.published_at DESC, direct.thread_id DESC
    LIMIT input.page_limit
  ) AS item
  UNION ALL
  SELECT item.thread_id, source.realm_id AS place_id, item.published_at
  FROM input CROSS JOIN sources AS source
  JOIN content.publication_policy AS policy ON policy.route = source.realm_route
    AND policy.realm_id = source.realm_id AND policy.purpose = CASE source.kind WHEN 'review' THEN 'reviews' ELSE 'discussion' END
  CROSS JOIN LATERAL (
    SELECT realm.thread_id, realm.published_at
    FROM content.publication_policy_thread AS realm
    WHERE realm.route = policy.route AND realm.board_id = policy.board_id
      AND realm.published_at IS NOT NULL AND NOT realm.question
      AND (realm.published_at, realm.thread_id) <= (input.after_at, input.after_id)
      AND (input.inclusive OR (realm.published_at, realm.thread_id) <> (input.after_at, input.after_id))
    ORDER BY realm.published_at DESC, realm.thread_id DESC
    LIMIT input.page_limit
  ) AS item
)
SELECT candidates.thread_id, candidates.place_id,
       to_char(candidates.published_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS published_at
FROM candidates
GROUP BY candidates.thread_id, candidates.place_id, candidates.published_at
ORDER BY candidates.published_at DESC, candidates.thread_id DESC
LIMIT (SELECT page_limit FROM input);
