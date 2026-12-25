SELECT id,owner_id,title,policy,visibility,grants,version
FROM paths.namespace WHERE route=:route AND id=:id FOR UPDATE;
