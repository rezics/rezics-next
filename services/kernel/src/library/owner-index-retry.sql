-- The frontier is unchanged. A newer attempt or terminal removal wins over an old failure.
UPDATE library.fact_source_head SET owner_index_attempt=NULL, owner_index_failures=:failures::integer,
  owner_index_due_at=CASE WHEN :delay_seconds::integer>0
    THEN clock_timestamp()+:delay_seconds::integer*interval '1 second'
    ELSE library.next_owner_index_slot() END
WHERE route=:route::integer AND account_id=:account_id::uuid AND owner_index_attempt=:attempt::uuid;
