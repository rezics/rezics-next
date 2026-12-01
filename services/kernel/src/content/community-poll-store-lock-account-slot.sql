SELECT pg_advisory_xact_lock(hashtextextended(
  'content-community-poll-ballot:' || :thread_id::uuid::text || ':' || :account_id::uuid::text,
  0
));
