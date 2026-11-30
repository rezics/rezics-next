-- migrate:up
ALTER TABLE content.reaction DROP CONSTRAINT reaction_subject_kind_check;
ALTER TABLE content.subject_reactor
  DROP CONSTRAINT subject_reactor_kind_check,
  ADD CONSTRAINT subject_reactor_kind_check CHECK (
    kind IN ('upvote', 'downvote', 'like', 'love', 'laugh', 'insightful', 'sad')
  );

-- migrate:down
ALTER TABLE content.reaction ADD CONSTRAINT reaction_subject_kind_check CHECK (
  target_kind <> 'subject' OR kind IN ('like', 'love', 'laugh', 'insightful', 'sad')
);
ALTER TABLE content.subject_reactor
  DROP CONSTRAINT subject_reactor_kind_check,
  ADD CONSTRAINT subject_reactor_kind_check CHECK (kind IN ('like', 'love', 'laugh', 'insightful', 'sad'));
