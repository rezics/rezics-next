-- migrate:up
CREATE INDEX realm_directory_public_page ON community.realm (route, realm_id)
  WHERE state = 'active' AND visibility = 'public';
-- migrate:down
DROP INDEX community.realm_directory_public_page;
