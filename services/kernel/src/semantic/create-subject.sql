SELECT denied, source_revision FROM semantic.create_subject_and_revision(
  :route::integer, :subject_id::uuid, :type::text, :transaction_id::uuid, :current_facts::integer,
  :current_release::text, :canonical_book_labels::nullable(jsonb), :check_agent_for_actor::nullable(uuid),
  :source::jsonb, :source_set_home::nullable(integer)
) LIMIT 1;
