SELECT thread_id AS id,
  LEAST(2147483647,GREATEST(0,CEIL(EXTRACT(EPOCH FROM (write_until-clock_timestamp()))*1000)))::int AS wait_ms
FROM content.community_poll_ballot_locator
WHERE route=:route::integer AND account_id=:account_id::uuid
ORDER BY thread_id LIMIT :limit::integer;
