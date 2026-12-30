SELECT j.applicable FROM library.erasure_job j
JOIN access.erasure e USING (route,account_id)
WHERE j.route=:route::integer AND j.account_id=:account_id::uuid AND j.attempt=:attempt::uuid
  AND j.barrier_version=:version::integer AND j.barrier_at=:at::timestamptz
  AND (e.version,e.at)=(j.barrier_version,j.barrier_at)
LIMIT 1 FOR UPDATE OF j;
