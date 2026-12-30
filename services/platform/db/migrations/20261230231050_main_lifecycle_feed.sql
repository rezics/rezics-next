-- migrate:up transaction:false
-- account_discovery_before takes the home lock before assigning each revision.
-- Keep that lock order and CACHE 1. An interrupted build may leave an invalid
-- index. Before enabling the private feed, verify pg_index.indisvalid and
-- the dbmate version together. If the version was not recorded, drop the
-- interrupted build concurrently and rerun this migration. If it was, repair
-- the index concurrently first. IF NOT EXISTS would accept an invalid build.
CREATE INDEX CONCURRENTLY account_main_lifecycle_feed
    ON access.account (((route >> 4)), discovery_revision);

-- migrate:down transaction:false
DROP INDEX CONCURRENTLY access.account_main_lifecycle_feed;
