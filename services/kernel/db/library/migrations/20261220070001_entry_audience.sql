-- migrate:up
ALTER TABLE library.entry ADD COLUMN audience text NOT NULL DEFAULT 'private'
  CHECK (audience IN ('private', 'public'));
ALTER TABLE library.entry_deleted ADD COLUMN audience text NOT NULL DEFAULT 'private'
  CHECK (audience IN ('private', 'public'));

CREATE INDEX entry_audience_page ON library.entry (route, account_id, audience, subject_id);
CREATE INDEX entry_audience_state_page ON library.entry (route, account_id, audience, state, subject_id);
CREATE INDEX entry_state_page ON library.entry (route, account_id, state, subject_id);
CREATE INDEX entry_profile_audience_state_page ON library.entry
  (route, account_id, (library_profile_pin->>'profileId'), state, audience, subject_id);
CREATE INDEX entry_profile_state_page ON library.entry
  (route, account_id, (library_profile_pin->>'profileId'), state, subject_id);

-- migrate:down
DROP INDEX library.entry_profile_state_page, library.entry_profile_audience_state_page,
  library.entry_state_page, library.entry_audience_state_page, library.entry_audience_page;
ALTER TABLE library.entry_deleted DROP COLUMN audience;
ALTER TABLE library.entry DROP COLUMN audience;
