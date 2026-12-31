-- The original root insert enrolls exactly this job. Expired roots park
-- without deleting their job. Only the last page releases that reader.
SELECT continuation_id
FROM access.operator_fence_job
WHERE route=:route::integer AND continuation_id=:continuation_id::uuid
LIMIT 1 FOR SHARE;
