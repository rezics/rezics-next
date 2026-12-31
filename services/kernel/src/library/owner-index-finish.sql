-- Settle against current indexed obligations under the same head lock as the
-- fact page or pin apply. A concurrent writer cannot lose its wake.
UPDATE library.fact_source_head h SET owner_index_attempt=NULL, owner_index_failures=0, owner_index_due_at=CASE
  WHEN :stalled::boolean THEN library.next_owner_index_slot()
  WHEN NOT EXISTS (
    SELECT 1 FROM library.owner_index_control c
    WHERE (c.route,c.account_id)=(h.route,h.account_id)
      AND c.phase='ready' AND c.personal_coverage_ready AND c.chronology_ready
  ) OR EXISTS (
    SELECT 1 FROM library.owner_index_label_repair r WHERE (r.route,r.account_id)=(h.route,h.account_id)
  ) OR EXISTS (
    SELECT 1 FROM library.owner_index_pin p
    WHERE (p.route,p.account_id)=(h.route,h.account_id) AND (NOT p.meaning_ready OR p.continue_roles IS NULL)
  ) OR EXISTS (
    SELECT 1 FROM library.owner_member_index i
    WHERE (i.route,i.account_id)=(h.route,h.account_id) AND i.continue_candidate IS NULL
  ) THEN clock_timestamp()
END
WHERE h.route=:route::integer AND h.account_id=:account_id::uuid AND h.owner_index_attempt=:attempt::uuid;
