-- Waiting for an actor relay, a sender page or a not-yet-sealed home is a
-- normal retry. Reserve the longer lease for a worker lost during a write.
UPDATE rating.erasure_page
SET role_due = statement_timestamp() + interval '1 second'
WHERE route=:route::integer AND voter_id=:voter_id::uuid AND page_id=:page_id::uuid
  AND terminal AND dispatch_turn=:turn::text::bigint AND role_due IS NOT NULL;
