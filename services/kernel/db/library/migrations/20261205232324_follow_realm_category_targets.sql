-- migrate:up
ALTER TABLE library.follow DROP CONSTRAINT follow_target_type_check;
ALTER TABLE library.follow ADD CONSTRAINT follow_target_type_check
  CHECK (target_type IN ('subject', 'collection', 'realm', 'zone', 'realm_category'));
ALTER TABLE library.follow_count_source DROP CONSTRAINT follow_count_source_target_type_check;
ALTER TABLE library.follow_count_source ADD CONSTRAINT follow_count_source_target_type_check
  CHECK (target_type IN ('subject', 'collection', 'realm', 'zone', 'realm_category'));
ALTER TABLE library.follow_count_total DROP CONSTRAINT follow_count_total_target_type_check;
ALTER TABLE library.follow_count_total ADD CONSTRAINT follow_count_total_target_type_check
  CHECK (target_type IN ('subject', 'collection', 'realm', 'zone', 'realm_category'));

-- migrate:down
-- Forward only: retained Realm category edges and negative source revisions must survive.
