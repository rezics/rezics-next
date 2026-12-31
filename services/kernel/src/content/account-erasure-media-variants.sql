SELECT key FROM content.media_variant WHERE route=:route::integer AND media_id=:media_id::uuid LIMIT 13;
