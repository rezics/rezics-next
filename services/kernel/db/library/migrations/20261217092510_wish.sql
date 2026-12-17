-- migrate:up
ALTER TABLE library.personal_label ADD COLUMN purpose text CHECK (purpose IN ('wishlist'));
CREATE UNIQUE INDEX personal_label_live_purpose ON library.personal_label (route, account_id, purpose)
  WHERE deleted_at IS NULL AND purpose IS NOT NULL;

-- migrate:down
DROP INDEX library.personal_label_live_purpose;
ALTER TABLE library.personal_label DROP COLUMN purpose;
