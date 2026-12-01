-- migrate:up
ALTER TABLE economy.market_item ADD COLUMN release_source jsonb;

ALTER TABLE economy.market_item ADD CONSTRAINT market_item_release_source_valid CHECK (
    release_source IS NULL OR (
        marketable AND jsonb_typeof(release_source) = 'object' AND
        release_source ?& ARRAY['packageId', 'releaseId', 'repository', 'commit', 'license', 'decisionId', 'policyVersion'] AND
        length(release_source->>'packageId') BETWEEN 1 AND 160 AND
        length(release_source->>'releaseId') BETWEEN 1 AND 128 AND
        length(release_source->>'repository') BETWEEN 1 AND 2048 AND
        length(release_source->>'commit') BETWEEN 1 AND 128 AND
        length(release_source->>'license') BETWEEN 1 AND 128 AND
        length(release_source->>'decisionId') BETWEEN 1 AND 128 AND
        length(release_source->>'policyVersion') BETWEEN 1 AND 128
    ) IS TRUE
);

CREATE UNIQUE INDEX market_item_release_decision
    ON economy.market_item (home_id, (release_source->>'decisionId')) WHERE release_source IS NOT NULL;

CREATE TRIGGER market_item_release_source_immutable BEFORE UPDATE ON economy.market_item
    FOR EACH ROW WHEN (
        OLD.release_source IS DISTINCT FROM NEW.release_source OR
        (OLD.release_source IS NOT NULL AND OLD.initial_holder_id IS DISTINCT FROM NEW.initial_holder_id)
    ) EXECUTE FUNCTION economy.reject_history_edit();

-- migrate:down
-- Forward only: accepted release and eligibility evidence survives item transfers.
