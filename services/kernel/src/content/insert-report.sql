INSERT INTO content.report
  (route, report_id, target_kind, target_id, target_witness, revision_id, reason,
   rule_post_id, rule_revision_id, rule_block_id, evidence, reporter_account_id, created_at, recorded_transaction_id)
VALUES (:route::integer, :report_id::uuid, :target_kind::text, :target_id::uuid, :target_witness::nullable(text)::jsonb,
        :revision_id::nullable(uuid), :reason::text, :rule_post_id::nullable(uuid),
        :rule_revision_id::nullable(uuid), :rule_block_id::nullable(text), :evidence::nullable(text),
        :reporter_account_id::nullable(uuid), :created_at::timestamptz, :transaction_id::uuid);
