-- migrate:up
-- Each grant reads its own resource's immutable initialization by primary key.
-- A heap scan on a small catalogue takes a table-wide SERIALIZABLE predicate.
ALTER FUNCTION access.capture_resource_role_provenance() SET enable_seqscan TO off;

-- migrate:down
ALTER FUNCTION access.capture_resource_role_provenance() RESET enable_seqscan;
