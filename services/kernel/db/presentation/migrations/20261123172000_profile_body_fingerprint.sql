-- migrate:up
ALTER TABLE presentation.profile ADD COLUMN body_fingerprint text
    GENERATED ALWAYS AS (encode(sha256(jsonb_send(body)), 'hex')) STORED NOT NULL;

-- migrate:down
ALTER TABLE presentation.profile DROP COLUMN body_fingerprint;
