-- migrate:up
ALTER TABLE library.copy_loan
  ADD COLUMN voided_on date,
  ADD CONSTRAINT copy_loan_terminal_exclusive CHECK (returned_on IS NULL OR voided_on IS NULL);

DROP INDEX library.copy_loan_one_open_per_copy;
DROP INDEX library.copy_loan_open_due_seek;
DROP INDEX library.copy_loan_open_direction_due_seek;
DROP INDEX library.copy_loan_history_seek;
DROP INDEX library.copy_loan_history_direction_seek;

CREATE UNIQUE INDEX copy_loan_one_open_per_copy ON library.copy_loan
  (route, account_id, copy_id) WHERE returned_on IS NULL AND voided_on IS NULL;
CREATE INDEX copy_loan_open_due_seek ON library.copy_loan
  (route, account_id, due_on ASC NULLS LAST, loan_id ASC) WHERE returned_on IS NULL AND voided_on IS NULL;
CREATE INDEX copy_loan_open_direction_due_seek ON library.copy_loan
  (route, account_id, direction, due_on ASC NULLS LAST, loan_id ASC) WHERE returned_on IS NULL AND voided_on IS NULL;
CREATE INDEX copy_loan_history_seek ON library.copy_loan
  (route, account_id, (COALESCE(returned_on, voided_on)) DESC, loan_id DESC)
  WHERE COALESCE(returned_on, voided_on) IS NOT NULL;
CREATE INDEX copy_loan_history_direction_seek ON library.copy_loan
  (route, account_id, direction, (COALESCE(returned_on, voided_on)) DESC, loan_id DESC)
  WHERE COALESCE(returned_on, voided_on) IS NOT NULL;

COMMENT ON TABLE library.copy_loan IS 'Private owner loan history. copy_id is intentionally not a foreign key so closed history survives copy deletion; terminal owner erasure removes loan and generation rows in bounded pages.';

-- migrate:down
-- Forward only: voiding releases a copy for new loans and the original closure must survive.
