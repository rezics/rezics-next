UPDATE content.account_erasure_progress
SET step=step+1,manuscript_page=NULL,party_page=NULL,phase=:phase::text,cursor=NULLIF(:cursor::nullable(jsonb),'null'::jsonb),
    content_found=content_found OR :content_found::boolean,
    delivery_found=delivery_found OR :delivery_found::boolean,
    phase_pending=:pending::boolean,
    statements_kept_until=greatest(statements_kept_until,:expiry::nullable(timestamptz))
WHERE route=:route::integer AND account_id=:account_id::uuid AND job_id=:job_id::uuid
  AND step=:step::bigint AND erased_at=:at::timestamptz AND phase=:expected_phase::text
RETURNING step::text AS step;
