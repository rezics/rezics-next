-- migrate:up
ALTER TABLE achievement.evidence
  ADD COLUMN publication_epoch integer,
  ADD COLUMN publication_position bigint,
  ADD CONSTRAINT evidence_content_publication CHECK (
    (publication_epoch IS NULL AND publication_position IS NULL)
    OR (
      source = 'approved-post' AND profile_safe
      AND publication_epoch IS NOT NULL AND publication_position IS NOT NULL
      AND publication_epoch > 0 AND publication_position > 0
    )
  );

-- migrate:down
-- Forward only. The location is part of the original public publication evidence.
