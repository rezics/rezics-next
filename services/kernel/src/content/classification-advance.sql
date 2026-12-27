WITH changed AS (
  INSERT INTO content.publication_policy_classification AS locator
    (route, board_id, thread_id, published_at, classification_revision)
  VALUES (:route::integer, :board_id::uuid, :thread_id::uuid, :published_at::timestamptz, :revision::integer)
  ON CONFLICT (route, board_id, thread_id) DO UPDATE
  SET published_at = EXCLUDED.published_at, classification_revision = EXCLUDED.classification_revision
  WHERE (locator.published_at, locator.classification_revision)
     IS DISTINCT FROM (EXCLUDED.published_at, EXCLUDED.classification_revision)
  RETURNING WITH (OLD AS previous) previous.thread_id IS NULL AS inserted
)
SELECT inserted FROM changed LIMIT 1;
