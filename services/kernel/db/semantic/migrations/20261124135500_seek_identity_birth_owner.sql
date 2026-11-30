-- migrate:up
-- Birth reads address the new Subject, its first revision and its routed owner.
-- A scan of the small shard table takes a relation-wide SERIALIZABLE predicate
-- when the command certifies its structural revision.
ALTER FUNCTION semantic.initialize_identity_birth(integer, uuid) SET enable_seqscan TO off;

-- migrate:down
ALTER FUNCTION semantic.initialize_identity_birth(integer, uuid) RESET enable_seqscan;
