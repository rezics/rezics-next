-- migrate:up
ALTER TABLE search.discovery_copy
  ADD COLUMN book_withdrawal_epoch integer,
  ADD COLUMN book_withdrawal_position bigint,
  ADD COLUMN book_withdrawal_revision bigint,
  ADD COLUMN book_withdrawal_command bigint,
  ADD CONSTRAINT discovery_copy_book_withdrawal_check CHECK (
    num_nonnulls(book_withdrawal_epoch,book_withdrawal_position,book_withdrawal_revision,book_withdrawal_command)=0
    OR (num_nonnulls(book_withdrawal_epoch,book_withdrawal_position,book_withdrawal_revision,book_withdrawal_command)=4
      AND kind='schema:Book' AND deleted AND settled AND book_withdrawal_epoch>0
      AND book_withdrawal_position>0 AND book_withdrawal_revision>0
      AND book_withdrawal_command>0 AND book_withdrawal_command<=position)
  );

CREATE UNIQUE INDEX discovery_copy_book_withdrawal ON search.discovery_copy
  (prefix,generation,(route / 16),book_withdrawal_epoch,book_withdrawal_position)
  WHERE book_withdrawal_position IS NOT NULL;

-- migrate:down
DROP INDEX search.discovery_copy_book_withdrawal;
ALTER TABLE search.discovery_copy
  DROP CONSTRAINT discovery_copy_book_withdrawal_check,
  DROP COLUMN book_withdrawal_epoch,
  DROP COLUMN book_withdrawal_position,
  DROP COLUMN book_withdrawal_revision,
  DROP COLUMN book_withdrawal_command;
