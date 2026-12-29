SELECT post_id,thread_id FROM content.external_contribution_item
WHERE route=:route::integer AND source_id=:source_id::uuid AND post_id<:before::uuid
ORDER BY post_id DESC LIMIT :take::integer;
