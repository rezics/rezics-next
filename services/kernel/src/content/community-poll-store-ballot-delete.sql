WITH removed AS (
  DELETE FROM content.community_poll_ballot b
  WHERE b.route = :route::integer AND b.thread_id = :thread_id::uuid AND b.account_id = :account_id::uuid
  RETURNING b.option_id
)
SELECT option_id FROM removed LIMIT 1;
