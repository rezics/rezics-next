DELETE FROM content.external_contribution_item WHERE route=:route::integer AND post_id=:post_id::uuid
RETURNING post_id;
