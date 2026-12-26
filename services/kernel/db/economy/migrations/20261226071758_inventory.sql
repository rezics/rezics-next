-- migrate:up
-- The FK keeps the indexed position class tied to the immutable asset at every posting.
ALTER TABLE economy.asset
    ADD COLUMN inventory boolean DEFAULT false NOT NULL,
    ADD CONSTRAINT asset_inventory_key UNIQUE (book_id, asset_id, inventory);
ALTER TABLE economy.position
    ADD COLUMN inventory boolean DEFAULT false NOT NULL,
    DROP CONSTRAINT position_book_id_asset_id_fkey,
    ADD CONSTRAINT position_asset_inventory_fkey FOREIGN KEY (book_id, asset_id, inventory)
        REFERENCES economy.asset (book_id, asset_id, inventory);
CREATE INDEX position_inventory_page ON economy.position (book_id, account_id, asset_id)
    WHERE account_role = 'wallet' AND inventory AND posted > 0;

ALTER TABLE economy.market_item
    ADD COLUMN definition_id text CHECK (char_length(definition_id) BETWEEN 1 AND 64);
ALTER TABLE economy.market_item
    DROP CONSTRAINT market_item_release_source_valid,
    ADD CONSTRAINT market_item_release_source_valid CHECK (
        release_source IS NULL OR ((
            jsonb_typeof(release_source) = 'object'
            AND release_source ?& ARRAY['packageId', 'releaseId', 'repository', 'commit', 'license', 'decisionId', 'policyVersion']
            AND length(release_source ->> 'packageId') BETWEEN 1 AND 160
            AND length(release_source ->> 'releaseId') BETWEEN 1 AND 128
            AND length(release_source ->> 'repository') BETWEEN 1 AND 2048
            AND length(release_source ->> 'commit') BETWEEN 1 AND 128
            AND length(release_source ->> 'license') BETWEEN 1 AND 128
            AND length(release_source ->> 'decisionId') BETWEEN 1 AND 128
            AND length(release_source ->> 'policyVersion') BETWEEN 1 AND 128
        ) IS TRUE)
    );
CREATE INDEX market_item_holder_page ON economy.market_item (home_id, holder_id, item_id);

-- migrate:down
ALTER TABLE economy.market_item
    DROP CONSTRAINT market_item_release_source_valid,
    ADD CONSTRAINT market_item_release_source_valid CHECK (
        release_source IS NULL OR ((
            marketable AND jsonb_typeof(release_source) = 'object'
            AND release_source ?& ARRAY['packageId', 'releaseId', 'repository', 'commit', 'license', 'decisionId', 'policyVersion']
            AND length(release_source ->> 'packageId') BETWEEN 1 AND 160
            AND length(release_source ->> 'releaseId') BETWEEN 1 AND 128
            AND length(release_source ->> 'repository') BETWEEN 1 AND 2048
            AND length(release_source ->> 'commit') BETWEEN 1 AND 128
            AND length(release_source ->> 'license') BETWEEN 1 AND 128
            AND length(release_source ->> 'decisionId') BETWEEN 1 AND 128
            AND length(release_source ->> 'policyVersion') BETWEEN 1 AND 128
        ) IS TRUE)
    );
DROP INDEX economy.market_item_holder_page;
ALTER TABLE economy.market_item DROP COLUMN definition_id;
DROP INDEX economy.position_inventory_page;
ALTER TABLE economy.position
    DROP CONSTRAINT position_asset_inventory_fkey,
    DROP COLUMN inventory,
    ADD CONSTRAINT position_book_id_asset_id_fkey FOREIGN KEY (book_id, asset_id)
        REFERENCES economy.asset (book_id, asset_id);
ALTER TABLE economy.asset DROP CONSTRAINT asset_inventory_key, DROP COLUMN inventory;
