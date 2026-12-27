SELECT semantic.write_initial_subject_label_body(
  :route::integer, :subject_id::uuid, :transaction_id::uuid, :incarnation::uuid, :members::jsonb,
  :slot_id::uuid, :log_seq::integer, :language::text, :body::jsonb, :digest::text, :effective_at::timestamptz,
  :ordered::boolean
) AS outcome;
