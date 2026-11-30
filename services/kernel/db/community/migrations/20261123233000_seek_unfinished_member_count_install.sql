-- migrate:up
CREATE INDEX realm_member_count_unfinished_install ON community.realm_member_count_install(partition_no)
  WHERE NOT complete;
-- migrate:down
DROP INDEX community.realm_member_count_unfinished_install;
