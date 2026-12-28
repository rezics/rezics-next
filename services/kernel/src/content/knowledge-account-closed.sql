SELECT 1 FROM content.erasure_fence
WHERE route=:route AND account_id=:owner AND closed_at IS NOT NULL;
