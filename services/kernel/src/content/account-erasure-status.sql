SELECT p.step::text AS step,p.phase,p.cursor,p.erased_at,e.at::text AS at,p.content_found,p.delivery_found,
       p.phase_pending,p.statements_kept_until,p.account_id::text AS account_id,p.job_id::text AS job_id,
       f.closed_at IS NOT NULL AS closed,ack.outcome,delivery.outcome AS delivery_outcome
FROM content.account_erasure_progress p
JOIN access.erasure e ON (e.route,e.account_id,e.at) = (p.route,p.account_id,p.erased_at)
JOIN access.account a ON a.route=p.route AND a.account_id=p.account_id AND a.state='deleted' AND a.authn_fenced
LEFT JOIN content.erasure_fence f ON f.route=p.route AND f.account_id=p.account_id
LEFT JOIN access.erasure_acknowledgement ack ON ack.route=p.route AND ack.account_id=p.account_id
  AND ack.participant='content'
LEFT JOIN access.erasure_acknowledgement delivery ON delivery.route=p.route AND delivery.account_id=p.account_id
  AND delivery.participant='delivery'
WHERE p.job_id=:job_id::uuid AND e.version=1 LIMIT 1 FOR UPDATE OF p;
