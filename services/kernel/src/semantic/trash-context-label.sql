SELECT (SELECT value FROM jsonb_each_text(labels) LIMIT 1) AS label
FROM semantic.context
WHERE route=:route::integer AND context_id=:id::uuid AND state='deleted'
  AND deletion_generation=:episode::uuid AND NOT held
LIMIT 1;
