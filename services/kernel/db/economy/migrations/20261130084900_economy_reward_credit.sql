-- migrate:up
CREATE TABLE economy.reward_credit_issue (
  book_id text NOT NULL,
  program_id text NOT NULL,
  action_id uuid NOT NULL,
  source_event_id text NOT NULL CHECK (char_length(source_event_id) BETWEEN 1 AND 255),
  account_id uuid NOT NULL,
  asset_id text NOT NULL,
  amount bigint NOT NULL CHECK (amount > 0),
  transaction_id uuid NOT NULL,
  PRIMARY KEY (book_id, program_id, action_id),
  UNIQUE (book_id, program_id, source_event_id),
  FOREIGN KEY (book_id, asset_id, program_id) REFERENCES economy.asset_program (book_id, asset_id, program_id),
  FOREIGN KEY (book_id, asset_id, transaction_id) REFERENCES economy.asset_program_source (book_id, asset_id, transaction_id)
);

CREATE TRIGGER reward_credit_issue_immutable BEFORE UPDATE OR DELETE ON economy.reward_credit_issue
FOR EACH ROW EXECUTE FUNCTION economy.reject_history_edit();

-- migrate:down
-- Forward only: retained contribution award identities bind immutable postings.
