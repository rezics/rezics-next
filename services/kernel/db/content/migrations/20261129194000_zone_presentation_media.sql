-- migrate:up
ALTER TABLE content.media DROP CONSTRAINT media_purpose_check;
ALTER TABLE content.media ADD CONSTRAINT media_purpose_check
  CHECK (purpose IN ('post-image', 'cover', 'avatar', 'realm-icon', 'realm-banner', 'knowledge-image', 'zone-avatar', 'zone-header-artwork'));

-- migrate:down
ALTER TABLE content.media DROP CONSTRAINT media_purpose_check;
ALTER TABLE content.media ADD CONSTRAINT media_purpose_check
  CHECK (purpose IN ('post-image', 'cover', 'avatar', 'realm-icon', 'realm-banner', 'knowledge-image'));
