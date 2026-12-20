-- migrate:up
-- Derive the slot from the stored kind so a historical Love and a vote
-- retain their own identities. Only a Like or Love can be published.
ALTER TABLE content.reaction
  DROP CONSTRAINT reaction_pkey,
  ADD COLUMN is_vote boolean GENERATED ALWAYS AS (kind IN ('upvote','downvote')) STORED,
  ADD COLUMN audience text NOT NULL DEFAULT 'private' CHECK (audience IN ('private','public')),
  ADD CHECK (audience = 'private' OR kind IN ('like','love')),
  ADD PRIMARY KEY (route, actor_account_id, target_id, is_vote);

CREATE INDEX reaction_likes ON content.reaction (route, actor_account_id, updated_at, target_id)
  WHERE kind IN ('like','love');
CREATE INDEX reaction_likes_audience ON content.reaction (route, actor_account_id, audience, updated_at, target_id)
  WHERE kind IN ('like','love');

ALTER TABLE content.subject_reactor
  DROP CONSTRAINT subject_reactor_pkey,
  ADD COLUMN is_vote boolean GENERATED ALWAYS AS (kind IN ('upvote','downvote')) STORED,
  ADD PRIMARY KEY (route, subject_id, actor_account_id, is_vote);

-- A clear has no current kind. Keep its slot so a delayed set cannot
-- restore that count or supersede an assignment in the other slot.
ALTER TABLE content.reaction_contribution
  DROP CONSTRAINT reaction_contribution_pkey,
  ADD COLUMN cleared_vote boolean NOT NULL DEFAULT false,
  ADD COLUMN is_vote boolean GENERATED ALWAYS AS
    (COALESCE(kind IN ('upvote','downvote'), cleared_vote)) STORED,
  ADD PRIMARY KEY (route, target_id, actor_account_id, is_vote);

-- migrate:down
-- Refuse to collapse two live assignments into one.
ALTER TABLE content.reaction_contribution
  DROP COLUMN is_vote, DROP COLUMN cleared_vote,
  ADD PRIMARY KEY (route, target_id, actor_account_id);
ALTER TABLE content.subject_reactor
  DROP COLUMN is_vote, ADD PRIMARY KEY (route, subject_id, actor_account_id);
DROP INDEX content.reaction_likes;
ALTER TABLE content.reaction
  DROP COLUMN is_vote, DROP COLUMN audience, ADD PRIMARY KEY (route, actor_account_id, target_id);
