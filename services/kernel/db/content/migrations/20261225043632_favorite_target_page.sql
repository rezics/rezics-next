-- migrate:up
CREATE INDEX favorite_target_page ON content.favorite
    (route, account_id, target_kind, target_id, post_id, created_at, favorite_id);

-- migrate:down
DROP INDEX content.favorite_target_page;
