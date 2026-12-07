SELECT semantic.record_initial_subject_page_label(
  :route::integer, :subject_id::uuid, :change_id::text, :language::text, :digest::text, :effective_at::timestamptz
) AS outcome;
