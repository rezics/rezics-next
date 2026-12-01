-- migrate:up
ALTER TABLE library.identity_epoch_mapping_follow_cursor
  ADD COLUMN foreign_verified_after integer NOT NULL DEFAULT 0,
  ADD COLUMN foreign_verified_count integer NOT NULL DEFAULT 0,
  ADD COLUMN foreign_verified_digest text,
  ADD COLUMN foreign_verified_eof boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT identity_epoch_mapping_follow_verification_shape CHECK (
    (foreign_verified_count=0 AND foreign_verified_after=0 AND foreign_verified_digest IS NULL AND NOT foreign_verified_eof)
    OR (exhausted AND foreign_verified_count>0 AND foreign_verified_count<=foreign_verified_after
        AND foreign_verified_after<=final_unit AND foreign_verified_digest IS NOT NULL
        AND foreign_verified_digest ~ '^[0-9a-f]{64}$')
  );

-- migrate:down
ALTER TABLE library.identity_epoch_mapping_follow_cursor
  DROP CONSTRAINT identity_epoch_mapping_follow_verification_shape,
  DROP COLUMN foreign_verified_after,
  DROP COLUMN foreign_verified_count,
  DROP COLUMN foreign_verified_digest,
  DROP COLUMN foreign_verified_eof;
