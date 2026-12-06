-- migrate:up
-- history_locator_pkey covers the same family-page key and order.
DROP INDEX core.history_locator_family_page;

-- migrate:down
CREATE INDEX history_locator_family_page ON core.history_locator (partition_no, account_route, account_id, artifact_type, locator);
