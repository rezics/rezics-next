SELECT s.generation AS "sourceGeneration", s.source_epoch AS "sourceEpoch", s.source_owner AS "sourceOwner",
       s.head::text AS "highWater"
FROM access.auth_erasure_source s JOIN core.partition p USING (partition_no)
JOIN access.account a ON a.route=:route::integer AND a.account_id=:account_id::uuid
WHERE p.partition_no=:route / 16 AND p.write_state='active' AND s.initialized
  AND p.epoch=s.source_epoch AND p.node=s.source_owner
  AND a.kind='actor' AND a.state='active' AND NOT a.authn_fenced
  AND NOT EXISTS (SELECT 1 FROM access.erasure e WHERE e.route=a.route AND e.account_id=a.account_id)
LIMIT 1;
