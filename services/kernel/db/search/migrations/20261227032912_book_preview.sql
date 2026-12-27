-- migrate:up
-- A shared order for browsing across titles. The reader can start at a
-- different point each day without sorting the catalogue or storing reader rows.
CREATE INDEX type_book_preview_page ON search.type_collection_rank_key
    (partition_no, physical_target, incarnation, hashtext(subject::text), subject)
    INCLUDE (security_revision) WHERE subject_type='schema:Book';

-- migrate:down
DROP INDEX search.type_book_preview_page;
