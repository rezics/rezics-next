SELECT generation, readiness, change_position, completed_position, public_effective_at, evidence, witnesses, direct
FROM semantic.write_initial_book_body(
  :partition::integer, :route::integer, :subject_id::uuid, :transaction::uuid, :revision::integer,
  :members::nullable(jsonb), :facts::nullable(jsonb), :target_routes::integer[], :target_ids::uuid[],
  :target_homes::integer[], :candidate_ids::uuid[]
) LIMIT 1;
