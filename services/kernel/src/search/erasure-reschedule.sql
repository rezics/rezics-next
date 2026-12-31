UPDATE search.erasure_progress SET attempt=NULL,
  due_at=CASE WHEN NOT acked AND (copies_requested OR (personal_requested AND NOT personal_complete))
    THEN clock_timestamp()+make_interval(secs => :delay::integer) END
WHERE partition_no=:home::integer AND account_id=:account_id::uuid AND attempt=:attempt::uuid
  AND version=:version::integer AND at=:at::text::timestamptz;
