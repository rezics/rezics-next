-- The creation response is the admission source for every continuation,
-- including final activation. Confirmation on a nonzero home alone is not
-- evidence of SDK retirement on home zero. Both keep the original digest.
SELECT true AS released
FROM core.history_work s
JOIN core.history_work d USING(work_id,owner,source_partition,source_transaction,request_digest)
JOIN access.erasure e ON (e.route,e.account_id)=(:route::integer,:actor_id::uuid)
JOIN access.account a USING(route,account_id)
JOIN library.shelf_maintenance m USING(route,account_id)
WHERE s.partition_no=:partition_no::integer AND s.source_partition=s.partition_no AND d.partition_no=0
  AND s.owner='library' AND s.work_id=:publication_id::uuid AND s.request_digest=:digest::bytea
  AND (NOT :creation::boolean OR s.source_transaction=:transaction_id::uuid)
  AND s.state='retired' AND s.owner_ready AND s.absence_verified AND s.request IS NULL AND s.scope IS NULL
  AND d.state='retired' AND d.owner_ready AND d.absence_verified AND d.request IS NULL AND d.scope IS NULL
  AND e.version=1 AND a.state='deleted' AND a.authn_fenced AND m.mode IN ('purging','purged')
  AND NOT EXISTS (SELECT FROM library.collection_publication_operation o
    WHERE o.route=e.route AND o.owner_account_id=e.account_id)
  AND NOT EXISTS (SELECT FROM library.collection_publication_episode t
    WHERE t.route=e.route AND t.owner_account_id=e.account_id)
LIMIT 1 FOR SHARE OF s,d,e,a,m;
