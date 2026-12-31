-- An explicit maintenance page can release a successor without an SDK child.
UPDATE library.fact_source_head SET owner_index_due_at=clock_timestamp()
WHERE route=:route::integer AND account_id=:account_id::uuid AND owner_index_attempt IS NULL
  AND (owner_index_due_at IS NULL OR owner_index_due_at>statement_timestamp());
