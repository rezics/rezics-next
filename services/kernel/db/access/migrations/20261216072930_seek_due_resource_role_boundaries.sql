-- migrate:up
-- Each turn can revisit the same growing stores 100 times before statistics
-- catch up. Keep the ordered queue and source and frontier seeks local to this worker.
ALTER FUNCTION access.advance_current_resource_roles(timestamp with time zone) SET enable_seqscan = off;

-- migrate:down
ALTER FUNCTION access.advance_current_resource_roles(timestamp with time zone) RESET enable_seqscan;
