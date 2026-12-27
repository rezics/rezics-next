UPDATE content.publication_policy_thread
SET classification_revision = :revision::integer
WHERE route = :route::integer AND board_id = :board_id::uuid AND thread_id = :thread_id::uuid
  AND classification_revision < :revision::integer
RETURNING thread_id;
