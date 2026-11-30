-- migrate:up

-- Finite current bans begin after the authoritative time in this index.
-- The ordered seek does not inspect already-ended episodes.
CREATE INDEX realm_ban_expiry ON community.realm_ban (route, realm_id, upper(valid), account_id)
  INCLUDE (valid)
  WHERE NOT upper_inf(valid);

-- migrate:down

DROP INDEX community.realm_ban_expiry;
