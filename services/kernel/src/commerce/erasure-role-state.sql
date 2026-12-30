-- The routing generation is locked again by the account command accepting
-- each prefix and by the transaction recording the final acknowledgement.
SELECT p.had_data AS "hadData", p.restricted_role AS "restrictedRole",
       CASE WHEN p.role_generation = d.generation THEN p.role_partition ELSE 0 END AS "nextPartition",
       d.generation::text AS generation,
       EXISTS(SELECT FROM core.partition_coverage WHERE singleton AND ready) AS local
FROM commerce.erasure_progress p
JOIN access.erasure e USING (route,account_id)
JOIN access.account a USING (route,account_id)
JOIN core.history_family_domain d ON d.singleton
WHERE p.route = :route::integer AND p.account_id = :account_id::uuid
  AND p.phase IN ('pending','retained') AND e.version = 1 AND a.state = 'deleted' AND a.authn_fenced
LIMIT 1 FOR SHARE OF d;
