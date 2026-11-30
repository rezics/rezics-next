-- migrate:up
CREATE INDEX copy_loan_open_direction_due_seek ON library.copy_loan
  (route, account_id, direction, due_on ASC NULLS LAST, loan_id ASC) WHERE returned_on IS NULL;
CREATE INDEX copy_loan_history_direction_seek ON library.copy_loan
  (route, account_id, direction, returned_on DESC, loan_id DESC) WHERE returned_on IS NOT NULL;

-- migrate:down
DROP INDEX library.copy_loan_history_direction_seek;
DROP INDEX library.copy_loan_open_direction_due_seek;
