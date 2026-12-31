-- The Access barrier and the two history generations are already locked.
-- A late admission takes this same fence before reopening the local owner.
WITH locked AS (
SELECT p.route,p.account_id
FROM semantic.erasure_progress p
JOIN semantic.erasure_fence f USING(route,account_id,at)
LEFT JOIN access.erasure_acknowledgement a ON (a.route,a.account_id)=(p.route,p.account_id)
  AND a.participant='semantic'
WHERE p.route=:route::integer AND p.account_id=:account_id::uuid AND p.at=:at::timestamptz
  AND p.job_id=:job_id::uuid AND p.workflow_id=:workflow_id::text AND NOT p.custody_complete
  AND p.partition_no=4096 AND p.state='pending-shared-custody'
  AND p.source_protocol=1 AND p.source_version=:version::integer
  AND p.applied=:applied::boolean AND coalesce(a.outcome,'')=:existing::text
  AND (a.retained IS NULL OR a.retained='[]'::jsonb)
  AND EXISTS (SELECT FROM semantic.erasure_home h WHERE h.account_id=p.account_id AND h.partition_no=4095
    AND h.at=p.at AND h.state='complete' FOR SHARE)
  AND :access_origin::boolean=EXISTS(SELECT FROM semantic.erasure_shared_custody c
    WHERE c.account_id=p.account_id AND c.access_origin)
  AND :field_origin::boolean=EXISTS(SELECT FROM semantic.erasure_shared_custody c
    WHERE c.account_id=p.account_id AND c.field_origin)
  AND NOT EXISTS (SELECT FROM semantic.erasure_home h WHERE h.account_id=p.account_id AND h.state='local')
  AND NOT EXISTS (SELECT FROM semantic.erasure_inbox i WHERE (i.route,i.account_id)=(p.route,p.account_id)
    AND i.late AND i.state IN ('pending','minimized'))
  AND NOT EXISTS (SELECT FROM semantic.erasure_inbox i WHERE (i.route,i.account_id)=(p.route,p.account_id)
    AND i.late AND i.state='custody')
  AND NOT EXISTS (SELECT FROM access.erasure_late_item i WHERE (i.route,i.account_id)=(p.route,p.account_id)
    AND i.participant='semantic' AND i.resolved_at IS NULL)
  AND NOT EXISTS (SELECT FROM semantic.erasure_shared_custody c WHERE c.account_id=p.account_id
    AND c.state='pending')
  AND NOT EXISTS (SELECT FROM semantic.book_card_publication_account b WHERE b.account_id=p.account_id)
  AND NOT EXISTS (SELECT FROM semantic.identity_rating_repair_obligation o
                  WHERE (o.partition_no,o.voter_id)=(p.route/16,p.account_id))
FOR UPDATE OF f,p
)
UPDATE semantic.erasure_progress p SET custody_complete=true FROM locked l
WHERE (p.route,p.account_id)=(l.route,l.account_id)
RETURNING p.job_id;
