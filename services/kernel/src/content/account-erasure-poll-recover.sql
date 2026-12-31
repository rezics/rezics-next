SELECT thread_id::text AS id,0::integer AS wait_ms
FROM content.community_poll_ballot
WHERE account_id=:account_id::uuid
  AND EXISTS(SELECT FROM content.account_erasure_progress p
    JOIN access.erasure e USING(route,account_id)
    JOIN access.account a USING(route,account_id)
    CROSS JOIN core.partition_coverage placement
    WHERE p.route=:route::integer AND p.account_id=:account_id::uuid
      AND p.phase='poll-ballots' AND p.erased_at=e.at AND e.version=1
      AND a.state='deleted' AND a.authn_fenced AND placement.singleton AND placement.ready)
ORDER BY route,thread_id LIMIT 50;
