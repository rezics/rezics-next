WITH changed AS (
UPDATE community.account_erasure_progress
SET step = step + 1,phase = :phase::text,cursor = NULLIF(:cursor::nullable(jsonb),'null'::jsonb),
    community_found = community_found OR :found::boolean,phase_pending = :pending::boolean,
    reasons_kept_until = :expiry::nullable(timestamptz),rating_had_votes = rating_had_votes OR :votes::boolean
WHERE route = :route::integer AND account_id = :account_id::uuid AND job_id = :job_id::uuid AND step = :step::bigint
  AND erased_at = :at::timestamptz
RETURNING step
) SELECT step::text AS step FROM changed LIMIT 1;
