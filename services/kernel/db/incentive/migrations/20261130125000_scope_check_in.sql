-- migrate:up
CREATE TABLE incentive.scope_check_in (
  account_id uuid NOT NULL,
  scope_id uuid NOT NULL,
  day date NOT NULL,
  PRIMARY KEY (account_id, scope_id)
);

-- migrate:down
DROP TABLE incentive.scope_check_in;
