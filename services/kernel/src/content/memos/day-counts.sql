-- Probe the active capture index independently so even a full first day cannot hide the last.
SELECT counts.total
FROM unnest(:starts::text[], :ends::text[]) WITH ORDINALITY AS d(first_at, until_at, ordinal)
CROSS JOIN LATERAL (
  SELECT count(*)::integer AS total
  FROM (
    SELECT 1 FROM content.knowledge_memo
    WHERE route=:route::integer AND owner_account_id=:owner::uuid
      AND deleted_at IS NULL AND purge_started_at IS NULL
      AND captured_at >= d.first_at::timestamptz AND captured_at < d.until_at::timestamptz
    ORDER BY captured_at DESC, memo_id DESC
    LIMIT 21
  ) AS sample
) AS counts
ORDER BY d.ordinal;
