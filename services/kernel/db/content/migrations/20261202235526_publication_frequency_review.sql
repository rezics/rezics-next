-- migrate:up
ALTER TABLE content.publication_frequency_signal
    ADD COLUMN reviewed_at timestamptz;

DROP INDEX content.publication_frequency_signal_page_idx;
CREATE INDEX publication_frequency_signal_page_idx
    ON content.publication_frequency_signal
    (route, board_id, (reviewed_at IS NOT NULL), detected_at DESC, signal_id DESC);

-- migrate:down
DROP INDEX content.publication_frequency_signal_page_idx;
CREATE INDEX publication_frequency_signal_page_idx
    ON content.publication_frequency_signal (route, board_id, detected_at DESC, signal_id DESC);

ALTER TABLE content.publication_frequency_signal
    DROP COLUMN reviewed_at;
