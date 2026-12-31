SELECT report_id
FROM content.report
WHERE route = :route::integer AND report_id = :report_id::uuid
  AND reporter_account_id IS NULL AND reporter_erased AND evidence IS NULL
  AND rule_post_id IS NULL AND rule_revision_id IS NULL AND rule_block_id IS NULL
LIMIT 1 FOR UPDATE;
