SELECT e.version, e.at::text, p.route, p.account_id::text AS "accountId", p.applied,
       p.source_protocol = 1 AND p.source_version = e.version AS "sameObligation",
       p.partition_no = 4096 AND p.state = 'pending-shared-custody' AS "localPagesComplete",
       p.partition_no < 4096 AND p.state = 'local' AS "localWork",
       p.workflow_id AS "workflowId", p.custody_complete AS "custodyComplete",
       EXISTS (
         SELECT 1 FROM semantic.erasure_inbox i
         WHERE i.route = e.route AND i.account_id = e.account_id
           AND i.late AND i.state IN ('pending','minimized')
       ) AS "unsettledLocator",
       EXISTS (SELECT FROM semantic.erasure_inbox i WHERE (i.route,i.account_id)=(p.route,p.account_id)
               AND i.late AND i.state='custody') AS "deferredResolution",
       EXISTS(SELECT FROM semantic.erasure_shared_custody r
              WHERE r.account_id=p.account_id AND r.access_origin) AS "accessOrigin",
       EXISTS(SELECT FROM semantic.erasure_shared_custody r
              WHERE r.account_id=p.account_id AND r.field_origin) AS "fieldOrigin",
       EXISTS(SELECT FROM semantic.identity_rating_repair_obligation o
              WHERE (o.partition_no,o.voter_id)=(p.route/16,p.account_id)) AS "ratingRepairs",
       c.partition_no AS "copyHome", c.role AS "copyRole", a.outcome
FROM semantic.erasure_progress p
JOIN access.erasure e USING (route, account_id, at)
JOIN semantic.erasure_fence f USING (route, account_id, at)
LEFT JOIN access.erasure_acknowledgement a ON (a.route,a.account_id)=(p.route,p.account_id)
  AND a.participant='semantic'
LEFT JOIN LATERAL (
  SELECT partition_no,role FROM semantic.erasure_shared_custody
  WHERE account_id=p.account_id AND state='pending'
  ORDER BY partition_no,role,transaction_id,outbox_position LIMIT 1
) c ON true
WHERE p.job_id = :job_id::uuid
LIMIT 1;
