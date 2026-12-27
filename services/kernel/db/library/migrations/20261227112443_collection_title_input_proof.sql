-- migrate:up
-- The old normalized bytes cannot prove the original input. Discard only the
-- disposable order under the migration lock. The shared sweep re-seeds fresh
-- build IDs from the retained native heads. Stop incompatible workers first.
TRUNCATE library.collection_title_index, library.collection_title_interest, library.collection_title_key;

ALTER TABLE library.collection_title_index
  ADD COLUMN installation text CHECK ((installation COLLATE "C") ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT collection_title_index_binding CHECK ((format IS NULL) = (installation IS NULL)),
  ADD CONSTRAINT collection_title_index_bound_state CHECK (state='drain' OR ((state='pending') = (format IS NULL)));

ALTER TABLE library.collection_title_key
  ADD COLUMN input_proof bytea NOT NULL,
  ADD CONSTRAINT collection_title_key_input_proof_check CHECK (
    octet_length(input_proof)=32 OR (octet_length(input_proof)=0 AND name_key=decode('7a','hex'))
  );

-- migrate:down
-- The old format used the allocation itself as part of the serving identity.
TRUNCATE library.collection_title_index, library.collection_title_interest, library.collection_title_key;
ALTER TABLE library.collection_title_key DROP COLUMN input_proof;
ALTER TABLE library.collection_title_index
  DROP CONSTRAINT collection_title_index_bound_state,
  DROP CONSTRAINT collection_title_index_binding,
  DROP COLUMN installation;
