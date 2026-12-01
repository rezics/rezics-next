WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :thread_id::uuid AS thread_id, :account_id::uuid AS account_id,
         :option_id::nullable(uuid) AS option_id, :expected_revision::integer AS expected_revision
), written AS (
  INSERT INTO content.community_poll_ballot AS b (route, thread_id, account_id, option_id, revision)
  SELECT route, thread_id, account_id, option_id, expected_revision + 1 FROM input
  ON CONFLICT (route, thread_id, account_id) DO UPDATE
  SET option_id = EXCLUDED.option_id, revision = EXCLUDED.revision
  WHERE b.revision = EXCLUDED.revision - 1
  RETURNING b.revision
)
SELECT revision FROM written LIMIT 1;
