-- migrate:up
ALTER TABLE library.identity_epoch_foreign_consumed_ticket
  ADD COLUMN owner_winner jsonb,
  ADD CONSTRAINT identity_epoch_consumed_owner_winner_check CHECK (
    owner_winner IS NULL OR COALESCE(
      octet_length(owner_winner::text)<=256
      AND owner_winner=jsonb_build_object('state','matched','version',1,
        'rawDigest',owner_winner->>'rawDigest','digest',owner_winner->>'digest')
      AND owner_winner->>'rawDigest' ~ '^[0-9a-f]{64}$'
      AND owner_winner->>'digest' ~ '^[0-9a-f]{64}$',false)
  );

ALTER TABLE library.identity_epoch_directory_sealed_first_apply
  ADD COLUMN owner_winner_digest text,
  ADD CONSTRAINT identity_epoch_first_apply_owner_winner_check CHECK (owner_winner_digest ~ '^[0-9a-f]{64}$');

-- migrate:down
ALTER TABLE library.identity_epoch_directory_sealed_first_apply DROP COLUMN owner_winner_digest;
ALTER TABLE library.identity_epoch_foreign_consumed_ticket DROP COLUMN owner_winner;
