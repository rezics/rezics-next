-- migrate:up
ALTER TABLE rating.vote ADD COLUMN audience text NOT NULL DEFAULT 'private'
  CHECK (audience IN ('private', 'public'));

CREATE INDEX vote_audience_current_page_idx ON rating.vote (route, voter_id, audience, question_id, target_id)
  INCLUDE (units, revision, changed_at, counted_target) WHERE units IS NOT NULL;

-- migrate:down
DROP INDEX rating.vote_audience_current_page_idx;
ALTER TABLE rating.vote DROP COLUMN audience;
