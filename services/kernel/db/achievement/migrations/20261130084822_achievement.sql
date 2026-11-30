-- migrate:up
CREATE SCHEMA achievement;

CREATE TABLE achievement.program (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton)
);
INSERT INTO achievement.program DEFAULT VALUES;

CREATE TABLE achievement.definition (
  key text NOT NULL CHECK (key ~ '^[a-z][a-z0-9-]{0,47}$'),
  version integer NOT NULL CHECK (version > 0),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 100),
  description text NOT NULL CHECK (char_length(description) BETWEEN 1 AND 500),
  hidden boolean NOT NULL,
  profile_eligible boolean NOT NULL,
  inbox_eligible boolean NOT NULL,
  approved_posts smallint NOT NULL CHECK (approved_posts BETWEEN 0 AND 100),
  adopted_corrections smallint NOT NULL CHECK (adopted_corrections BETWEEN 0 AND 100),
  state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'published', 'retired')),
  PRIMARY KEY (key, version),
  CHECK (approved_posts + adopted_corrections > 0),
  CHECK (NOT hidden OR (NOT profile_eligible AND NOT inbox_eligible))
);
CREATE UNIQUE INDEX achievement_definition_published ON achievement.definition (key) WHERE state = 'published';

CREATE INDEX achievement_definition_effective ON achievement.definition (key, version DESC) WHERE state <> 'draft';

CREATE TABLE achievement.account (
  account_id uuid PRIMARY KEY
);

CREATE TABLE achievement.evidence (
  account_id uuid NOT NULL REFERENCES achievement.account,
  source text NOT NULL CHECK (source IN ('approved-post', 'adopted-catalogue-correction')),
  source_id uuid NOT NULL,
  event_id uuid NOT NULL,
  occurred_at timestamptz NOT NULL,
  profile_safe boolean NOT NULL,
  PRIMARY KEY (account_id, source, source_id)
);
CREATE INDEX achievement_evidence_prefix ON achievement.evidence (account_id, source, occurred_at, source_id);

CREATE TABLE achievement.award (
  account_id uuid NOT NULL REFERENCES achievement.account,
  key text NOT NULL,
  version integer NOT NULL,
  trigger_source text NOT NULL,
  trigger_id uuid NOT NULL,
  earned_at timestamptz NOT NULL,
  profile_safe boolean NOT NULL,
  revoked boolean NOT NULL DEFAULT false,
  show_profile boolean NOT NULL DEFAULT false,
  show_inbox boolean NOT NULL DEFAULT false,
  PRIMARY KEY (account_id, key),
  FOREIGN KEY (key, version) REFERENCES achievement.definition,
  FOREIGN KEY (account_id, trigger_source, trigger_id) REFERENCES achievement.evidence
);
CREATE INDEX achievement_award_trigger ON achievement.award (account_id, trigger_source, trigger_id);
CREATE INDEX achievement_award_profile ON achievement.award (account_id, key)
  WHERE show_profile AND NOT revoked AND profile_safe;
CREATE INDEX achievement_award_inbox ON achievement.award (account_id, earned_at DESC, key)
  WHERE show_inbox AND NOT revoked;

CREATE TABLE achievement.proof (
  account_id uuid NOT NULL,
  key text NOT NULL,
  source text NOT NULL,
  source_id uuid NOT NULL,
  PRIMARY KEY (account_id, key, source, source_id),
  FOREIGN KEY (account_id, key) REFERENCES achievement.award,
  FOREIGN KEY (account_id, source, source_id) REFERENCES achievement.evidence
);

CREATE TABLE achievement.correction (
  account_id uuid NOT NULL,
  key text NOT NULL,
  sequence integer NOT NULL CHECK (sequence > 0),
  request_id uuid NOT NULL,
  operator_id uuid NOT NULL,
  revoked boolean NOT NULL,
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 500),
  occurred_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  PRIMARY KEY (account_id, key, sequence),
  UNIQUE (account_id, key, request_id),
  FOREIGN KEY (account_id, key) REFERENCES achievement.award
);

-- migrate:down
-- Forward only. Definition versions and earned history are durable.
