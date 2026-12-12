-- migrate:up

-- Subject slots use the same actor-owned reaction table and kinds as discussions.
ALTER TABLE content.reaction
  DROP CONSTRAINT reaction_target_kind_check,
  ADD CONSTRAINT reaction_target_kind_check CHECK (target_kind IN ('thread', 'post', 'subject'));

-- Merge pages seek exactly the reactors of one subject in its home partition.
CREATE TABLE content.subject_reactor (
  route integer NOT NULL CHECK (route BETWEEN 0 AND 65535),
  subject_id uuid NOT NULL,
  actor_account_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('upvote', 'downvote', 'like', 'love', 'laugh', 'insightful', 'sad')),
  PRIMARY KEY (route, subject_id, actor_account_id),
  CHECK (route = get_byte(uuid_send(subject_id), 10) * 256 + get_byte(uuid_send(subject_id), 11))
);

-- migrate:down
DROP TABLE content.subject_reactor;
ALTER TABLE content.reaction
  DROP CONSTRAINT reaction_target_kind_check,
  ADD CONSTRAINT reaction_target_kind_check CHECK (target_kind IN ('thread', 'post'));
