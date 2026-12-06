-- migrate:up
ALTER TABLE search.public_filter_pit_claim
  ADD COLUMN home_published_at bigint,
  ADD COLUMN home_release_head bigint,
  ADD CONSTRAINT public_filter_pit_claim_home_view_check CHECK (
    (home_published_at IS NULL AND home_release_head IS NULL)
    OR (home_published_at IS NOT NULL AND home_release_head IS NOT NULL
      AND home_published_at > 0 AND home_release_head > 0 AND home_published_at < deadline)
  );

CREATE INDEX public_filter_pit_claim_home_view
  ON search.public_filter_pit_claim(target_prefix,home_published_at DESC,bootstrap DESC)
  WHERE home_published_at IS NOT NULL;

-- migrate:down
DROP INDEX search.public_filter_pit_claim_home_view;
ALTER TABLE search.public_filter_pit_claim
  DROP CONSTRAINT public_filter_pit_claim_home_view_check,
  DROP COLUMN home_release_head,
  DROP COLUMN home_published_at;
