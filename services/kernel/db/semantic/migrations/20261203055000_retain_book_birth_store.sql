-- migrate:up
-- Existing Subjects have no original store observation.
ALTER TABLE semantic.subject ADD COLUMN book_birth_lineage text;

-- migrate:down
ALTER TABLE semantic.subject DROP COLUMN book_birth_lineage;
