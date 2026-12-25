SELECT id,owner_id,title,policy,visibility,grants,version
FROM paths.namespace WHERE route=:route AND owner_id=:owner_id AND id>:after_id
ORDER BY id LIMIT :max_count::integer;
