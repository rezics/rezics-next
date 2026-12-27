-- migrate:up
-- A title window occupies a regular visit slot. No child order rows or PIT.
-- 101 fixed locator tuples (three canonical UUIDs and a SHA-256 hex digest).
ALTER TABLE search.collection_visit
    ADD COLUMN title_page bytea,
    ADD COLUMN title_locators text,
    ADD CONSTRAINT collection_visit_title_locators_check CHECK ((octet_length(title_locators) <= 18787)),
    ADD CONSTRAINT collection_visit_title_mode_check CHECK (((title_page IS NULL) OR ((lease IS NULL) AND (reader IS NULL) AND (result_count <= 101)))),
    ADD CONSTRAINT collection_visit_title_page_check CHECK ((octet_length(title_page) = 32)),
    ADD CONSTRAINT collection_visit_title_pair_check CHECK (((title_page IS NULL) = (title_locators IS NULL)));

-- migrate:down
DELETE FROM search.collection_visit WHERE title_page IS NOT NULL;
ALTER TABLE search.collection_visit DROP COLUMN title_page, DROP COLUMN title_locators;
