-- Access can supply one actor, one principal and one verified operator.
-- Keep the overflow row and compare every sibling slot's actual inverse.
-- A previously cleared payload needs a committed receiving proof on this
-- epoch for one of those same accounts, independent of the current deletion.
WITH copies(slot,kind,key) AS (VALUES
  (0,'command-receipt/v1',:receipt::bytea),
  (1,'outbox-event/v1',:updated::bytea),
  (2,'outbox-event/v1',:companion::bytea)
)
SELECT c.slot,l.account_id AS "accountId",l.account_route AS "accountRoute",l.roles,
       l.minimizer_version AS version,l.state,
       EXISTS (
         SELECT FROM core.history_receiving_proof p
         JOIN access.erasure e ON (e.route,e.account_id)=(p.account_route,p.account_id)
           AND e.version=p.barrier_version AND e.at::text=p.barrier_at
         WHERE (p.partition_no,p.account_route,p.account_id,p.artifact_type,p.locator)=
               (l.partition_no,l.account_route,l.account_id,l.artifact_type,l.locator)
           AND p.partition_epoch=:epoch::integer AND p.barrier_version=1
           AND l.state='minimized' AND l.proof_barrier=l.account_id
         FOR SHARE OF p,e
       ) AS received
FROM copies c CROSS JOIN LATERAL (
  SELECT * FROM core.history_locator r
  WHERE r.partition_no=:partition_no::integer AND r.artifact_type=c.kind AND r.locator=c.key
  ORDER BY r.account_route,r.account_id LIMIT 4 FOR SHARE OF r
) l;
