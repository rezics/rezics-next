-- migrate:up
CREATE TABLE progression.check_in_xp_entry (
  account_id uuid NOT NULL,
  scope_id uuid NOT NULL,
  day date NOT NULL,
  version smallint NOT NULL CHECK (version = 1),
  entry_id uuid NOT NULL UNIQUE,
  subject_id uuid NOT NULL,
  candidate_id uuid NOT NULL,
  adoption_revision integer NOT NULL CHECK (adoption_revision > 0),
  xp_delta smallint NOT NULL CHECK (xp_delta = 25),
  PRIMARY KEY (account_id, scope_id, day),
  UNIQUE (account_id, scope_id, subject_id, candidate_id)
);

CREATE TABLE progression.check_in_xp_total (
  account_id uuid NOT NULL,
  scope_id uuid NOT NULL,
  total_xp bigint NOT NULL CHECK (total_xp >= 0 AND total_xp <= 9007199254740900 AND total_xp % 25 = 0),
  PRIMARY KEY (account_id, scope_id)
);

-- migrate:down
DROP TABLE progression.check_in_xp_total;
DROP TABLE progression.check_in_xp_entry;
